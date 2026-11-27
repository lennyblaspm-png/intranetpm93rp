import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { officers, titularisationRequests } from "@/db/schema";
import { getAuthenticatedOfficer } from "@/lib/auth";
import {
  sendTitularisationOralResultToDiscord,
  sendTitularisationRequestToDiscord,
  sendTitularisationWrittenResultToDiscord,
} from "@/lib/discordBot";
import {
  TITULARISATION_ORAL_QUESTIONS,
  TITULARISATION_QUESTIONS,
  type TitularisationAnswers,
  type TitularisationOralEvaluation,
  type TitularisationScores,
} from "@/lib/titularisation";

export const dynamic = "force-dynamic";

function isTrainee(officer: {
  roleType: string;
  hasDiscordTraineeRole: boolean;
  stageStatus: string;
}): boolean {
  return (
    officer.roleType === "stagiaire" ||
    officer.hasDiscordTraineeRole ||
    officer.stageStatus === "titularise"
  );
}

async function sendAndStoreTitularisationResult(
  request: typeof titularisationRequests.$inferSelect,
  resultType: "written" | "oral"
) {
  const [trainee] = await db
    .select({ traineeChannelId: officers.traineeChannelId })
    .from(officers)
    .where(eq(officers.id, request.traineeId))
    .limit(1);
  if (!trainee?.traineeChannelId || !/^\d{16,22}$/.test(trainee.traineeChannelId)) {
    throw new Error("Le salon Discord de suivi du stagiaire n’est pas configuré.");
  }

  const messageId = resultType === "written"
    ? await sendTitularisationWrittenResultToDiscord(request, trainee.traineeChannelId)
    : await sendTitularisationOralResultToDiscord(request, trainee.traineeChannelId);

  const [saved] = resultType === "written"
    ? await db
        .update(titularisationRequests)
        .set({ writtenResultDiscordMessageId: messageId })
        .where(and(
          eq(titularisationRequests.id, request.id),
          isNull(titularisationRequests.writtenResultDiscordMessageId)
        ))
        .returning()
    : await db
        .update(titularisationRequests)
        .set({ oralResultDiscordMessageId: messageId })
        .where(and(
          eq(titularisationRequests.id, request.id),
          isNull(titularisationRequests.oralResultDiscordMessageId)
        ))
        .returning();

  if (!saved) {
    throw new Error("Le message Discord est parti, mais son suivi n’a pas pu être enregistré.");
  }
  return saved;
}

