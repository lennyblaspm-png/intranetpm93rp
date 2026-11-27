"use client";

import React from "react";
import { Ban, Check, Minus, X, PenTool } from "lucide-react";
import type { VacationReportDTO } from "@/types/panel";
import {
  BEHAVIOR_LEVEL_META,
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
} from "@/lib/ficheSuiviConstants";

interface FicheSuiviDetailProps {
  report: VacationReportDTO;
  traineeDisplay: string;
  evaluatorDisplay: string;
}

export default function FicheSuiviDetail({
  report,
  traineeDisplay,
  evaluatorDisplay,
}: FicheSuiviDetailProps) {
  const f = report.formDataJson;

  if (!f) {
    return (
      <div className="space-y-3 text-xs">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-1.5">
          <p>
            <strong>Interventions :</strong> {report.incidentsSummary}
          </p>
          <p>
            <strong>Observation générale :</strong> {report.generalObservation}
          </p>
        </div>
        {report.answersJson.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {report.answersJson.map((ans, i) => (
              <span
                key={i}
                className="text-[11px] bg-white border border-slate-200 px-2.5 py-1 rounded-md text-slate-700"
              >
                <strong>{ans.category} :</strong>{" "}
                {ans.questionType === "status"
                  ? ans.statusValue === "acquis"
                    ? "Acquis"
                    : ans.statusValue === "en_cours"
                    ? "En cours"
                    : "Non acquis"
                  : `${ans.ratingScore}/5`}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  const acquisCount = f.competencies.filter((c) => c.level === "acquis").length;
  const enCoursCount = f.competencies.filter(
    (c) => c.level === "en_cours"
  ).length;
  const nonAcquisCount = f.competencies.filter(
    (c) => c.level === "non_acquis"
  ).length;

  const compEarned =
    f.competencyPoints ??
    f.competencies.reduce((sum, c) => {
      const mx = c.maxPoints ?? getCompetencyMaxByKey(c.key);
      return (
        sum +
        (c.earnedPoints ??
          getCompetencyPoints(c.level as CompetencyLevel, mx))
      );
    }, 0);

  const compEvalMax =
    f.competencyEvaluatedMax ??
    f.competencies.reduce((sum, c) => {
      if (isCompetencyExcludedFromScore(c.level)) return sum;
      return sum + (c.maxPoints ?? getCompetencyMaxByKey(c.key));
    }, 0);

  const behavEarned =
    f.behaviorPoints ??
    f.behaviors.reduce((sum, b) => {
      const mx = b.maxPoints ?? getBehaviorMaxByKey(b.key);
      return (
        sum +
        (b.earnedPoints ?? getBehaviorPoints(b.level as BehaviorLevel, mx))
      );
    }, 0);

  const behavMax = f.behaviorMax ?? BEHAVIOR_MAX_TOTAL;
  const maxScale = f.maxScale ?? FICHE_MAX_SCORE;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs text-xs text-slate-800">
      {/* En-tête fiche officielle */}
      <div className="bg-[#0B1F3A] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold tracking-wide text-xs sm:text-sm">
            FICHE DE SUIVI – GARDIEN STAGIAIRE
          </p>
          <p className="text-[10px] font-mono text-sky-200">
            POLICE MUNICIPALE – ÉVALUATION PAR VACATION • {report.referenceCode}{" "}
            • BARÈME /{maxScale} PTS
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
          <span className="px-2.5 py-0.5 rounded bg-sky-500/30 text-white border border-sky-400/40 font-extrabold">
            {report.overallScore}/{maxScale}
          </span>
          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
            {acquisCount} Acquis
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/30">
            {enCoursCount} En cours
          </span>
          <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-200 border border-red-400/30">
            {nonAcquisCount} Non acquis
          </span>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {/* Méta en-tête */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-[11px]">
          <div>
            <span className="text-slate-400 block text-[10px]">Stagiaire</span>
            <strong className="text-[#0B1F3A]">{traineeDisplay}</strong>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">
              Tuteur / Encadrant
            </span>
            <strong className="text-[#0B1F3A]">{evaluatorDisplay}</strong>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">
              Date • Vacation • Horaires
            </span>
            <strong className="text-slate-800">
              {report.shiftDate} • {report.patrolCallsign} • {report.shiftHours}
            </strong>
          </div>
        </div>

        {/* 1. Compétences et connaissances abordées */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="font-bold text-[#0B1F3A] text-xs uppercase tracking-wider">
              1. Compétences et connaissances abordées (/{COMPETENCY_MAX_TOTAL}{" "}
              pts)
            </h5>
            <span className="font-mono text-[11px] font-bold text-[#1D63B8]">
              Sous-total : {formatPts(compEarned)} / {formatPts(compEvalMax)} pts
              évalués
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 px-3">Domaine</th>
                  <th className="py-2 px-2 text-center w-16">Barème</th>
                  <th className="py-2 px-2 text-center w-16">Acquis</th>
                  <th className="py-2 px-2 text-center w-16">En cours</th>
                  <th className="py-2 px-2 text-center w-20">Non acquis</th>
                  <th className="py-2 px-2 text-center w-24">Non mobilisé</th>
                  <th className="py-2 px-3 text-right w-16">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {f.competencies.map((c) => {
                  const mx = c.maxPoints ?? getCompetencyMaxByKey(c.key);
                  const pts =
                    c.earnedPoints ??
                    getCompetencyPoints(c.level as CompetencyLevel, mx);

                  return (
                    <tr key={c.key} className="hover:bg-slate-50/70">
                      <td className="py-1.5 px-3 font-medium text-slate-800">
                        {c.domain}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono text-[10px] text-slate-500">
                        /{mx}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {c.level === "acquis" ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-emerald-600 text-white">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-block h-4 w-4 rounded border border-slate-300" />
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {c.level === "en_cours" ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-amber-500 text-white">
                            <Minus className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-block h-4 w-4 rounded border border-slate-300" />
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {c.level === "non_acquis" ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-red-600 text-white">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-block h-4 w-4 rounded border border-slate-300" />
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        {c.level === "non_mobilise" ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-slate-600 text-white" title="Hors barème">
                            <Ban className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-block h-4 w-4 rounded border border-slate-300" />
                        )}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono text-[11px] font-bold">
                        {isCompetencyExcludedFromScore(c.level) ? (
                          <span className="text-slate-300">—</span>
                        ) : (
                          <span
                            className={
                              c.level === "acquis"
                                ? "text-emerald-700"
                                : c.level === "en_cours"
                                ? "text-amber-700"
                                : "text-red-600"
                            }
                          >
                            {formatPts(pts)}/{mx}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2, 3, 4 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-1">
            <p className="font-bold text-[11px] text-[#0B1F3A]">
              2. Acquis de la vacation
            </p>
            <p className="text-slate-700 whitespace-pre-line">
              {f.acquiredSummary || "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-1">
            <p className="font-bold text-[11px] text-[#0B1F3A]">
              3. Compétences à approfondir
            </p>
            <p className="text-slate-700 whitespace-pre-line">
              {f.toImproveSummary || "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-1">
            <p className="font-bold text-[11px] text-[#0B1F3A]">
              4. Situations rencontrées
            </p>
            <p className="text-slate-700 whitespace-pre-line">
              {f.situationsEncountered || report.incidentsSummary || "—"}
            </p>
          </div>
        </div>

        {/* 5. Comportement professionnel */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="font-bold text-[#0B1F3A] text-xs uppercase tracking-wider">
              5. Comportement professionnel (/{behavMax} pts)
            </h5>
            <span className="font-mono text-[11px] font-bold text-[#1D63B8]">
              Sous-total : {formatPts(behavEarned)} / {behavMax} pts
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {f.behaviors.map((b) => {
              const mx = b.maxPoints ?? getBehaviorMaxByKey(b.key);
              const pts =
                b.earnedPoints ??
                getBehaviorPoints(b.level as BehaviorLevel, mx);
              const meta =
                BEHAVIOR_LEVEL_META[b.level] ||
                BEHAVIOR_LEVEL_META.satisfaisant;
              return (
                <div
                  key={b.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2"
                >
                  <span className="font-medium text-slate-800">
                    {b.criterion}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeCls}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#0B1F3A]">
                      {formatPts(pts)}/{mx}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6 & 7 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-1">
            <p className="font-bold text-[11px] text-[#0B1F3A]">
              6. Appréciation générale
            </p>
            <p className="text-slate-700 whitespace-pre-line">
              {f.generalAppreciation || report.generalObservation || "—"}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 space-y-1">
            <p className="font-bold text-[11px] text-[#0B1F3A]">
              7. Objectifs pour la prochaine vacation
            </p>
            <p className="text-slate-700 whitespace-pre-line">
              {f.nextObjectives || "—"}
            </p>
          </div>
        </div>

        {/* Signature manuscrite */}
        <div className="rounded-xl border border-slate-200 bg-[#fcfdff] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-bold text-[11px] uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-[#1D63B8]" />
              Signature de l&apos;agent rédacteur
            </p>
            <p className="font-mono text-[11px] text-slate-600">
              {evaluatorDisplay}
            </p>
            <p className="text-[10px] text-slate-400">
              Signé le {new Date(report.createdAt).toLocaleString("fr-FR")}
            </p>
          </div>

          {f.signatureDataUrl ? (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.signatureDataUrl}
                alt={`Signature de ${evaluatorDisplay}`}
                className="h-16 w-auto max-w-[240px] object-contain"
              />
            </div>
          ) : (
            <span className="text-[11px] italic text-slate-400">
              Non signée manuscritement
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
