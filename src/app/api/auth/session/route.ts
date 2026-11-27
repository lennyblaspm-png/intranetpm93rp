import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { officers } from "@/db/schema";
import { sql } from "drizzle-orm";
import {
  getAuthenticatedOfficer,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import { toSafeOfficer } from "@/lib/dto";
import { buildPanelBootstrap } from "@/lib/panelBootstrap";
import { getDiscordConfigStatus } from "@/lib/discordBot";

export const dynamic = "force-dynamic";

function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return request.url.startsWith("https://");
}

export async function GET() {
  await ensureSeeded();
  const officer = await getAuthenticatedOfficer();
  const discordStatus = getDiscordConfigStatus();

  if (!officer) {
    return NextResponse.json({
      authenticated: false,
      officer: null,
      bootstrap: null,
      discordStatus,
    });
  }
  const bootstrap = await buildPanelBootstrap(officer);
  return NextResponse.json({
    authenticated: true,
    officer: toSafeOfficer({ ...officer, traineeWebhookUrl: null }),
    bootstrap,
    discordStatus,
  });
}

export async function POST(request: Request) {
  await ensureSeeded();
  if (getDiscordConfigStatus().oauthReady) {
    return NextResponse.json({ error: "La connexion locale est désactivée : connectez-vous avec Discord pour vérifier vos rôles." }, { status: 403 });
  }
  try {
    const body = await request.json();
    const login = String(body.login || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!login || !password) {
      return NextResponse.json(
        { error: "Identifiant et mot de passe requis." },
        { status: 400 }
      );
    }

    const [target] = await db
      .select()
      .from(officers)
      .where(sql`lower(${officers.login}) = ${login}`)
      .limit(1);

    if (
      !target ||
      !target.active ||
      !verifyPassword(password, target.passwordHash)
    ) {
      return NextResponse.json(
        { error: "Identifiant ou mot de passe incorrect." },
        { status: 401 }
      );
    }

    const hasAnyAccess =
      target.isRecruitmentHead ||
      target.hasDiscordTutorRole ||
      target.hasDiscordPoliceRole ||
      target.hasDiscordTraineeRole ||
      target.roleType === "stagiaire";

    if (!hasAnyAccess) {
      return NextResponse.json(
        {
          error:
            "Ce compte ne possède aucun rôle habilité (Police municipale, Tuteur, Responsable ou Stagiaire).",
        },
        { status: 403 }
      );
    }

    const sessionToken = signSessionToken(target.id);
    const https = isHttpsRequest(request);
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: https ? "none" : "lax",
      secure: https,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    const bootstrap = await buildPanelBootstrap(target);

    return NextResponse.json({
      ok: true,
      officer: toSafeOfficer({ ...target, traineeWebhookUrl: null }),
      sessionToken,
      bootstrap,
    });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la connexion." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const https = isHttpsRequest(request);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: https ? "none" : "lax",
    secure: https,
    path: "/",
    maxAge: 0,
  });
  return NextResponse.json({ ok: true });
}
