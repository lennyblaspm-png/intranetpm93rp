"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Send,
  UserCheck,
  ShieldAlert,
  Clock,
  Calendar,
  Ban,
  CheckCircle2,
  Webhook,
  Check,
  Minus,
  X,
  ClipboardCheck,
  Target,
  FileText,
  Award,
  Sparkles,
} from "lucide-react";
import type { EvaluationQuestionDTO, OfficerDTO } from "@/types/panel";
import type {
  BehaviorRatingItem,
  CompetencyRatingItem,
  FicheSuiviData,
  QuestionAnswerItem,
} from "@/db/schema";
import { apiFetch } from "@/lib/clientApi";
import { computeNomP, formatGradeRioNomP } from "@/lib/formatOfficer";
import {
  BEHAVIOR_CRITERIA,
  BEHAVIOR_LEVEL_META,
  BEHAVIOR_MAX_TOTAL,
  COMPETENCY_DOMAINS,
  COMPETENCY_MAX_TOTAL,
  FICHE_MAX_SCORE,
  formatPts,
  getBehaviorPoints,
  getCompetencyPoints,
  isCompetencyExcludedFromScore,
  type BehaviorLevel,
  type CompetencyLevel,
} from "@/lib/ficheSuiviConstants";
import AnimatedNumber from "./AnimatedNumber";
import SignaturePad from "./SignaturePad";
import { LogoPlate } from "./BrandLogos";

interface VacationReportFormProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  questions?: EvaluationQuestionDTO[];
  onReportSubmitted?: () => Promise<void>;
}

const VACATION_PRESETS = [
  "Matinée",
  "Après-midi",
  "Soirée",
  "Nuit",
  "PM-Alpha 01",
  "PM-Bravo 01",
];

const GRADE_PRESETS = [
  "Gardien-Brigadier",
  "Brigadier",
  "Brigadier-Chef Principal",
  "Chef de Service",
  "Commandant",
];

function ScoreRing({
  score,
  earnedPoints,
  evaluatedMaxPoints,
}: {
  score: number;
  earnedPoints: number;
  evaluatedMaxPoints: number;
}) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const tone =
    score >= 35 ? "#16a34a" : score >= 25 ? "#d97706" : "#dc2626";
  const label =
    score >= 35
      ? "Très satisfaisant"
      : score >= 25
      ? "À consolider"
      : "Insuffisant";

  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-white/15 bg-white/10 backdrop-blur px-4 py-2.5 text-white">
      <div className="relative h-[72px] w-[72px]">
        <svg
          viewBox="0 0 76 76"
          className="h-full w-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="7"
          />
          <circle
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke={tone}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - score / FICHE_MAX_SCORE)}
            style={{
              transition:
                "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1), stroke .4s ease",
            }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className="font-mono text-lg font-extrabold text-white">
            <AnimatedNumber value={score} duration={500} />
          </span>
          <span className="mt-0.5 text-[10px] text-sky-200">
            /{FICHE_MAX_SCORE}
          </span>
        </div>
      </div>
      <div className="text-left">
        <span className="block font-mono text-[10px] uppercase tracking-wider text-sky-200">
          Barème /{FICHE_MAX_SCORE} pts
        </span>
        <span className="block text-xs font-bold text-white mt-0.5">
          {label}
        </span>
        <span className="block font-mono text-[10px] text-sky-200/90 mt-0.5">
          {formatPts(earnedPoints)} / {formatPts(evaluatedMaxPoints)} pts évalués
        </span>
      </div>
    </div>
  );
}

function createInitialCompetencies(): Record<string, CompetencyLevel> {
  const map: Record<string, CompetencyLevel> = {};
  for (const d of COMPETENCY_DOMAINS) {
    map[d.key] = "non_aborde";
  }
  return map;
}

function createInitialBehaviors(): Record<string, BehaviorLevel> {
  const map: Record<string, BehaviorLevel> = {};
  for (const b of BEHAVIOR_CRITERIA) {
    map[b.key] = "satisfaisant";
  }
  return map;
}

