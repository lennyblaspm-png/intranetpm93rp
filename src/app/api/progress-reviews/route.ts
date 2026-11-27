import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  officers,
  tutorProgressReviews,
  vacationReports,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import {
  buildProgressReviewEmbed,
  dispatchToTraineeProgressChannel,
  isDiscordBotConfigured,
  provisionTraineeProgressChannel,
} from "@/lib/discordBot";
import { FICHE_MAX_SCORE } from "@/lib/ficheSuiviConstants";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!currentUser.hasDiscordTutorRole && !currentUser.isRecruitmentHead) {
    return NextResponse.json(
      {
        error:
          "Accès refusé : seuls les Tuteurs ou le Responsable Pôle RC peuvent transmettre un mini compte-rendu de progression.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const traineeId = Number(body.traineeId);
    const vacationReportId = body.vacationReportId
      ? Number(body.vacationReportId)
      : null;
    const title = String(body.title || "").trim();
    const scoreOutOf50 = Math.max(
      0,
      Math.min(FICHE_MAX_SCORE, Math.round(Number(body.scoreOutOf50 ?? 35)))
    );
    const progressionStatus = String(
      body.progressionStatus || "en_bonne_voie"
    ).trim();
    const strengths = String(body.strengths || "").trim();
    const improvements = String(body.improvements || "").trim();
    const summary = String(body.summary || "").trim();

    if (!traineeId || !title || !summary) {
      return NextResponse.json(
        {
          error:
            "Veuillez renseigner le titre et le message de progression pour votre tutoré.",
        },
        { status: 400 }
      );
    }

    let [trainee] = await db
      .select()
      .from(officers)
      .where(eq(officers.id, traineeId))
      .limit(1);

    if (!trainee || !trainee.active || trainee.roleType !== "stagiaire") {
      return NextResponse.json(
        { error: "Gardien Stagiaire introuvable." },
        { status: 404 }
      );
    }

    if (
      !currentUser.isRecruitmentHead &&
      trainee.assignedTutorId !== currentUser.id
    ) {
      return NextResponse.json(
        {
          error:
            "Ce Gardien Stagiaire n'est pas rattaché à votre tutorat.",
        },
        { status: 403 }
      );
    }

    // Le salon privé doit appartenir au stagiaire et à son tuteur réellement associé.
    if (trainee.stageStatus !== "titularise" && !trainee.traineeChannelId && isDiscordBotConfigured()) {
      const [assignedTutor] = trainee.assignedTutorId
        ? await db.select().from(officers).where(eq(officers.id, trainee.assignedTutorId)).limit(1)
        : [];
      const prov = await provisionTraineeProgressChannel(trainee, assignedTutor || null);
      trainee = prov.officer;
    }

    let reportRef: string | null = null;
    if (vacationReportId) {
      const [rep] = await db
        .select({ referenceCode: vacationReports.referenceCode, traineeId: vacationReports.traineeId })
        .from(vacationReports)
        .where(eq(vacationReports.id, vacationReportId))
        .limit(1);
      if (!rep || rep.traineeId !== trainee.id) return NextResponse.json({ error: "Le rapport sélectionné ne concerne pas ce stagiaire." }, { status: 400 });
      reportRef = rep.referenceCode;
    }

    const embed = buildProgressReviewEmbed({
      trainee,
      tutor: currentUser,
      title,
      scoreOutOf50,
      progressionStatus,
      strengths: strengths || "Bonne implication constatée sur le terrain.",
      improvements: improvements || "Poursuivre le travail sur les procédures.",
      summary,
      reportRef,
    });

    const dispatch = await dispatchToTraineeProgressChannel({
      trainee,
      tutor: currentUser,
      vacationReportId,
      embed,
    });

    const sentLive =
      dispatch.deliveryMode === "discord_live" ||
      dispatch.deliveryMode === "discord_bot_live";

    const [created] = await db
      .insert(tutorProgressReviews)
      .values({
        tutorId: currentUser.id,
        traineeId: trainee.id,
        vacationReportId,
        title,
        scoreOutOf50,
        progressionStatus,
        strengths: strengths || "Bonne implication constatée sur le terrain.",
        improvements: improvements || "Poursuivre le travail sur les procédures.",
        summary,
        sentToDiscord: sentLive,
      })
      .returning();

    return NextResponse.json({
      ok: true,
      review: created,
      deliveryMode: dispatch.deliveryMode,
      channelName: dispatch.channelName,
    });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de l'envoi du mini compte-rendu au tutoré." },
      { status: 500 }
    );
  }
}
