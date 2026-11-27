import { db } from "@/db";
import {
  webhookDispatches,
  type DiscordEmbedPayload,
  type FicheSuiviData,
  type Officer,
  type QuestionAnswerItem,
} from "@/db/schema";
import { formatGradeRioNomP } from "./formatOfficer";
import {
  BEHAVIOR_MAX_TOTAL,
  COMPETENCY_MAX_TOTAL,
  FICHE_MAX_SCORE,
  formatPts,
  getBehaviorMaxByKey,
  getBehaviorPoints,
  getCompetencyMaxByKey,
  getCompetencyPoints,
  isCompetencyExcludedFromScore,
  type BehaviorLevel,
  type CompetencyLevel,
} from "./ficheSuiviConstants";

const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/i;

export function isValidDiscordWebhookUrl(url?: string | null): boolean {
  if (!url) return false;
  return DISCORD_WEBHOOK_REGEX.test(url.trim());
}

function hexToDiscordInt(hex: string): number {
  return parseInt(hex.replace("#", ""), 16);
}

export async function dispatchToTutorWebhook(params: {
  tutor: Officer;
  trainee?: Officer | null;
  vacationReportId?: number | null;
  embed: DiscordEmbedPayload;
}) {
  const { tutor, trainee, vacationReportId, embed } = params;
  const channelName =
    tutor.personalChannelName?.trim() ||
    `#dossier-tuteur-${tutor.lastName.toLowerCase().replace(/\s+/g, "-")}`;
  const webhookUrl = tutor.personalWebhookUrl?.trim() || null;

  let deliveryMode:
    | "discord_live"
    | "discord_bot_live"
    | "espace_personnel_simule"
    | "erreur_webhook" = "espace_personnel_simule";
  let httpStatus: number | null = 200;

  const embedObject = {
    title: embed.title,
    description: embed.description,
    color: hexToDiscordInt(embed.colorHex),
    fields: embed.fields.map((f) => ({
      name: f.name,
      value: f.value.slice(0, 1024),
      inline: Boolean(f.inline),
    })),
    footer: {
      text: embed.footerText,
    },
    timestamp: embed.timestampIso,
  };

  if (webhookUrl && isValidDiscordWebhookUrl(webhookUrl)) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: embed.username,
          allowed_mentions: { parse: [] },
          embeds: [embedObject],
        }),
        signal: AbortSignal.timeout(6500),
      });

      httpStatus = res.status;
      deliveryMode = res.ok ? "discord_live" : "erreur_webhook";
    } catch {
      httpStatus = 502;
      deliveryMode = "erreur_webhook";
    }
  } else if (process.env.DISCORD_BOT_TOKEN?.trim() && tutor.personalChannelId) {
    try {
      const res = await fetch(
        `https://discord.com/api/v10/channels/${tutor.personalChannelId}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN.trim()}`,
          },
          body: JSON.stringify({ embeds: [embedObject] }),
          signal: AbortSignal.timeout(6500),
        }
      );
      httpStatus = res.status;
      deliveryMode = res.ok ? "discord_bot_live" : "erreur_webhook";
    } catch {
      httpStatus = 502;
      deliveryMode = "erreur_webhook";
    }
  }

  const [saved] = await db
    .insert(webhookDispatches)
    .values({
      tutorId: tutor.id,
      traineeId: trainee?.id ?? null,
      vacationReportId: vacationReportId ?? null,
      targetType: "tutor_transmission",
      channelName,
      targetWebhookUrl: webhookUrl,
      deliveryMode,
      httpStatus,
      embedPayload: {
        ...embed,
        channelLabel: channelName,
      },
    })
    .returning();

  return saved;
}

