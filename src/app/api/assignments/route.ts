import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  dossierTransmissions,
  officers,
  vacationReports,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import { toSafeOfficer } from "@/lib/dto";
import {
  buildAssignmentDossierEmbed,
  dispatchToTutorWebhook,
} from "@/lib/webhook";
import {
  isDiscordBotConfigured,
  provisionTraineeProgressChannel,
  provisionTutorTransmissionChannel,
  syncTraineeChannelTutorPermission,
} from "@/lib/discordBot";
import { formatGradeRioNomP } from "@/lib/formatOfficer";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!currentUser.isRecruitmentHead) {
    return NextResponse.json(
      {
        error:
          "Accès refusé : seul le Responsable du Centre de Recrutement peut assigner des stagiaires aux tuteurs.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const traineeId = Number(body.traineeId);
    const tutorId = body.tutorId ? Number(body.tutorId) : null;
    const assignmentNote = String(body.assignmentNote || "").trim();

    if (!traineeId) {
      return NextResponse.json(
        { error: "Gardien Stagiaire invalide." },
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
        { error: "Cet effectif n'est pas un Gardien Stagiaire actif." },
        { status: 400 }
      );
    }
    if (trainee.stageStatus === "titularise") {
      return NextResponse.json({ error: "Un stagiaire titularisé ne peut plus être réaffecté." }, { status: 400 });
    }

    // Unassigning case
    if (!tutorId) {
      const [unassigned] = await db
        .update(officers)
        .set({
          assignedTutorId: null,
          assignmentNote: null,
          assignedAt: null,
          stageStatus: "non_assigne",
        })
        .where(eq(officers.id, trainee.id))
        .returning();

      const sync = unassigned.traineeChannelId
        ? await syncTraineeChannelTutorPermission(unassigned, null)
        : null;
      return NextResponse.json({
        ok: true,
        trainee: toSafeOfficer({ ...unassigned, personalWebhookUrl: null, traineeWebhookUrl: null }),
        message: "Stagiaire retiré d'affectation.",
        channelSyncWarning: sync && !sync.ok ? sync.message : null,
      });
    }

    const [tutor] = await db
      .select()
      .from(officers)
      .where(eq(officers.id, tutorId))
      .limit(1);

    if (!tutor || !tutor.hasDiscordTutorRole) {
      return NextResponse.json(
        { error: "Le tuteur sélectionné ne possède pas l'habilitation Tuteur." },
        { status: 400 }
      );
    }

    const [updatedTrainee] = await db
      .update(officers)
      .set({
        assignedTutorId: tutor.id,
        assignmentNote:
          assignmentNote ||
          "Suivi pédagogique complet des vacations et accompagnement terrain.",
        assignedAt: new Date(),
        stageStatus:
          trainee.stageStatus === "non_assigne"
            ? "en_formation"
            : trainee.stageStatus,
      })
      .where(eq(officers.id, trainee.id))
      .returning();

    // Link existing vacation reports of this trainee to the assigned tutor
    const existingReports = await db
      .select()
      .from(vacationReports)
      .where(eq(vacationReports.traineeId, trainee.id));

    if (existingReports.length > 0) {
      await db
        .update(vacationReports)
        .set({ recipientTutorId: tutor.id })
        .where(eq(vacationReports.traineeId, trainee.id));
    }

    const avgScore =
      existingReports.length > 0
        ? Math.round(
            existingReports.reduce((acc, r) => acc + r.overallScore, 0) /
              existingReports.length
          )
        : null;

    // Le salon reste privé et ses permissions sont remplacées lors de chaque changement de tuteur.
    let finalTrainee = updatedTrainee;
    let channelSyncWarning: string | null = null;
    if (updatedTrainee.traineeChannelId) {
      const sync = await syncTraineeChannelTutorPermission(updatedTrainee, tutor);
      if (!sync.ok) channelSyncWarning = sync.message;
    } else if (isDiscordBotConfigured()) {
      const prov = await provisionTraineeProgressChannel(updatedTrainee, tutor);
      finalTrainee = prov.officer;
      if (prov.mode !== "discord_bot_live") channelSyncWarning = prov.message;
    }

    let notificationTutor = tutor;
    if (!tutor.personalChannelId && !tutor.personalWebhookUrl && isDiscordBotConfigured()) {
      const prov = await provisionTutorTransmissionChannel(tutor);
      notificationTutor = prov.officer;
      if (prov.mode !== "discord_bot_live") channelSyncWarning = channelSyncWarning || prov.message;
    }

    const traineeDisplay = formatGradeRioNomP(finalTrainee);
    const tutorDisplay = formatGradeRioNomP(tutor);

    await db.insert(dossierTransmissions).values({
      tutorId: tutor.id,
      traineeId: updatedTrainee.id,
      transmittedById: currentUser.id,
      transmissionType: "affectation_stagiaire",
      title: `Association stagiaire — ${traineeDisplay}`,
      summary: `${
        existingReports.length > 0
          ? `${existingReports.length} rapport(s) de vacation joint(s) au dossier (Moyenne ${avgScore}/50). `
          : "Nouveau dossier ouvert. "
      }${
        assignmentNote
          ? `Consigne : ${assignmentNote}`
          : "Associé par le Pôle Recrutement."
      }`,
      isRead: false,
    });

    const embed = buildAssignmentDossierEmbed({
      trainee: finalTrainee,
      tutor: notificationTutor,
      assignedBy: currentUser,
      reportsCount: existingReports.length,
      averageScore: avgScore,
      assignmentNote: finalTrainee.assignmentNote,
    });

    const webhookLog = await dispatchToTutorWebhook({
      tutor: notificationTutor,
      trainee: finalTrainee,
      embed,
    });

    return NextResponse.json({
      ok: true,
      trainee: toSafeOfficer({ ...finalTrainee, personalWebhookUrl: null, traineeWebhookUrl: null }),
      tutorName: tutorDisplay,
      webhookDeliveryMode: webhookLog.deliveryMode,
      channelSyncWarning,
    });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de l'assignation du stagiaire au tuteur." },
      { status: 500 }
    );
  }
}
