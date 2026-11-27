import crypto from "crypto";
import { hashPassword, verifyPassword } from "./password";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { officers, type Officer } from "@/db/schema";
import { and, eq, ne } from "drizzle-orm";
import { ensureSeeded } from "./seed";
import { fetchGuildMemberViaBot, getResponsableRoleId, isDiscordOAuthConfigured } from "./discordBot";

export const SESSION_COOKIE_NAME = "pm_tutor_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

const globalForAuth = globalThis as typeof globalThis & {
  __pmTutorSessionSecret?: string;
};

function getSecret(): string {
  if (process.env.AUTH_SECRET) {
    return process.env.AUTH_SECRET;
  }
  if (!globalForAuth.__pmTutorSessionSecret) {
    // Sans AUTH_SECRET, les sessions expirent au redémarrage plutôt que d'utiliser une clé prévisible.
    globalForAuth.__pmTutorSessionSecret = crypto.randomBytes(48).toString("hex");
  }
  return globalForAuth.__pmTutorSessionSecret;
}

export { hashPassword, verifyPassword };

export async function deleteOfficerForLostPoliceRole(officerId: number): Promise<void> {
  await db
    .update(officers)
    .set({ stageStatus: "non_assigne" })
    .where(and(
      eq(officers.assignedTutorId, officerId),
      ne(officers.stageStatus, "titularise")
    ));
  await db
    .update(officers)
    .set({ assignedTutorId: null })
    .where(eq(officers.assignedTutorId, officerId));
  await db.delete(officers).where(eq(officers.id, officerId));
}

/* ------------------------------------------------------------------ */
/* Jeton de session signé (HMAC-SHA256)                                */
/* ------------------------------------------------------------------ */

export interface SessionPayload {
  officerId: number;
  iat: number;
  source?: "local" | "discord";
}

export function signSessionToken(officerId: number, source: "local" | "discord" = "local"): string {
  const payload: SessionPayload = { officerId, iat: Date.now(), source };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    ) as SessionPayload;
    if (
      !parsed.officerId ||
      !parsed.iat ||
      Date.now() - parsed.iat > SESSION_TTL_MS ||
      parsed.iat > Date.now() + 60_000
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getAuthenticatedOfficer(): Promise<Officer | null> {
  await ensureSeeded();

  const headerStore = await headers();
  const cookieStore = await cookies();

  const candidates: string[] = [];
  const customHeader = headerStore.get("x-pm-session")?.trim();
  if (customHeader) candidates.push(customHeader);

  const authHeader = headerStore.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) candidates.push(bearer);
  }

  const cookieVal = cookieStore.get(SESSION_COOKIE_NAME)?.value?.trim();
  if (cookieVal) candidates.push(cookieVal);

  let payload: SessionPayload | null = null;
  for (const token of candidates) {
    payload = verifySessionToken(token);
    if (payload) break;
  }

  if (!payload) return null;

  let [officer] = await db
    .select()
    .from(officers)
    .where(eq(officers.id, payload.officerId))
    .limit(1);
  if (!officer || !officer.active) return null;

  // Le compte local sert uniquement à préparer l'intégration ; une fois Discord prêt,
  // les rôles effectifs doivent provenir d'une session Discord et non de cases en base.
  if (isDiscordOAuthConfigured() && payload.source !== "discord") return null;
  if (payload.source === "discord") {
    if (!officer.discordId) return null;
    const member = await fetchGuildMemberViaBot(officer.discordId);
    if (!member) return null; // Échec fermé si le bot ou le serveur est inaccessible.
    const roles = member.roles || [];
    const policeRoleId = process.env.DISCORD_POLICE_ROLE_ID?.trim();
    const hasPolice = Boolean(policeRoleId && roles.includes(policeRoleId));
    const hasTutor = Boolean(process.env.DISCORD_TUTOR_ROLE_ID && roles.includes(process.env.DISCORD_TUTOR_ROLE_ID.trim()));
    const hasTrainee = Boolean(process.env.DISCORD_STAGIAIRE_ROLE_ID && roles.includes(process.env.DISCORD_STAGIAIRE_ROLE_ID.trim()));
    const responsableId = getResponsableRoleId();
    const isHead = Boolean(responsableId && roles.includes(responsableId));
    if (policeRoleId && !hasPolice) {
      await deleteOfficerForLostPoliceRole(officer.id);
      return null;
    }
    if (!hasPolice && !hasTutor && !hasTrainee && !isHead) return null;
    if (officer.hasDiscordPoliceRole !== hasPolice || officer.hasDiscordTutorRole !== hasTutor || officer.hasDiscordTraineeRole !== hasTrainee || officer.isRecruitmentHead !== isHead) {
      [officer] = await db.update(officers).set({ hasDiscordPoliceRole: hasPolice, hasDiscordTutorRole: hasTutor, hasDiscordTraineeRole: hasTrainee, isRecruitmentHead: isHead }).where(eq(officers.id, officer.id)).returning();
    }
  }
  return officer;
}
