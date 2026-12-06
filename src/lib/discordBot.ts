import { db } from "@/db";
import {
  botChannelEvents,
  officers,
  scheduledTraineeChannelDeletions,
  vacationReports,
  type TitularisationRequest,
  webhookDispatches,
  type DiscordEmbedPayload,
  type Officer,
} from "@/db/schema";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { formatGradeRioNomP } from "./formatOfficer";
import { buildVacationReportEmbed } from "./webhook";
import { getDiscordCategories, getTraineeReportForumId } from "./discordConfig";
import { TITULARISATION_QUESTIONS } from "./titularisation";
export { provisionTutorTransmissionChannel } from "./discordChannels";

const VIEW_CHANNEL = 1024; // 1 << 10
const SEND_MESSAGES = 2048; // 1 << 11
const READ_MESSAGE_HISTORY = 65536; // 1 << 16
const EMBED_LINKS = 16384; // 1 << 14

export function getResponsableRoleId(): string | null {
  return (
    process.env.DISCORD_RESPONSABLE_ROLE_ID?.trim() ||
    process.env.DISCORD_RECRUITMENT_HEAD_ROLE_ID?.trim() ||
    null
  );
}

export function getDiscordConfigStatus() {
  const env = process.env;
  const responsableRoleConfigured = Boolean(getResponsableRoleId());
  const categories = getDiscordCategories();
  const entries = {
    DISCORD_BOT_TOKEN: Boolean(env.DISCORD_BOT_TOKEN?.trim()),
    DISCORD_GUILD_ID: Boolean(env.DISCORD_GUILD_ID?.trim()),
    DISCORD_CLIENT_ID: Boolean(env.DISCORD_CLIENT_ID?.trim()),
    DISCORD_CLIENT_SECRET: Boolean(env.DISCORD_CLIENT_SECRET?.trim()),
    DISCORD_POLICE_ROLE_ID: Boolean(env.DISCORD_POLICE_ROLE_ID?.trim()),
    DISCORD_RESPONSABLE_ROLE_ID: responsableRoleConfigured,
    DISCORD_TUTOR_ROLE_ID: Boolean(env.DISCORD_TUTOR_ROLE_ID?.trim()),
    DISCORD_STAGIAIRE_ROLE_ID: Boolean(env.DISCORD_STAGIAIRE_ROLE_ID?.trim()),
    DISCORD_REDIRECT_URI: Boolean(env.DISCORD_REDIRECT_URI?.trim()),
    DISCORD_CATEGORY_TRANSMISSION_ID: Boolean(categories.tutor),
    DISCORD_CATEGORY_SUIVI_ID: Boolean(categories.trainee),
  };

  const botReady = entries.DISCORD_BOT_TOKEN && entries.DISCORD_GUILD_ID;
  const oauthReady =
    botReady &&
    entries.DISCORD_CLIENT_ID &&
    entries.DISCORD_CLIENT_SECRET &&
    entries.DISCORD_GUILD_ID &&
    (entries.DISCORD_POLICE_ROLE_ID ||
      entries.DISCORD_TUTOR_ROLE_ID ||
      entries.DISCORD_RESPONSABLE_ROLE_ID ||
      entries.DISCORD_STAGIAIRE_ROLE_ID);

  const clientId = env.DISCORD_CLIENT_ID?.trim() || null;
  const guildId = env.DISCORD_GUILD_ID?.trim() || null;
  // Permissions : View Channels + Manage Channels + Manage Webhooks + Manage Roles + Send Messages + Embed Links + Read History
  const BOT_PERMISSIONS = "805391376";
  const botInviteUrl = clientId
    ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
        clientId
      )}&permissions=${BOT_PERMISSIONS}&scope=bot${
        guildId ? `&guild_id=${encodeURIComponent(guildId)}&disable_guild_select=false` : ""
      }`
    : null;

  return { entries, botReady, oauthReady, botInviteUrl, guildId, categories };
}

export function isDiscordBotConfigured(): boolean {
  return getDiscordConfigStatus().botReady;
}

export function isDiscordOAuthConfigured(): boolean {
  return getDiscordConfigStatus().oauthReady;
}

function slugifyChannel(raw: string): string {
  return (
    raw
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "dossier"
  );
}

function hexToDiscordInt(hex: string): number {
  return parseInt(hex.replace("#", ""), 16);
}

function formatDiscordEmbed(embed: DiscordEmbedPayload) {
  return {
    title: embed.title,
    description: embed.description,
    color: hexToDiscordInt(embed.colorHex || "#1D63B8"),
    fields: embed.fields.map((f) => ({
      name: f.name,
      value: f.value.slice(0, 1024),
      inline: Boolean(f.inline),
    })),
    footer: { text: embed.footerText },
    timestamp: embed.timestampIso,
  };
}

async function discordBotRequest<T>(
  path: string,
  init?: RequestInit & { auditReason?: string }
): Promise<T> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) {
    throw new Error("DISCORD_BOT_TOKEN non configuré.");
  }

  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bot ${token}`);
  headers.set("User-Agent", "DiscordBot (https://intranet-pm.vercel.app, 1.0)");
  if (!headers.has("Content-Type") && init?.body) {
    headers.set("Content-Type", "application/json");
  }
  if (init?.auditReason) {
    headers.set("X-Audit-Log-Reason", encodeURIComponent(init.auditReason));
  }

  const res = await fetch(`https://discord.com/api/v10${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (res.status === 204) {
    return undefined as T;
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { message?: string; code?: number };
      if (data.message) {
        detail = `${data.message}${data.code ? ` (code ${data.code})` : ""}`;
      }
    } catch {
      // ignorer
    }
    throw new Error(`Discord API : ${detail}`);
  }

  return res.json() as Promise<T>;
}

export async function sendTitularisationRequestToDiscord(
  request: TitularisationRequest,
  channelId: string,
  tutorRoleId: string
): Promise<string> {
  const embeds = [
    TITULARISATION_QUESTIONS.slice(0, 4),
    TITULARISATION_QUESTIONS.slice(4),
  ].map((questions, index) => ({
    title: `Demande de titularisation — ${index + 1}/2`,
    description: [
      `Stagiaire : ${request.firstName} ${request.lastName}`,
      `Grade : ${request.grade} | RIO : ${request.matricule}`,
    ].join("\n"),
    color: 0x1d63b8,
    fields: questions.map((question) => ({
      name: question.label,
      value: request.answers[question.key],
    })),
    timestamp: request.createdAt.toISOString(),
  }));

  const message = await discordBotRequest<{ id: string }>(
    `/channels/${channelId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        content: `<@&${tutorRoleId}> — nouvelle demande de titularisation à examiner.`,
        allowed_mentions: { parse: [], users: [], roles: [tutorRoleId] },
        embeds,
      }),
    }
  );
  return message.id;
}