export default function VacationReportForm({
  currentUser,
  officers,
  onReportSubmitted,
}: VacationReportFormProps) {
  const trainees = useMemo(() => {
    const tutorById = new Map(
      officers
        .filter((o) => o.hasDiscordTutorRole)
        .map((t) => [t.id, formatGradeRioNomP(t)])
    );
    return officers
      .filter((o) =>
        o.roleType === "stagiaire" &&
        o.stageStatus !== "titularise" &&
        (!currentUser.hasDiscordTutorRole || o.assignedTutorId === currentUser.id)
      )
      .map((st) => ({
        id: st.id,
        grade: st.grade,
        matricule: st.matricule,
        nomP: computeNomP(st),
        displayLabel: formatGradeRioNomP(st),
        firstName: st.firstName,
        lastName: st.lastName,
        stageStatus: st.stageStatus,
        hasAssignedTutor: Boolean(
          st.assignedTutorId && tutorById.has(st.assignedTutorId)
        ),
        assignedTutorLabel: st.assignedTutorId
          ? tutorById.get(st.assignedTutorId) ?? null
          : null,
      }));
  }, [officers, currentUser.hasDiscordTutorRole, currentUser.id]);

  // En-tête fiche
  const [traineeId, setTraineeId] = useState<number>(trainees[0]?.id ?? 0);
  const [evaluatorGrade, setEvaluatorGrade] = useState(
    currentUser?.grade || "Gardien-Brigadier"
  );
  const [evaluatorRio, setEvaluatorRio] = useState(
    currentUser?.matricule || ""
  );
  const [evaluatorName, setEvaluatorName] = useState(
    currentUser ? computeNomP(currentUser) : ""
  );
  const [shiftDate, setShiftDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [vacationLabel, setVacationLabel] = useState("Matinée");
  const [shiftHours, setShiftHours] = useState("08h00 - 16h00");

  // 1. Compétences et connaissances abordées (14 domaines — 36 pts)
  const [competencies, setCompetencies] = useState<
    Record<string, CompetencyLevel>
  >(createInitialCompetencies);

  // 2. Acquis de la vacation
  const [acquiredSummary, setAcquiredSummary] = useState("");
  // 3. Compétences à approfondir
  const [toImproveSummary, setToImproveSummary] = useState("");
  // 4. Situations rencontrées
  const [situationsEncountered, setSituationsEncountered] = useState("");

  // 5. Comportement professionnel (7 critères × 2 pts = 14 pts)
  const [behaviors, setBehaviors] = useState<Record<string, BehaviorLevel>>(
    createInitialBehaviors
  );

  // 6. Appréciation générale + avis global
  const [generalAppreciation, setGeneralAppreciation] = useState("");
  const [recommendation, setRecommendation] = useState<
    "favorable" | "reserve" | "a_renforcer"
  >("favorable");

  // 7. Objectifs pour la prochaine vacation
  const [nextObjectives, setNextObjectives] = useState("");

  // Signature manuscrite
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [signatureResetKey, setSignatureResetKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<{
    referenceCode: string;
    traineeLabel: string;
    score: number;
    transmittedToTutor: string | null;
    webhookDeliveryMode: string | null;
  } | null>(null);

  useEffect(() => {
    if (trainees.length > 0 && !trainees.some((t) => t.id === traineeId)) {
      setTraineeId(trainees[0].id);
    }
  }, [trainees, traineeId]);

  const selectedTrainee = useMemo(
    () => trainees.find((t) => t.id === traineeId) || null,
    [trainees, traineeId]
  );

  const evaluatorPreview = `${evaluatorGrade.trim() || "GRADE"} | ${
    evaluatorRio.trim().toUpperCase() || "RIO"
  } | ${evaluatorName.trim().toUpperCase() || "NOM.P"}`;

  function toggleCompetency(
    key: string,
    level: Exclude<CompetencyLevel, "non_aborde">
  ) {
    setCompetencies((prev) => ({
      ...prev,
      [key]: prev[key] === level ? "non_aborde" : level,
    }));
  }

  // Calcul détaillé du barème (/50 : 36 pts Compétences + 14 pts Comportement)
  const gradingSummary = useMemo(() => {
    let acquis = 0;
    let enCours = 0;
    let nonAcquis = 0;
    let nonMobilise = 0;
    let compEarned = 0;
    let compEvaluatedMax = 0;

    for (const d of COMPETENCY_DOMAINS) {
      const lvl = competencies[d.key] || "non_aborde";
      if (isCompetencyExcludedFromScore(lvl)) {
        if (lvl === "non_mobilise") nonMobilise++;
        continue;
      }
      if (lvl === "acquis") acquis++;
      else if (lvl === "en_cours") enCours++;
      else if (lvl === "non_acquis") nonAcquis++;

      compEvaluatedMax += d.maxPoints;
      compEarned += getCompetencyPoints(lvl, d.maxPoints);
    }

    let behaviorEarned = 0;
    for (const b of BEHAVIOR_CRITERIA) {
      const lvl = behaviors[b.key] || "satisfaisant";
      behaviorEarned += getBehaviorPoints(lvl, b.maxPoints);
    }

    const totalEarned = Number((compEarned + behaviorEarned).toFixed(2));
    const totalEvaluatedMax = compEvaluatedMax + BEHAVIOR_MAX_TOTAL;
    const scoreOutOf50 =
      totalEvaluatedMax > 0
        ? Math.round((totalEarned / totalEvaluatedMax) * FICHE_MAX_SCORE)
        : 0;

    return {
      acquis,
      enCours,
      nonAcquis,
      nonMobilise,
      evaluatedDomainsCount: acquis + enCours + nonAcquis,
      compEarned: Number(compEarned.toFixed(2)),
      compEvaluatedMax,
      behaviorEarned: Number(behaviorEarned.toFixed(2)),
      behaviorMax: BEHAVIOR_MAX_TOTAL,
      totalEarned,
      totalEvaluatedMax,
      scoreOutOf50,
    };
  }, [competencies, behaviors]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessReceipt(null);

    if (!selectedTrainee) {
      setErrorMsg("Veuillez sélectionner un Gardien Stagiaire.");
      return;
    }

    if (
      !evaluatorGrade.trim() ||
      !evaluatorRio.trim() ||
      !evaluatorName.trim()
    ) {
      setErrorMsg(
        "Veuillez renseigner l'identité du Tuteur / Encadrant (GRADE, RIO, NOM.P)."
      );
      return;
    }

    if (gradingSummary.evaluatedDomainsCount === 0) {
      setErrorMsg(
        "Veuillez évaluer au moins un domaine dans « 1. Compétences et connaissances abordées »."
      );
      return;
    }

    if (!generalAppreciation.trim()) {
      setErrorMsg("Veuillez remplir la section « 6. Appréciation générale ».");
      return;
    }

    if (!signatureDataUrl) {
      setErrorMsg(
        "Veuillez signer dans la case « Signature de l'agent rédacteur » avant d'envoyer la fiche."
      );
      return;
    }

    const competencyItems: CompetencyRatingItem[] = COMPETENCY_DOMAINS.map(
      (d) => {
        const level = competencies[d.key] || "non_aborde";
        return {
          key: d.key,
          domain: d.domain,
          level,
          maxPoints: d.maxPoints,
          earnedPoints: getCompetencyPoints(level, d.maxPoints),
        };
      }
    );

    const behaviorItems: BehaviorRatingItem[] = BEHAVIOR_CRITERIA.map((b) => {
      const level = behaviors[b.key] || "satisfaisant";
      return {
        key: b.key,
        criterion: b.criterion,
        level,
        maxPoints: b.maxPoints,
        earnedPoints: getBehaviorPoints(level, b.maxPoints),
      };
    });

    const formData: FicheSuiviData = {
      competencies: competencyItems,
      acquiredSummary: acquiredSummary.trim(),
      toImproveSummary: toImproveSummary.trim(),
      situationsEncountered: situationsEncountered.trim(),
      behaviors: behaviorItems,
      generalAppreciation: generalAppreciation.trim(),
      nextObjectives: nextObjectives.trim(),
      signatureDataUrl,
      competencyPoints: gradingSummary.compEarned,
      competencyEvaluatedMax: gradingSummary.compEvaluatedMax,
      behaviorPoints: gradingSummary.behaviorEarned,
      behaviorMax: gradingSummary.behaviorMax,
      totalEarnedPoints: gradingSummary.totalEarned,
      totalEvaluatedMax: gradingSummary.totalEvaluatedMax,
      maxScale: FICHE_MAX_SCORE,
    };

    const answersCompat: QuestionAnswerItem[] = competencyItems
      .filter((c) => !isCompetencyExcludedFromScore(c.level))
      .map((c, idx) => ({
        questionId: idx + 1,
        category: c.domain,
        prompt: `${c.domain} (/${c.maxPoints} pts)`,
        questionType: "status",
        statusValue:
          c.level === "acquis"
            ? "acquis"
            : c.level === "en_cours"
            ? "en_cours"
            : "a_revoir",
      }));

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluatorGrade: evaluatorGrade.trim(),
          evaluatorRio: evaluatorRio.trim().toUpperCase(),
          evaluatorName: evaluatorName.trim().toUpperCase(),
          traineeId: selectedTrainee.id,
          patrolCallsign: vacationLabel.trim() || "Vacation",
          sector: "Police Municipale",
          shiftDate,
          shiftHours: shiftHours.trim(),
          incidentsSummary: situationsEncountered.trim(),
          generalObservation: generalAppreciation.trim(),
          recommendation,
          overallScore: gradingSummary.scoreOutOf50,
          answers: answersCompat,
          formData,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          data.error || "Impossible de transmettre la fiche de suivi."
        );
        return;
      }

      setSuccessReceipt({
        referenceCode: data.report.referenceCode,
        traineeLabel: selectedTrainee.displayLabel,
        score: data.report.overallScore,
        transmittedToTutor: data.transmittedToTutor,
        webhookDeliveryMode: data.webhookDeliveryMode,
      });

      setCompetencies(createInitialCompetencies());
      setAcquiredSummary("");
      setToImproveSummary("");
      setSituationsEncountered("");
      setBehaviors(createInitialBehaviors());
      setGeneralAppreciation("");
      setNextObjectives("");
      setSignatureDataUrl(null);
      setSignatureResetKey((k) => k + 1);

      if (onReportSubmitted) {
        await onReportSubmitted();
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErrorMsg("Erreur réseau lors de la transmission de la fiche.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Bannière confirmation après envoi */}
      {successReceipt && (
        <div className="animate-pop rounded-2xl bg-emerald-50 border border-emerald-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="check-burst shrink-0 mt-0.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            </span>
            <div className="space-y-1 text-sm text-emerald-950">
              <p className="font-bold text-base">
                Fiche de suivi {successReceipt.referenceCode} signée et transmise
                ({successReceipt.score}/{FICHE_MAX_SCORE}) !
              </p>
              <p>
                Stagiaire évalué :{" "}
                <strong className="font-mono">
                  {successReceipt.traineeLabel}
                </strong>
              </p>
              {successReceipt.transmittedToTutor ? (
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-800 pt-0.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-300">
                    <UserCheck className="w-3.5 h-3.5" />
                    Déposée dans l&apos;espace personnel de{" "}
                    {successReceipt.transmittedToTutor}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-100 text-sky-900 border border-sky-300">
                    <Webhook className="w-3.5 h-3.5" />
                    {successReceipt.webhookDeliveryMode === "discord_live" || successReceipt.webhookDeliveryMode === "discord_bot_live"
                      ? "Notification envoyée sur Discord"
                      : successReceipt.webhookDeliveryMode === "erreur_webhook"
                      ? "Erreur d'envoi Discord"
                      : "Enregistré sur le site — Discord non confirmé"}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-amber-800 bg-amber-100/80 border border-amber-200 px-3 py-1 rounded-lg inline-block mt-1">
                  Ce stagiaire n&apos;a pas encore de tuteur associé : la fiche est
                  archivée et sera transmise dès son association au tableau.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSuccessReceipt(null)}
            className="text-xs font-semibold text-emerald-800 hover:underline shrink-0 cursor-pointer"
          >
            Fermer
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="animate-pop rounded-xl bg-red-50 border border-red-200 p-4 flex items-center gap-3 text-sm text-red-800">
          <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
          <span className="font-medium">{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* DOCUMENT OFFICIEL — EN-TÊTE FICHE DE SUIVI */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="pm-tricolore-bar h-1.5 w-full" />
          <div className="bg-[#0B1F3A] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <LogoPlate badgeHeight={42} cnfptHeight={28} />
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                  FICHE DE SUIVI – GARDIEN STAGIAIRE
                </h2>
                <p className="text-xs font-mono uppercase tracking-widest text-sky-300 mt-0.5">
                  POLICE MUNICIPALE – ÉVALUATION PAR VACATION • BARÈME /
                  {FICHE_MAX_SCORE} PTS
                </p>
                <p className="text-[11px] text-slate-300 mt-1">
                  Compétences : <strong>/{COMPETENCY_MAX_TOTAL} pts</strong> (8
                  domaines /3 pts + 6 domaines /2 pts) · Comportement :{" "}
                  <strong>/{BEHAVIOR_MAX_TOTAL} pts</strong> (7 critères /2 pts)
                </p>
              </div>
            </div>

            <ScoreRing
              score={gradingSummary.scoreOutOf50}
              earnedPoints={gradingSummary.totalEarned}
              evaluatedMaxPoints={gradingSummary.totalEvaluatedMax}
            />
          </div>

          {/* CHAMPS D'EN-TÊTE DE LA FICHE */}
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Stagiaire */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                    Stagiaire *
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">
                    {trainees.length} stagiaire(s) enregistré(s)
                  </span>
                </div>

                {trainees.length === 0 ? (
                  <div className="p-5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                    <p className="font-bold">
                      Aucun Gardien Stagiaire enregistré pour le moment.
                    </p>
                    <p>
                      Le Responsable du Pôle Recrutement doit ajouter les
                      stagiaires (<code>GRADE | RIO | NOM.P</code>) dans
                      l&apos;onglet <strong>Gestion des stagiaires</strong>.
                    </p>
                  </div>
                ) : (
                  <>
                    <select
                      required
                      value={traineeId}
                      onChange={(e) => setTraineeId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm font-mono font-bold text-[#0B1F3A] focus:border-[#1D63B8] focus:bg-white focus:outline-none"
                    >
                      {trainees.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.displayLabel}
                          {st.assignedTutorLabel
                            ? ` — Tuteur : ${st.assignedTutorLabel}`
                            : " — (Sans tuteur)"}
                        </option>
                      ))}
                    </select>

                    {selectedTrainee && (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
                          selectedTrainee.hasAssignedTutor
                            ? "bg-sky-50/70 border-sky-200 text-[#0B1F3A]"
                            : "bg-amber-50 border-amber-200 text-amber-900"
                        }`}
                      >
                        <div>
                          <span className="text-[10px] font-mono uppercase text-slate-500 block">
                            Destinataire automatique (Espace perso + Webhook)
                          </span>
                          <strong className="font-mono">
                            {selectedTrainee.assignedTutorLabel ||
                              "Aucun tuteur associé pour le moment"}
                          </strong>
                        </div>
                        <Webhook className="w-4 h-4 text-[#1D63B8] shrink-0" />
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Tuteur / Encadrant */}
              <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                    Tuteur / Encadrant (Agent rédacteur) *
                  </span>
                  <span className="text-[10px] font-mono text-[#1D63B8] font-bold">
                    GRADE | RIO | NOM.P
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                      Grade *
                    </label>
                    <input
                      type="text"
                      required
                      value={evaluatorGrade}
                      onChange={(e) => setEvaluatorGrade(e.target.value)}
                      placeholder="Gardien-Brigadier"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                      RIO *
                    </label>
                    <input
                      type="text"
                      required
                      value={evaluatorRio}
                      onChange={(e) =>
                        setEvaluatorRio(e.target.value.toUpperCase())
                      }
                      placeholder="Ex: 458912"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
                      NOM.P *
                    </label>
                    <input
                      type="text"
                      required
                      value={evaluatorName}
                      onChange={(e) =>
                        setEvaluatorName(e.target.value.toUpperCase())
                      }
                      placeholder="Ex: DUPONT.J"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {GRADE_PRESETS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setEvaluatorGrade(g)}
                      className={`text-[10px] px-2 py-0.5 rounded border transition cursor-pointer ${
                        evaluatorGrade === g
                          ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Date • Vacation • Horaires */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#1D63B8]" />
                    Date *
                  </span>
                </label>
                <input
                  type="date"
                  required
                  value={shiftDate}
                  onChange={(e) => setShiftDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Vacation *
                </label>
                <input
                  type="text"
                  required
                  value={vacationLabel}
                  onChange={(e) => setVacationLabel(e.target.value)}
                  placeholder="Ex: Matinée / Soirée / PM-Alpha 01"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {VACATION_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setVacationLabel(v)}
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border transition cursor-pointer ${
                        vacationLabel === v
                          ? "bg-[#1D63B8] text-white border-[#1D63B8]"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#1D63B8]" />
                    Horaires *
                  </span>
                </label>
                <input
                  type="text"
                  required
                  value={shiftHours}
                  onChange={(e) => setShiftHours(e.target.value)}
                  placeholder="Ex: 08h00 - 16h00"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 1. COMPÉTENCES ET CONNAISSANCES ABORDÉES (36 POINTS) */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A] flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-[#1D63B8]" />
                  <span>1. Compétences et connaissances abordées</span>
                </h3>
                <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#0B1F3A] text-white">
                  Barème : {COMPETENCY_MAX_TOTAL} pts
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Chaque domaine est noté sur <strong>2 pts</strong> ou{" "}
                <strong>3 pts</strong> : <strong>Acquis</strong> = totalité des
                points · <strong>En cours</strong> = moitié des points ·{" "}
                <strong>Non acquis</strong> = 0 pt. (Cliquez à nouveau sur une
                case pour la décocher.) <strong>Non mobilisé</strong> est exclu
                du calcul et du barème.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-[#0B1F3A] border border-sky-200 font-extrabold">
                Score : {formatPts(gradingSummary.compEarned)} /{" "}
                {formatPts(gradingSummary.compEvaluatedMax)} pts
              </span>
              <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                {gradingSummary.acquis} Acquis
              </span>
              <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                {gradingSummary.enCours} En cours
              </span>
              <span className="px-2 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 font-bold">
                {gradingSummary.nonAcquis} Non acquis
              </span>
              <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 font-bold">
                {gradingSummary.nonMobilise} Non mobilisé
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3.5 px-5">Domaine</th>
                  <th className="py-3.5 px-3 text-center w-24">Barème</th>
                  <th className="py-3.5 px-3 text-center w-28">Acquis</th>
                  <th className="py-3.5 px-3 text-center w-28">En cours</th>
                  <th className="py-3.5 px-3 text-center w-28">Non acquis</th>
                  <th className="py-3.5 px-3 text-center w-32">Non mobilisé</th>
                  <th className="py-3.5 px-4 text-right w-24">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {COMPETENCY_DOMAINS.map((item, idx) => {
                  const val = competencies[item.key];
                  const halfPts = item.maxPoints / 2;
                  const earned = getCompetencyPoints(val, item.maxPoints);

                  return (
                    <tr
                      key={item.key}
                      className={`transition ${
                        idx % 2 === 0 ? "bg-white" : "bg-slate-50/40"
                      } hover:bg-sky-50/40`}
                    >
                      <td className="py-3 px-5 font-medium text-slate-900">
                        {item.domain}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                            item.maxPoints === 3
                              ? "bg-sky-50 text-[#1D63B8] border-sky-200"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          /{item.maxPoints} pts
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`${item.domain} : Acquis (${item.maxPoints} pts)`}
                            aria-pressed={val === "acquis"}
                            onClick={() => toggleCompetency(item.key, "acquis")}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 transition cursor-pointer ${
                              val === "acquis"
                                ? "bg-emerald-600 border-emerald-600 text-white shadow-sm scale-105"
                                : "bg-white border-slate-300 text-transparent hover:border-emerald-400"
                            }`}
                          >
                            <Check className="w-4 h-4" strokeWidth={3} />
                          </button>
                          <span className="font-mono text-[10px] text-slate-400">
                            {item.maxPoints} pts
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`${item.domain} : En cours (${formatPts(halfPts)} pt)`}
                            aria-pressed={val === "en_cours"}
                            onClick={() =>
                              toggleCompetency(item.key, "en_cours")
                            }
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 transition cursor-pointer ${
                              val === "en_cours"
                                ? "bg-amber-500 border-amber-500 text-white shadow-sm scale-105"
                                : "bg-white border-slate-300 text-transparent hover:border-amber-400"
                            }`}
                          >
                            <Minus className="w-4 h-4" strokeWidth={3} />
                          </button>
                          <span className="font-mono text-[10px] text-slate-400">
                            {formatPts(halfPts)} pt
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`${item.domain} : Non acquis (0 pt)`}
                            aria-pressed={val === "non_acquis"}
                            onClick={() =>
                              toggleCompetency(item.key, "non_acquis")
                            }
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 transition cursor-pointer ${
                              val === "non_acquis"
                                ? "bg-red-600 border-red-600 text-white shadow-sm scale-105"
                                : "bg-white border-slate-300 text-transparent hover:border-red-400"
                            }`}
                          >
                            <X className="w-4 h-4" strokeWidth={3} />
                          </button>
                          <span className="font-mono text-[10px] text-slate-400">
                            0 pt
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`${item.domain} : Non mobilisé (hors barème)`}
                            aria-pressed={val === "non_mobilise"}
                            onClick={() => toggleCompetency(item.key, "non_mobilise")}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 transition cursor-pointer ${
                              val === "non_mobilise"
                                ? "bg-slate-600 border-slate-600 text-white shadow-sm scale-105"
                                : "bg-white border-slate-300 text-transparent hover:border-slate-500"
                            }`}
                          >
                            <Ban className="w-4 h-4" strokeWidth={2.5} />
                          </button>
                          <span className="font-mono text-[10px] text-slate-400">
                            Hors barème
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-bold">
                        {isCompetencyExcludedFromScore(val) ? (
                          <span className="text-slate-300">—</span>
                        ) : (
                          <span
                            className={
                              val === "acquis"
                                ? "text-emerald-700"
                                : val === "en_cours"
                                ? "text-amber-700"
                                : "text-red-600"
                            }
                          >
                            {formatPts(earned)}/{item.maxPoints}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#0B1F3A]/5 border-t-2 border-slate-200 text-xs font-bold text-[#0B1F3A]">
                  <td colSpan={5} className="py-3 px-5">
                    Sous-total Section 1 — Compétences évaluées (
                    {gradingSummary.evaluatedDomainsCount} /{" "}
                    {COMPETENCY_DOMAINS.length} domaines abordés)
                  </td>
                  <td colSpan={2} className="py-3 px-4 text-right font-mono">
                    {formatPts(gradingSummary.compEarned)} /{" "}
                    {formatPts(gradingSummary.compEvaluatedMax)} pts{" "}
                    <span className="text-slate-400 font-normal">
                      (max {COMPETENCY_MAX_TOTAL})
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* SECTIONS 2, 3, 4 : ACQUIS, À APPROFONDIR, SITUATIONS RENCONTRÉES */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-2.5">
            <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span>2. Acquis de la vacation</span>
            </h3>
            <p className="text-xs text-slate-500">
              Quelles nouvelles connaissances ou compétences le stagiaire
              a-t-il acquises aujourd&apos;hui ?
            </p>
            <textarea
              rows={4}
              value={acquiredSummary}
              onChange={(e) => setAcquiredSummary(e.target.value)}
              placeholder="Décrivez les acquis constatés durant la vacation..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-2.5">
            <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Target className="w-4 h-4 text-amber-600" />
              <span>3. Compétences à approfondir</span>
            </h3>
            <p className="text-xs text-slate-500">
              Quels sont les points qui nécessitent encore un accompagnement ou
              un entraînement ?
            </p>
            <textarea
              rows={4}
              value={toImproveSummary}
              onChange={(e) => setToImproveSummary(e.target.value)}
              placeholder="Indiquez les points à travailler lors des prochaines vacations..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-2.5">
            <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#1D63B8]" />
              <span>4. Situations rencontrées</span>
            </h3>
            <p className="text-xs text-slate-500">
              Interventions, missions, observations ou situations particulières
              :
            </p>
            <textarea
              rows={4}
              value={situationsEncountered}
              onChange={(e) => setSituationsEncountered(e.target.value)}
              placeholder="Contrôles routiers, sécurisation, médiation, verbalisations..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:bg-white focus:outline-none"
            />
          </div>
        </section>

        {/* 5. COMPORTEMENT PROFESSIONNEL (14 POINTS : 7 × 2 PTS) */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A] flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#1D63B8]" />
                  <span>5. Comportement professionnel</span>
                </h3>
                <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#0B1F3A] text-white">
                  Barème : {BEHAVIOR_MAX_TOTAL} pts (7 × 2 pts)
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Chaque critère est noté sur <strong>2 pts</strong> : Exemplaire
                (2 pts) · Satisfaisant (1,5 pt) · À améliorer (0,5 pt) ·
                Insuffisant (0 pt).
              </p>
            </div>

            <span className="font-mono text-xs font-extrabold px-3 py-1.5 rounded-xl bg-sky-50 text-[#0B1F3A] border border-sky-200">
              Sous-total : {formatPts(gradingSummary.behaviorEarned)} /{" "}
              {BEHAVIOR_MAX_TOTAL} pts
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {BEHAVIOR_CRITERIA.map((item) => {
              const currentLevel = behaviors[item.key] || "satisfaisant";
              const earned = getBehaviorPoints(currentLevel, item.maxPoints);

              return (
                <div
                  key={item.key}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                      /{item.maxPoints} pts
                    </span>
                    <span className="font-semibold text-sm text-slate-900">
                      {item.criterion}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(
                      [
                        "exemplaire",
                        "satisfaisant",
                        "a_ameliorer",
                        "insuffisant",
                      ] as const
                    ).map((lvl) => {
                      const meta = BEHAVIOR_LEVEL_META[lvl];
                      const active = currentLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            setBehaviors((prev) => ({
                              ...prev,
                              [item.key]: lvl,
                            }))
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1 ${
                            active
                              ? meta.activeCls
                              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <span>{meta.label}</span>
                          <span
                            className={`font-mono text-[10px] ${
                              active ? "opacity-90" : "text-slate-400"
                            }`}
                          >
                            ({formatPts(meta.pointsOn2)})
                          </span>
                        </button>
                      );
                    })}

                    <span className="ml-1 min-w-[46px] text-right font-mono text-xs font-extrabold text-[#0B1F3A]">
                      {formatPts(earned)}/{item.maxPoints}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 6. APPRÉCIATION GÉNÉRALE & 7. OBJECTIFS PROCHAINE VACATION */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div className="space-y-3">
            <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A]">
              6. Appréciation générale du tuteur / encadrant *
            </h3>
            <p className="text-xs text-slate-500">
              Appréciation libre sur le déroulement de la vacation, le
              comportement, les progrès et le niveau général du stagiaire.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: "favorable",
                    title: "Avis Favorable",
                    desc: "Vacation réussie, progression conforme.",
                    activeRing:
                      "border-emerald-600 bg-emerald-50 text-emerald-950",
                  },
                  {
                    id: "reserve",
                    title: "Favorable avec réserves",
                    desc: "Points à consolider avec le tuteur.",
                    activeRing: "border-amber-500 bg-amber-50 text-amber-950",
                  },
                  {
                    id: "a_renforcer",
                    title: "À renforcer",
                    desc: "Suivi prioritaire nécessaire.",
                    activeRing: "border-red-600 bg-red-50 text-red-950",
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRecommendation(item.id)}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                    recommendation === item.id
                      ? `${item.activeRing} ring-2 ring-offset-1 ring-slate-200`
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <p className="font-bold text-xs sm:text-sm">{item.title}</p>
                  <p className="text-[11px] opacity-80 mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              required
              value={generalAppreciation}
              onChange={(e) => setGeneralAppreciation(e.target.value)}
              placeholder="Rédigez votre appréciation complète sur la vacation du Gardien Stagiaire..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="space-y-2 pt-4 border-t border-slate-100">
            <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A]">
              7. Objectifs pour la prochaine vacation
            </h3>
            <textarea
              rows={3}
              value={nextObjectives}
              onChange={(e) => setNextObjectives(e.target.value)}
              placeholder="Définissez les objectifs concrets à travailler lors de la prochaine vacation..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:bg-white focus:outline-none"
            />
          </div>

          {/* SIGNATURE MANUSCRITE DE L'AGENT RÉDACTEUR */}
          <div className="pt-5 border-t border-slate-200">
            <SignaturePad
              key={signatureResetKey}
              signerLabel={evaluatorPreview}
              value={signatureDataUrl}
              onChange={setSignatureDataUrl}
            />
          </div>

          {/* RÉCAPITULATIF DU BARÈME + BOUTON ENVOI */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-3 font-mono">
                <span>
                  Compétences :{" "}
                  <strong className="text-slate-900">
                    {formatPts(gradingSummary.compEarned)}/
                    {formatPts(gradingSummary.compEvaluatedMax)}
                  </strong>{" "}
                  <span className="text-slate-400">
                    (/{COMPETENCY_MAX_TOTAL})
                  </span>
                </span>
                <span>•</span>
                <span>
                  Comportement :{" "}
                  <strong className="text-slate-900">
                    {formatPts(gradingSummary.behaviorEarned)}/
                    {BEHAVIOR_MAX_TOTAL}
                  </strong>
                </span>
                <span>•</span>
                <span className="text-sm font-extrabold text-[#1D63B8]">
                  Note finale : {gradingSummary.scoreOutOf50}/{FICHE_MAX_SCORE}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Total brut : {formatPts(gradingSummary.totalEarned)} /{" "}
                {formatPts(gradingSummary.totalEvaluatedMax)} pts évalués
                {gradingSummary.totalEvaluatedMax < FICHE_MAX_SCORE
                  ? ` (ramené automatiquement sur ${FICHE_MAX_SCORE} pts)`
                  : ""}
                .
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || trainees.length === 0}
              className="btn-shine inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#0B1F3A] hover:bg-[#153259] disabled:opacity-50 text-white font-bold text-sm shadow-md transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>
                {submitting
                  ? "Transmission en cours..."
                  : "Signer & Transmettre la Fiche de Suivi"}
              </span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
