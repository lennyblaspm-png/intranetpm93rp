import { NextResponse } from "next/server";
import { db } from "@/db";
import { botChannelEvents, officers } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import {
  ensureTraineeForumPost,
  getDiscordConfigStatus,
  provisionTraineeProgressChannel,
  provisionTutorTransmissionChannel,
  syncHistoricalReportsToForum,
  testDiscordBotConnection,
} from "@/lib/discordBot";
import { toSafeOfficer } from "@/lib/dto";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!currentUser.isRecruitmentHead) {
    return NextResponse.json(
      { error: "Accès réservé au Responsable du Pôle Recrutement (rôle Responsable)." },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const runTest = url.searchParams.get("test") === "1";

  const [status, events, testResult] = await Promise.all([
    Promise.resolve(getDiscordConfigStatus()),
    db
      .select()
      .from(botChannelEvents)
      .orderBy(desc(botChannelEvents.createdAt), desc(botChannelEvents.id))
      .limit(50),
    runTest ? testDiscordBotConnection() : Promise.resolve(null),
  ]);

  return NextResponse.json({
    status,
    events,
    testResult,
  });
}

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const action = String(body.action || "");

    if (action === "test_connection") {
      if (!currentUser.isRecruitmentHead) {
        return NextResponse.json({ error: "Réservé au Responsable." }, { status: 403 });
      }
      const test = await testDiscordBotConnection();
      return NextResponse.json({ ok: test.ok, test });
    }

    if (action === "sync_trainee_forum_posts") {
      if (!currentUser.isRecruitmentHead) {
        return NextResponse.json({ error: "Réservé au Responsable." }, { status: 403 });
      }
      const activeOfficers = await db
        .select()
        .from(officers)
        .where(eq(officers.active, true));
      const trainees = activeOfficers.filter(
        (officer) =>
          officer.roleType === "stagiaire" || officer.hasDiscordTraineeRole
      );
      let createdCount = 0;
      let existingCount = 0;
      const failures: Array<{ traineeId: number; error: string }> = [];
      for (const trainee of trainees) {
        try {
          const result = await ensureTraineeForumPost(trainee);
          if (result.created) createdCount += 1;
          else existingCount += 1;
        } catch (error) {
          failures.push({
            traineeId: trainee.id,
            error: error instanceof Error ? error.message : "Erreur Discord inconnue.",
          });
        }
      }
      return NextResponse.json({
        ok: failures.length === 0,
        total: trainees.length,
        createdCount,
        existingCount,
        failedCount: failures.length,
        failures,
      });
    }

    if (action === "sync_historical_forum_reports") {
      if (!currentUser.isRecruitmentHead) {
        return NextResponse.json({ error: "Réservé au Responsable." }, { status: 403 });
      }
      const result = await syncHistoricalReportsToForum(4);
      return NextResponse.json({ ok: result.failedCount === 0, ...result });
    }

    if (action === "provision_tutor_channel") {
      const targetId = Number(body.officerId || currentUser.id);
      if (!currentUser.isRecruitmentHead && targetId !== currentUser.id) {
        return NextResponse.json(
          { error: "Vous ne pouvez créer que votre propre salon transmission." },
          { status: 403 }
        );
      }
      const [tutor] = await db
        .select()
        .from(officers)
        .where(eq(officers.id, targetId))
        .limit(1);

      if (!tutor || !tutor.hasDiscordTutorRole) {
        return NextResponse.json(
          { error: "Tuteur introuvable." },
          { status: 404 }
        );
      }

      const res = await provisionTutorTransmissionChannel(tutor);
      return NextResponse.json({
        ok: res.mode !== "erreur_bot",
        officer: toSafeOfficer(res.officer),
        mode: res.mode,
        channelName: res.channelName,
        message: res.message,
      });
    }

    if (action === "provision_trainee_channel") {
      if (!currentUser.isRecruitmentHead && !currentUser.hasDiscordTutorRole) {
        return NextResponse.json(
          { error: "Habilitation Tuteur ou Responsable requise." },
          { status: 403 }
        );
      }
      const traineeId = Number(body.traineeId);
      const [trainee] = await db
        .select()
        .from(officers)
        .where(eq(officers.id, traineeId))
        .limit(1);

      if (!trainee || trainee.roleType !== "stagiaire") {
        return NextResponse.json(
          { error: "Gardien Stagiaire introuvable." },
          { status: 404 }
        );
      }
      if (!currentUser.isRecruitmentHead && trainee.assignedTutorId !== currentUser.id) {
        return NextResponse.json({ error: "Ce stagiaire n'est pas rattaché à votre tutorat." }, { status: 403 });
      }
      if (trainee.stageStatus === "titularise") {
        return NextResponse.json(
          {
            error:
              "Ce stagiaire est déjà titularisé : son salon de suivi a été clôturé.",
          },
          { status: 400 }
        );
      }

      let tutor = null;
      if (trainee.assignedTutorId) {
        const [t] = await db
          .select()
          .from(officers)
          .where(eq(officers.id, trainee.assignedTutorId))
          .limit(1);
        tutor = t || null;
      }

      const res = await provisionTraineeProgressChannel(trainee, tutor);
      return NextResponse.json({
        ok: res.mode === "discord_bot_live",
        officer: toSafeOfficer({ ...res.officer, personalWebhookUrl: null, traineeWebhookUrl: null }),
        mode: res.mode,
        channelName: res.channelName,
        message: res.message,
      }, { status: res.mode === "discord_bot_live" ? 200 : res.mode === "simule_local" ? 409 : 502 });
    }

    return NextResponse.json({ error: "Action Bot inconnue." }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de l'exécution de l'action Bot Discord." },
      { status: 500 }
    );
  }
}