type DiscordForumThread = {
  id: string;
  name: string;
  parent_id?: string | null;
  archived?: boolean;
  thread_metadata?: { archive_timestamp?: string };
};
type DiscordPermissionOverwrite = { id: string; type: 0 | 1; allow: string; deny: string };

async function ensureForumThreadModeration(params: {
  id: string;
  permission_overwrites?: DiscordPermissionOverwrite[];
}) {
  const bot = await discordBotRequest<{ id: string }>("/users/@me");
  const overwrites = params.permission_overwrites || [];
  const existing = overwrites.find((item) => item.id === bot.id && item.type === 1);
  const threadPermission = BigInt("17179869184");
  const historyPermission = BigInt(String(READ_MESSAGE_HISTORY));
  const allow = BigInt(existing?.allow || "0") | threadPermission | historyPermission;
  const deny = BigInt(existing?.deny || "0") & ~allow;
  if (existing && BigInt(existing.allow || "0") === allow && BigInt(existing.deny || "0") === deny) return;
  const next = existing
    ? overwrites.map((item) => item === existing ? { ...item, allow: allow.toString(), deny: deny.toString() } : item)
    : [...overwrites, { id: bot.id, type: 1 as const, allow: allow.toString(), deny: "0" }];
  await discordBotRequest(`/channels/${params.id}`, {
    method: "PATCH",
    body: JSON.stringify({ permission_overwrites: next }),
  });
}

type ForumThreadCache = typeof globalThis & {
  __pmForumThreadCache?: Map<string, { expiresAt: number; threads: DiscordForumThread[] }>;
};

function invalidateForumThreadCache(forumId: string) {
  (globalThis as ForumThreadCache).__pmForumThreadCache?.delete(forumId);
}

async function getForumThreads(forumId: string): Promise<DiscordForumThread[]> {
  const state = globalThis as ForumThreadCache;
  const cache = state.__pmForumThreadCache ??= new Map();
  const cached = cache.get(forumId);
  if (cached && cached.expiresAt > Date.now()) return cached.threads;
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configuré.");
  const active = await discordBotRequest<{ threads?: DiscordForumThread[] }>(
    `/guilds/${guildId}/threads/active`
  );
  const threads = (active.threads || []).filter((thread) => thread.parent_id === forumId);
  let before: string | null = null;
  for (let page = 0; page < 10; page += 1) {
    const query = new URLSearchParams({ limit: "100" });
    if (before) query.set("before", before);
    const archived = await discordBotRequest<{
      threads?: DiscordForumThread[];
      has_more?: boolean;
    }>(`/channels/${forumId}/threads/archived/public?${query.toString()}`);
    const pageThreads = archived.threads || [];
    threads.push(...pageThreads);
    if (!archived.has_more || pageThreads.length === 0) break;
    const oldestTimestamp = pageThreads
      .map((thread) => thread.thread_metadata?.archive_timestamp)
      .filter((timestamp): timestamp is string => Boolean(timestamp))
      .sort()[0];
    if (!oldestTimestamp || oldestTimestamp === before) break;
    before = oldestTimestamp;
  }
  cache.set(forumId, { expiresAt: Date.now() + 5_000, threads });
  return threads;
}

