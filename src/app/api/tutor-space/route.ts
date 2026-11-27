import { NextResponse } from "next/server";
import { db } from "@/db";
import { dossierTransmissions, officers } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import { toSafeOfficer } from "@/lib/dto";
import {
  dispatchToTutorWebhook,
  isValidDiscordWebhookUrl,
} from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  if (!currentUser.hasDiscordTutorRole) {
    return NextResponse.json({ error: "Habilitation « TUTEUR » requise." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const action = String(body.action || "");

    if (action === "update_webhook") {
      const personalChannelName = String(body.personalChannelName || "")
        .trim()
        .startsWith("#")
        ? String(body.personalChannelName || "").trim()
        : `#${String(body.personalChannelName || "dossier-tuteur").trim()}`;
      const personalWebhookUrl = String(body.personalWebhookUrl || "").trim();

      if (personalWebhookUrl && !isValidDiscordWebhookUrl(personalWebhookUrl)) {
        return NextResponse.json(
          {
            error:
              "L'URL fournie ne correspond pas à une URL de Webhook Discord valide (https://discord.com/api/webhooks/...). Laissez vide pour utiliser le salon personnel intégré.",
          },
          { status: 400 }
        );
      }

      const [updated] = await db
        .update(officers)
        .set({
          personalChannelName,
          personalWebhookUrl: personalWebhookUrl || null,
        })
        .where(eq(officers.id, currentUser.id))
        .returning();

      return NextResponse.json({ ok: true, officer: toSafeOfficer(updated) });
    }

    if (action === "mark_read") {
      const transmissionId = Number(body.transmissionId);
      if (transmissionId) {
        await db
          .update(dossierTransmissions)
          .set({ isRead: true })
          .where(
            and(
              eq(dossierTransmissions.id, transmissionId),
              eq(dossierTransmissions.tutorId, currentUser.id)
            )
          );
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "mark_all_read") {
      await db
        .update(dossierTransmissions)
        .set({ isRead: true })
        .where(eq(dossierTransmissions.tutorId, currentUser.id));
      return NextResponse.json({ ok: true });
    }

    if (action === "update_stage_status") {
      const traineeId = Number(body.traineeId);
      const stageStatus = String(body.stageStatus || "en_formation");
      if (!["non_assigne", "en_formation", "apte_titularisation", "prolongation"].includes(stageStatus)) {
        return NextResponse.json({ error: "Utilisez la procédure de titularisation pour clôturer le salon." }, { status: 400 });
      }

      const [trainee] = await db
        .select()
        .from(officers)
        .where(eq(officers.id, traineeId))
        .limit(1);

      if (
        !trainee ||
        (trainee.assignedTutorId !== currentUser.id &&
          !currentUser.isRecruitmentHead)
      ) {
        return NextResponse.json(
          { error: "Stagiaire non rattaché à votre tutorat." },
          { status: 403 }
        );
      }

      const [updatedTrainee] = await db
        .update(officers)
        .set({ stageStatus })
        .where(eq(officers.id, traineeId))
        .returning();

      return NextResponse.json({ ok: true, trainee: toSafeOfficer({ ...updatedTrainee, personalWebhookUrl: null, traineeWebhookUrl: null }) });
    }

    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour de l'espace tuteur." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  if (!currentUser.hasDiscordTutorRole) {
    return NextResponse.json({ error: "Habilitation « TUTEUR » requise." }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "test_webhook");

    if (action === "test_webhook") {
      const channelLabel =
        currentUser.personalChannelName ||
        `#dossier-tuteur-${currentUser.lastName.toLowerCase()}`;

      const dispatch = await dispatchToTutorWebhook({
        tutor: currentUser,
        embed: {
          username: "Cellule Tutorat — Police Municipale",
          channelLabel,
          title: "✅ Test de liaison Webhook — Espace Personnel Tuteur",
          description: `Connexion opérationnelle pour **${currentUser.grade} ${currentUser.firstName} ${currentUser.lastName}** (\`${currentUser.matricule}\`). Tous les rapports de vacation et affectations de stagiaires vous seront automatiquement transmis ici.`,
          colorHex: "#0B1F3A",
          fields: [
            {
              name: "📡 Salon personnel cible",
              value: `\`${channelLabel}\``,
              inline: true,
            },
            {
              name: "🔐 Habilitation",
              value: "Rôle `Tuteur PM` vérifié",
              inline: true,
            },
          ],
          footerText:
            "Système de Transmission Automatique • Police Municipale RP",
          timestampIso: new Date().toISOString(),
        },
      });

      return NextResponse.json({ ok: true, dispatch });
    }

    return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: "Échec de l'envoi du Webhook de test." },
      { status: 500 }
    );
  }
}
