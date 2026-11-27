import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  dossierTransmissions,
  officers,
  scheduledTraineeChannelDeletions,
  titularisationRequests,
} from "@/db/schema";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";
import { toSafeOfficer } from "@/lib/dto";
import { hashPassword } from "@/lib/password";
import {
  buildAssignmentDossierEmbed,
  dispatchToTutorWebhook,
  isValidDiscordWebhookUrl,
} from "@/lib/webhook";
import {
  isDiscordBotConfigured,
  provisionTraineeProgressChannel,
  provisionTutorTransmissionChannel,
  scheduleTraineeTitularization,
} from "@/lib/discordBot";
import { formatGradeRioNomP, parseNomPToNames } from "@/lib/formatOfficer";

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
          "Action réservée exclusivement au Responsable du Pôle Recrutement (rôle Responsable).",
      },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const roleType = String(body.roleType || "stagiaire").trim();
    const grade = String(
      body.grade ||
        (roleType === "stagiaire"
          ? "Gardien Stagiaire"
          : roleType === "effectif"
          ? "Gardien-Brigadier"
          : "Brigadier")
    ).trim();
    const rio = String(body.rio || body.matricule || "")
      .trim()
      .toUpperCase();
    const rawNomP = String(body.nomP || "").trim();
    const discordId =
      String(body.discordId || "")
        .trim()
        .replace(/[^\d]/g, "") || null;

    if (
      ![
        "stagiaire",
        "effectif",
        "tuteur",
        "responsable_recrutement",
      ].includes(roleType)
    ) {
      return NextResponse.json(
        { error: "Type de profil invalide." },
        { status: 400 }
      );
    }

    if (!grade || !rio || !rawNomP) {
      return NextResponse.json(
        {
          error:
            "Veuillez renseigner le format complet : GRADE, RIO et NOM.P (ex: Gardien Stagiaire | 123456 | DUPONT.J).",
        },
        { status: 400 }
      );
    }

    const { nomP, firstName, lastName } = parseNomPToNames(rawNomP);
    if (discordId && !/^\d{16,22}$/.test(discordId)) {
      return NextResponse.json({ error: "L'ID utilisateur Discord doit contenir entre 16 et 22 chiffres." }, { status: 400 });
    }
    if (discordId) {
      const [duplicateDiscord] = await db.select().from(officers).where(eq(officers.discordId, discordId)).limit(1);
      if (duplicateDiscord) return NextResponse.json({ error: "Cet ID Discord est déjà associé à une autre fiche." }, { status: 409 });
    }

    const [dupRio] = await db
      .select()
      .from(officers)
      .where(eq(officers.matricule, rio))
      .limit(1);

    if (dupRio) {
      return NextResponse.json(
        { error: `Le RIO ${rio} est déjà attribué dans le registre.` },
        { status: 409 }
      );
    }

    // ---------------------------------------------------------
    // CAS 1 : GARDIEN STAGIAIRE (avec salon de suivi auto + compte optionnel pour son espace perso)
    // ---------------------------------------------------------
    if (roleType === "stagiaire") {
      const assignedTutorId = body.assignedTutorId
        ? Number(body.assignedTutorId)
        : null;
      const assignmentNote = String(body.assignmentNote || "").trim();
      const rawLogin = String(body.login || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, "");
      const rawPassword = String(body.password || "");
      const traineeWebhookUrl = String(body.traineeWebhookUrl || "").trim();

      if (rawLogin && rawPassword.length < 6) {
        return NextResponse.json(
          {
            error:
              "Si vous attribuez un identifiant au stagiaire, le mot de passe doit comporter au moins 6 caractères.",
          },
          { status: 400 }
        );
      }

      if (traineeWebhookUrl && !isValidDiscordWebhookUrl(traineeWebhookUrl)) {
        return NextResponse.json(
          { error: "URL Webhook de suivi stagiaire invalide." },
          { status: 400 }
        );
      }

      if (rawLogin) {
        const [dupLogin] = await db
          .select()
          .from(officers)
          .where(sql`lower(${officers.login}) = ${rawLogin}`)
          .limit(1);
        if (dupLogin) {
          return NextResponse.json(
            { error: `L'identifiant « ${rawLogin} » est déjà utilisé.` },
            { status: 409 }
          );
        }
      }

      let validTutor = null;
      if (assignedTutorId) {
        const [foundTutor] = await db
          .select()
          .from(officers)
          .where(eq(officers.id, assignedTutorId))
          .limit(1);
        if (foundTutor && foundTutor.active && foundTutor.hasDiscordTutorRole) {
          validTutor = foundTutor;
        }
      }

      const [created] = await db
        .insert(officers)
        .values({
          matricule: rio,
          firstName,
          lastName,
          nomP,
          grade,
          roleType: "stagiaire",
          hasDiscordTutorRole: false,
          hasDiscordPoliceRole: false,
          hasDiscordTraineeRole: true,
          isRecruitmentHead: false,
          discordId,
          discordUsername: rawLogin || nomP.toLowerCase(),
          login: rawLogin || null,
          passwordHash: rawLogin ? hashPassword(rawPassword) : null,
          personalChannelName: null,
          personalWebhookUrl: null,
          traineeWebhookUrl: traineeWebhookUrl || null,
          assignedTutorId: validTutor ? validTutor.id : null,
          assignmentNote: validTutor ? assignmentNote || null : null,
          assignedAt: validTutor ? new Date() : null,
          stageStatus: validTutor ? "en_formation" : "non_assigne",
        })
        .returning();

      // Création automatique du salon de suivi de progression par le Bot Discord
      const botRes = await provisionTraineeProgressChannel(created, validTutor);
      const finalOfficer = botRes.officer;

      if (validTutor) {
        const traineeDisplay = formatGradeRioNomP(finalOfficer);
        await db.insert(dossierTransmissions).values({
          tutorId: validTutor.id,
          traineeId: finalOfficer.id,
          transmittedById: currentUser.id,
          transmissionType: "affectation_stagiaire",
          title: `Nouveau stagiaire associé — ${traineeDisplay}`,
          summary:
            assignmentNote ||
            "Ajouté par le Pôle Recrutement et associé directement à votre tutorat.",
          isRead: false,
        });

        const embed = buildAssignmentDossierEmbed({
          trainee: finalOfficer,
          tutor: validTutor,
          assignedBy: currentUser,
          reportsCount: 0,
          averageScore: null,
          assignmentNote,
        });

        await dispatchToTutorWebhook({
          tutor: validTutor,
          trainee: finalOfficer,
          embed,
        });
      }

      return NextResponse.json({
        ok: true,
        officer: toSafeOfficer(finalOfficer),
        botChannelMode: botRes.mode,
        botChannelName: botRes.channelName,
        botChannelMessage: botRes.message,
      });
    }

    // ---------------------------------------------------------
    // CAS 2 : COMPTE EFFECTIF POLICE / TUTEUR / RESPONSABLE PÔLE RC
    // ---------------------------------------------------------
    const login = String(body.login || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const password = String(body.password || "");
    const personalChannelName = String(body.personalChannelName || "").trim();
    const personalWebhookUrl = String(body.personalWebhookUrl || "").trim();

    if (!login || password.length < 6) {
      return NextResponse.json(
        {
          error:
            "L'identifiant et un mot de passe (6 caractères min.) sont obligatoires pour ce compte.",
        },
        { status: 400 }
      );
    }

    if (personalWebhookUrl && !isValidDiscordWebhookUrl(personalWebhookUrl)) {
      return NextResponse.json(
        {
          error:
            "L'URL Webhook Discord est invalide (https://discord.com/api/webhooks/...).",
        },
        { status: 400 }
      );
    }

    const [dupLogin] = await db
      .select()
      .from(officers)
      .where(sql`lower(${officers.login}) = ${login}`)
      .limit(1);

    if (dupLogin) {
      return NextResponse.json(
        { error: `L'identifiant « ${login} » est déjà utilisé.` },
        { status: 409 }
      );
    }

    const isHead = roleType === "responsable_recrutement";
    const isTutor = roleType === "tuteur" || isHead;
    const channelFormatted = isTutor
      ? personalChannelName
        ? personalChannelName.startsWith("#")
          ? personalChannelName
          : `#${personalChannelName}`
        : `#transmission-${lastName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
      : null;

    const [created] = await db
      .insert(officers)
      .values({
        matricule: rio,
        firstName,
        lastName,
        nomP,
        grade,
        roleType,
        hasDiscordTutorRole: isTutor,
        hasDiscordPoliceRole: true,
        hasDiscordTraineeRole: false,
        isRecruitmentHead: isHead,
        discordId,
        discordUsername: login,
        login,
        passwordHash: hashPassword(password),
        personalChannelName: channelFormatted,
        personalWebhookUrl: isTutor ? personalWebhookUrl || null : null,
        assignedTutorId: null,
        assignmentNote: null,
        assignedAt: null,
        stageStatus: "apte_titularisation",
      })
      .returning();

    let finalOfficer = created;
    let botChannelMode: string | null = null;
    if (isTutor) {
      const botRes = await provisionTutorTransmissionChannel(created);
      finalOfficer = botRes.officer;
      botChannelMode = botRes.mode;
    }

    return NextResponse.json({
      ok: true,
      officer: toSafeOfficer(finalOfficer),
      botChannelMode,
    });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la création dans le registre." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!currentUser.isRecruitmentHead) {
    return NextResponse.json(
      { error: "Réservé au Responsable du Pôle Recrutement." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(officers)
      .where(eq(officers.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
    }

    // Si passage en titularisation via PATCH, déclencher la suppression auto du salon Discord !
    if (
      body.stageStatus === "titularise" &&
      existing.roleType === "stagiaire" &&
      existing.stageStatus !== "titularise"
    ) {
      const [oralEvaluation] = await db
        .select({ id: titularisationRequests.id })
        .from(titularisationRequests)
        .where(and(
          eq(titularisationRequests.traineeId, existing.id),
          isNotNull(titularisationRequests.oralEvaluatedAt)
        ))
        .limit(1);
      if (!oralEvaluation) {
        return NextResponse.json(
          { error: "Terminez l’évaluation orale avant de valider le passage en Gardien Titulaire." },
          { status: 409 }
        );
      }

      const titRes = await scheduleTraineeTitularization(
        existing,
        currentUser
      );
      return NextResponse.json({
        ok: true,
        officer: toSafeOfficer(titRes.officer),
        titularizationMessage: titRes.message,
      });
    }

    const patch: Partial<typeof officers.$inferInsert> = {};

    if (typeof body.grade === "string" && body.grade.trim()) {
      patch.grade = body.grade.trim();
    }
    if (typeof body.rio === "string" && body.rio.trim()) {
      const nextRio = body.rio.trim().toUpperCase();
      if (nextRio !== existing.matricule) {
        const [dup] = await db
          .select()
          .from(officers)
          .where(eq(officers.matricule, nextRio))
          .limit(1);
        if (dup) {
          return NextResponse.json(
            { error: `Le RIO ${nextRio} est déjà utilisé.` },
            { status: 409 }
          );
        }
        patch.matricule = nextRio;
      }
    }
    if (typeof body.nomP === "string" && body.nomP.trim()) {
      const parsed = parseNomPToNames(body.nomP);
      patch.nomP = parsed.nomP;
      patch.firstName = parsed.firstName;
      patch.lastName = parsed.lastName;
    }
    if (typeof body.discordId === "string") {
      const discordId = body.discordId.trim();
      if (discordId && !/^\d{16,22}$/.test(discordId)) {
        return NextResponse.json({ error: "L'ID utilisateur Discord doit contenir entre 16 et 22 chiffres." }, { status: 400 });
      }
      if (!discordId && (existing.personalChannelId || existing.traineeChannelId)) {
        return NextResponse.json({ error: "Un ID Discord est nécessaire pour sécuriser l'accès au salon existant." }, { status: 400 });
      }
      if (discordId && discordId !== existing.discordId) {
        const [duplicate] = await db.select().from(officers).where(eq(officers.discordId, discordId)).limit(1);
        if (duplicate) return NextResponse.json({ error: "Cet ID Discord est déjà associé à une autre fiche." }, { status: 409 });
      }
      patch.discordId = discordId || null;
    }
    if (typeof body.stageStatus === "string" && body.stageStatus.trim()) {
      const nextStageStatus = body.stageStatus.trim();
      patch.stageStatus = nextStageStatus;
      if (
        nextStageStatus !== "titularise" &&
        existing.traineeChannelStatus === "suppression_en_attente"
      ) {
        patch.traineeChannelStatus = existing.traineeChannelId ? "actif" : "non_cree";
        patch.traineeChannelDeleteAt = null;
      }
    }
    if (typeof body.personalChannelName === "string") {
      const ch = body.personalChannelName.trim();
      patch.personalChannelName = ch
        ? ch.startsWith("#")
          ? ch
          : `#${ch}`
        : existing.personalChannelName;
    }
    if (typeof body.personalWebhookUrl === "string") {
      const wh = body.personalWebhookUrl.trim();
      if (wh && !isValidDiscordWebhookUrl(wh)) {
        return NextResponse.json(
          { error: "URL Webhook Discord invalide." },
          { status: 400 }
        );
      }
      patch.personalWebhookUrl = wh || null;
    }
    if (typeof body.traineeWebhookUrl === "string") {
      const wh = body.traineeWebhookUrl.trim();
      if (wh && !isValidDiscordWebhookUrl(wh)) {
        return NextResponse.json(
          { error: "URL Webhook de suivi stagiaire invalide." },
          { status: 400 }
        );
      }
      patch.traineeWebhookUrl = wh || null;
    }
    if (typeof body.login === "string" && body.login.trim()) {
      const nextLogin = body.login
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, "");
      if (nextLogin !== existing.login) {
        const [dupL] = await db
          .select()
          .from(officers)
          .where(sql`lower(${officers.login}) = ${nextLogin}`)
          .limit(1);
        if (dupL) {
          return NextResponse.json(
            { error: `L'identifiant « ${nextLogin} » est déjà utilisé.` },
            { status: 409 }
          );
        }
        patch.login = nextLogin;
      }
    }
    if (typeof body.newPassword === "string" && body.newPassword.length > 0) {
      if (body.newPassword.length < 6) {
        return NextResponse.json(
          { error: "Le nouveau mot de passe doit faire au moins 6 caractères." },
          { status: 400 }
        );
      }
      patch.passwordHash = hashPassword(body.newPassword);
    }

    if (Object.keys(patch).length === 0) return NextResponse.json({ ok: true, officer: toSafeOfficer(existing) });
    const [updated] = await db
      .update(officers)
      .set(patch)
      .where(eq(officers.id, id))
      .returning();

    if (patch.traineeChannelDeleteAt === null && existing.traineeChannelId) {
      await db
        .delete(scheduledTraineeChannelDeletions)
        .where(eq(scheduledTraineeChannelDeletions.channelId, existing.traineeChannelId));
    }

    let syncMessage: string | null = null;
    if (patch.discordId !== undefined && patch.discordId !== existing.discordId) {
      if (!isDiscordBotConfigured()) {
        syncMessage = "ID enregistré. Le salon sera à synchroniser lorsque le bot sera configuré.";
      } else if (updated.roleType === "stagiaire" && updated.stageStatus !== "titularise") {
        const [tutor] = updated.assignedTutorId ? await db.select().from(officers).where(eq(officers.id, updated.assignedTutorId)).limit(1) : [];
        const result = await provisionTraineeProgressChannel(updated, tutor || null);
        syncMessage = result.message;
      } else if (updated.hasDiscordTutorRole) {
        const result = await provisionTutorTransmissionChannel(updated);
        syncMessage = result.message;
        const linked = await db.select().from(officers).where(eq(officers.assignedTutorId, updated.id));
        for (const trainee of linked.filter((item) => item.active && item.traineeChannelId && item.stageStatus !== "titularise")) {
          const sync = await provisionTraineeProgressChannel(trainee, updated);
          if (sync.mode !== "discord_bot_live") syncMessage += ` ${sync.message}`;
        }
      }
    }
    return NextResponse.json({ ok: true, officer: toSafeOfficer({ ...updated, traineeWebhookUrl: null }), syncMessage });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la modification." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }
  if (!currentUser.isRecruitmentHead) {
    return NextResponse.json(
      { error: "Réservé au Responsable du Pôle Recrutement." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ error: "ID requis." }, { status: 400 });
    }
    if (id === currentUser.id) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas supprimer votre propre compte connecté." },
        { status: 400 }
      );
    }

    await db
      .update(officers)
      .set({
        assignedTutorId: null,
        stageStatus: "non_assigne",
      })
      .where(eq(officers.assignedTutorId, id));

    await db
      .update(officers)
      .set({ active: false })
      .where(eq(officers.id, id));

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la suppression." },
      { status: 500 }
    );
  }
}
