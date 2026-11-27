"use client";

import React, { useMemo, useState } from "react";
import {
  UserPlus,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  GraduationCap,
  Lock,
  Award,
  Bot,
  Hash,
} from "lucide-react";
import type {
  EvaluationQuestionDTO,
  OfficerDTO,
  VacationReportDTO,
} from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { formatGradeRioNomP } from "@/lib/formatOfficer";
import { FICHE_MAX_SCORE } from "@/lib/ficheSuiviConstants";

interface TraineeManagementTabProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  reports: VacationReportDTO[];
  questions?: EvaluationQuestionDTO[];
  onRefresh: () => Promise<void>;
}

export default function TraineeManagementTab({
  currentUser,
  officers,
  reports,
  onRefresh,
}: TraineeManagementTabProps) {
  const trainees = useMemo(
    () => officers.filter((o) => o.roleType === "stagiaire"),
    [officers]
  );

  const tutors = useMemo(
    () => officers.filter((o) => o.hasDiscordTutorRole),
    [officers]
  );

  const [grade, setGrade] = useState("Gardien Stagiaire");
  const [rio, setRio] = useState("");
  const [nomP, setNomP] = useState("");
  const [discordId, setDiscordId] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [initialTutorId, setInitialTutorId] = useState("");
  const [initialNote, setInitialNote] = useState("");
  const [creating, setCreating] = useState(false);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [discordIdDrafts, setDiscordIdDrafts] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  if (!currentUser.isRecruitmentHead) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-10 h-10 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-[#0B1F3A]">
          Réservé au Responsable du Pôle Recrutement (rôle Responsable)
        </h2>
        <p className="text-sm text-slate-600">
          Seul le Responsable du Pôle Recrutement peut ajouter, titulariser ou
          retirer des Gardiens Stagiaires.
        </p>
      </div>
    );
  }

  const previewLine = `${grade.trim() || "Gardien Stagiaire"} | ${
    rio.trim().toUpperCase() || "RIO"
  } | ${nomP.trim().toUpperCase() || "NOM.P"}`;

  async function handleAddTrainee(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/officers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleType: "stagiaire",
          grade,
          rio,
          nomP,
          discordId,
          login,
          password,
          assignedTutorId: initialTutorId ? Number(initialTutorId) : null,
          assignmentNote: initialNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error || "Impossible d'ajouter le stagiaire.",
        });
        return;
      }

      setFeedback({
        type: "ok",
        text: `Stagiaire ${formatGradeRioNomP(data.officer)} ajouté. ${data.botChannelMode === "discord_bot_live" ? `Salon ${data.botChannelName} créé sur Discord.` : `Salon Discord non créé : ${data.botChannelMessage || "vérifiez le bot et l'ID Discord, puis synchronisez le salon."}`}`,
      });
      setRio("");
      setNomP("");
      setDiscordId("");
      setLogin("");
      setPassword("");
      setInitialTutorId("");
      setInitialNote("");
      await onRefresh();
    } catch {
      setFeedback({
        type: "err",
        text: "Erreur réseau lors de l'ajout du stagiaire.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleTitularize(st: OfficerDTO) {
    setBusyId(st.id);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/trainees/titularize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId: st.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error || "Erreur lors de la titularisation.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text: data.message,
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(st: OfficerDTO, stageStatus: string) {
    if (stageStatus === "titularise") {
      await handleTitularize(st);
      return;
    }
    setBusyId(st.id);
    try {
      await apiFetch("/api/officers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: st.id, stageStatus }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateBotChannel(st: OfficerDTO) {
    setBusyId(st.id);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/discord-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "provision_trainee_channel",
          traineeId: st.id,
        }),
      });
      const data = await res.json();
      setFeedback({
        type: data.ok ? "ok" : "err",
        text: data.message || data.error || "Salon synchronisé.",
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveDiscordId(st: OfficerDTO) {
    const id = discordIdDrafts[st.id] ?? st.discordId ?? "";
    setBusyId(st.id);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/officers", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: st.id, discordId: id }) });
      const data = await res.json();
      if (!res.ok) { setFeedback({ type: "err", text: data.error || "Impossible d'enregistrer l'ID Discord." }); return; }
      setFeedback({ type: "ok", text: `ID Discord enregistré. ${data.syncMessage || ""}` });
      await onRefresh();
    } catch { setFeedback({ type: "err", text: "Impossible de joindre le serveur." }); }
    finally { setBusyId(null); }
  }

  async function handleDeleteTrainee(st: OfficerDTO) {
    setBusyId(st.id);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/officers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: st.id }),
      });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: `Stagiaire ${formatGradeRioNomP(st)} retiré de la liste active.`,
        });
        await onRefresh();
      }
    } finally {
      setBusyId(null);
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* FORMULAIRE AJOUT STAGIAIRE */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 h-fit">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#1D63B8]">
              Création auto du salon suivi Discord par le Bot
            </span>
            <h2 className="text-lg font-bold text-[#0B1F3A] mt-0.5 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#1D63B8]" />
              <span>Ajouter un Gardien Stagiaire</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Créez sa fiche au format <code>GRADE | RIO | NOM.P</code>. Le Bot
              crée automatiquement son salon de suivi de progression (supprimé
              auto lors de sa titularisation).
            </p>
          </div>

          <form onSubmit={handleAddTrainee} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                GRADE *
              </label>
              <input
                type="text"
                required
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="Gardien Stagiaire"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D63B8] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  RIO *
                </label>
                <input
                  type="text"
                  required
                  value={rio}
                  onChange={(e) => setRio(e.target.value.toUpperCase())}
                  placeholder="Ex: 482910"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  NOM.P *
                </label>
                <input
                  type="text"
                  required
                  value={nomP}
                  onChange={(e) => setNomP(e.target.value.toUpperCase())}
                  placeholder="Ex: DUPONT.M"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1F3A] text-white px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase text-sky-300">
                Aperçu fiche
              </span>
              <span className="font-mono text-xs font-bold truncate">
                {previewLine}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                ID Utilisateur Discord du Stagiaire (nécessaire pour son salon privé)
              </label>
              <input
                type="text"
                value={discordId}
                onChange={(e) =>
                  setDiscordId(e.target.value.replace(/[^\d]/g, ""))
                }
                placeholder="Ex: 112233445566778899"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Permet au Bot d&apos;ouvrir l&apos;accès privé à son salon de
                suivi et de reconnaître son espace personnel à sa connexion
                Discord.
              </p>
            </div>

            {/* Accès espace personnel stagiaire par identifiant (optionnel) */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-[#0B1F3A]">
                Identifiants Espace Personnel Stagiaire (Optionnel)
              </p>
              <p className="text-[11px] text-slate-500">
                Laissez vide si le stagiaire se connecte uniquement via Discord.
                Renseignez si vous souhaitez lui donner un accès direct par
                identifiant/mot de passe.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  autoComplete="off"
                  value={login}
                  onChange={(e) =>
                    setLogin(
                      e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "")
                    )
                  }
                  placeholder="ex. m.dupont"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mot de passe (6 car.+)"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-4 space-y-3">
              <p className="text-xs font-bold text-[#0B1F3A]">
                Associer immédiatement à un Tuteur (Optionnel)
              </p>
              <select
                value={initialTutorId}
                onChange={(e) => setInitialTutorId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="">
                  Laisser libre (à associer dans le tableau)
                </option>
                {tutors.map((t) => (
                  <option key={t.id} value={t.id}>
                    {formatGradeRioNomP(t)}
                  </option>
                ))}
              </select>
              {initialTutorId && (
                <input
                  type="text"
                  value={initialNote}
                  onChange={(e) => setInitialNote(e.target.value)}
                  placeholder="Consigne de suivi transmise au tuteur..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={creating}
              className="btn-shine w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#153259] text-white text-sm font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {creating
                  ? "Création & ouverture du salon..."
                  : "Ajouter le Stagiaire & Créer son Salon Suivi"}
              </span>
            </button>
          </form>
        </section>

        {/* LISTE DES STAGIAIRES + SALON SUIVI + TITULARISATION */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-lg font-bold text-[#0B1F3A] flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[#1D63B8]" />
              <span>Gardiens Stagiaires &amp; Salons Suivi ({trainees.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cliquez sur <strong>« Titulariser »</strong> dès qu&apos;un
              stagiaire réussit sa formation : le Bot supprime automatiquement
              son salon Discord de suivi de progression.
            </p>
          </div>

          {trainees.length === 0 ? (
            <div className="p-10 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500">
              Aucun stagiaire enregistré. Ajoutez votre premier Gardien Stagiaire
              via le formulaire à gauche.
            </div>
          ) : (
            <div className="space-y-3">
              {trainees.map((st) => {
                const stReports = reports.filter((r) => r.traineeId === st.id);
                const avg =
                  stReports.length > 0
                    ? Math.round(
                        stReports.reduce((a, b) => a + b.overallScore, 0) /
                          stReports.length
                      )
                    : null;
                const tut = tutors.find((t) => t.id === st.assignedTutorId);
                const isTit = st.stageStatus === "titularise";

                return (
                  <div
                    key={st.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-3 hover:border-sky-200 transition"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-mono text-sm font-bold text-[#0B1F3A]">
                            {formatGradeRioNomP(st)}
                          </p>
                          {isTit && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <Award className="w-3 h-3" />
                              TITULARISÉ
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {tut
                            ? `Tuteur : ${formatGradeRioNomP(tut)}`
                            : "Aucun tuteur associé"}{" "}
                          • {stReports.length} rapport(s)
                          {avg !== null
                            ? ` • Moyenne ${avg}/${FICHE_MAX_SCORE}`
                            : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 font-mono px-2 py-0.5 rounded-md border ${
                              st.traineeChannelStatus === "suppression_en_attente"
                                ? "bg-amber-50 text-amber-900 border-amber-200"
                                : st.traineeChannelStatus ===
                              "supprime_titularisation"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : st.traineeChannelStatus === "actif"
                                ? "bg-sky-50 text-sky-800 border-sky-200"
                                : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}
                          >
                            <Hash className="w-3 h-3" />
                            {st.traineeChannelStatus === "suppression_en_attente"
                              ? `${st.traineeChannelName || "Salon"} (Suppression prévue${st.traineeChannelDeleteAt ? ` le ${new Date(st.traineeChannelDeleteAt).toLocaleString("fr-FR")}` : " sous 24 h"})`
                              : st.traineeChannelStatus ===
                            "supprime_titularisation"
                              ? `${st.traineeChannelName || "Salon"} (Supprimé auto)`
                              : st.traineeChannelName || "Salon suivi non créé"}
                          </span>
                          {st.login && (
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              Compte : {st.login}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!isTit && (
                          <>
                            <select
                              value={st.stageStatus}
                              disabled={busyId === st.id}
                              onChange={(e) =>
                                handleStatusChange(st, e.target.value)
                              }
                              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                            >
                              <option value="non_assigne">Non associé</option>
                              <option value="en_formation">En formation</option>
                              <option value="apte_titularisation">
                                Apte titularisation
                              </option>
                              <option value="prolongation">Prolongation</option>
                            </select>

                            <button
                              type="button"
                              disabled={busyId === st.id}
                              onClick={() => handleCreateBotChannel(st)}
                              title="Créer / synchroniser son salon suivi via le Bot"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                            >
                              <Bot className="w-3.5 h-3.5" />
                              <span>Salon</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId === st.id}
                              onClick={() => handleTitularize(st)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>Titulariser</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={busyId === st.id}
                          onClick={() => handleDeleteTrainee(st)}
                          title="Retirer ce stagiaire"
                          className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {!isTit && <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                      <div className="min-w-[210px] flex-1"><label htmlFor={`trainee-discord-${st.id}`} className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">ID utilisateur Discord du stagiaire</label><input id={`trainee-discord-${st.id}`} type="text" inputMode="numeric" value={discordIdDrafts[st.id] ?? st.discordId ?? ""} onChange={(e) => setDiscordIdDrafts((prev) => ({ ...prev, [st.id]: e.target.value.replace(/[^0-9]/g, "") }))} placeholder="Ex. 112233445566778899" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900" /></div>
                      <button type="button" disabled={busyId === st.id} onClick={() => handleSaveDiscordId(st)} className="rounded-lg bg-[#1D63B8] px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer">Enregistrer & synchroniser</button>
                    </div>}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
