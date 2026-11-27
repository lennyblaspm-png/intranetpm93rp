"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Hash,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Award,
  Trash2,
  Wand2,
  Activity,
  Lock,
} from "lucide-react";
import type {
  BotChannelEventDTO,
  DiscordConfigStatusDTO,
  OfficerDTO,
} from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { formatGradeRioNomP } from "@/lib/formatOfficer";

interface DiscordBotTabProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  botEvents: BotChannelEventDTO[];
  discordStatus: DiscordConfigStatusDTO;
  onRefresh: () => Promise<void>;
}

const ENV_GUIDE: Array<{ key: string; label: string; required?: boolean }> = [
  { key: "DISCORD_BOT_TOKEN", label: "Token du Bot Discord", required: true },
  { key: "DISCORD_GUILD_ID", label: "ID du serveur Discord PM", required: true },
  { key: "DISCORD_CLIENT_ID", label: "OAuth2 Client ID", required: true },
  { key: "DISCORD_CLIENT_SECRET", label: "OAuth2 Client Secret", required: true },
  {
    key: "DISCORD_POLICE_ROLE_ID",
    label: "Rôle « Police municipale » (Rapports)",
    required: true,
  },
  {
    key: "DISCORD_RESPONSABLE_ROLE_ID",
    label: "Rôle « Responsable » (Pôle RC)",
    required: true,
  },
  {
    key: "DISCORD_TUTOR_ROLE_ID",
    label: "Rôle « Tuteur » (Salon transmission)",
    required: true,
  },
  {
    key: "DISCORD_STAGIAIRE_ROLE_ID",
    label: "Rôle « Stagiaire » (Espace suivi)",
    required: true,
  },
  {
    key: "DISCORD_CATEGORY_TRANSMISSION_ID",
    label: "Catégorie des transmissions tuteurs",
  },
  {
    key: "DISCORD_CATEGORY_SUIVI_ID",
    label: "Catégorie de suivi des stagiaires",
  },
];

