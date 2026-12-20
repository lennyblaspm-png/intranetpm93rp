"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Award, CheckCircle2, GraduationCap, Send, ShieldAlert } from "lucide-react";
import type { OfficerDTO } from "@/types/panel";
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
  type BehaviorLevel,
  type CompetencyLevel,
} from "@/lib/ficheSuiviConstants";
import SignaturePad from "./SignaturePad";

interface FinalTitularisationFormProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  initialTraineeId?: number | null;
  onReportSubmitted?: () => Promise<void>;
}

const FINAL_COMPETENCY_LEVELS: Array<{ value: CompetencyLevel; label: string }> = [
  { value: "acquis", label: "Acquis" },
  { value: "en_cours", label: "En cours" },
  { value: "non_acquis", label: "Non acquis" },
  { value: "non_mobilise", label: "Non mobilisé" },
];

function initialCompetencies(): Record<string, CompetencyLevel> {
  return Object.fromEntries(COMPETENCY_DOMAINS.map((item) => [item.key, "non_aborde"])) as Record<string, CompetencyLevel>;
}

function initialBehaviors(): Record<string, BehaviorLevel> {
  return Object.fromEntries(BEHAVIOR_CRITERIA.map((item) => [item.key, "satisfaisant"])) as Record<string, BehaviorLevel>;
}