/** Publie chaque fiche comme un message dans le post unique du stagiaire. */
export async function publishTraineeReportToForum(params: {
  trainee: Officer;
  evaluatorId: number | null;
  vacationReportId?: number | null;
  referenceCode: string;
  recommendation: string;
  embed: DiscordEmbedPayload;
}) {
  const { trainee, evaluatorId, vacationReportId, referenceCode, recommendation, embed } = params;
  const forumId = getTraineeReportForumId();
  const forum = await discordBotRequest<{
    id: string;
    name: string;
    type: number;
    permission_overwrites?: DiscordPermissionOverwrite[];
    available_tags?: Array<{ id: string; name: string; moderated?: boolean; emoji_id?: string | null; emoji_name?: string | null }>;
  }>(`/channels/${forumId}`);

  if (forum.type !== 15) {
    throw new Error(`Le salon Discord ${forumId} n'est pas un forum.`);
  }
  await ensureForumThreadModeration(forum);

  const tagSpecs = [
    { name: "EN COURS DE FORM.", emoji_name: "🔴" },
    { name: "TITULARISER", emoji_name: "🟢" },
  ];
  let tags = forum.available_tags || [];
  const missing = tagSpecs.filter((wanted) => !tags.some((tag) => tag.name === wanted.name));
  const normalizedTags = tags.map((tag) => {
    const wanted = tagSpecs.find((spec) => spec.name === tag.name);
    return wanted ? { ...tag, emoji_name: wanted.emoji_name, emoji_id: null } : tag;
  });
  const tagsNeedUpdate = missing.length > 0 || normalizedTags.some((tag, index) =>
    tag.emoji_name !== tags[index]?.emoji_name || tag.emoji_id !== tags[index]?.emoji_id
  );
  if (tags.length + missing.length > 20) {
    throw new Error("Le forum a déjà atteint sa limite de 20 tags Discord.");
  }
  if (tagsNeedUpdate) {
    const updated = await discordBotRequest<typeof forum>(`/channels/${forumId}`, {
      method: "PATCH",
      body: JSON.stringify({ available_tags: [...normalizedTags, ...missing] }),
    });
    tags = updated.available_tags || tags;
  }

  const selectedTagName = recommendation === "favorable" ? "TITULARISER" : "EN COURS DE FORM.";
  const selectedTag = tags.find((tag) => tag.name === selectedTagName);
  if (!selectedTag) throw new Error(`Le tag ${selectedTagName} n'a pas pu être configuré sur le forum.`);

  const traineePost = await ensureTraineeForumPost(trainee);
  const priorEvents = vacationReportId === undefined || vacationReportId === null
    ? []
    : await db.select({ details: botChannelEvents.details })
        .from(botChannelEvents)
        .where(and(
          eq(botChannelEvents.eventType, "publish_trainee_report_thread"),
          eq(botChannelEvents.officerId, trainee.id),
          eq(botChannelEvents.deliveryMode, "discord_bot_live")
        ));
  await discordBotRequest(`/channels/${traineePost.threadId}`, {
    method: "PATCH",
    body: JSON.stringify({ archived: false, applied_tags: [selectedTag.id] }),
  });
  const existingMessages = await discordBotRequest<Array<{
    id: string;
    author?: { id?: string };
    embeds?: Array<{ title?: string | null }>;
  }>>(`/channels/${traineePost.threadId}/messages?limit=100`);
  const reportMessages = existingMessages
    .filter((item) => item.embeds?.some((itemEmbed) => itemEmbed.title === embed.title))
    .sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1);
  let duplicateCount = 0;
  const botUser = reportMessages.length > 1
    ? await discordBotRequest<{ id: string }>("/users/@me")
    : null;
  for (const duplicate of reportMessages.slice(1)) {
    if (!botUser || duplicate.author?.id !== botUser.id) continue;
    await discordBotRequest(`/channels/${traineePost.threadId}/messages/${duplicate.id}`, { method: "DELETE" });
    duplicateCount += 1;
  }

  const markerEvent = priorEvents.find((event) => event.details.includes(`reportId=${vacationReportId};`));
  const existingMessageId = reportMessages[0]?.id || markerEvent?.details.match(/messageId=(\d+)/)?.[1];
  if (!existingMessageId) {
    const message = {
      embeds: [{
        title: embed.title,
        description: embed.description,
        color: selectedTagName === "TITULARISER" ? 0x15803d : 0xb91c1c,
        fields: embed.fields.map((field) => ({ name: field.name, value: field.value.slice(0, 1024), inline: Boolean(field.inline) })),
        footer: { text: embed.footerText },
        timestamp: embed.timestampIso,
      }],
      allowed_mentions: { parse: [] },
    };
    const posted = await discordBotRequest<{ id: string }>(`/channels/${traineePost.threadId}/messages`, {
      method: "POST",
      body: JSON.stringify(message),
    });
    await db.insert(botChannelEvents).values({
      eventType: "publish_trainee_report_thread",
      officerId: trainee.id,
      channelId: traineePost.threadId,
      channelName: `#${forum.name}`,
      deliveryMode: "discord_bot_live",
      details: `reportId=${vacationReportId ?? ""}; reference=${referenceCode}; messageId=${posted.id}`,
    });
  } else if (!markerEvent && vacationReportId !== undefined && vacationReportId !== null) {
    await db.insert(botChannelEvents).values({
      eventType: "publish_trainee_report_thread",
      officerId: trainee.id,
      channelId: traineePost.threadId,
      channelName: `#${forum.name}`,
      deliveryMode: "discord_bot_live",
      details: `reportId=${vacationReportId}; reference=${referenceCode}; messageId=${existingMessageId}; recovered=true`,
    });
  }

  await db.insert(webhookDispatches).values({
    tutorId: evaluatorId ?? trainee.id,
    traineeId: trainee.id,
    vacationReportId: vacationReportId ?? null,
    targetType: "tutor_transmission",
    channelName: `#${forum.name}`,
    targetWebhookUrl: null,
    deliveryMode: "discord_bot_live",
    httpStatus: 200,
    embedPayload: { ...embed, channelLabel: `#${forum.name}` },
  });

  // Supprime l'ancien post autonome de cette fiche une fois son contenu copié
  // dans le fil unique du stagiaire.
  const legacyName = `${formatGradeRioNomP(trainee)} — ${referenceCode}`.slice(0, 100);
  const forumThreads = await getForumThreads(forumId);
  for (const duplicate of forumThreads.filter((thread) =>
    thread.id !== traineePost.threadId && thread.name === legacyName
  )) {
    await discordBotRequest(`/channels/${duplicate.id}`, {
      method: "DELETE",
      auditReason: `Fiche ${referenceCode} déplacée dans le post unique du stagiaire`,
    });
    invalidateForumThreadCache(forumId);
    duplicateCount += 1;
  }

  return { threadId: traineePost.threadId, threadName: `Suivi stagiaire — ${formatGradeRioNomP(trainee)}`, forumId, forumName: forum.name, tag: selectedTag.name, duplicateCount };
}

