import { db } from "@/db";
import { botChannelEvents, officers, type Officer } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getDiscordCategories } from "./discordConfig";
import { formatGradeRioNomP } from "./formatOfficer";
import { isValidDiscordWebhookUrl } from "./webhook";

const VIEW_CHANNEL = 1 << 10;
const SEND_MESSAGES = 1 << 11;
const EMBED_LINKS = 1 << 14;
const READ_MESSAGE_HISTORY = 1 << 16;
const MEMBER_ALLOW = String(VIEW_CHANNEL | SEND_MESSAGES | EMBED_LINKS | READ_MESSAGE_HISTORY);

type ChannelKind = "tutor" | "trainee";
type DeliveryMode = "discord_bot_live" | "simule_local" | "erreur_bot";

type ProvisionResult = {
  officer: Officer;
  channelName: string;
  channelId: string | null;
  webhookUrl: string | null;
  mode: DeliveryMode;
  message: string;
};

type DiscordChannel = {
  id: string;
  name: string;
  type: number;
  parent_id?: string | null;
  topic?: string | null;
};

type DiscordWebhook = { id: string; token?: string; name: string | null };
type PermissionOverwrite = { id: string; type: 0 | 1; allow?: string; deny?: string };

function slugify(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 72) || "agent";
}

function getChannelName(officer: Officer, kind: ChannelKind): string {
  const suppliedName = kind === "tutor" ? officer.personalChannelName?.replace(/^#+/, "") : null;
  const base = suppliedName || `${kind === "tutor" ? "transmission" : "suivi"}-${officer.nomP || officer.lastName}`;
  // Le suffixe stable évite les collisions entre homonymes, même après synchronisation.
  const slug = slugify(base);
  const suffix = `-${officer.id}`;
  return (slug.endsWith(suffix) ? slug : `${slug}${suffix}`).slice(0, 100);
}

async function discordRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new Error("Le jeton du bot Discord n'est pas configuré.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bot ${token}`);
  headers.set("User-Agent", "DiscordBot (https://intranet-pm.vercel.app, 1.0)");
  if (init.body) headers.set("Content-Type", "application/json");
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    ...init, headers, cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const payload = await res.json() as { message?: string; code?: number };
      if (payload.message) detail = `${payload.message}${payload.code ? ` (${payload.code})` : ""}`;
    } catch { /* keep the status only */ }
    throw new Error(`Discord : ${detail}`);
  }
  if (res.status === 204) return undefined as T;
  return await res.json() as T;
}

async function recordEvent(kind: ChannelKind, officer: Officer, channelName: string, channelId: string | null, mode: DeliveryMode, details: string) {
  await db.insert(botChannelEvents).values({
    eventType: kind === "tutor" ? "create_tutor_channel" : "create_trainee_channel",
    officerId: officer.id,
    channelId,
    channelName,
    deliveryMode: mode,
    details,
  });
}

function webhookId(url: string | null | undefined): string | null {
  if (!url || !isValidDiscordWebhookUrl(url)) return null;
  try { return new URL(url).pathname.split("/")[3] || null; } catch { return null; }
}