export default function FinalTitularisationForm({
  currentUser,
  officers,
  initialTraineeId,
  onReportSubmitted,
}: FinalTitularisationFormProps) {
  const trainees = useMemo(
    () => officers
      .filter((officer) => (officer.roleType === "stagiaire" || officer.hasDiscordTraineeRole) && officer.stageStatus !== "titularise")
      .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr")),
    [officers]
  );
  const [traineeId, setTraineeId] = useState(initialTraineeId ?? trainees[0]?.id ?? 0);
  const [evaluationDate, setEvaluationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [competencies, setCompetencies] = useState<Record<string, CompetencyLevel>>(initialCompetencies);
  const [behaviors, setBehaviors] = useState<Record<string, BehaviorLevel>>(initialBehaviors);
  const [recommendation, setRecommendation] = useState<"favorable" | "reserve" | "a_renforcer">("favorable");
  const [appreciation, setAppreciation] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ referenceCode: string; score: number; published: boolean; forumError: string | null } | null>(null);

  useEffect(() => {
    if (initialTraineeId && trainees.some((trainee) => trainee.id === initialTraineeId)) {
      setTraineeId(initialTraineeId);
    } else if (!trainees.some((trainee) => trainee.id === traineeId)) {
      setTraineeId(trainees[0]?.id ?? 0);
    }
  }, [initialTraineeId, traineeId, trainees]);

  const trainee = trainees.find((item) => item.id === traineeId) ?? null;
  const completeCompetencies = COMPETENCY_DOMAINS.every((item) => competencies[item.key] !== "non_aborde");
  const score = useMemo(() => {
    const competencyPoints = COMPETENCY_DOMAINS.reduce((sum, item) => sum + getCompetencyPoints(competencies[item.key], item.maxPoints), 0);
    const competencyMax = COMPETENCY_DOMAINS.reduce((sum, item) => sum + (competencies[item.key] === "non_mobilise" ? 0 : item.maxPoints), 0);
    const behaviorPoints = BEHAVIOR_CRITERIA.reduce((sum, item) => sum + getBehaviorPoints(behaviors[item.key], item.maxPoints), 0);
    const total = competencyPoints + behaviorPoints;
    const totalMax = competencyMax + BEHAVIOR_MAX_TOTAL;
    return {
      competencyPoints,
      competencyMax,
      behaviorPoints,
      total,
      totalMax,
      outOf50: totalMax ? Math.round((total / totalMax) * FICHE_MAX_SCORE) : 0,
    };
  }, [behaviors, competencies]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setReceipt(null);
    if (!trainee) return setError("Sélectionnez un Gardien Stagiaire.");
    if (!completeCompetencies) return setError("Évaluez chaque domaine de compétence ou indiquez « Non mobilisé ».");
    if (!appreciation.trim()) return setError("Rédigez l’appréciation finale de titularisation.");
    if (!signature) return setError("Signez la trame finale avant de la transmettre.");

    const competencyItems: CompetencyRatingItem[] = COMPETENCY_DOMAINS.map((item) => ({
      key: item.key,
      domain: item.domain,
      level: competencies[item.key],
      maxPoints: item.maxPoints,
      earnedPoints: getCompetencyPoints(competencies[item.key], item.maxPoints),
    }));
    const behaviorItems: BehaviorRatingItem[] = BEHAVIOR_CRITERIA.map((item) => ({
      key: item.key,
      criterion: item.criterion,
      level: behaviors[item.key],
      maxPoints: item.maxPoints,
      earnedPoints: getBehaviorPoints(behaviors[item.key], item.maxPoints),
    }));
    const formData: FicheSuiviData = {
      evaluationType: "titularisation_finale",
      competencies: competencyItems,
      acquiredSummary: "",
      toImproveSummary: "",
      situationsEncountered: "",
      behaviors: behaviorItems,
      generalAppreciation: appreciation.trim(),
      nextObjectives: "",
      signatureDataUrl: signature,
      competencyPoints: score.competencyPoints,
      competencyEvaluatedMax: score.competencyMax,
      behaviorPoints: score.behaviorPoints,
      behaviorMax: BEHAVIOR_MAX_TOTAL,
      totalEarnedPoints: score.total,
      totalEvaluatedMax: score.totalMax,
      maxScale: FICHE_MAX_SCORE,
    };
    const answers: QuestionAnswerItem[] = competencyItems.map((item, index) => ({
      questionId: index + 1,
      category: item.domain,
      prompt: `${item.domain} (/${item.maxPoints} pts)`,
      questionType: "status",
      statusValue: item.level === "acquis" ? "acquis" : item.level === "en_cours" ? "en_cours" : "a_revoir",
    }));

    setSending(true);
    try {
      const response = await apiFetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluationType: "titularisation_finale",
          evaluatorGrade: currentUser.grade,
          evaluatorRio: currentUser.matricule,
          evaluatorName: computeNomP(currentUser),
          traineeId: trainee.id,
          shiftDate: evaluationDate,
          generalObservation: appreciation.trim(),
          recommendation,
          overallScore: score.outOf50,
          answers,
          formData,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "La trame finale n’a pas pu être transmise.");
        return;
      }
      setReceipt({
        referenceCode: data.report.referenceCode,
        score: data.report.overallScore,
        published: Boolean(data.forumDelivery),
        forumError: data.forumError,
      });
      setCompetencies(initialCompetencies());
      setBehaviors(initialBehaviors());
      setAppreciation("");
      setSignature(null);
      await onReportSubmitted?.();
    } catch {
      setError("Erreur réseau lors de la transmission de la trame finale.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      {receipt && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
          <div className="flex items-center gap-2 font-bold"><CheckCircle2 size={19} /> Trame finale enregistrée — {receipt.referenceCode} · {receipt.score}/{FICHE_MAX_SCORE}</div>
          <p className="mt-1 text-sm">{receipt.published ? "La fiche a aussi été publiée dans le forum de suivi du stagiaire." : `La fiche est enregistrée, mais la publication forum a échoué : ${receipt.forumError || "erreur Discord"}`}</p>
        </div>
      )}
      {error && <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"><ShieldAlert size={18} />{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-5">
        <header className="rounded-2xl bg-[#0B1F3A] p-6 text-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="text-[10px] font-mono font-bold tracking-[.16em] text-sky-300">ÉVALUATION DÉFINITIVE</p>
              <h2 className="mt-1 text-xl font-extrabold">Trame finale de titularisation</h2>
              <p className="mt-1 text-xs text-slate-300">Compétences, comportement professionnel et avis final — barème /{FICHE_MAX_SCORE}</p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-center">
              <span className="block text-[10px] font-mono uppercase text-sky-200">Note finale</span>
              <strong className="font-mono text-2xl">{score.outOf50}/{FICHE_MAX_SCORE}</strong>
            </div>
          </div>
        </header>

        <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-3">
          <label className="space-y-1.5 text-xs font-bold text-slate-700">
            <span className="flex items-center gap-1.5"><GraduationCap size={15} /> Gardien Stagiaire</span>
            <select required value={traineeId} onChange={(event) => setTraineeId(Number(event.target.value))} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-900">
              {trainees.length === 0 && <option value={0}>Aucun stagiaire disponible</option>}
              {trainees.map((item) => <option key={item.id} value={item.id}>{formatGradeRioNomP(item)}</option>)}
            </select>
          </label>
          <label className="space-y-1.5 text-xs font-bold text-slate-700">
            <span>Date de l’évaluation finale</span>
            <input required type="date" value={evaluationDate} onChange={(event) => setEvaluationDate(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900" />
          </label>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-600">
            <span className="block font-bold text-slate-800">Agent évaluateur</span>
            <span>{formatGradeRioNomP(currentUser)}</span>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-[#0B1F3A]">1. Compétences et connaissances</h3>
              <span className="rounded-lg bg-blue-50 px-3 py-1 font-mono text-xs font-bold text-blue-900">{formatPts(score.competencyPoints)}/{formatPts(score.competencyMax)} points évalués</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Évaluez chaque domaine ou indiquez « Non mobilisé ».</p>
          </div>
          <div className="divide-y divide-slate-100">
            {COMPETENCY_DOMAINS.map((item) => (
              <label key={item.key} className="grid gap-2 px-5 py-3 text-sm sm:grid-cols-[1fr_auto_auto] sm:items-center">
                <span className="font-medium text-slate-800">{item.domain} <small className="text-slate-400">/{item.maxPoints}</small></span>
                <select value={competencies[item.key]} onChange={(event) => setCompetencies((previous) => ({ ...previous, [item.key]: event.target.value as CompetencyLevel }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                  <option value="non_aborde">À évaluer</option>
                  {FINAL_COMPETENCY_LEVELS.map((level) => <option key={level.value} value={level.value}>{level.label}</option>)}
                </select>
                <span className="min-w-16 text-right font-mono text-xs font-bold text-blue-900">{formatPts(getCompetencyPoints(competencies[item.key], item.maxPoints))}/{item.maxPoints}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <h3 className="flex items-center gap-2 font-bold text-[#0B1F3A]"><Award size={18} className="text-blue-700" />2. Comportement professionnel</h3>
            <span className="rounded-lg bg-blue-50 px-3 py-1 font-mono text-xs font-bold text-blue-900">{formatPts(score.behaviorPoints)}/{BEHAVIOR_MAX_TOTAL} points</span>
          </div>
          {BEHAVIOR_CRITERIA.map((item) => (
            <div key={item.key} className="flex flex-col gap-2 border-b border-slate-100 pb-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium text-slate-800">{item.criterion}</span>
              <select value={behaviors[item.key]} onChange={(event) => setBehaviors((previous) => ({ ...previous, [item.key]: event.target.value as BehaviorLevel }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                {(Object.keys(BEHAVIOR_LEVEL_META) as BehaviorLevel[]).map((level) => <option key={level} value={level}>{BEHAVIOR_LEVEL_META[level].label} — {formatPts(getBehaviorPoints(level, item.maxPoints))}/{item.maxPoints}</option>)}
              </select>
            </div>
          ))}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-bold text-[#0B1F3A]">3. Avis final de titularisation</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {([
              { id: "favorable", label: "Favorable à la titularisation", color: "border-emerald-300 bg-emerald-50 text-emerald-950" },
              { id: "reserve", label: "Favorable avec réserves", color: "border-amber-300 bg-amber-50 text-amber-950" },
              { id: "a_renforcer", label: "Avis défavorable", color: "border-red-300 bg-red-50 text-red-950" },
            ] as const).map((item) => (
              <button key={item.id} type="button" aria-pressed={recommendation === item.id} onClick={() => setRecommendation(item.id)} className={`rounded-xl border p-3 text-left text-xs font-bold ${recommendation === item.id ? item.color : "border-slate-200 bg-white text-slate-600"}`}>
                {item.label}
              </button>
            ))}
          </div>
          <textarea required rows={5} value={appreciation} onChange={(event) => setAppreciation(event.target.value)} placeholder="Rédigez l’appréciation motivant l’avis final de titularisation…" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none" />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <SignaturePad signerLabel={computeNomP(currentUser)} value={signature} onChange={setSignature} />
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs text-slate-600">
            <span className="font-semibold">Compétences {formatPts(score.competencyPoints)}/{COMPETENCY_MAX_TOTAL}</span> · <span className="font-semibold">Comportement {formatPts(score.behaviorPoints)}/{BEHAVIOR_MAX_TOTAL}</span>
            <p className="mt-1 text-base font-extrabold text-[#0B1F3A]">Résultat : {score.outOf50}/{FICHE_MAX_SCORE}</p>
          </div>
          <button type="submit" disabled={sending || !trainee} className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">
            <Send size={16} />{sending ? "Transmission en cours…" : "Signer et transmettre l’évaluation finale"}
          </button>
        </div>
      </form>
    </div>
  );
}
