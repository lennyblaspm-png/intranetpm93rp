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

/** Publie chaque fiche dans le forum commun des stagiaires, avec son tag de statut. */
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
    available_tags?: Array<{ id: string; name: string; moderated?: boolean; emoji_id?: string | null; emoji_name?: string | null }>;
  }>(`/channels/${forumId}`);

  if (forum.type !== 15) {
    throw new Error(`Le salon Discord ${forumId} n'est pas un forum.`);
  }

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
  const thread = await discordBotRequest<{ id: string; name: string }>(`/channels/${forumId}/threads`, {
    method: "POST",
    body: JSON.stringify({
      name: `${formatGradeRioNomP(trainee)} — ${referenceCode}`.slice(0, 100),
      applied_tags: [selectedTag.id],
      message,
    }),
  });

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

  return { threadId: thread.id, threadName: thread.name, forumId, forumName: forum.name, tag: selectedTag.name };
}

export async function ensureTraineeForumPost(trainee: Officer): Promise<{
  created: boolean;
  threadId: string;
}> {
  const eventType = "create_trainee_forum_post";
  const [existing] = await db
    .select({ channelId: botChannelEvents.channelId })
    .from(botChannelEvents)
    .where(and(
      eq(botChannelEvents.eventType, eventType),
      eq(botChannelEvents.officerId, trainee.id),
      eq(botChannelEvents.deliveryMode, "discord_bot_live")
    ))
    .orderBy(desc(botChannelEvents.id))
    .limit(1);
  if (existing?.channelId) {
    return { created: false, threadId: existing.channelId };
  }

  const forumId = getTraineeReportForumId();
  const forum = await discordBotRequest<{
    id: string;
    name: string;
    type: number;
    available_tags?: Array<{ id: string; name: string }>;
  }>(`/channels/${forumId}`);
  if (forum.type !== 15) {
    throw new Error(`Le salon Discord ${forumId} n'est pas un forum.`);
  }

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
  const thread = await discordBotRequest<{ id: string; name: string }>(
    `/channels/${forumId}/threads`,
    {
      method: "POST",
      body: JSON.stringify({
        name: `Suivi stagiaire — ${traineeLabel}`.slice(0, 100),
        applied_tags: [tag.id],
        message: {
          content: [
            "📋 **Suivi du Gardien Stagiaire**",
            `Stagiaire : ${traineeLabel}`,
            "Les fiches de vacation seront publiées dans des posts dédiés du forum.",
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
  return { created: true, threadId: thread.id };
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
  pendingCount: number;
  failedCount: number;
  failures: Array<{ reportId: number; error: string }>;
}> {
  const forumId = getTraineeReportForumId();
  const forum = await discordBotRequest<{ id: string; name: string; type: number }>(
    `/channels/${forumId}`
  );
  const [reports, dispatches, allOfficers] = await Promise.all([
    db.select().from(vacationReports).orderBy(asc(vacationReports.createdAt), asc(vacationReports.id)),
    db
      .select({ vacationReportId: webhookDispatches.vacationReportId })
      .from(webhookDispatches)
      .where(and(
        eq(webhookDispatches.targetType, "tutor_transmission"),
        eq(webhookDispatches.deliveryMode, "discord_bot_live"),
        eq(webhookDispatches.channelName, `#${forum.name}`)
      )),
    db.select().from(officers),
  ]);
  if (forum.type !== 15) {
    throw new Error(`Le salon Discord ${forumId} n'est pas un forum.`);
  }

  const publishedIds = new Set(
    dispatches.flatMap((dispatch) =>
      dispatch.vacationReportId === null ? [] : [dispatch.vacationReportId]
    )
  );
  const officerById = new Map(allOfficers.map((officer) => [officer.id, officer]));
  const pending = reports.filter((report) => !publishedIds.has(report.id));
  const alreadyPublishedCount = reports.length - pending.length;
  const batch = pending.slice(0, Math.max(1, Math.min(batchSize, 20)));
  const failures: Array<{ reportId: number; error: string }> = [];
  let createdCount = 0;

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
      await publishTraineeReportToForum({
        trainee,
        evaluatorId: report.evaluatorId,
        vacationReportId: report.id,
        referenceCode: report.referenceCode,
        recommendation: report.recommendation,
        embed,
      });
      createdCount += 1;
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