async function ensureTraineeForumPostInternal(trainee: Officer): Promise<{
  created: boolean;
  threadId: string;
  duplicateCount: number;
}> {
  const eventType = "create_trainee_forum_post";
  const existingPosts = await db
    .select({ channelId: botChannelEvents.channelId })
    .from(botChannelEvents)
    .where(and(
      eq(botChannelEvents.eventType, eventType),
      eq(botChannelEvents.officerId, trainee.id),
      eq(botChannelEvents.deliveryMode, "discord_bot_live")
    ))
    .orderBy(asc(botChannelEvents.id));

  const forumId = getTraineeReportForumId();
  const forum = await discordBotRequest<{
    id: string;
    name: string;
    type: number;
    permission_overwrites?: DiscordPermissionOverwrite[];
    available_tags?: Array<{ id: string; name: string }>;
  }>(`/channels/${forumId}`);
  if (forum.type !== 15) {
    throw new Error(`Le salon Discord ${forumId} n'est pas un forum.`);
  }
  await ensureForumThreadModeration(forum);

  const tagName =
    trainee.stageStatus === "apte_titularisation" ||
    trainee.stageStatus === "titularise"
      ? "TITULARISER"
      : "EN COURS DE FORM.";
  const tag = forum.available_tags?.find((item) => item.name === tagName);
  if (!tag) {
    throw new Error(`Le tag ${tagName} n'est pas configuré sur le forum.`);
  }

  const traineeLabel = formatGradeRioNomP(trainee);
  const desiredName = `Suivi stagiaire — ${traineeLabel}`.slice(0, 100);
  const activeThreads = await getForumThreads(forumId);
  const knownIds = new Set(existingPosts.map((item) => item.channelId).filter((id): id is string => Boolean(id)));
  const matches = activeThreads.filter((thread) => thread.parent_id === forumId && thread.name === desiredName);
  const canonical = matches.find((thread) => knownIds.has(thread.id)) || matches[0];
  if (canonical) {
    let duplicateCount = 0;
    const duplicateIds = new Set([
      ...matches.filter((thread) => thread.id !== canonical.id).map((thread) => thread.id),
      ...[...knownIds].filter((id) => id !== canonical.id && !matches.some((thread) => thread.id === id)),
    ]);
    for (const duplicateId of duplicateIds) {
      try {
        await discordBotRequest(`/channels/${duplicateId}`, {
          method: "DELETE",
          auditReason: `Post de suivi doublon pour ${traineeLabel}`,
        });
        duplicateCount += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Erreur Discord.";
        if (!message.includes("404") && !message.includes("10003")) throw error;
      }
    }
    if (!existingPosts.some((item) => item.channelId === canonical.id)) {
      await db.insert(botChannelEvents).values({
        eventType,
        officerId: trainee.id,
        channelId: canonical.id,
        channelName: `#${forum.name}`,
        deliveryMode: "discord_bot_live",
        details: "Post de suivi existant réutilisé après détection de doublons.",
      });
      invalidateForumThreadCache(forumId);
    }
    return { created: false, threadId: canonical.id, duplicateCount };
  }
  const existingId = existingPosts.map((item) => item.channelId).find((id): id is string => Boolean(id));
  if (existingId) {
    let existingIsValid = false;
    try {
      await discordBotRequest(`/channels/${existingId}`);
      existingIsValid = true;
    } catch { /* create a replacement if the recorded post was deleted */ }
    if (existingIsValid) {
      let duplicateCount = 0;
      for (const duplicateId of [...knownIds].filter((id) => id !== existingId)) {
        try {
          await discordBotRequest(`/channels/${duplicateId}`, {
            method: "DELETE",
            auditReason: `Post de suivi doublon pour ${traineeLabel}`,
          });
          invalidateForumThreadCache(forumId);
          duplicateCount += 1;
        } catch (error) {
          const message = error instanceof Error ? error.message : "Erreur Discord.";
          if (!message.includes("404") && !message.includes("10003")) throw error;
        }
      }
      return { created: false, threadId: existingId, duplicateCount };
    }
  }
  const thread = await discordBotRequest<{ id: string; name: string }>(
    `/channels/${forumId}/threads`,
    {
      method: "POST",
      body: JSON.stringify({
        name: desiredName,
        applied_tags: [tag.id],
        message: {
          content: [
            "📋 **Suivi du Gardien Stagiaire**",
            `Stagiaire : ${traineeLabel}`,
            "Les fiches, bilans et résultats de titularisation seront ajoutés ici.",
          ].join("\n"),
          allowed_mentions: { parse: [] },
        },
      }),
    }
  );

  await db.insert(botChannelEvents).values({
    eventType,
    officerId: trainee.id,
    channelId: thread.id,
    channelName: `#${forum.name}`,
    deliveryMode: "discord_bot_live",
    details: `Post de suivi automatique créé avec le tag ${tagName}.`,
  });
  invalidateForumThreadCache(forumId);
  return { created: true, threadId: thread.id, duplicateCount: 0 };
}

type ForumPostLockState = typeof globalThis & {
  __pmTraineeForumPostLocks?: Map<number, Promise<{ created: boolean; threadId: string; duplicateCount: number }>>;
};

export function ensureTraineeForumPost(trainee: Officer): Promise<{
  created: boolean;
  threadId: string;
  duplicateCount: number;
}> {
  const state = globalThis as ForumPostLockState;
  const locks = state.__pmTraineeForumPostLocks ??= new Map();
  const existing = locks.get(trainee.id);
  if (existing) return existing;
  const task = ensureTraineeForumPostInternal(trainee).finally(() => locks.delete(trainee.id));
  locks.set(trainee.id, task);
  return task;
}