export default function DiscordBotTab({
  currentUser,
  officers,
  botEvents,
  discordStatus,
  onRefresh,
}: DiscordBotTabProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    botValid?: boolean;
    botInGuild?: boolean;
    botTag?: string;
    guildName?: string;
    rolesCheck?: Array<{
      key: string;
      label: string;
      id: string | null;
      found: boolean;
      discordName?: string;
    }>;
    categoriesCheck?: Array<{ key: string; label: string; id: string; found: boolean; discordName?: string }>;
    categoriesError?: string;
    error?: string;
  } | null>(null);
  const [origin, setOrigin] = useState("");
  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  function handleCopy(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const tutors = useMemo(
    () => officers.filter((o) => o.hasDiscordTutorRole),
    [officers]
  );

  const trainees = useMemo(
    () => officers.filter((o) => o.roleType === "stagiaire"),
    [officers]
  );

  if (!currentUser.isRecruitmentHead) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-xl mx-auto text-center space-y-3">
        <Lock className="w-10 h-10 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-[#0B1F3A]">
          Réservé au rôle Discord « Responsable » (Pôle RC)
        </h2>
        <p className="text-sm text-slate-600">
          Seul le Responsable de Pôle Recrutement peut piloter le Bot Discord et
          la gestion des salons automatiques.
        </p>
      </div>
    );
  }

  async function handleTestBot() {
    setTesting(true);
    setBanner(null);
    try {
      const res = await apiFetch("/api/discord-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_connection" }),
      });
      const data = await res.json();
      setTestResult(data.test || { ok: false, error: data.error });
    } catch {
      setTestResult({ ok: false, error: "Erreur réseau lors du test Bot." });
    } finally {
      setTesting(false);
    }
  }

  async function handleSyncAll() {
    if (!discordStatus.botReady) {
      setBanner({ type: "err", text: "Le bot n'est pas configuré : aucun salon Discord n'a été créé." });
      return;
    }
    const targets = [
      ...tutors.map((tutor) => ({ action: "provision_tutor_channel", officerId: tutor.id })),
      ...trainees.filter((trainee) => trainee.stageStatus !== "titularise").map((trainee) => ({ action: "provision_trainee_channel", traineeId: trainee.id })),
    ];
    if (!targets.length) {
      setBanner({ type: "ok", text: "Aucun salon à synchroniser pour le moment." });
      return;
    }
    let success = 0;
    const failures: string[] = [];
    for (let i = 0; i < targets.length; i++) {
      setSyncProgress(`${i + 1}/${targets.length}`);
      try {
        const res = await apiFetch("/api/discord-bot", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(targets[i]),
        });
        const data = await res.json();
        if (res.ok && data.mode === "discord_bot_live") success++;
        else failures.push(data.message || data.error || "Erreur de synchronisation.");
      } catch { failures.push("Connexion au serveur impossible."); }
    }
    setSyncProgress(null);
    setBanner({ type: failures.length ? "err" : "ok", text: `${success}/${targets.length} salons synchronisés sur Discord.${failures.length ? ` ${failures[0]}` : ""}` });
    await onRefresh();
  }

  async function handleProvisionTutor(officerId: number) {
    setBusyKey(`tut-${officerId}`);
    setBanner(null);
    try {
      const res = await apiFetch("/api/discord-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "provision_tutor_channel",
          officerId,
        }),
      });
      const data = await res.json();
      setBanner({
        type: data.ok ? "ok" : "err",
        text: data.message || data.error || "Action exécutée.",
      });
      await onRefresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleProvisionTrainee(traineeId: number) {
    setBusyKey(`stag-${traineeId}`);
    setBanner(null);
    try {
      const res = await apiFetch("/api/discord-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "provision_trainee_channel",
          traineeId,
        }),
      });
      const data = await res.json();
      setBanner({
        type: data.ok ? "ok" : "err",
        text: data.message || data.error || "Action exécutée.",
      });
      await onRefresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTitularize(trainee: OfficerDTO) {
    setBusyKey(`tit-${trainee.id}`);
    setBanner(null);
    try {
      const res = await apiFetch("/api/trainees/titularize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId: trainee.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Impossible d'effectuer la titularisation.",
        });
        return;
      }
      setBanner({
        type: "ok",
        text: data.message,
      });
      await onRefresh();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Bannière état global du Bot */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 shadow-md border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#5865F2] text-white text-xs font-bold">
              <Bot className="w-3.5 h-3.5" />
              BOT DISCORD ASSOCIÉ
            </span>
            <span
              className={`text-xs font-mono px-2.5 py-0.5 rounded border ${
                discordStatus.botReady
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/30"
                  : "bg-amber-500/20 text-amber-200 border-amber-400/30"
              }`}
            >
              {discordStatus.botReady
                ? "Token Bot + Serveur configurés"
                : "En attente des variables Discord (.env)"}
            </span>
          </div>
          <h2 className="text-xl font-bold">
            Pilotage du Bot Discord, Salons Suivi &amp; Transmission
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Le Bot gère la vérification des rôles (<code>Police municipale</code>,{" "}
            <code>Responsable</code>, <code>Tuteur</code>, <code>Stagiaire</code>),
            crée automatiquement les salons de suivi des stagiaires, les salons
            transmission des tuteurs, et supprime le salon d&apos;un stagiaire
            dès sa titularisation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {discordStatus.botInviteUrl && (
            <a
              href={discordStatus.botInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-md transition"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Inviter le Bot sur mon serveur Discord</span>
            </a>
          )}
          <button
            type="button"
            disabled={testing}
            onClick={handleTestBot}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs sm:text-sm font-bold shadow-md transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${testing ? "animate-spin" : ""}`} />
            <span>
              {testing ? "Test en cours..." : "Tester le Bot sur Discord"}
            </span>
          </button>
        </div>
      </div>

      {/* Catégories choisies : identifiants publics, jamais les secrets du bot. */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <p className="text-[10px] font-mono font-bold uppercase tracking-[.16em] text-[#1D63B8]">Organisation Discord</p>
            <h3 className="mt-1 text-base font-bold text-[#0B1F3A]">Catégories des salons personnels</h3>
            <p className="mt-1 text-xs text-slate-500">Le bot crée un salon privé par personne dans la catégorie correspondante. Les salons déjà créés peuvent être synchronisés.</p>
          </div>
          <button type="button" disabled={Boolean(syncProgress)} onClick={handleSyncAll} className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#153259] disabled:opacity-50 cursor-pointer">
            <RefreshCw className={`h-4 w-4 ${syncProgress ? "animate-spin" : ""}`} />
            {syncProgress ? `Synchronisation ${syncProgress}` : "Synchroniser les salons existants"}
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border border-violet-100 bg-violet-50/60 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-violet-700"><ShieldCheck className="h-5 w-5" /></span>
            <div className="min-w-0"><p className="text-sm font-bold text-slate-900">Transmissions des tuteurs</p><p className="mt-1 text-xs text-slate-500">Rapports des stagiaires associés</p><code className="mt-1 block text-[11px] text-violet-700">{discordStatus.categories.tutor}</code></div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-sky-100 bg-sky-50/60 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-sky-700"><Hash className="h-5 w-5" /></span>
            <div className="min-w-0"><p className="text-sm font-bold text-slate-900">Suivi des stagiaires</p><p className="mt-1 text-xs text-slate-500">Bilans de progression envoyés par le tuteur</p><code className="mt-1 block text-[11px] text-sky-700">{discordStatus.categories.trainee}</code></div>
          </div>
        </div>
      </section>

      {/* URLs à coller dans Discord Developer Portal */}
      {origin && (
        <div className="bg-white rounded-2xl border border-indigo-200 shadow-xs p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5865F2] block">
              URL Redirect OAuth2 (à ajouter dans OAuth2 → Redirects)
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-xl bg-slate-100 border border-slate-200 px-3 py-2 text-xs text-slate-900 truncate">
                {origin}/api/auth/discord/callback
              </code>
              <button
                type="button"
                onClick={() =>
                  handleCopy("redirect", `${origin}/api/auth/discord/callback`)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedKey === "redirect" ? "Copié !" : "Copier"}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
              Interactions Endpoint URL (Optionnel — clé publique configurée)
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-xl bg-slate-100 border border-slate-200 px-3 py-2 text-xs text-slate-900 truncate">
                {origin}/api/discord/interactions
              </code>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    "interactions",
                    `${origin}/api/discord/interactions`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copiedKey === "interactions" ? "Copié !" : "Copier"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {testResult && (
        <div
          className={`animate-pop rounded-xl border p-4 space-y-3 text-sm ${
            testResult.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-amber-50 border-amber-200 text-amber-950"
          }`}
        >
          <div className="flex items-start gap-3">
            {testResult.ok ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              {testResult.ok ? (
                <p className="font-semibold">
                  Bot connecté avec succès : <code>@{testResult.botTag}</code>{" "}
                  sur le serveur <strong>{testResult.guildName}</strong> !
                </p>
              ) : (
                <p className="font-medium">{testResult.error}</p>
              )}
            </div>
          </div>

          {testResult.categoriesCheck && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {testResult.categoriesCheck.map((category) => (
                <div key={category.key} className={`rounded-lg border px-3 py-2 text-xs ${category.found ? "bg-white border-emerald-200 text-emerald-900" : "bg-red-50 border-red-200 text-red-900"}`}>
                  <p className="font-bold">{category.found ? "✓" : "✕"} {category.label}</p>
                  <p className="mt-0.5 font-mono text-[10px]">{category.found ? `${category.discordName} · ${category.id}` : `Catégorie introuvable ou inaccessible · ${category.id}`}</p>
                </div>
              ))}
              {testResult.categoriesError && <p className="text-xs text-red-800">{testResult.categoriesError}</p>}
            </div>
          )}
          {testResult.rolesCheck && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
              {testResult.rolesCheck.map((rc) => (
                <div
                  key={rc.key}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    rc.found
                      ? "bg-white border-emerald-200 text-emerald-900"
                      : "bg-red-50 border-red-200 text-red-900"
                  }`}
                >
                  <p className="font-bold">
                    {rc.found ? "✓" : "✕"} {rc.label}
                  </p>
                  <p className="font-mono text-[10px] opacity-80 truncate mt-0.5">
                    {rc.found
                      ? `@${rc.discordName}`
                      : `Introuvable (${rc.id || "non défini"})`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {banner && (
        <div
          className={`animate-pop rounded-xl border p-4 flex items-start gap-3 text-sm ${
            banner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <span className="font-medium">{banner.text}</span>
        </div>
      )}

      {/* Checklist des variables .env + Permissions requises */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2 border-b border-slate-100 pb-3">
            <ShieldCheck className="w-5 h-5 text-[#1D63B8]" />
            <span>Variables d&apos;environnement Discord (.env)</span>
          </h3>

          <div className="space-y-2">
            {ENV_GUIDE.map((item) => {
              const configured = Boolean(discordStatus.entries[item.key]);
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {configured ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <code className="font-bold text-[#0B1F3A] text-[11px] block truncate">
                        {item.key}
                      </code>
                      <span className="text-[11px] text-slate-500">
                        {item.label}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                      configured
                        ? "bg-emerald-100 text-emerald-800"
                        : item.required
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {configured ? "OK" : item.required ? "Requis" : "Optionnel"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2 border-b border-slate-100 pb-3">
            <Bot className="w-5 h-5 text-[#5865F2]" />
            <span>Permissions Bot à activer sur le Portail Discord</span>
          </h3>

          <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
            <p>
              Sur <strong>discord.com/developers/applications</strong>, dans votre
              application :
            </p>
            <ol className="list-decimal ml-4 space-y-2">
              <li>
                <strong>Onglet Bot</strong> : activez l&apos;intent{" "}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded text-[#0B1F3A]">
                  Server Members Intent
                </code>{" "}
                et copiez le Token dans <code>DISCORD_BOT_TOKEN</code>.
              </li>
              <li>
                <strong>OAuth2 → Redirects</strong> : ajoutez{" "}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded text-[#0B1F3A]">
                  https://VOTRE-DOMAINE/api/auth/discord/callback
                </code>
                .
              </li>
              <li>
                <strong>Inviter le Bot sur votre serveur</strong> avec ces
                permissions exactes :
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[
                    "View Channels",
                    "Manage Channels",
                    "Manage Webhooks",
                    "Manage Roles (Permissions)",
                    "Send Messages",
                    "Embed Links",
                    "Read Message History",
                  ].map((perm) => (
                    <span
                      key={perm}
                      className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </li>
              <li>
                Assurez-vous que le rôle du Bot soit placé{" "}
                <strong>au-dessus</strong> des salons de suivi pour qu&apos;il
                puisse créer et supprimer automatiquement les salons lors de la
                titularisation.
              </li>
            </ol>
          </div>
        </section>
      </div>

      {/* Gestion des Salons Suivi Stagiaires + Titularisation Auto-Delete */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Hash className="w-5 h-5 text-[#1D63B8]" />
            <span>
              Salons de Suivi Progression Stagiaires ({trainees.length}) — Suppression
              auto à la titularisation
            </span>
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {trainees.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucun Gardien Stagiaire enregistré. Ajoutez-en dans « Gestion des
              stagiaires » pour que le Bot crée automatiquement leur salon de
              suivi.
            </p>
          ) : (
            trainees.map((st) => {
              const isTit = st.stageStatus === "titularise";
              return (
                <div
                  key={st.id}
                  className="p-4 px-6 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="space-y-0.5">
                    <p className="font-mono text-xs font-bold text-[#0B1F3A]">
                      {formatGradeRioNomP(st)}
                    </p>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                      <code>
                        {st.traineeChannelName || "Salon non initialisé"}
                      </code>
                      {st.traineeChannelStatus === "suppression_en_attente" ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                          Suppression programmée
                          {st.traineeChannelDeleteAt ? ` le ${new Date(st.traineeChannelDeleteAt).toLocaleString("fr-FR")}` : ""}
                        </span>
                      ) : st.traineeChannelStatus === "supprime_titularisation" ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          <Trash2 className="w-3 h-3" />
                          Salon supprimé auto (Titularisé)
                        </span>
                      ) : st.traineeChannelStatus === "actif" ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                          Salon suivi actif
                          {st.traineeChannelId ? ` (ID ${st.traineeChannelId})` : ""}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Non créé
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isTit && (
                      <>
                        <button
                          type="button"
                          disabled={busyKey === `stag-${st.id}`}
                          onClick={() => handleProvisionTrainee(st.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-semibold cursor-pointer"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>
                            {busyKey === `stag-${st.id}`
                              ? "Création..."
                              : "Créer / Synchroniser salon"}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={busyKey === `tit-${st.id}`}
                          onClick={() => handleTitularize(st)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>
                            {busyKey === `tit-${st.id}`
                              ? "Titularisation..."
                              : "Titulariser & Supprimer salon"}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Salons Transmission de dossier des Tuteurs */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Hash className="w-5 h-5 text-violet-600" />
            <span>
              Salons « Transmission de dossier » des Tuteurs ({tutors.length})
            </span>
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {tutors.map((tut) => (
            <div
              key={tut.id}
              className="p-4 px-6 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
            >
              <div className="space-y-0.5">
                <p className="font-mono text-xs font-bold text-[#0B1F3A]">
                  {formatGradeRioNomP(tut)}
                </p>
                <p className="text-xs text-slate-500">
                  Salon :{" "}
                  <code>
                    {tut.personalChannelName || "#transmission-tuteur"}
                  </code>
                  {tut.personalChannelId
                    ? ` (Discord ID ${tut.personalChannelId})`
                    : ""}{" "}
                  •{" "}
                  {tut.personalWebhookUrl
                    ? "Webhook Discord actif"
                    : "Mode salon intégré"}
                </p>
              </div>
              <button
                type="button"
                disabled={busyKey === `tut-${tut.id}`}
                onClick={() => handleProvisionTutor(tut.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#153259] text-white text-xs font-semibold cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>
                  {busyKey === `tut-${tut.id}`
                    ? "Provisionnement..."
                    : "Créer / Lier salon Transmission"}
                </span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Journal des événements du Bot */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2 border-b border-slate-100 pb-3">
          <Activity className="w-5 h-5 text-[#1D63B8]" />
          <span>Journal d&apos;activité du Bot Discord ({botEvents.length})</span>
        </h3>

        {botEvents.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-6">
            Aucune opération Bot enregistrée pour l&apos;instant.
          </p>
        ) : (
          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
            {botEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#0B1F3A] text-white">
                      {ev.eventType}
                    </span>
                    <code className="text-[11px] text-[#1D63B8] font-bold">
                      {ev.channelName}
                    </code>
                    <span className="text-[10px] text-slate-400">
                      {new Date(ev.createdAt).toLocaleString("fr-FR")}
                    </span>
                  </div>
                  <p className="text-slate-700">{ev.details}</p>
                </div>

                <span
                  className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full ${
                    ev.deliveryMode === "discord_bot_live"
                      ? "bg-emerald-100 text-emerald-800"
                      : ev.deliveryMode === "erreur_bot"
                      ? "bg-red-100 text-red-800"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {ev.deliveryMode}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