async function provision(officer: Officer, kind: ChannelKind, tutor?: Officer | null): Promise<ProvisionResult> {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const categoryId = kind === "tutor" ? getDiscordCategories().tutor : getDiscordCategories().trainee;
  const name = getChannelName(officer, kind);
  const label = `#${name}`;
  const existingId = kind === "tutor" ? officer.personalChannelId : officer.traineeChannelId;
  const previousWebhook = kind === "tutor" ? officer.personalWebhookUrl : officer.traineeWebhookUrl;
  const marker = `pm-panel:${kind}:${officer.id}`;
  let latest = officer;
  let managedChannelId = existingId;

  if (!token || !guildId) {
    const message = "Salon Discord non créé : configurez le jeton du bot et le serveur, puis synchronisez le salon.";
    await recordEvent(kind, officer, label, existingId, "simule_local", message);
    return { officer, channelName: label, channelId: existingId, webhookUrl: previousWebhook, mode: "simule_local", message };
  }

  if (!officer.discordId || !/^\d{16,22}$/.test(officer.discordId)) {
    const message = `Salon Discord non créé : renseignez l'ID utilisateur Discord de ${formatGradeRioNomP(officer)} pour lui donner un accès privé.`;
    await recordEvent(kind, officer, label, existingId, "erreur_bot", message);
    return { officer, channelName: label, channelId: existingId, webhookUrl: previousWebhook, mode: "erreur_bot", message };
  }

  try {
    const [channels, bot] = await Promise.all([
      discordRequest<DiscordChannel[]>(`/guilds/${guildId}/channels`),
      discordRequest<{ id: string }>("/users/@me"),
    ]);
    if (!channels.some((channel) => channel.id === categoryId && channel.type === 4)) {
      throw new Error(`Catégorie ${categoryId} introuvable sur ce serveur ou inaccessible au bot.`);
    }

    const responsableRole = process.env.DISCORD_RESPONSABLE_ROLE_ID?.trim() || process.env.DISCORD_RECRUITMENT_HEAD_ROLE_ID?.trim();
    const overwrites: PermissionOverwrite[] = [
      { id: guildId, type: 0, deny: String(VIEW_CHANNEL) },
    ];
    const members = new Set([bot.id, officer.discordId, kind === "trainee" ? tutor?.discordId : null].filter((id): id is string => Boolean(id)));
    for (const id of members) overwrites.push({ id, type: 1, allow: MEMBER_ALLOW, deny: "0" });
    if (responsableRole) overwrites.push({ id: responsableRole, type: 0, allow: MEMBER_ALLOW, deny: "0" });

    // Ne jamais associer un salon privé simplement parce qu'il porte le même nom.
    let channel = channels.find((item) => item.type === 0 && item.id === existingId) ||
      channels.find((item) => item.type === 0 && item.parent_id === categoryId && item.topic?.includes(marker)) || null;
    const created = !channel;
    const topic = `${marker} | ${kind === "tutor" ? "Transmission des dossiers" : "Suivi de progression"} : ${formatGradeRioNomP(officer)}`.slice(0, 1024);

    if (!channel) {
      channel = await discordRequest<DiscordChannel>(`/guilds/${guildId}/channels`, {
        method: "POST",
        body: JSON.stringify({ name, type: 0, parent_id: categoryId, topic, permission_overwrites: overwrites }),
      });
    } else {
      // Synchronise aussi la catégorie et les accès, notamment après une réaffectation.
      channel = await discordRequest<DiscordChannel>(`/channels/${channel.id}`, {
        method: "PATCH",
        body: JSON.stringify({ parent_id: categoryId, topic, permission_overwrites: overwrites }),
      });
    }
    managedChannelId = channel.id;
    const actualName = `#${channel.name}`;

    // Sauvegarder l'ID avant la création du webhook pour rendre une reprise idempotente.
    const channelChanged = existingId !== channel.id;
    const [saved] = await db.update(officers).set(kind === "tutor" ? {
      personalChannelId: channel.id,
      personalChannelName: actualName,
      ...(channelChanged ? { personalWebhookUrl: null } : {}),
    } : {
      traineeChannelId: channel.id,
      traineeChannelName: actualName,
      traineeChannelStatus: "actif",
      traineeChannelDeleteAt: null,
      ...(channelChanged ? { traineeWebhookUrl: null } : {}),
    }).where(eq(officers.id, officer.id)).returning();
    latest = saved || officer;

    const hookName = kind === "tutor" ? "Transmission Tutorat PM" : "Suivi Progression PM";
    const hooks = await discordRequest<DiscordWebhook[]>(`/channels/${channel.id}/webhooks`);
    const oldId = channelChanged ? null : webhookId(previousWebhook);
    let hook = hooks.find((item) => item.id === oldId) || hooks.find((item) => item.name === hookName && item.token) || null;
    if (!hook) hook = await discordRequest<DiscordWebhook>(`/channels/${channel.id}/webhooks`, {
      method: "POST", body: JSON.stringify({ name: hookName }),
    });
    const url = hook.token ? `https://discord.com/api/webhooks/${hook.id}/${hook.token}` :
      hook.id === oldId ? previousWebhook : null;
    if (!url) throw new Error("Le salon a été créé mais Discord n'a pas fourni le jeton du webhook ; synchronisez à nouveau le salon.");
    const [updated] = await db.update(officers).set(kind === "tutor" ? { personalWebhookUrl: url } : { traineeWebhookUrl: url })
      .where(eq(officers.id, officer.id)).returning();
    latest = updated || latest;

    const warning = kind === "trainee" && tutor && !tutor.discordId
      ? " L'accès du tuteur reste en attente de son ID Discord : synchronisez après l'avoir renseigné."
      : "";
    const message = `Salon ${actualName} ${created ? "créé" : "synchronisé"} dans la catégorie ${categoryId}.${warning}`;
    await recordEvent(kind, officer, actualName, channel.id, "discord_bot_live", message);
    return { officer: latest, channelName: actualName, channelId: channel.id, webhookUrl: url, mode: "discord_bot_live", message };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Impossible de synchroniser le salon Discord.";
    await recordEvent(kind, officer, label, managedChannelId, "erreur_bot", message);
    return { officer: latest, channelName: label, channelId: managedChannelId, webhookUrl: kind === "tutor" ? latest.personalWebhookUrl : latest.traineeWebhookUrl, mode: "erreur_bot", message };
  }
}

const globalLocks = globalThis as typeof globalThis & { __pmChannelLocks?: Map<string, Promise<ProvisionResult>> };
function runOnce(key: string, work: () => Promise<ProvisionResult>): Promise<ProvisionResult> {
  const locks = globalLocks.__pmChannelLocks ??= new Map();
  const pending = locks.get(key);
  if (pending) return pending;
  const task = work().finally(() => locks.delete(key));
  locks.set(key, task);
  return task;
}

export function provisionTutorTransmissionChannel(tutor: Officer) {
  return runOnce(`tutor:${tutor.id}`, () => provision(tutor, "tutor"));
}

export function provisionTraineeProgressChannel(trainee: Officer, tutor?: Officer | null) {
  return runOnce(`trainee:${trainee.id}`, () => provision(trainee, "trainee", tutor));
}