/** Supprime les anciens salons texte de suivi dans la catégorie dédiée, jamais le forum. */
export async function cleanupTraineeTextChannels(): Promise<{ deletedCount: number; failedCount: number }> {
  if (!isDiscordBotConfigured()) throw new Error("Le bot Discord n'est pas configuré.");
  const guildId = process.env.DISCORD_GUILD_ID!.trim();
  const forumId = getTraineeReportForumId();
  const categoryId = getDiscordCategories().trainee;
  const channels = await discordBotRequest<Array<{
    id: string; name: string; type: number; parent_id?: string | null; topic?: string | null;
  }>>(`/guilds/${guildId}/channels`);
  const targets = channels.filter((channel) =>
    channel.id !== forumId && channel.type === 0 && channel.parent_id === categoryId &&
    (channel.name.toLowerCase().startsWith("suivi-") || channel.topic?.includes("pm-panel:trainee:"))
  );
  let deletedCount = 0;
  let failedCount = 0;
  const deletedIds: string[] = [];
  for (const channel of targets) {
    try {
      await discordBotRequest(`/channels/${channel.id}`, {
        method: "DELETE",
        auditReason: "Migration du suivi des stagiaires vers le forum commun",
      });
      deletedCount += 1;
      deletedIds.push(channel.id);
      await db.insert(botChannelEvents).values({
        eventType: "delete_trainee_channel_forum_migration",
        officerId: null,
        channelId: channel.id,
        channelName: `#${channel.name}`,
        deliveryMode: "discord_bot_live",
        details: "Salon texte de suivi supprimé lors du passage au forum commun.",
      });
    } catch (error) {
      failedCount += 1;
      console.error(`Suppression du salon ${channel.id} en échec.`, error);
    }
  }
  if (deletedIds.length) {
    await db.update(officers).set({
      traineeChannelId: null,
      traineeChannelName: null,
      traineeWebhookUrl: null,
      traineeChannelStatus: "non_cree",
      traineeChannelDeleteAt: null,
    }).where(inArray(officers.traineeChannelId, deletedIds));
    await db.delete(scheduledTraineeChannelDeletions)
      .where(inArray(scheduledTraineeChannelDeletions.channelId, deletedIds));
  }
  return { deletedCount, failedCount };
}

export async function syncHistoricalReportsToForum(batchSize = 8): Promise<{
  total: number;
  createdCount: number;
  alreadyPublishedCount: number;
  duplicateCount: number;
  pendingCount: number;
  failedCount: number;
  failures: Array<{ reportId: number; error: string }>;
}> {
  const forumId = getTraineeReportForumId();
  const forum = await discordBotRequest<{
    id: string;
    name: string;
    type: number;
    permission_overwrites?: DiscordPermissionOverwrite[];
  }>(
    `/channels/${forumId}`
  );
  const [reports, reportPostEvents, allOfficers] = await Promise.all([
    db.select().from(vacationReports).orderBy(asc(vacationReports.createdAt), asc(vacationReports.id)),
    db
      .select({ details: botChannelEvents.details })
      .from(botChannelEvents)
      .where(and(
        eq(botChannelEvents.eventType, "publish_trainee_report_thread"),
        eq(botChannelEvents.deliveryMode, "discord_bot_live")
      )),
    db.select().from(officers),
  ]);
  if (forum.type !== 15) {
    throw new Error(`Le salon Discord ${forumId} n'est pas un forum.`);
  }
  await ensureForumThreadModeration(forum);

  const publishedIds = new Set(reportPostEvents.flatMap((event) => {
    const reportId = Number(event.details.match(/reportId=(\d+);/)?.[1]);
    return Number.isInteger(reportId) ? [reportId] : [];
  }));
  const officerById = new Map(allOfficers.map((officer) => [officer.id, officer]));
  const activeThreads = await getForumThreads(forumId);
  const pending = reports.filter((report) => {
    if (!publishedIds.has(report.id)) return true;
    const trainee = officerById.get(report.traineeId);
    if (!trainee) return false;
    const legacyName = `${formatGradeRioNomP(trainee)} — ${report.referenceCode}`.slice(0, 100);
    return activeThreads.some((thread) => thread.name === legacyName);
  });
  const alreadyPublishedCount = reports.length - pending.length;
  const batch = pending.slice(0, Math.max(1, Math.min(batchSize, 20)));
  const failures: Array<{ reportId: number; error: string }> = [];
  let createdCount = 0;
  let duplicateCount = 0;

  for (const report of batch) {
    const trainee = officerById.get(report.traineeId);
    if (!trainee) {
      failures.push({ reportId: report.id, error: "Le stagiaire de cette fiche est introuvable." });
      continue;
    }
    const evaluator = report.evaluatorId ? officerById.get(report.evaluatorId) : null;
    const evaluatorLabel =
      report.evaluatorLabel?.trim() ||
      (evaluator ? formatGradeRioNomP(evaluator) : "Effectif Police Municipale");
    const embed = buildVacationReportEmbed({
      referenceCode: report.referenceCode,
      evaluatorLabel,
      trainee,
      tutor: null,
      patrolCallsign: report.patrolCallsign,
      sector: report.sector,
      shiftDate: report.shiftDate,
      shiftHours: report.shiftHours,
      overallScore: report.overallScore,
      recommendation: report.recommendation,
      generalObservation: report.generalObservation,
      answers: report.answersJson,
      formData: report.formDataJson,
    });

    try {
      const result = await publishTraineeReportToForum({
        trainee,
        evaluatorId: report.evaluatorId,
        vacationReportId: report.id,
        referenceCode: report.referenceCode,
        recommendation: report.recommendation,
        embed,
      });
      createdCount += 1;
      duplicateCount += result.duplicateCount;
    } catch (error) {
      failures.push({
        reportId: report.id,
        error: error instanceof Error ? error.message : "Erreur Discord inconnue.",
      });
    }
  }

  return {
    total: reports.length,
    createdCount,
    alreadyPublishedCount,
    duplicateCount,
    pendingCount: pending.length - createdCount,
    failedCount: failures.length,
    failures,
  };
}

