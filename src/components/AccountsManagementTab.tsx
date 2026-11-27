"use client";

import React, { useMemo, useState } from "react";
import {
  ShieldPlus,
  Lock,
  CheckCircle2,
  ShieldAlert,
  Webhook,
  Trash2,
  KeyRound,
  Save,
  Award,
  Shield,
  Radio,
} from "lucide-react";
import type { OfficerDTO } from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { formatGradeRioNomP } from "@/lib/formatOfficer";

interface AccountsManagementTabProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  onRefresh: () => Promise<void>;
}

export default function AccountsManagementTab({
  currentUser,
  officers,
  onRefresh,
}: AccountsManagementTabProps) {
  const accounts = useMemo(
    () => officers.filter((o) => o.roleType !== "stagiaire"),
    [officers]
  );

  const [roleType, setRoleType] = useState<
    "tuteur" | "effectif" | "responsable_recrutement"
  >("tuteur");
  const [grade, setGrade] = useState("Brigadier");
  const [rio, setRio] = useState("");
  const [nomP, setNomP] = useState("");
  const [discordId, setDiscordId] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [personalChannelName, setPersonalChannelName] = useState("");
  const [personalWebhookUrl, setPersonalWebhookUrl] = useState("");
  const [creating, setCreating] = useState(false);

  const [webhookDrafts, setWebhookDrafts] = useState<Record<number, string>>(
    {}
  );
  const [pwdDrafts, setPwdDrafts] = useState<Record<number, string>>({});
  const [discordIdDrafts, setDiscordIdDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  if (!currentUser.isRecruitmentHead) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-10 h-10 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-[#0B1F3A]">
          Création de comptes réservée au Responsable Pôle RC
        </h2>
        <p className="text-sm text-slate-600">
          Seul le Responsable du Pôle Recrutement (rôle Discord « Responsable »)
          est habilité à créer et gérer les comptes.
        </p>
      </div>
    );
  }

  const previewLine = `${grade.trim() || "GRADE"} | ${
    rio.trim().toUpperCase() || "RIO"
  } | ${nomP.trim().toUpperCase() || "NOM.P"}`;

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);

    try {
      const res = await apiFetch("/api/officers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleType,
          grade,
          rio,
          nomP,
          discordId,
          login,
          password,
          personalChannelName,
          personalWebhookUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error || "Impossible de créer le compte.",
        });
        return;
      }

      setFeedback({
        type: "ok",
        text: `Compte créé : ${formatGradeRioNomP(data.officer)} (Identifiant : ${
          data.officer.login
        }).${
          roleType !== "effectif"
            ? " Salon Transmission de dossier initialisé."
            : ""
        }`,
      });
      setRio("");
      setNomP("");
      setDiscordId("");
      setLogin("");
      setPassword("");
      setPersonalChannelName("");
      setPersonalWebhookUrl("");
      await onRefresh();
    } catch {
      setFeedback({
        type: "err",
        text: "Erreur réseau lors de la création du compte.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateAccount(acc: OfficerDTO) {
    setBusyId(acc.id);
    setFeedback(null);
    try {
      const nextWebhook =
        webhookDrafts[acc.id] !== undefined
          ? webhookDrafts[acc.id]
          : acc.personalWebhookUrl || "";
      const newPassword = (pwdDrafts[acc.id] || "").trim();

      const res = await apiFetch("/api/officers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: acc.id,
          personalWebhookUrl: nextWebhook,
          discordId: discordIdDrafts[acc.id] !== undefined ? discordIdDrafts[acc.id] : undefined,
          newPassword: newPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error || "Mise à jour refusée.",
        });
        return;
      }
      setPwdDrafts((prev) => ({ ...prev, [acc.id]: "" }));
      setFeedback({
        type: "ok",
        text: `Compte ${formatGradeRioNomP(acc)} mis à jour. ${data.syncMessage || ""}`,
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteAccount(acc: OfficerDTO) {
    setBusyId(acc.id);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/officers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: acc.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: data.error || "Suppression impossible.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Compte ${formatGradeRioNomP(acc)} supprimé.`,
      });
      await onRefresh();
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
        {/* CRÉATION DE COMPTE */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 h-fit">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#1D63B8]">
              Réservé Responsable Pôle Recrutement
            </span>
            <h2 className="text-lg font-bold text-[#0B1F3A] mt-0.5 flex items-center gap-2">
              <ShieldPlus className="w-5 h-5 text-[#1D63B8]" />
              <span>Créer un Compte &amp; Rôle</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Créez un compte <strong>Tuteur</strong> (salon Transmission auto),{" "}
              <strong>Police municipale</strong> (rapports uniquement) ou{" "}
              <strong>Responsable Pôle RC</strong>.
            </p>
          </div>

          <form onSubmit={handleCreateAccount} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Rôle attribué *
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRoleType("tuteur");
                    setGrade("Brigadier");
                  }}
                  className={`py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                    roleType === "tuteur"
                      ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Tuteur</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleType("effectif");
                    setGrade("Gardien-Brigadier");
                  }}
                  className={`py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                    roleType === "effectif"
                      ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Police PM</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleType("responsable_recrutement");
                    setGrade("Commandant");
                  }}
                  className={`py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                    roleType === "responsable_recrutement"
                      ? "bg-[#0B1F3A] text-white border-[#0B1F3A]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Responsable</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                GRADE *
              </label>
              <input
                type="text"
                required
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D63B8] focus:outline-none"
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
                  placeholder="Ex: PM-204"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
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
                  placeholder="Ex: MOREAU.S"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1F3A] text-white px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase text-sky-300">
                Identité
              </span>
              <span className="font-mono text-xs font-bold truncate">
                {previewLine}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                ID Utilisateur Discord (Optionnel — liaison Bot)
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
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Identifiant connexion *
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={login}
                  onChange={(e) =>
                    setLogin(
                      e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "")
                    )
                  }
                  placeholder="ex. s.moreau"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Mot de passe *
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="6 car. minimum"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>
            </div>

            {roleType !== "effectif" && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <Webhook className="w-3.5 h-3.5 text-[#1D63B8]" />
                  <span>Salon Transmission de Dossier Discord (Optionnel)</span>
                </p>
                <input
                  type="text"
                  value={personalChannelName}
                  onChange={(e) => setPersonalChannelName(e.target.value)}
                  placeholder="#transmission-moreau"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900"
                />
                <input
                  type="url"
                  value={personalWebhookUrl}
                  onChange={(e) => setPersonalWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="btn-shine w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#153259] text-white text-sm font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <ShieldPlus className="w-4 h-4" />
              <span>{creating ? "Création..." : "Créer le compte"}</span>
            </button>
          </form>
        </section>

        {/* LISTE DES COMPTES */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-lg font-bold text-[#0B1F3A]">
              Comptes Police Municipale, Tuteurs &amp; Responsables (
              {accounts.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Les Tuteurs possèdent un salon Transmission de dossier dédié où
              arrivent tous les rapports de leurs stagiaires.
            </p>
          </div>

          <div className="space-y-3">
            {accounts.map((acc) => {
              const whVal =
                webhookDrafts[acc.id] !== undefined
                  ? webhookDrafts[acc.id]
                  : acc.personalWebhookUrl || "";
              const pwdVal = pwdDrafts[acc.id] || "";
              const isSelf = acc.id === currentUser.id;

              return (
                <div
                  key={acc.id}
                  className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#0B1F3A]">
                          {formatGradeRioNomP(acc)}
                        </span>
                        {acc.isRecruitmentHead && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                            RESPONSABLE RC
                          </span>
                        )}
                        {acc.hasDiscordTutorRole && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-900 border border-violet-200">
                            TUTEUR
                          </span>
                        )}
                        {acc.hasDiscordPoliceRole && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-200">
                            POLICE MUNICIPALE
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-slate-500 mt-0.5">
                        Identifiant : <strong>{acc.login || "Discord OAuth"}</strong>
                        {acc.personalChannelName
                          ? ` • Salon : ${acc.personalChannelName}`
                          : ""}
                      </p>
                    </div>

                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() => handleDeleteAccount(acc)}
                        title="Supprimer ce compte"
                        className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`discord-id-${acc.id}`} className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">ID utilisateur Discord · nécessaire pour le salon privé</label>
                    <input id={`discord-id-${acc.id}`} type="text" inputMode="numeric" value={discordIdDrafts[acc.id] ?? acc.discordId ?? ""} onChange={(e) => setDiscordIdDrafts((prev) => ({ ...prev, [acc.id]: e.target.value.replace(/[^0-9]/g, "") }))} placeholder="Ex. 112233445566778899" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    {acc.hasDiscordTutorRole && (
                      <input
                        type="url"
                        value={whVal}
                        onChange={(e) =>
                          setWebhookDrafts((prev) => ({
                            ...prev,
                            [acc.id]: e.target.value,
                          }))
                        }
                        placeholder="URL Webhook salon Transmission..."
                        className="sm:col-span-6 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                      />
                    )}
                    <div
                      className={`${
                        acc.hasDiscordTutorRole ? "sm:col-span-4" : "sm:col-span-10"
                      } relative`}
                    >
                      <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                      <input
                        type="text"
                        value={pwdVal}
                        onChange={(e) =>
                          setPwdDrafts((prev) => ({
                            ...prev,
                            [acc.id]: e.target.value,
                          }))
                        }
                        placeholder="Nouveau mdp (opt.)"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs font-mono text-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() => handleUpdateAccount(acc)}
                      className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#1D63B8] hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Maj</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