export function buildVacationReportEmbed(params: {
  referenceCode: string;
  evaluatorLabel: string;
  trainee: Officer;
  tutor: Officer;
  patrolCallsign: string;
  sector: string;
  shiftDate: string;
  shiftHours: string;
  overallScore: number;
  recommendation: string;
  generalObservation: string;
  answers: QuestionAnswerItem[];
  formData?: FicheSuiviData | null;
}): DiscordEmbedPayload {
  const {
    referenceCode,
    evaluatorLabel,
    trainee,
    tutor,
    patrolCallsign,
    sector,
    shiftDate,
    shiftHours,
    overallScore,
    recommendation,
    generalObservation,
    answers,
    formData,
  } = params;

  const traineeDisplay = formatGradeRioNomP(trainee);
  const tutorDisplay = formatGradeRioNomP(tutor);

  const recLabel =
    recommendation === "favorable"
      ? "🟢 Avis Favorable"
      : recommendation === "reserve"
      ? "🟠 Favorable avec réserves"
      : "🔴 À renforcer — Suivi prioritaire";

  const colorHex =
    recommendation === "favorable"
      ? "#15803D"
      : recommendation === "reserve"
      ? "#D97706"
      : "#B91C1C";

  const channelLabel =
    tutor.personalChannelName ||
    `#dossier-tuteur-${tutor.lastName.toLowerCase()}`;

  if (formData) {
    const acquis = formData.competencies.filter((c) => c.level === "acquis");
    const enCours = formData.competencies.filter((c) => c.level === "en_cours");
    const nonAcquis = formData.competencies.filter((c) => c.level === "non_acquis");
    const nonMobilise = formData.competencies.filter((c) => c.level === "non_mobilise");

    const compEarned =
      formData.competencyPoints ??
      formData.competencies.reduce((sum, c) => {
        const mx = c.maxPoints ?? getCompetencyMaxByKey(c.key);
        return sum + (c.earnedPoints ?? getCompetencyPoints(c.level as CompetencyLevel, mx));
      }, 0);
    const compEvalMax =
      formData.competencyEvaluatedMax ??
      formData.competencies.reduce((sum, c) => {
        if (isCompetencyExcludedFromScore(c.level)) return sum;
        return sum + (c.maxPoints ?? getCompetencyMaxByKey(c.key));
      }, 0);

    const behavEarned =
      formData.behaviorPoints ??
      formData.behaviors.reduce((sum, b) => {
        const mx = b.maxPoints ?? getBehaviorMaxByKey(b.key);
        return sum + (b.earnedPoints ?? getBehaviorPoints(b.level as BehaviorLevel, mx));
      }, 0);
    const behavMax = formData.behaviorMax ?? BEHAVIOR_MAX_TOTAL;
    const totalEarned = formData.totalEarnedPoints ?? compEarned + behavEarned;
    const totalEvalMax = formData.totalEvaluatedMax ?? compEvalMax + behavMax;

    const compSummaryLines = [
      `🎯 **Sous-total : ${formatPts(compEarned)} / ${formatPts(compEvalMax)} pts** *(barème complet : ${COMPETENCY_MAX_TOTAL} pts)*`,
      `✅ **Acquis (${acquis.length})** · 🟡 **En cours (${enCours.length})** · ❌ **Non acquis (${nonAcquis.length})**`,
      nonMobilise.length > 0
        ? `⚪ **Non mobilisé, hors barème (${nonMobilise.length})** : ${nonMobilise.map((c) => c.domain).join(", ")}`
        : null,
      nonAcquis.length > 0
        ? `❌ Non acquis : ${nonAcquis
            .map((c) => `${c.domain} (0/${c.maxPoints ?? getCompetencyMaxByKey(c.key)})`)
            .join(", ")}`
        : null,
      enCours.length > 0
        ? `🟡 En cours : ${enCours
            .slice(0, 5)
            .map((c) => {
              const mx = c.maxPoints ?? getCompetencyMaxByKey(c.key);
              return `${c.domain} (${formatPts(mx / 2)}/${mx})`;
            })
            .join(", ")}${enCours.length > 5 ? "…" : ""}`
        : null,
    ]
      .filter(Boolean)
      .join("\n");

    const behaviorSummary = [
      `🎯 **Sous-total : ${formatPts(behavEarned)} / ${behavMax} pts**`,
      ...formData.behaviors.map((b) => {
        const mx = b.maxPoints ?? getBehaviorMaxByKey(b.key);
        const pts = b.earnedPoints ?? getBehaviorPoints(b.level as BehaviorLevel, mx);
        const lbl =
          b.level === "exemplaire"
            ? "Exemplaire"
            : b.level === "satisfaisant"
            ? "Satisfaisant"
            : b.level === "a_ameliorer"
            ? "À améliorer"
            : "Insuffisant";
        return `• ${b.criterion} : \`${lbl} (${formatPts(pts)}/${mx})\``;
      }),
    ].join("\n");

    const fields = [
      {
        name: "👮 Stagiaire",
        value: `\`${traineeDisplay}\``,
        inline: true,
      },
      {
        name: "✍️ Tuteur / Encadrant",
        value: `\`${evaluatorLabel}\``,
        inline: true,
      },
      {
        name: `📊 Note finale (/${FICHE_MAX_SCORE}) & Avis`,
        value: `**${overallScore}/${FICHE_MAX_SCORE}** (${formatPts(totalEarned)}/${formatPts(totalEvalMax)} pts évalués)\n${recLabel}`,
        inline: true,
      },
      {
        name: "📅 Date • Vacation • Horaires",
        value: `${shiftDate} • \`${patrolCallsign}\` • ${shiftHours}`,
        inline: false,
      },
      {
        name: `1. Compétences et connaissances abordées (/${COMPETENCY_MAX_TOTAL} pts)`,
        value: compSummaryLines,
        inline: false,
      },
      ...(formData.acquiredSummary
        ? [
            {
              name: "2. Acquis de la vacation",
              value: formData.acquiredSummary.slice(0, 350),
              inline: false,
            },
          ]
        : []),
      ...(formData.toImproveSummary
        ? [
            {
              name: "3. Compétences à approfondir",
              value: formData.toImproveSummary.slice(0, 350),
              inline: false,
            },
          ]
        : []),
      ...(formData.situationsEncountered
        ? [
            {
              name: "4. Situations rencontrées",
              value: formData.situationsEncountered.slice(0, 350),
              inline: false,
            },
          ]
        : []),
      {
        name: `5. Comportement professionnel (/${BEHAVIOR_MAX_TOTAL} pts)`,
        value: behaviorSummary.slice(0, 850),
        inline: false,
      },
      {
        name: "6. Appréciation générale",
        value: (formData.generalAppreciation || generalObservation).slice(0, 450),
        inline: false,
      },
      ...(formData.nextObjectives
        ? [
            {
              name: "7. Objectifs pour la prochaine vacation",
              value: formData.nextObjectives.slice(0, 350),
              inline: false,
            },
          ]
        : []),
    ];

    return {
      username: "Secrétariat Tutorat — Police Municipale",
      channelLabel,
      title: `📋 FICHE DE SUIVI ${referenceCode} — ${traineeDisplay}`,
      description: `Une nouvelle **Fiche de suivi – Gardien Stagiaire** signée électroniquement a été transmise dans votre espace personnel.`,
      colorHex,
      fields,
      footerText: `${
        formData.signatureDataUrl ? "✍️ Fiche signée par " : "Rédigée par "
      }${evaluatorLabel} • Destinataire : ${tutorDisplay}`,
      timestampIso: new Date().toISOString(),
    };
  }

  const answerLines = answers
    .slice(0, 6)
    .map((ans) => {
      const val =
        ans.questionType === "rating"
          ? `${ans.ratingScore ?? 3}/5`
          : ans.statusValue === "acquis"
          ? "Acquis"
          : ans.statusValue === "en_cours"
          ? "En cours"
          : "À revoir";
      return `• **${ans.category}** : \`${val}\``;
    })
    .join("\n");

  return {
    username: "Secrétariat Tutorat — Police Municipale",
    channelLabel,
    title: `📋 Rapport de Vacation ${referenceCode} — ${traineeDisplay}`,
    description: `Un nouveau rapport de vacation a été transmis dans votre espace personnel de tuteur suite à une patrouille effectuée avec votre Gardien Stagiaire.`,
    colorHex,
    fields: [
      {
        name: "👮 Gardien Stagiaire évalué",
        value: `\`${traineeDisplay}\``,
        inline: true,
      },
      {
        name: "✍️ Effectif rédacteur",
        value: `\`${evaluatorLabel}\``,
        inline: true,
      },
      {
        name: "📊 Note & Avis global",
        value: `**${overallScore}/${FICHE_MAX_SCORE}** — ${recLabel}`,
        inline: true,
      },
      {
        name: "🚓 Équipage & Vacation",
        value: `\`${patrolCallsign}\` • ${sector}\n📅 ${shiftDate} (${shiftHours})`,
        inline: false,
      },
      {
        name: "🎯 Synthèse des critères évalués",
        value: answerLines || "Critères enregistrés au dossier.",
        inline: false,
      },
      {
        name: "📝 Observation de l'effectif",
        value: generalObservation.slice(0, 450),
        inline: false,
      },
    ],
    footerText: `Police Municipale RP • Cellule Formation & Tutorat • Destinataire : ${tutorDisplay}`,
    timestampIso: new Date().toISOString(),
  };
}