export async function sendTitularisationWrittenResultToDiscord(
  request: TitularisationRequest,
  traineeChannelId: string
): Promise<string> {
  if (!request.scores || request.totalScore === null) {
    throw new Error("Les résultats écrits ne sont pas enregistrés.");
  }

  const message = await discordBotRequest<{ id: string }>(
    `/channels/${traineeChannelId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        content: "Résultat écrit de titularisation",
        embeds: [{
          title: `Résultat écrit de titularisation — ${request.firstName} ${request.lastName}`,
          description: [
            `${request.grade} · RIO ${request.matricule}`,
            `Résultat : **${request.totalScore}/40**`,
          ].join("\n"),
          color: 0x1d63b8,
          fields: [
            ...TITULARISATION_QUESTIONS.map((question) => ({
              name: question.label,
              value: `${request.scores?.[question.key] ?? 0}/5`,
              inline: true,
            })),
            ...(request.tutorFeedback
              ? [{ name: "Commentaire du tuteur", value: request.tutorFeedback.slice(0, 1024) }]
              : []),
          ],
          timestamp: (request.reviewedAt || new Date()).toISOString(),
        }],
        allowed_mentions: { parse: [], users: [], roles: [] },
      }),
    }
  );
  return message.id;
}

export async function sendTitularisationOralResultToDiscord(
  request: TitularisationRequest,
  traineeChannelId: string
): Promise<string> {
  if (!request.oralEvaluation || request.oralScoreOutOf50 === null) {
    throw new Error("Les résultats oraux ne sont pas enregistrés.");
  }

  const message = await discordBotRequest<{ id: string }>(
    `/channels/${traineeChannelId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        content: "Résultat de l’évaluation orale de titularisation",
        embeds: [{
          title: `Résultat oral de titularisation — ${request.firstName} ${request.lastName}`,
          description: [
            `${request.grade} · RIO ${request.matricule}`,
            `Résultat : **${request.oralScoreOutOf50}/50**`,
          ].join("\n"),
          color: 0x1d63b8,
          timestamp: (request.oralEvaluatedAt || new Date()).toISOString(),
        }],
        allowed_mentions: { parse: [], users: [], roles: [] },
      }),
    }
  );
  return message.id;
}

async function logBotEvent(params: {
  eventType: string;
  officerId?: number | null;
  channelId?: string | null;
  channelName: string;
  deliveryMode: "discord_bot_live" | "simule_local" | "erreur_bot";
  details: string;
}) {
  await db.insert(botChannelEvents).values({
    eventType: params.eventType,
    officerId: params.officerId ?? null,
    channelId: params.channelId ?? null,
    channelName: params.channelName,
    deliveryMode: params.deliveryMode,
    details: params.details,
  });
}