export async function GET() {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (isTrainee(currentUser)) {
    const requests = await db
      .select()
      .from(titularisationRequests)
      .where(eq(titularisationRequests.traineeId, currentUser.id))
      .orderBy(desc(titularisationRequests.createdAt), desc(titularisationRequests.id));
    return NextResponse.json({ requests });
  }

  if (currentUser.hasDiscordTutorRole) {
    const requests = await db
      .select()
      .from(titularisationRequests)
      .where(eq(titularisationRequests.tutorId, currentUser.id))
      .orderBy(desc(titularisationRequests.createdAt), desc(titularisationRequests.id));
    return NextResponse.json({ requests });
  }

  return NextResponse.json({ error: "Accès réservé aux stagiaires et tuteurs." }, { status: 403 });
}

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!isTrainee(currentUser)) {
    return NextResponse.json({ error: "Action réservée aux stagiaires." }, { status: 403 });
  }
  if (currentUser.stageStatus === "titularise") {
    return NextResponse.json({ error: "Votre fiche indique que vous êtes déjà titularisé." }, { status: 409 });
  }

  try {
    const body = await request.json();
    const providedAnswers = body.answers as Record<string, unknown> | undefined;
    if (!providedAnswers) {
      return NextResponse.json({ error: "Les réponses aux questions sont requises." }, { status: 400 });
    }

    const answers = {} as TitularisationAnswers;
    for (const question of TITULARISATION_QUESTIONS) {
      const answer = providedAnswers[question.key];
      if (typeof answer !== "string" || !answer.trim()) {
        return NextResponse.json({ error: `Réponse requise : ${question.label}` }, { status: 400 });
      }
      if (answer.trim().length > 1000) {
        return NextResponse.json({ error: "Chaque réponse est limitée à 1 000 caractères." }, { status: 400 });
      }
      answers[question.key] = answer.trim();
    }

    const [existingRequest] = await db
      .select({ id: titularisationRequests.id })
      .from(titularisationRequests)
      .where(and(
        eq(titularisationRequests.traineeId, currentUser.id),
        eq(titularisationRequests.status, "en_attente")
      ))
      .limit(1);
    if (existingRequest) {
      return NextResponse.json({ error: "Votre demande est déjà en attente de correction par votre tuteur." }, { status: 409 });
    }

    const [tutor] = currentUser.assignedTutorId
      ? await db
          .select()
          .from(officers)
          .where(eq(officers.id, currentUser.assignedTutorId))
          .limit(1)
      : [];
    if (!tutor || !tutor.active || !tutor.hasDiscordTutorRole) {
      return NextResponse.json({ error: "Aucun tuteur actif ne vous est actuellement attribué." }, { status: 409 });
    }
    if (!tutor.discordId || !/^\d{16,22}$/.test(tutor.discordId)) {
      return NextResponse.json({ error: "Votre tuteur n’a pas encore lié son compte Discord." }, { status: 409 });
    }
    if (!currentUser.traineeChannelId || !/^\d{16,22}$/.test(currentUser.traineeChannelId)) {
      return NextResponse.json({ error: "Votre salon Discord de suivi n’est pas encore configuré." }, { status: 409 });
    }

    const [created] = await db
      .insert(titularisationRequests)
      .values({
        traineeId: currentUser.id,
        tutorId: tutor.id,
        firstName: currentUser.firstName,
        lastName: currentUser.lastName,
        grade: currentUser.grade,
        matricule: currentUser.matricule,
        answers,
      })
      .returning();

    let messageId: string;
    try {
      messageId = await sendTitularisationRequestToDiscord(
        created,
        currentUser.traineeChannelId,
        tutor.discordId
      );
    } catch (error) {
      await db
        .update(titularisationRequests)
        .set({ status: "echec_envoi" })
        .where(eq(titularisationRequests.id, created.id));
      const message = error instanceof Error ? error.message : "Erreur inconnue de Discord.";
      return NextResponse.json(
        { error: `La demande a été enregistrée, mais son envoi Discord a échoué : ${message}` },
        { status: 502 }
      );
    }

    const [saved] = await db
      .update(titularisationRequests)
      .set({ discordMessageId: messageId })
      .where(eq(titularisationRequests.id, created.id))
      .returning();
    return NextResponse.json({ ok: true, request: saved }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Impossible d’enregistrer la demande de titularisation." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!currentUser.hasDiscordTutorRole) {
    return NextResponse.json({ error: "Action réservée aux tuteurs." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const requestId = Number(body.requestId);
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
      return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
    }

    const [titularisationRequest] = await db
      .select()
      .from(titularisationRequests)
      .where(and(
        eq(titularisationRequests.id, requestId),
        eq(titularisationRequests.tutorId, currentUser.id)
      ))
      .limit(1);
    if (!titularisationRequest) {
      return NextResponse.json({ error: "Demande introuvable pour ce tuteur." }, { status: 404 });
    }

    if (body.action === "resend_discord_result") {
      const resultType = body.resultType;
      if (resultType !== "written" && resultType !== "oral") {
        return NextResponse.json({ error: "Type de résultat invalide." }, { status: 400 });
      }
      if (resultType === "written") {
        if (titularisationRequest.status !== "corrigee" || !titularisationRequest.scores || titularisationRequest.totalScore === null) {
          return NextResponse.json({ error: "La correction écrite n’est pas encore enregistrée." }, { status: 409 });
        }
        if (titularisationRequest.writtenResultDiscordMessageId) {
          return NextResponse.json({ error: "Le résultat écrit a déjà été envoyé sur Discord." }, { status: 409 });
        }
      } else {
        if (!titularisationRequest.oralEvaluation || titularisationRequest.oralScoreOutOf50 === null) {
          return NextResponse.json({ error: "L’évaluation orale n’est pas encore enregistrée." }, { status: 409 });
        }
        if (titularisationRequest.oralResultDiscordMessageId) {
          return NextResponse.json({ error: "Le résultat oral a déjà été envoyé sur Discord." }, { status: 409 });
        }
      }

      try {
        const saved = await sendAndStoreTitularisationResult(titularisationRequest, resultType);
        return NextResponse.json({ ok: true, request: saved });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Erreur inconnue de Discord.";
        return NextResponse.json(
          { error: `Le résultat est enregistré sur le site, mais son envoi Discord a échoué : ${message}` },
          { status: 502 }
        );
      }
    }

    if (body.action === "oral_evaluation") {
      if (!["en_attente", "corrigee"].includes(titularisationRequest.status)) {
        return NextResponse.json({ error: "La demande doit avoir été envoyée au tuteur avant l’évaluation orale." }, { status: 409 });
      }
      if (titularisationRequest.oralEvaluatedAt) {
        return NextResponse.json({ error: "La note orale de cette demande a déjà été enregistrée." }, { status: 409 });
      }

      const score = body.score;
      if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 50) {
        return NextResponse.json({ error: "Saisissez une note entière comprise entre 0 et 50." }, { status: 400 });
      }

      const questions = Object.fromEntries(
        TITULARISATION_ORAL_QUESTIONS.map((question) => [question.key, { asked: true, notes: "" }])
      ) as TitularisationOralEvaluation["questions"];
      const oralEvaluation: TitularisationOralEvaluation = { questions };
      const evaluatedAt = new Date();
      const [evaluated] = await db
        .update(titularisationRequests)
        .set({
          oralEvaluation,
          oralScoreOutOf50: score,
          oralFeedback: null,
          oralEvaluatedAt: evaluatedAt,
        })
        .where(and(
          eq(titularisationRequests.id, titularisationRequest.id),
          eq(titularisationRequests.tutorId, currentUser.id),
          isNull(titularisationRequests.oralEvaluatedAt)
        ))
        .returning();
      if (!evaluated) {
        return NextResponse.json({ error: "La note orale vient d’être enregistrée dans une autre session." }, { status: 409 });
      }
      let saved = evaluated;
      let discordError: string | null = null;
      try {
        saved = await sendAndStoreTitularisationResult(evaluated, "oral");
      } catch (error) {
        discordError = error instanceof Error ? error.message : "Erreur inconnue de Discord.";
      }
      return NextResponse.json({ ok: true, request: saved, discordError });
    }
    if (titularisationRequest.status !== "en_attente") {
      return NextResponse.json({ error: "Cette demande a déjà été corrigée ou n’est plus en attente." }, { status: 409 });
    }

    const providedScores = body.scores as Record<string, unknown> | undefined;
    if (!providedScores) {
      return NextResponse.json({ error: "Une note de 0 à 5 est requise pour chaque réponse." }, { status: 400 });
    }

    const scores = {} as TitularisationScores;
    for (const question of TITULARISATION_QUESTIONS) {
      const score = providedScores[question.key];
      if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 5) {
        return NextResponse.json({ error: `Attribuez entre 0 et 5 points : ${question.label}` }, { status: 400 });
      }
      scores[question.key] = score;
    }

    const feedback = typeof body.feedback === "string" ? body.feedback.trim() : "";
    if (feedback.length > 2000) {
      return NextResponse.json({ error: "Le commentaire est limité à 2 000 caractères." }, { status: 400 });
    }
    const totalScore = Object.values(scores).reduce((total, score) => total + score, 0);

    const [reviewed] = await db
      .update(titularisationRequests)
      .set({
        scores,
        totalScore,
        tutorFeedback: feedback || null,
        status: "corrigee",
        reviewedAt: new Date(),
      })
      .where(and(
        eq(titularisationRequests.id, titularisationRequest.id),
        eq(titularisationRequests.tutorId, currentUser.id),
        eq(titularisationRequests.status, "en_attente")
      ))
      .returning();
    if (!reviewed) {
      return NextResponse.json({ error: "La demande vient d’être corrigée dans une autre session." }, { status: 409 });
    }
    let saved = reviewed;
    let discordError: string | null = null;
    try {
      saved = await sendAndStoreTitularisationResult(reviewed, "written");
    } catch (error) {
      discordError = error instanceof Error ? error.message : "Erreur inconnue de Discord.";
    }
    return NextResponse.json({ ok: true, request: saved, discordError });
  } catch {
    return NextResponse.json({ error: "Impossible d’enregistrer la correction." }, { status: 500 });
  }
}