export function buildAssignmentDossierEmbed(params: {
  trainee: Officer;
  tutor: Officer;
  assignedBy: Officer;
  reportsCount: number;
  averageScore: number | null;
  assignmentNote?: string | null;
}): DiscordEmbedPayload {
  const {
    trainee,
    tutor,
    assignedBy,
    reportsCount,
    averageScore,
    assignmentNote,
  } = params;

  const traineeDisplay = formatGradeRioNomP(trainee);
  const tutorDisplay = formatGradeRioNomP(tutor);
  const assignedByDisplay = formatGradeRioNomP(assignedBy);

  const channelLabel =
    tutor.personalChannelName ||
    `#dossier-tuteur-${tutor.lastName.toLowerCase()}`;

  return {
    username: "Pôle Recrutement — Police Municipale",
    channelLabel,
    title: `📂 ASSOCIATION TUTEUR / STAGIAIRE — ${traineeDisplay}`,
    description: `Le Pôle Recrutement vous a officiellement désigné comme **Tuteur Référent** du Gardien Stagiaire **${traineeDisplay}**. L'intégralité de son dossier et ses futurs rapports de vacation sont désormais routés vers votre espace personnel et ce webhook.`,
    colorHex: "#1D63B8",
    fields: [
      {
        name: "🎓 Gardien Stagiaire affecté",
        value: `\`${traineeDisplay}\``,
        inline: true,
      },
      {
        name: "🛡️ Tuteur désigné",
        value: `\`${tutorDisplay}\``,
        inline: true,
      },
      {
        name: "📈 État actuel du dossier",
        value:
          reportsCount > 0
            ? `${reportsCount} vacation(s) archivée(s) • Moyenne : **${averageScore}/${FICHE_MAX_SCORE}**`
            : "Nouvelle incorporation — En attente de première vacation",
        inline: false,
      },
      {
        name: "📌 Consigne du Pôle Recrutement",
        value:
          assignmentNote?.trim() ||
          "Assurer l'accueil pédagogique, le suivi des vacations terrain et préparer l'évaluation de titularisation.",
        inline: false,
      },
    ],
    footerText: `Ordre d'affectation signé par ${assignedByDisplay} • Pôle Recrutement PM`,
    timestampIso: new Date().toISOString(),
  };
}
