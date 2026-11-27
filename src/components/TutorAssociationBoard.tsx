"use client";

import React, { useMemo, useState } from "react";
import {
  Users,
  Send,
  Webhook,
  CheckCircle2,
  ShieldAlert,
  Link2,
  UserCheck,
  AlertCircle,
} from "lucide-react";
import type { OfficerDTO, VacationReportDTO } from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { formatGradeRioNomP } from "@/lib/formatOfficer";

interface TutorAssociationBoardProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  reports: VacationReportDTO[];
  onRefresh: () => Promise<void>;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  non_assigne: {
    label: "Non associé",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  en_formation: {
    label: "En formation",
    cls: "bg-sky-50 text-sky-800 border-sky-200",
  },
  apte_titularisation: {
    label: "Apte titularisation",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  titularise: {
    label: "Titularisé",
    cls: "bg-emerald-600 text-white border-emerald-600",
  },
  prolongation: {
    label: "Prolongation",
    cls: "bg-red-50 text-red-800 border-red-200",
  },
};

export default function TutorAssociationBoard({
  currentUser,
  officers,
  reports,
  onRefresh,
}: TutorAssociationBoardProps) {
  const canEdit = currentUser.isRecruitmentHead;

  const trainees = useMemo(
    () => officers.filter((o) => o.roleType === "stagiaire"),
    [officers]
  );

  const tutors = useMemo(
    () => officers.filter((o) => o.hasDiscordTutorRole),
    [officers]
  );

  const [selectedTutorByTrainee, setSelectedTutorByTrainee] = useState<
    Record<number, string>
  >({});
  const [noteByTrainee, setNoteByTrainee] = useState<Record<number, string>>(
    {}
  );
  const [savingId, setSavingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleAssign(trainee: OfficerDTO) {
    if (!canEdit) return;
    const rawTutorId =
      selectedTutorByTrainee[trainee.id] !== undefined
        ? selectedTutorByTrainee[trainee.id]
        : trainee.assignedTutorId
        ? String(trainee.assignedTutorId)
        : "";
    const note =
      noteByTrainee[trainee.id] !== undefined
        ? noteByTrainee[trainee.id]
        : trainee.assignmentNote || "";

    setSavingId(trainee.id);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          traineeId: trainee.id,
          tutorId: rawTutorId ? Number(rawTutorId) : null,
          assignmentNote: note,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error || "Erreur lors de l'association.",
        });
        return;
      }

      const traineeDisplay = formatGradeRioNomP(trainee);
      const delivered = data.webhookDeliveryMode === "discord_live" || data.webhookDeliveryMode === "discord_bot_live";
      const discordMessage = delivered ? "Notification envoyée sur Discord." : "Notification enregistrée sur le site ; envoi Discord non confirmé.";
      setFeedback({
        type: "ok",
        text: (rawTutorId
          ? `${traineeDisplay} est associé à ${data.tutorName}. ${discordMessage}`
          : `Association retirée pour ${traineeDisplay}.`) + (data.channelSyncWarning ? ` Attention : ${data.channelSyncWarning}` : ""),
      });
      await onRefresh();
    } catch {
      setFeedback({
        type: "err",
        text: "Erreur réseau lors de l'association.",
      });
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`animate-pop rounded-xl border p-4 flex items-start gap-3 text-sm ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <span className="font-medium">{feedback.text}</span>
        </div>
      )}

      {/* TABLEAU PRINCIPAL D'ASSOCIATION TUTEURS <-> GARDIENS STAGIAIRES */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#0B1F3A] text-white">
              Tableau d&apos;Association Officiel
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-[#0B1F3A] mt-1.5 flex items-center gap-2">
              <Link2 className="w-5 h-5 text-[#1D63B8]" />
              <span>Association Tuteurs ↔ Gardiens Stagiaires</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {canEdit
                ? "Associez chaque Gardien Stagiaire (GRADE | RIO | NOM.P) à son Tuteur Référent. Les rapports et le dossier sont immédiatement routés dans son espace personnel et son Webhook."
                : "Vue d'ensemble des associations entre les Tuteurs et les Gardiens Stagiaires (modification réservée au Responsable Pôle Recrutement)."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-sky-50 text-[#1D63B8] border border-sky-200">
              <Webhook className="w-3.5 h-3.5" />
              Routage Espace Perso + Webhook
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">
                  Gardien Stagiaire (GRADE | RIO | NOM.P)
                </th>
                <th className="py-3.5 px-4">Statut &amp; Vacations</th>
                <th className="py-3.5 px-4">Tuteur Référent associé</th>
                <th className="py-3.5 px-4">Consigne Pôle Recrutement</th>
                {canEdit && (
                  <th className="py-3.5 px-5 text-right">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {trainees.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 5 : 4}
                    className="py-12 px-6 text-center"
                  >
                    <div className="max-w-md mx-auto space-y-2">
                      <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
                      <p className="font-bold text-slate-800 text-sm">
                        Aucun Gardien Stagiaire dans le tableau
                      </p>
                      <p className="text-xs text-slate-500">
                        Ajoutez vos premiers Gardiens Stagiaires (
                        <code>GRADE | RIO | NOM.P</code>) dans l&apos;onglet{" "}
                        <strong>Gestion des stagiaires</strong> pour les
                        associer à vos tuteurs.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                trainees.map((st) => {
                  const stReports = reports.filter(
                    (r) => r.traineeId === st.id
                  );
                  const avg =
                    stReports.length > 0
                      ? Math.round(
                          stReports.reduce((a, b) => a + b.overallScore, 0) /
                            stReports.length
                        )
                      : null;

                  const assignedTutor = tutors.find(
                    (t) => t.id === st.assignedTutorId
                  );
                  const badge =
                    STATUS_BADGE[st.stageStatus] || STATUS_BADGE.en_formation;

                  const currentSelectVal =
                    selectedTutorByTrainee[st.id] !== undefined
                      ? selectedTutorByTrainee[st.id]
                      : st.assignedTutorId
                      ? String(st.assignedTutorId)
                      : "";

                  const currentNoteVal =
                    noteByTrainee[st.id] !== undefined
                      ? noteByTrainee[st.id]
                      : st.assignmentNote || "";

                  return (
                    <tr key={st.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-4 px-5">
                        <div className="space-y-1">
                          <span className="font-mono text-xs font-bold text-[#0B1F3A] bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg inline-block">
                            {formatGradeRioNomP(st)}
                          </span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          <span
                            className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <p className="text-xs text-slate-500 font-mono">
                            {stReports.length} rapport(s)
                            {avg !== null ? ` • Moy. ${avg}/50` : ""}
                          </p>
                        </div>
                      </td>

                      <td className="py-4 px-4 min-w-[260px]">
                        {canEdit ? (
                          <select
                            value={currentSelectVal}
                            onChange={(e) =>
                              setSelectedTutorByTrainee((prev) => ({
                                ...prev,
                                [st.id]: e.target.value,
                              }))
                            }
                            className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold focus:border-[#1D63B8] focus:outline-none ${
                              currentSelectVal
                                ? "border-slate-300 bg-white text-slate-900"
                                : "border-amber-300 bg-amber-50 text-amber-900"
                            }`}
                          >
                            <option value="">
                              — Non associé (En attente tuteur) —
                            </option>
                            {tutors.map((tut) => {
                              const count = trainees.filter(
                                (x) => x.assignedTutorId === tut.id
                              ).length;
                              return (
                                <option key={tut.id} value={tut.id}>
                                  {formatGradeRioNomP(tut)} ({count} stagiaire
                                  {count > 1 ? "s" : ""})
                                </option>
                              );
                            })}
                          </select>
                        ) : assignedTutor ? (
                          <span className="font-mono text-xs font-semibold text-[#1D63B8] bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg inline-block">
                            {formatGradeRioNomP(assignedTutor)}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-700 italic">
                            Non associé
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-4 min-w-[220px]">
                        {canEdit ? (
                          <input
                            type="text"
                            value={currentNoteVal}
                            onChange={(e) =>
                              setNoteByTrainee((prev) => ({
                                ...prev,
                                [st.id]: e.target.value,
                              }))
                            }
                            placeholder="Consigne transmise au tuteur..."
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D63B8] focus:outline-none"
                          />
                        ) : (
                          <span className="text-xs text-slate-600">
                            {st.assignmentNote || "—"}
                          </span>
                        )}
                      </td>

                      {canEdit && (
                        <td className="py-4 px-5 text-right">
                          <button
                            type="button"
                            disabled={savingId === st.id}
                            onClick={() => handleAssign(st)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D63B8] hover:bg-sky-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {savingId === st.id
                                ? "Envoi..."
                                : "Associer & Transmettre"}
                            </span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* VUE SYNTHÈSE PAR TUTEUR */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2 px-1">
          <Users className="w-4 h-4 text-[#1D63B8]" />
          <span>Répartition par Tuteur ({tutors.length})</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tutors.map((tut) => {
            const linked = trainees.filter((s) => s.assignedTutorId === tut.id);
            const hasWebhook = Boolean(tut.personalWebhookUrl?.trim());
            return (
              <div
                key={tut.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3.5 hover:border-sky-200 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#0B1F3A]">
                      {formatGradeRioNomP(tut)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {tut.isRecruitmentHead
                        ? "Responsable Pôle Recrutement & Tuteur"
                        : "Tuteur Police Municipale"}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white shrink-0">
                    {linked.length} stagiaire{linked.length > 1 ? "s" : ""}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                      hasWebhook
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    <Webhook className="w-3 h-3" />
                    {hasWebhook
                      ? `Webhook Discord actif (${tut.personalChannelName || "#perso"})`
                      : `Salon intégré (${tut.personalChannelName || "#perso"})`}
                  </span>
                </div>

                <div className="border-t border-slate-100 pt-3 space-y-1.5">
                  {linked.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Aucun Gardien Stagiaire associé.
                    </p>
                  ) : (
                    linked.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-mono font-semibold text-slate-800 truncate flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-[#1D63B8] shrink-0" />
                          {formatGradeRioNomP(st)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