export async function testDiscordBotConnection(): Promise<{
  ok: boolean;
  botValid?: boolean;
  botInGuild?: boolean;
  botTag?: string;
  botId?: string;
  guildName?: string;
  guildId?: string;
  rolesCheck?: Array<{ key: string; label: string; id: string | null; found: boolean; discordName?: string }>;
  categoriesCheck?: Array<{ key: string; label: string; id: string; found: boolean; discordName?: string }>;
  categoriesError?: string;
  error?: string;
}> {
  if (!isDiscordBotConfigured()) {
    return {
      ok: false,
      error:
        "DISCORD_BOT_TOKEN et DISCORD_GUILD_ID doivent être renseignés dans .env.",
    };
  }

  const guildId = process.env.DISCORD_GUILD_ID!.trim();

  let botUser: { id: string; username: string };
  try {
    botUser = await discordBotRequest<{ id: string; username: string }>(
      "/users/@me"
    );
  } catch (err) {
    return {
      ok: false,
      botValid: false,
      error:
        err instanceof Error
          ? `Token Bot invalide : ${err.message}`
          : "Token Bot invalide.",
    };
  }

  try {
    const guild = await discordBotRequest<{
      id: string;
      name: string;
      roles?: Array<{ id: string; name: string }>;
    }>(`/guilds/${guildId}`);

    const roleMap = new Map((guild.roles || []).map((r) => [r.id, r.name]));
    const wantedRoles = [
      {
        key: "police",
        label: "Police municipale",
        id: process.env.DISCORD_POLICE_ROLE_ID?.trim() || null,
      },
      {
        key: "responsable",
        label: "Responsable (Pôle RC)",
        id: getResponsableRoleId(),
      },
      {
        key: "tuteur",
        label: "Tuteur",
        id: process.env.DISCORD_TUTOR_ROLE_ID?.trim() || null,
      },
      {
        key: "stagiaire",
        label: "Stagiaire",
        id: process.env.DISCORD_STAGIAIRE_ROLE_ID?.trim() || null,
      },
    ];

    const rolesCheck = wantedRoles.map((r) => ({
      key: r.key,
      label: r.label,
      id: r.id,
      found: Boolean(r.id && roleMap.has(r.id)),
      discordName: r.id ? roleMap.get(r.id) : undefined,
    }));

    const categories = getDiscordCategories();
    const wantedCategories = [
      { key: "tutor", label: "Transmissions des tuteurs", id: categories.tutor },
      { key: "trainee", label: "Suivi des stagiaires", id: categories.trainee },
    ];
    let categoryChannels: Array<{ id: string; name: string; type: number }> = [];
    let categoriesError: string | undefined;
    try {
      categoryChannels = await discordBotRequest(`/guilds/${guildId}/channels`);
    } catch {
      categoriesError = "Impossible de lire les catégories : vérifiez les permissions du bot.";
    }
    const categoriesCheck = wantedCategories.map((item) => {
      const found = categoryChannels.find((channel) => channel.id === item.id && channel.type === 4);
      return { ...item, found: Boolean(found), discordName: found?.name };
    });

    return {
      ok: true,
      botValid: true,
      botInGuild: true,
      botId: botUser.id,
      botTag: botUser.username,
      guildId: guild.id,
      guildName: guild.name,
      rolesCheck,
      categoriesCheck,
      categoriesError,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Serveur inaccessible";
    return {
      ok: false,
      botValid: true,
      botInGuild: false,
      botId: botUser.id,
      botTag: botUser.username,
      guildId,
      error:
        msg.includes("10004") || msg.includes("404") || msg.includes("403")
          ? `Le Bot @${botUser.username} est valide et connecté, mais il n'est pas encore invité sur votre serveur Discord (${guildId}). Cliquez sur « Inviter le Bot sur mon serveur Discord » puis relancez le test !`
          : msg,
    };
  }
}

export async function fetchGuildMemberViaBot(discordUserId: string): Promise<{
  roles: string[];
  nick?: string | null;
  avatar?: string | null;
  user?: { id: string; username: string; global_name?: string | null };
} | null> {
  if (!isDiscordBotConfigured()) return null;
  const guildId = process.env.DISCORD_GUILD_ID!.trim();
  try {
    return await discordBotRequest(
      `/guilds/${guildId}/members/${encodeURIComponent(discordUserId)}`
    );
  } catch {
    return null;
  }
}

/**
 * Met à jour les permissions du salon de suivi quand un stagiaire change de tuteur.
 */
export async function syncTraineeChannelTutorPermission(
  trainee: Officer,
  newTutor: Officer | null
): Promise<{ ok: boolean; message: string }> {
  void trainee;
  void newTutor;
  return { ok: true, message: "Le suivi du stagiaire est publié dans le forum commun." };
}

export async function scheduleTraineeTitularization(
  trainee: Officer,
  performedBy: Officer
): Promise<{
  officer: Officer;
  deleteScheduledFor: Date | null;
  message: string;
}> {
  const now = new Date();
  const prevChannelId = trainee.traineeChannelId;
  const prevChannelName = trainee.traineeChannelName || "ancien salon de suivi";
  const deleteScheduledFor = null;
  const detailMsg = "Titularisation enregistrée. Le suivi du stagiaire reste dans le forum commun.";
  const [updated] = await db.update(officers).set({
    stageStatus: "titularise",
    titularizedAt: trainee.titularizedAt || now,
    traineeChannelStatus: "non_cree",
    traineeChannelDeleteAt: null,
    traineeChannelId: null,
    traineeChannelName: null,
    traineeWebhookUrl: null,
  }).where(eq(officers.id, trainee.id)).returning();
  if (prevChannelId) {
    await db.delete(scheduledTraineeChannelDeletions)
      .where(eq(scheduledTraineeChannelDeletions.channelId, prevChannelId));
  }

  await logBotEvent({
    eventType: "delete_trainee_channel_titularisation",
    officerId: trainee.id,
    channelId: prevChannelId,
    channelName: prevChannelName,
    deliveryMode: isDiscordBotConfigured() ? "discord_bot_live" : "simule_local",
    details: `${detailMsg} Décision prise par ${formatGradeRioNomP(performedBy)}.`,
  });

  return {
    officer: updated || trainee,
    deleteScheduledFor,
    message: detailMsg,
  };
}

export async function processDueTraineeChannelDeletions(): Promise<void> {
  const dueDeletions = await db
    .select()
    .from(scheduledTraineeChannelDeletions)
    .where(lte(scheduledTraineeChannelDeletions.scheduledFor, new Date()));

  for (const deletion of dueDeletions) {
    const channelId = deletion.channelId;
    const channelName = deletion.channelName;

    try {
      const [officer] = await db
        .select({
          stageStatus: officers.stageStatus,
          traineeChannelStatus: officers.traineeChannelStatus,
          traineeChannelId: officers.traineeChannelId,
        })
        .from(officers)
        .where(eq(officers.id, deletion.officerId))
        .limit(1);
      if (
        officer &&
        (officer.stageStatus !== "titularise" ||
          officer.traineeChannelStatus !== "suppression_en_attente" ||
          officer.traineeChannelId !== channelId)
      ) {
        await db
          .delete(scheduledTraineeChannelDeletions)
          .where(eq(scheduledTraineeChannelDeletions.id, deletion.id));
        continue;
      }

      if (!isDiscordBotConfigured()) {
        throw new Error("DISCORD_BOT_TOKEN ou DISCORD_GUILD_ID non configuré.");
      }

      try {
        const channel = await discordBotRequest<{
          id: string;
          type: number;
          parent_id?: string | null;
          guild_id?: string;
        }>(`/channels/${channelId}`);
        if (
          channel.type !== 0 ||
          channel.parent_id !== getDiscordCategories().trainee ||
          (channel.guild_id &&
            channel.guild_id !== process.env.DISCORD_GUILD_ID?.trim())
        ) {
          throw new Error(
            "Le salon ne se trouve pas dans la catégorie de suivi configurée ; suppression automatique refusée."
          );
        }
        await discordBotRequest(`/channels/${channelId}`, {
          method: "DELETE",
          auditReason: `Titularisation du Gardien #${deletion.officerId}`,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Erreur Discord.";
        if (!message.includes("404") && !message.includes("10003")) {
          throw error;
        }
      }

      await db
        .update(officers)
        .set({
          traineeChannelStatus: "supprime_titularisation",
          traineeChannelId: null,
          traineeChannelDeleteAt: null,
          traineeWebhookUrl: null,
        })
        .where(and(
          eq(officers.id, deletion.officerId),
          eq(officers.traineeChannelId, channelId),
          eq(officers.traineeChannelStatus, "suppression_en_attente"),
          lte(officers.traineeChannelDeleteAt, new Date())
        ))
        .returning();

      await db
        .delete(scheduledTraineeChannelDeletions)
        .where(eq(scheduledTraineeChannelDeletions.id, deletion.id));
      await logBotEvent({
        eventType: "delete_trainee_channel_titularisation",
        officerId: deletion.officerId,
        channelId,
        channelName,
        deliveryMode: "discord_bot_live",
        details: `Salon supprimé après le délai de 24 h suivant la titularisation.`,
      });
    } catch (error) {
      console.error(
        `Suppression du salon de suivi ${channelName} en échec; la tâche sera retentée.`,
        error
      );
    }
  }
}

type ChannelDeletionWorker = typeof globalThis & {
  __pmChannelDeletionTimer?: ReturnType<typeof setInterval>;
  __pmChannelDeletionRunning?: boolean;
};

export function startTraineeChannelDeletionWorker(): void {
  const worker = globalThis as ChannelDeletionWorker;
  if (worker.__pmChannelDeletionTimer) return;

  const run = async () => {
    if (worker.__pmChannelDeletionRunning) return;
    worker.__pmChannelDeletionRunning = true;
    try {
      await processDueTraineeChannelDeletions();
    } catch (error) {
      console.error("Erreur du traitement des suppressions différées de salons.", error);
    } finally {
      worker.__pmChannelDeletionRunning = false;
    }
  };

  worker.__pmChannelDeletionTimer = setInterval(() => {
    void run();
  }, 60_000);
  worker.__pmChannelDeletionTimer.unref?.();
  void run();
}

/**
 * Envoie un compte-rendu de progression dans le post forum du Gardien Stagiaire.
 */
export async function dispatchToTraineeProgressChannel(params: {
  trainee: Officer;
  tutor: Officer;
  vacationReportId?: number | null;
  embed: DiscordEmbedPayload;
}) {
  const { trainee, tutor, vacationReportId, embed } = params;
  const forum = await discordBotRequest<{ name: string }>(`/channels/${getTraineeReportForumId()}`);
  const forumPost = await ensureTraineeForumPost(trainee);
  const channelName = `#${forum.name}`;
  const webhookUrl = null;

  let deliveryMode:
    | "discord_live"
    | "discord_bot_live"
    | "espace_personnel_simule"
    | "erreur_webhook" = "espace_personnel_simule";
  let httpStatus: number | null = 200;

  try {
    await discordBotRequest(`/channels/${forumPost.threadId}/messages`, {
      method: "POST",
      body: JSON.stringify({ embeds: [formatDiscordEmbed(embed)], allowed_mentions: { parse: [] } }),
    });
    httpStatus = 200;
    deliveryMode = "discord_bot_live";
  } catch {
    httpStatus = 502;
    deliveryMode = "erreur_webhook";
  }

  const [saved] = await db
    .insert(webhookDispatches)
    .values({
      tutorId: tutor.id,
      traineeId: trainee.id,
      vacationReportId: vacationReportId ?? null,
      targetType: "trainee_progression",
      channelName,
      targetWebhookUrl: webhookUrl,
      deliveryMode,
      httpStatus,
      embedPayload: {
        ...embed,
        channelLabel: channelName,
      },
    })
    .returning();

  await logBotEvent({
    eventType: "send_progression_review",
    officerId: trainee.id,
    channelId: forumPost.threadId,
    channelName,
    deliveryMode:
      deliveryMode === "discord_bot_live"
        ? "discord_bot_live"
        : deliveryMode === "erreur_webhook"
        ? "erreur_bot"
        : "simule_local",
    details: `Mini compte-rendu transmis par ${formatGradeRioNomP(tutor)} à ${formatGradeRioNomP(trainee)} (${embed.title}).`,
  });

  return saved;
}

export function buildProgressReviewEmbed(params: {
  trainee: Officer;
  tutor: Officer;
  title: string;
  scoreOutOf50: number;
  progressionStatus: string;
  strengths: string;
  improvements: string;
  summary: string;
  reportRef?: string | null;
}): DiscordEmbedPayload {
  const {
    trainee,
    tutor,
    title,
    scoreOutOf50,
    progressionStatus,
    strengths,
    improvements,
    summary,
    reportRef,
  } = params;

  const statusMeta: Record<string, { label: string; color: string }> = {
    progression_forte: { label: "🚀 Très bonne progression", color: "#15803D" },
    en_bonne_voie: { label: "🟢 En bonne voie", color: "#1D63B8" },
    a_consolider: { label: "🟠 À consolider", color: "#D97706" },
    vigilance: { label: "🔴 Point de vigilance", color: "#B91C1C" },
  };
  const meta = statusMeta[progressionStatus] || statusMeta.en_bonne_voie;
  const channelLabel =
    trainee.traineeChannelName ||
    `#suivi-${slugifyChannel(trainee.nomP || trainee.lastName)}`;

  return {
    username: "Suivi Tutorat — Police Municipale",
    channelLabel,
    title: `📈 Point Progression Tuteur — ${title}`,
    description: `Votre tuteur **${formatGradeRioNomP(tutor)}** vous a transmis un mini compte-rendu de suivi sur votre progression.`,
    colorHex: meta.color,
    fields: [
      {
        name: "👮 Gardien Stagiaire",
        value: `\`${formatGradeRioNomP(trainee)}\``,
        inline: true,
      },
      {
        name: "📊 Note retenue",
        value: `**${scoreOutOf50}/50**`,
        inline: true,
      },
      {
        name: "🧭 Progression",
        value: meta.label,
        inline: true,
      },
      ...(reportRef
        ? [
            {
              name: "📄 Rapport de vacation lié",
              value: `\`${reportRef}\``,
              inline: false,
            },
          ]
        : []),
      {
        name: "✅ Points forts & acquis",
        value: strengths.slice(0, 500),
        inline: false,
      },
      {
        name: "🎯 Axes à travailler",
        value: improvements.slice(0, 500),
        inline: false,
      },
      {
        name: "💬 Message de votre Tuteur",
        value: summary.slice(0, 600),
        inline: false,
      },
    ],
    footerText: `Police Municipale RP • Transmis par ${formatGradeRioNomP(tutor)}`,
    timestampIso: new Date().toISOString(),
  };
}
