import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { officers } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  deleteOfficerForLostPoliceRole,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import {
  fetchGuildMemberViaBot,
  ensureTraineeForumPost,
  getResponsableRoleId,
  provisionTraineeProgressChannel,
  provisionTutorTransmissionChannel,
} from "@/lib/discordBot";
import { parseDiscordOfficerNickname } from "@/lib/formatOfficer";
import { getPublicOrigin, isHttpsRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = getPublicOrigin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const expectedState = cookieStore.get("pm_oauth_state")?.value;
  cookieStore.delete("pm_oauth_state");

  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/?authError=${reason}`, origin));

  if (!state || !expectedState || state !== expectedState || !code) {
    return fail("invalid_state");
  }

  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  const policeRoleId = process.env.DISCORD_POLICE_ROLE_ID?.trim();
  const tutorRoleId = process.env.DISCORD_TUTOR_ROLE_ID?.trim();
  const responsableRoleId = getResponsableRoleId();
  const stagiaireRoleId =
    process.env.DISCORD_STAGIAIRE_ROLE_ID?.trim() || "1489721159766507572";

  if (!clientId || !clientSecret || !guildId) {
    return fail("oauth_incomplete");
  }

  try {
    const redirectUri =
      process.env.DISCORD_REDIRECT_URI?.trim() ||
      `${origin}/api/auth/discord/callback`;

    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) return fail("token_exchange_failed");
    const tokenData = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
    });
    if (!userRes.ok) return fail("discord_server_error");
    const user = (await userRes.json()) as {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
    };

    // Lecture des rôles en priorité via le Bot Discord associé au serveur
    let member = await fetchGuildMemberViaBot(user.id);
    if (!member) {
      const memberRes = await fetch(
        `https://discord.com/api/users/@me/guilds/${guildId}/member`,
        {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          cache: "no-store",
        }
      );
      if (!memberRes.ok) {
        if (memberRes.status === 404 && policeRoleId) {
          const [existing] = await db
            .select({ id: officers.id })
            .from(officers)
            .where(eq(officers.discordId, user.id))
            .limit(1);
          if (existing) await deleteOfficerForLostPoliceRole(existing.id);
        }
        return fail("not_in_guild");
      }
      member = (await memberRes.json()) as {
        roles: string[];
        nick?: string | null;
        avatar?: string | null;
      };
    }

    const discordNickname =
      member.nick?.trim() || user.global_name?.trim() || user.username;
    const discordIdentity = parseDiscordOfficerNickname(discordNickname);
    const discordAvatarHash = member.avatar || user.avatar || null;
    const discordAvatarUrl = discordAvatarHash
      ? member.avatar
        ? `https://cdn.discordapp.com/guilds/${guildId}/users/${user.id}/avatars/${discordAvatarHash}.${discordAvatarHash.startsWith("a_") ? "gif" : "png"}`
        : `https://cdn.discordapp.com/avatars/${user.id}/${discordAvatarHash}.${discordAvatarHash.startsWith("a_") ? "gif" : "png"}`
      : null;

    const roles = member.roles || [];
    const hasPolice = Boolean(policeRoleId && roles.includes(policeRoleId));
    const hasTutor = Boolean(tutorRoleId && roles.includes(tutorRoleId));
    const isResponsable = Boolean(
      responsableRoleId && roles.includes(responsableRoleId)
    );
    const hasStagiaire = Boolean(
      stagiaireRoleId && roles.includes(stagiaireRoleId)
    );

    await ensureSeeded();

    let [officer] = await db
      .select()
      .from(officers)
      .where(eq(officers.discordId, user.id))
      .limit(1);

    if (
      policeRoleId &&
      !hasPolice &&
      !hasTutor &&
      !isResponsable &&
      !hasStagiaire
    ) {
      if (officer) await deleteOfficerForLostPoliceRole(officer.id);
      return fail("missing_police_role");
    }
    if (!hasPolice && !hasTutor && !isResponsable && !hasStagiaire) {
      return fail("missing_discord_role");
    }

    // Le rôle Stagiaire crée automatiquement le dossier à la première connexion.
    // Le pseudo doit fournir une identité complète au format grade | RIO | NOM.P.
    if (!officer && !discordIdentity) return fail("discord_nickname_format");

    const roleType = isResponsable
      ? "responsable_recrutement"
      : hasTutor
      ? "tuteur"
      : hasStagiaire && !hasPolice
      ? "stagiaire"
      : "effectif";

    if (!officer) {
      [officer] = await db
        .insert(officers)
        .values({
          matricule: discordIdentity!.matricule,
          firstName: discordIdentity!.firstName,
          lastName: discordIdentity!.lastName,
          nomP: discordIdentity!.nomP,
          grade: discordIdentity!.grade,
          roleType,
          hasDiscordTutorRole: hasTutor,
          hasDiscordPoliceRole: hasPolice,
          hasDiscordTraineeRole: hasStagiaire || roleType === "stagiaire",
          isRecruitmentHead: isResponsable,
          discordId: user.id,
          discordUsername: user.username,
          discordNickname,
          discordAvatarUrl,
          login: null,
          personalChannelName:
            hasTutor || isResponsable
              ? `#transmission-${user.username.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
              : null,
          stageStatus:
            roleType === "stagiaire" ? "non_assigne" : "apte_titularisation",
        })
        .returning();
    } else {
      const nextRoleType = isResponsable
        ? "responsable_recrutement"
        : hasTutor
        ? "tuteur"
        : hasStagiaire && officer.stageStatus !== "titularise"
        ? "stagiaire"
        : officer.roleType === "stagiaire" &&
          officer.stageStatus !== "titularise"
        ? "stagiaire"
        : "effectif";

      [officer] = await db
        .update(officers)
        .set({
          discordId: user.id,
          discordUsername: user.username,
          discordNickname,
          discordAvatarUrl,
          ...(discordIdentity
            ? {
                grade: discordIdentity.grade,
                matricule: discordIdentity.matricule,
                firstName: discordIdentity.firstName,
                lastName: discordIdentity.lastName,
                nomP: discordIdentity.nomP,
              }
            : {}),
          roleType: nextRoleType,
          hasDiscordPoliceRole: hasPolice,
          hasDiscordTutorRole: hasTutor,
          hasDiscordTraineeRole: hasStagiaire,
          isRecruitmentHead: isResponsable,
        })
        .where(eq(officers.id, officer.id))
        .returning();
    }

    if (!officer.active) return fail("account_disabled");

    if (officer.hasDiscordTutorRole) {
      await provisionTutorTransmissionChannel(officer).catch(() => {});
    }
    if (officer.roleType === "stagiaire" && officer.stageStatus !== "titularise") {
      const [assignedTutor] = officer.assignedTutorId
        ? await db.select().from(officers).where(eq(officers.id, officer.assignedTutorId)).limit(1)
        : [];
      await provisionTraineeProgressChannel(officer, assignedTutor || null).catch(() => {});
    }
    if (officer.roleType === "stagiaire" || officer.hasDiscordTraineeRole) {
      await ensureTraineeForumPost(officer).catch(() => null);
    }

    const https = isHttpsRequest(request);
    cookieStore.set(SESSION_COOKIE_NAME, signSessionToken(officer.id, "discord"), {
      httpOnly: true,
      sameSite: https ? "none" : "lax",
      secure: https,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return NextResponse.redirect(new URL("/", origin));
  } catch {
    return fail("discord_server_error");
  }
}
