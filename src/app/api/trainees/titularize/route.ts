import { NextResponse } from "next/server";
import { db } from "@/db";
import { officers, titularisationRequests } from "@/db/schema";
import { and, eq, isNotNull } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import { scheduleTraineeTitularization } from "@/lib/discordBot";
import { toSafeOfficer } from "@/lib/dto";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const traineeId = Number(body.traineeId);
    if (!traineeId) {
      return NextResponse.json(
        { error: "Identifiant stagiaire invalide." },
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
        { error: "Gardien Stagiaire introuvable." },
        { status: 404 }
      );
    }

    const allowed =
      currentUser.isRecruitmentHead ||
      (currentUser.hasDiscordTutorRole &&
        trainee.assignedTutorId === currentUser.id);

    if (!allowed) {
      return NextResponse.json(
        {
          error:
            "Seul le Responsable Pôle RC ou le Tuteur référent peut effectuer la titularisation.",
        },
        { status: 403 }
      );
    }

    if (trainee.stageStatus === "titularise") {
      return NextResponse.json(
        { error: "Ce Gardien Stagiaire est déjà titularisé." },
        { status: 409 }
      );
    }

    const [oralEvaluation] = await db
      .select({ id: titularisationRequests.id })
      .from(titularisationRequests)
      .where(and(
        eq(titularisationRequests.traineeId, trainee.id),
        isNotNull(titularisationRequests.oralEvaluatedAt)
      ))
      .limit(1);
    if (!oralEvaluation) {
      return NextResponse.json(
        { error: "Terminez l’évaluation orale avant de valider le passage en Gardien Titulaire." },
        { status: 409 }
      );
    }

    const result = await scheduleTraineeTitularization(
      trainee,
      currentUser
    );

    return NextResponse.json({
      ok: true,
      trainee: toSafeOfficer({ ...result.officer, personalWebhookUrl: null, traineeWebhookUrl: null }),
      channelDeletionScheduled: Boolean(result.deleteScheduledFor),
      deleteScheduledFor: result.deleteScheduledFor?.toISOString() || null,
      message: result.message,
    });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la titularisation et suppression du salon." },
      { status: 500 }
    );
  }
}
