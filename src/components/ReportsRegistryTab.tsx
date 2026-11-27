"use client";

import React, { useMemo, useState } from "react";
import {
  ClipboardList,
  Search,
  ChevronDown,
  ChevronUp,
  Webhook,
} from "lucide-react";
import type { OfficerDTO, VacationReportDTO } from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { formatGradeRioNomP } from "@/lib/formatOfficer";
import FicheSuiviDetail from "./FicheSuiviDetail";

interface ReportsRegistryTabProps {
  officers: OfficerDTO[];
  reports: VacationReportDTO[];
  onRefresh: () => Promise<void>;
}

export default function ReportsRegistryTab({
  officers,
  reports,
  onRefresh,
}: ReportsRegistryTabProps) {
  const [search, setSearch] = useState("");
  const [filterTraineeId, setFilterTraineeId] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<number | null>(
    reports[0]?.id ?? null
  );
  const [dispatchingId, setDispatchingId] = useState<number | null>(null);

  const trainees = useMemo(
    () => officers.filter((o) => o.roleType === "stagiaire"),
    [officers]
  );

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (
        filterTraineeId !== "all" &&
        r.traineeId !== Number(filterTraineeId)
      ) {
        return false;
      }

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const trainee = officers.find((o) => o.id === r.traineeId);
      const evaluator = officers.find((o) => o.id === r.evaluatorId);

      const haystack = [
        r.referenceCode,
        r.patrolCallsign,
        r.sector,
        r.generalObservation,
        trainee ? `${trainee.firstName} ${trainee.lastName} ${trainee.matricule}` : "",
        evaluator
          ? `${evaluator.firstName} ${evaluator.lastName} ${evaluator.matricule}`
          : "",
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [reports, filterTraineeId, search, officers]);

  async function handleResendWebhook(reportId: number) {
    setDispatchingId(reportId);
    try {
      await apiFetch("/api/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, action: "resend_webhook" }),
      });
      await onRefresh();
    } finally {
      setDispatchingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider font-semibold px-2.5 py-0.5 rounded bg-[#0B1F3A] text-white">
            Archives Centrales Tutorat
          </span>
          <h2 className="text-xl font-bold text-[#0B1F3A] mt-1 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-[#1D63B8]" />
            <span>Registre des Rapports de Vacation ({filteredReports.length})</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher matricule, secteur..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
            />
          </div>

          <select
            value={filterTraineeId}
            onChange={(e) => setFilterTraineeId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="all">Tous les Gardiens Stagiaires</option>
            {trainees.map((t) => (
              <option key={t.id} value={t.id}>
                {formatGradeRioNomP(t)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-3">
        {filteredReports.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Aucun rapport de vacation correspondant aux critères sélectionnés.
          </div>
        ) : (
          filteredReports.map((rep) => {
            const trainee = officers.find((o) => o.id === rep.traineeId);
            const evaluator = officers.find((o) => o.id === rep.evaluatorId);
            const tutor = officers.find(
              (o) =>
                o.id === (trainee?.assignedTutorId ?? rep.recipientTutorId)
            );
            const isOpen = expandedId === rep.id;

            return (
              <div
                key={rep.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div
                  onClick={() => setExpandedId(isOpen ? null : rep.id)}
                  className="p-5 flex flex-wrap items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 transition"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-white flex flex-col items-center justify-center font-mono">
                      <span className="text-sm font-extrabold leading-none">
                        {rep.overallScore}
                      </span>
                      <span className="text-[10px] text-sky-300">/50</span>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#1D63B8]">
                          {rep.referenceCode}
                        </span>
                        <span className="font-bold font-mono text-xs sm:text-sm text-slate-900">
                          Stagiaire :{" "}
                          {trainee ? formatGradeRioNomP(trainee) : "Inconnu"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Évalué par{" "}
                        <strong className="font-mono text-slate-700">
                          {rep.evaluatorLabel ||
                            (evaluator
                              ? formatGradeRioNomP(evaluator)
                              : "Effectif PM")}
                        </strong>{" "}
                        • {rep.patrolCallsign} ({rep.sector}) • {rep.shiftDate}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                      {tutor
                        ? `Tuteur : ${formatGradeRioNomP(tutor)}`
                        : "En attente tuteur"}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="px-5 pb-5 pt-4 border-t border-slate-100 bg-slate-50/50 space-y-4">
                    <FicheSuiviDetail
                      report={rep}
                      traineeDisplay={
                        trainee ? formatGradeRioNomP(trainee) : "Stagiaire"
                      }
                      evaluatorDisplay={
                        rep.evaluatorLabel ||
                        (evaluator
                          ? formatGradeRioNomP(evaluator)
                          : "Effectif PM")
                      }
                    />

                    {tutor && (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={dispatchingId === rep.id}
                          onClick={() => handleResendWebhook(rep.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#153259] text-white text-xs font-semibold cursor-pointer"
                        >
                          <Webhook className="w-3.5 h-3.5" />
                          <span>
                            {dispatchingId === rep.id
                              ? "Envoi Webhook..."
                              : `Renvoyer au Webhook de ${tutor.grade} ${tutor.lastName}`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
