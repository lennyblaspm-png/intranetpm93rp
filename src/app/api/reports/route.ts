import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  dossierTransmissions,
  officers,
  vacationReports,
  type FicheSuiviData,
  type QuestionAnswerItem,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import {
  buildVacationReportEmbed,
  dispatchToTutorWebhook,
} from "@/lib/webhook";
import { computeNomP, formatGradeRioNomP } from "@/lib/formatOfficer";
import { isDiscordBotConfigured, provisionTutorTransmissionChannel } from "@/lib/discordBot";
import {
  BEHAVIOR_MAX_TOTAL,
  FICHE_MAX_SCORE,
  getBehaviorMaxByKey,
  getBehaviorPoints,
  getCompetencyMaxByKey,
  getCompetencyPoints,
  isCompetencyExcludedFromScore,
  type BehaviorLevel,
  type CompetencyLevel,
} from "@/lib/ficheSuiviConstants";

export const dynamic = "force-dynamic";

const MAX_SIGNATURE_LENGTH = 350_000;

export async function POST(request: Request) {
  await ensureSeeded();
  const currentUser = await getAuthenticatedOfficer();

  if (!currentUser) {
    return NextResponse.json(
      {
        error:
          "Connexion obligatoire : veuillez vous connecter avec le rôle « Police municipale » pour transmettre un rapport.",
      },
      { status: 401 }
    );
  }

  if (
    currentUser.roleType === "stagiaire" ||
    currentUser.hasDiscordTraineeRole
  ) {
    return NextResponse.json(
      { error: "Les stagiaires ne peuvent pas rédiger de rapports de vacation." },
      { status: 403 }
    );
  }

  if (!currentUser.hasDiscordPoliceRole && !currentUser.hasDiscordTutorRole) {
    return NextResponse.json(
      {
        error:
          "Accès refusé : le rôle Discord « Police municipale » ou « Tuteur » est requis pour évaluer une vacation.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const traineeId = Number(body.traineeId);
    const patrolCallsign = String(body.patrolCallsign || body.vacation || "").trim();
    const sector = String(body.sector || "Voie Publique").trim() || "Voie Publique";
    const shiftDate = String(body.shiftDate || "").trim();
    const shiftHours = String(body.shiftHours || "").trim();

    const rawFormData = body.formData as FicheSuiviData | undefined;
    let formData: FicheSuiviData | null = null;

    if (rawFormData && typeof rawFormData === "object") {
      const sig =
        typeof rawFormData.signatureDataUrl === "string" &&
        rawFormData.signatureDataUrl.startsWith("data:image/png;base64,") &&
        rawFormData.signatureDataUrl.length <= MAX_SIGNATURE_LENGTH
          ? rawFormData.signatureDataUrl
          : null;

      if (!sig) {
        return NextResponse.json(
          { error: "La signature de l'agent rédacteur est obligatoire pour valider la fiche." },
          { status: 400 }
        );
      }

      const rawComps = Array.isArray(rawFormData.competencies)
        ? rawFormData.competencies
        : [];
      const rawBehaviors = Array.isArray(rawFormData.behaviors)
        ? rawFormData.behaviors
        : [];

      let compEarned = 0;
      let compEvalMax = 0;
      const scoredComps = rawComps.map((c) => {
        const maxPts = getCompetencyMaxByKey(c.key);
        const lvl = (c.level || "non_aborde") as CompetencyLevel;
        const earned = getCompetencyPoints(lvl, maxPts);
        if (!isCompetencyExcludedFromScore(lvl)) {
          compEvalMax += maxPts;
          compEarned += earned;
        }
        return {
          key: c.key,
          domain: c.domain,
          level: lvl,
          maxPoints: maxPts,
          earnedPoints: earned,
        };
      });

      let behavEarned = 0;
      let behavMax = 0;
      const scoredBehaviors = rawBehaviors.map((b) => {
        const maxPts = getBehaviorMaxByKey(b.key);
        const lvl = (b.level || "satisfaisant") as BehaviorLevel;
        const earned = getBehaviorPoints(lvl, maxPts);
        behavMax += maxPts;
        behavEarned += earned;
        return {
          key: b.key,
          criterion: b.criterion,
          level: lvl,
          maxPoints: maxPts,
          earnedPoints: earned,
        };
      });

      const totalEarned = Number((compEarned + behavEarned).toFixed(2));
      const totalEvalMax = compEvalMax + (behavMax || BEHAVIOR_MAX_TOTAL);

      formData = {
        competencies: scoredComps,
        acquiredSummary: String(rawFormData.acquiredSummary || "").trim(),
        toImproveSummary: String(rawFormData.toImproveSummary || "").trim(),
        situationsEncountered: String(rawFormData.situationsEncountered || "").trim(),
        behaviors: scoredBehaviors,
        generalAppreciation: String(rawFormData.generalAppreciation || "").trim(),
        nextObjectives: String(rawFormData.nextObjectives || "").trim(),
        signatureDataUrl: sig,
        competencyPoints: Number(compEarned.toFixed(2)),
        competencyEvaluatedMax: compEvalMax,
        behaviorPoints: Number(behavEarned.toFixed(2)),
        behaviorMax: behavMax || BEHAVIOR_MAX_TOTAL,
        totalEarnedPoints: totalEarned,
        totalEvaluatedMax: totalEvalMax,
        maxScale: FICHE_MAX_SCORE,
      };
    }

    const incidentsSummary =
      formData?.situationsEncountered ||
      String(body.incidentsSummary || "").trim();
    const generalObservation =
      formData?.generalAppreciation ||
      String(body.generalObservation || "").trim();

    const recommendation = String(body.recommendation || "favorable");
    const computedFromForm =
      formData && formData.totalEvaluatedMax && formData.totalEvaluatedMax > 0
        ? Math.round(
            ((formData.totalEarnedPoints ?? 0) / formData.totalEvaluatedMax) *
              FICHE_MAX_SCORE
          )
        : null;
    const overallScore = Math.max(
      0,
      Math.min(
        FICHE_MAX_SCORE,
        Math.round(Number(computedFromForm ?? body.overallScore ?? 35))
      )
    );
    const answers = (Array.isArray(body.answers)
      ? body.answers
      : []) as QuestionAnswerItem[];

    const rawGrade = String(body.evaluatorGrade || "").trim();
    const rawRio = String(body.evaluatorRio || "").trim().toUpperCase();
    const rawName = String(body.evaluatorName || "").trim().toUpperCase();

    let evaluatorId: number | null = null;
    let evaluatorGrade: string;
    let evaluatorRio: string;
    let evaluatorName: string;
    let evaluatorLabel: string;

    if (currentUser && !rawGrade && !rawRio && !rawName) {
      evaluatorId = currentUser.id;
      evaluatorGrade = currentUser.grade;
      evaluatorRio = currentUser.matricule;
      evaluatorName = computeNomP(currentUser);
      evaluatorLabel = formatGradeRioNomP(currentUser);
    } else {
      evaluatorId = currentUser?.id ?? null;
      evaluatorGrade = rawGrade || currentUser?.grade || "";
      evaluatorRio = rawRio || currentUser?.matricule || "";
      evaluatorName =
        rawName || (currentUser ? computeNomP(currentUser) : "");

      if (!evaluatorGrade || !evaluatorRio || !evaluatorName) {
        return NextResponse.json(
          {
            error:
              "Veuillez renseigner l'identité du Tuteur / Encadrant : GRADE, RIO et NOM.P.",
          },
          { status: 400 }
        );
      }

      evaluatorLabel = `${evaluatorGrade} | ${evaluatorRio} | ${evaluatorName}`;
    }

    if (
      !traineeId ||
      !patrolCallsign ||
      !shiftDate ||
      !shiftHours ||
      !generalObservation
    ) {
      return NextResponse.json(
        {
          error:
            "Veuillez sélectionner le stagiaire et renseigner la date, la vacation, les horaires ainsi que l'appréciation générale.",
        },
        { status: 400 }
      );
    }

    const [trainee] = await db
      .select()
      .from(officers)
      .where(eq(officers.id, traineeId))
      .limit(1);

    if (!trainee || !trainee.active || trainee.roleType !== "stagiaire") {
      return NextResponse.json(
        { error: "Gardien Stagiaire introuvable ou inactif." },
        { status: 400 }
      );
    }
    if (currentUser.hasDiscordTutorRole && trainee.assignedTutorId !== currentUser.id) {
      return NextResponse.json(
        { error: "Un tuteur ne peut évaluer que la vacation d’un stagiaire qui lui est attribué." },
        { status: 403 }
      );
    }

    let assignedTutor = null;
    if (trainee.assignedTutorId) {
      const [foundTutor] = await db
        .select()
        .from(officers)
        .where(eq(officers.id, trainee.assignedTutorId))
        .limit(1);
      if (foundTutor && foundTutor.active) {
        assignedTutor = foundTutor;
      }
    }

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const referenceCode = `VAC-${new Date().getFullYear()}-${randomSuffix}`;
    const traineeDisplay = formatGradeRioNomP(trainee);

    const [createdReport] = await db
      .insert(vacationReports)
      .values({
        referenceCode,
        evaluatorId,
        evaluatorLabel,
        evaluatorGrade,
        evaluatorRio,
        evaluatorName,
        traineeId: trainee.id,
        recipientTutorId: assignedTutor?.id ?? null,
        patrolCallsign,
        sector,
        shiftDate,
        shiftHours,
        incidentsSummary:
          incidentsSummary || "Patrouille générale de surveillance communale.",
        answersJson: answers,
        formDataJson: formData,
        overallScore,
        recommendation,
        generalObservation,
      })
      .returning();

    let webhookResult = null;
    if (assignedTutor) {
      if (!assignedTutor.personalChannelId && !assignedTutor.personalWebhookUrl && isDiscordBotConfigured()) {
        const provision = await provisionTutorTransmissionChannel(assignedTutor);
        assignedTutor = provision.officer;
      }
      await db.insert(dossierTransmissions).values({
        tutorId: assignedTutor.id,
        traineeId: trainee.id,
        vacationReportId: createdReport.id,
        transmittedById: evaluatorId,
        transmissionType: "nouveau_rapport",
        title: `Fiche de suivi ${referenceCode} — ${traineeDisplay} (${overallScore}/${FICHE_MAX_SCORE})`,
        summary: `Rédigée et signée par ${evaluatorLabel} • Vacation ${patrolCallsign} (${shiftDate} · ${shiftHours}).`,
        isRead: false,
      });

      const embed = buildVacationReportEmbed({
        referenceCode,
        evaluatorLabel,
        trainee,
        tutor: assignedTutor,
        patrolCallsign,
        sector,
        shiftDate,
        shiftHours,
        overallScore,
        recommendation,
        generalObservation,
        answers,
        formData,
      });

      webhookResult = await dispatchToTutorWebhook({
        tutor: assignedTutor,
        trainee,
        vacationReportId: createdReport.id,
        embed,
      });
    }

    return NextResponse.json({
      ok: true,
      report: createdReport,
      transmittedToTutor: assignedTutor
        ? formatGradeRioNomP(assignedTutor)
        : null,
      webhookDeliveryMode: webhookResult?.deliveryMode ?? null,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Erreur serveur lors de l'enregistrement de la fiche de suivi.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const reportId = Number(body.reportId);
    const action = String(body.action || "feedback");

    const [report] = await db
      .select()
      .from(vacationReports)
      .where(eq(vacationReports.id, reportId))
      .limit(1);

    if (!report) {
      return NextResponse.json(
        { error: "Fiche introuvable." },
        { status: 404 }
      );
    }

    const [subject] = await db
      .select()
      .from(officers)
      .where(eq(officers.id, report.traineeId))
      .limit(1);

    if (
      !currentUser.hasDiscordTutorRole ||
      (!currentUser.isRecruitmentHead &&
        subject?.assignedTutorId !== currentUser.id)
    ) {
      return NextResponse.json(
        { error: "Accès réservé au tuteur référent." },
        { status: 403 }
      );
    }

    if (action === "resend_webhook") {
      const tutorId = subject?.assignedTutorId || report.recipientTutorId;
      if (!tutorId || !subject) {
        return NextResponse.json(
          { error: "Ce Gardien Stagiaire n'a pas encore de tuteur associé." },
          { status: 400 }
        );
      }

      const [tutor] = await db
        .select()
        .from(officers)
        .where(eq(officers.id, tutorId))
        .limit(1);

      if (!tutor) {
        return NextResponse.json(
          { error: "Tuteur introuvable." },
          { status: 404 }
        );
      }

      let evalLabel = report.evaluatorLabel || "";
      if (!evalLabel && report.evaluatorId) {
        const [ev] = await db
          .select()
          .from(officers)
          .where(eq(officers.id, report.evaluatorId))
          .limit(1);
        if (ev) evalLabel = formatGradeRioNomP(ev);
      }
      if (!evalLabel) evalLabel = "Effectif Police Municipale";

      const embed = buildVacationReportEmbed({
        referenceCode: report.referenceCode,
        evaluatorLabel: evalLabel,
        trainee: subject,
        tutor,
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

      const dispatch = await dispatchToTutorWebhook({
        tutor,
        trainee: subject,
        vacationReportId: report.id,
        embed,
      });

      return NextResponse.json({ ok: true, dispatch });
    }

    const tutorFeedback = String(body.tutorFeedback ?? "").trim();
    const [updated] = await db
      .update(vacationReports)
      .set({ tutorFeedback })
      .where(eq(vacationReports.id, report.id))
      .returning();

    return NextResponse.json({ ok: true, report: updated });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour de la fiche." },
      { status: 500 }
    );
  }
}
