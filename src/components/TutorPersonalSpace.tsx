"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  FolderKanban,
  Inbox,
  Webhook,
  CheckCheck,
  Send,
  Save,
  Hash,
  ExternalLink,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  TrendingUp,
  Award,
  Bot,
  Wand2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type {
  DossierTransmissionDTO,
  OfficerDTO,
  TitularisationRequestDTO,
  TutorProgressReviewDTO,
  VacationReportDTO,
  WebhookDispatchDTO,
} from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { formatGradeRioNomP } from "@/lib/formatOfficer";
import { FICHE_MAX_SCORE } from "@/lib/ficheSuiviConstants";
import FicheSuiviDetail from "./FicheSuiviDetail";
import TitularisationReviewPanel from "./TitularisationReviewPanel";
import TitularisationOralEvaluationPanel from "./TitularisationOralEvaluationPanel";

interface TutorPersonalSpaceProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  reports: VacationReportDTO[];
  progressReviews: TutorProgressReviewDTO[];
  titularisationRequests: TitularisationRequestDTO[];
  myTransmissions: DossierTransmissionDTO[];
  myWebhooks: WebhookDispatchDTO[];
  onRefresh: () => Promise<void>;
}

const PROGRESSION_LABELS: Record<string, string> = {
  progression_forte: "Très bonne progression",
  en_bonne_voie: "En bonne voie",
  a_consolider: "À consolider",
  vigilance: "Point de vigilance",
};

export default function TutorPersonalSpace({
  currentUser,
  officers,
  reports,
  progressReviews,
  titularisationRequests,
  myTransmissions,
  myWebhooks,
  onRefresh,
}: TutorPersonalSpaceProps) {
  const [subTab, setSubTab] = useState<"dossiers" | "titularisations" | "oral" | "inbox" | "webhook">(
    "dossiers"
  );

  const myTrainees = useMemo(
    () =>
      officers.filter(
        (o) => o.roleType === "stagiaire" && o.assignedTutorId === currentUser.id
      ),
    [officers, currentUser.id]
  );

  const [selectedTraineeId, setSelectedTraineeId] = useState<number | null>(
    myTrainees[0]?.id ?? null
  );

  // Salon transmission & Webhook state
  const [channelName, setChannelName] = useState(
    currentUser.personalChannelName ||
      `#transmission-${currentUser.lastName.toLowerCase()}`
  );
  const [webhookUrl, setWebhookUrl] = useState(
    currentUser.personalWebhookUrl || ""
  );
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [provisioningBot, setProvisioningBot] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<number, string>>(
    {}
  );
  const [savingReportId, setSavingReportId] = useState<number | null>(null);
  const [titularizing, setTitularizing] = useState(false);

  // Formulaire Mini Compte-Rendu du Tuteur vers son Tutoré
  const [reviewTitle, setReviewTitle] = useState("Point progression vacation");
  const [reviewReportId, setReviewReportId] = useState<string>("");
  const [reviewScore, setReviewScore] = useState<number>(38);
  const [reviewStatus, setReviewStatus] = useState<
    "progression_forte" | "en_bonne_voie" | "a_consolider" | "vigilance"
  >("en_bonne_voie");
  const [reviewStrengths, setReviewStrengths] = useState("");
  const [reviewImprovements, setReviewImprovements] = useState("");
  const [reviewSummary, setReviewSummary] = useState("");
  const [sendingReview, setSendingReview] = useState(false);
  const [dossierBanner, setDossierBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const activeTrainee = useMemo(() => {
    if (myTrainees.length === 0) return null;
    return (
      myTrainees.find((t) => t.id === selectedTraineeId) || myTrainees[0]
    );
  }, [myTrainees, selectedTraineeId]);

  const activeTraineeReports = useMemo(() => {
    if (!activeTrainee) return [];
    return reports.filter((r) => r.traineeId === activeTrainee.id);
  }, [reports, activeTrainee]);

  const activeTraineeReviews = useMemo(() => {
    if (!activeTrainee) return [];
    return progressReviews.filter((r) => r.traineeId === activeTrainee.id);
  }, [progressReviews, activeTrainee]);

  useEffect(() => {
    if (activeTraineeReports.length > 0) {
      setReviewScore(activeTraineeReports[0].overallScore);
    } else {
      setReviewScore(35);
    }
    setReviewReportId("");
  }, [activeTrainee?.id, activeTraineeReports.length]);

  const unreadCount = useMemo(
    () => myTransmissions.filter((t) => !t.isRead).length,
    [myTransmissions]
  );

  if (!currentUser.hasDiscordTutorRole) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-violet-50 border border-violet-200 flex items-center justify-center mx-auto">
          <FolderKanban className="w-7 h-7 text-violet-700" />
        </div>
        <h2 className="text-xl font-bold text-[#0B1F3A]">
          Espace personnel réservé aux tuteurs
        </h2>
        <p className="text-sm text-slate-600">
          Le rôle Discord <strong>« Tuteur »</strong> est requis pour accéder à
          l&apos;espace tuteur et au salon de transmission de dossier.
        </p>
      </div>
    );
  }

  async function handleSendProgressReview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTrainee) return;
    setSendingReview(true);
    setDossierBanner(null);

    try {
      const res = await apiFetch("/api/progress-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          traineeId: activeTrainee.id,
          vacationReportId: reviewReportId ? Number(reviewReportId) : null,
          title: reviewTitle,
          scoreOutOf50: reviewScore,
          progressionStatus: reviewStatus,
          strengths: reviewStrengths,
          improvements: reviewImprovements,
          summary: reviewSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDossierBanner({
          type: "err",
          text: data.error || "Impossible d'envoyer le mini compte-rendu.",
        });
        return;
      }

      const delivered = data.deliveryMode === "discord_live" || data.deliveryMode === "discord_bot_live";
      setDossierBanner({
        type: "ok",
        text: `Mini compte-rendu (${reviewScore}/${FICHE_MAX_SCORE}) enregistré dans l'espace personnel de ${formatGradeRioNomP(activeTrainee)}. ${delivered ? `Envoyé sur Discord (${data.channelName}).` : "Envoi Discord non confirmé : vérifiez la configuration du salon."}`,
      });
      setReviewTitle("Point progression vacation");
      setReviewStrengths("");
      setReviewImprovements("");
      setReviewSummary("");
      setReviewReportId("");
      await onRefresh();
    } catch {
      setDossierBanner({
        type: "err",
        text: "Erreur réseau lors de l'envoi du mini compte-rendu.",
      });
    } finally {
      setSendingReview(false);
    }
  }

  async function handleTitularizeActiveTrainee() {
    if (!activeTrainee) return;
    setTitularizing(true);
    setDossierBanner(null);
    try {
      const res = await apiFetch("/api/trainees/titularize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId: activeTrainee.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDossierBanner({
          type: "err",
          text: data.error || "Impossible d'effectuer la titularisation.",
        });
        return;
      }
      setDossierBanner({
        type: "ok",
        text: data.message,
      });
      await onRefresh();
    } finally {
      setTitularizing(false);
    }
  }

  async function handleSaveWebhookConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingWebhook(true);
    setStatusBanner(null);
    try {
      const res = await apiFetch("/api/tutor-space", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_webhook",
          personalChannelName: channelName,
          personalWebhookUrl: webhookUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: "err",
          text: data.error || "Impossible d'enregistrer le Webhook.",
        });
        return;
      }
      setStatusBanner({
        type: "ok",
        text: webhookUrl.trim()
          ? "Salon Transmission et URL Webhook Discord enregistrés."
          : "Nom du salon Transmission mis à jour.",
      });
      await onRefresh();
    } catch {
      setStatusBanner({
        type: "err",
        text: "Erreur réseau lors de la sauvegarde.",
      });
    } finally {
      setSavingWebhook(false);
    }
  }

  async function handleProvisionTutorChannel() {
    setProvisioningBot(true);
    setStatusBanner(null);
    try {
      const res = await apiFetch("/api/discord-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "provision_tutor_channel",
          officerId: currentUser.id,
        }),
      });
      const data = await res.json();
      if (data.officer?.personalChannelName) {
        setChannelName(data.officer.personalChannelName);
      }
      if (data.officer?.personalWebhookUrl) {
        setWebhookUrl(data.officer.personalWebhookUrl);
      }
      setStatusBanner({
        type: data.ok ? "ok" : "err",
        text: data.message || data.error || "Salon synchronisé.",
      });
      await onRefresh();
    } finally {
      setProvisioningBot(false);
    }
  }

  async function handleTestWebhook() {
    setTestingWebhook(true);
    setStatusBanner(null);
    try {
      const res = await apiFetch("/api/tutor-space", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_webhook" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: "err",
          text: data.error || "Échec du test Webhook.",
        });
        return;
      }
      const mode = data.dispatch?.deliveryMode;
      setStatusBanner({
        type: "ok",
        text:
          mode === "discord_live" || mode === "discord_bot_live"
            ? "Notification de test envoyée en direct sur votre salon Transmission Discord !"
            : mode === "erreur_webhook"
            ? "Erreur renvoyée par Discord sur l'URL configurée — aperçu archivé ci-dessous."
            : "Notification de test affichée dans votre salon Transmission ci-dessous.",
      });
      await onRefresh();
    } finally {
      setTestingWebhook(false);
    }
  }

  async function handleMarkAllRead() {
    await apiFetch("/api/tutor-space", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all_read" }),
    });
    await onRefresh();
  }

  async function handleMarkOneRead(id: number) {
    await apiFetch("/api/tutor-space", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read", transmissionId: id }),
    });
    await onRefresh();
  }

  async function handleStageStatusChange(
    traineeId: number,
    stageStatus: string
  ) {
    if (stageStatus === "titularise") {
      await handleTitularizeActiveTrainee();
      return;
    }
    await apiFetch("/api/tutor-space", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_stage_status",
        traineeId,
        stageStatus,
      }),
    });
    await onRefresh();
  }

  async function handleSaveReportFeedback(
    reportId: number,
    currentVal: string
  ) {
    setSavingReportId(reportId);
    try {
      await apiFetch("/api/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId,
          action: "feedback",
          tutorFeedback: currentVal,
        }),
      });
      await onRefresh();
    } finally {
      setSavingReportId(null);
    }
  }

  async function handleResendReportWebhook(reportId: number) {
    setSavingReportId(reportId);
    try {
      await apiFetch("/api/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId,
          action: "resend_webhook",
        }),
      });
      await onRefresh();
      setSubTab("webhook");
    } finally {
      setSavingReportId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* En-tête Tuteur */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 shadow-md border border-slate-800 flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-[#1D63B8] text-white">
              {currentUser.matricule}
            </span>
            <span className="text-xs font-mono text-sky-300">
              Espace Personnel Tuteur &amp; Salon Transmission de Dossier
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold font-mono">
            {formatGradeRioNomP(currentUser)}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300">
            Recevez les rapports de vos stagiaires, rédigez leurs mini
            comptes-rendus de progression et pilotez votre salon Transmission de
            dossier Discord.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center min-w-[110px]">
            <span className="text-xl font-extrabold font-mono block">
              {myTrainees.length}
            </span>
            <span className="text-[11px] text-slate-300">
              Tutoré(s) suivi(s)
            </span>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center min-w-[110px]">
            <span className="text-xl font-extrabold font-mono text-sky-300 block">
              {unreadCount}
            </span>
            <span className="text-[11px] text-slate-300">Non lu(s)</span>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center min-w-[110px]">
            <span className="text-xl font-extrabold font-mono text-emerald-300 block">
              {myWebhooks.length}
            </span>
            <span className="text-[11px] text-slate-300">
              Salon Transmission
            </span>
          </div>
        </div>
      </div>

      {/* Sous-navigation */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs">
        <button
          type="button"
          onClick={() => setSubTab("dossiers")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "dossiers"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <FolderKanban className="w-4 h-4" />
          <span>Mes Tutorés &amp; Mini Comptes-Rendus ({myTrainees.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("titularisations")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "titularisations"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Demandes de titularisation</span>
          {titularisationRequests.some((request) => request.status === "en_attente") && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-mono text-white">
              {titularisationRequests.filter((request) => request.status === "en_attente").length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("oral")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "oral"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Évaluation orale</span>
          {titularisationRequests.some((request) => !request.oralEvaluatedAt && ["en_attente", "corrigee"].includes(request.status)) && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-mono text-white">
              {titularisationRequests.filter((request) => !request.oralEvaluatedAt && ["en_attente", "corrigee"].includes(request.status)).length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("inbox")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "inbox"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Inbox className="w-4 h-4" />
          <span>Transmissions Reçues</span>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 text-[11px] font-mono rounded-full bg-red-600 text-white">
              {unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("webhook")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "webhook"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Webhook className="w-4 h-4" />
          <span>
            Mon Salon Transmission (
            {currentUser.personalChannelName || "#transmission-tuteur"})
          </span>
        </button>
      </div>

      {subTab === "titularisations" && (
        <TitularisationReviewPanel
          requests={titularisationRequests}
          onRefresh={onRefresh}
        />
      )}

      {subTab === "oral" && (
        <TitularisationOralEvaluationPanel
          requests={titularisationRequests}
          officers={officers}
          onRefresh={onRefresh}
        />
      )}

      {/* SUBTAB 1: MES TUTORÉS + MINI COMPTE-RENDU + RAPPORTS */}
      {subTab === "dossiers" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Liste des tutorés */}
          <div className="lg:col-span-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
              Gardiens Stagiaires rattachés à votre tutorat
            </h3>

            {myTrainees.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
                <p className="font-bold text-sm text-slate-800">
                  Aucun stagiaire associé pour l&apos;instant
                </p>
                <p className="text-xs text-slate-500">
                  Dès que le Responsable Pôle RC vous associera un Gardien
                  Stagiaire, son dossier complet et ses rapports arriveront ici.
                </p>
              </div>
            ) : (
              myTrainees.map((st) => {
                const stReports = reports.filter((r) => r.traineeId === st.id);
                const avg =
                  stReports.length > 0
                    ? Math.round(
                        stReports.reduce((a, b) => a + b.overallScore, 0) /
                          stReports.length
                      )
                    : null;
                const isSelected = activeTrainee?.id === st.id;

                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setSelectedTraineeId(st.id);
                      setDossierBanner(null);
                    }}
                    className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer ${
                      isSelected
                        ? "border-[#1D63B8] bg-white ring-2 ring-[#1D63B8]/20 shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0B1F3A] text-white">
                        {st.matricule}
                      </span>
                      <span className="text-xs font-mono font-semibold text-[#1D63B8]">
                        {avg !== null
                          ? `Moy. ${avg}/${FICHE_MAX_SCORE}`
                          : "0 rapport"}
                      </span>
                    </div>
                    <p className="font-mono font-bold text-xs text-slate-900 mt-2">
                      {formatGradeRioNomP(st)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1 mt-1.5 text-[11px]">
                      <span className="text-slate-500">
                        {stReports.length} rapport(s)
                      </span>
                      {st.stageStatus === "titularise" ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          Titularisé
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-sky-700">
                          {st.traineeChannelName || "#suivi-stagiaire"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Dossier complet du stagiaire sélectionné */}
          <div className="lg:col-span-8 space-y-6">
            {activeTrainee ? (
              <>
                {dossierBanner && (
                  <div
                    className={`animate-pop rounded-xl border p-4 flex items-start gap-3 text-sm ${
                      dossierBanner.type === "ok"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                        : "bg-red-50 border-red-200 text-red-900"
                    }`}
                  >
                    {dossierBanner.type === "ok" ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <span className="font-medium">{dossierBanner.text}</span>
                  </div>
                )}

                {/* Carte entête stagiaire + Titularisation */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-[#1D63B8] text-white">
                          DOSSIER {activeTrainee.matricule}
                        </span>
                        {activeTrainee.traineeChannelStatus === "suppression_en_attente" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3" />
                            Suppression programmée
                            {activeTrainee.traineeChannelDeleteAt
                              ? ` le ${new Date(activeTrainee.traineeChannelDeleteAt).toLocaleString("fr-FR")}`
                              : ""}
                          </span>
                        ) : activeTrainee.traineeChannelStatus ===
                        "supprime_titularisation" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Trash2 className="w-3 h-3" />
                            Salon suivi supprimé (Titularisé)
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                            Salon suivi :{" "}
                            {activeTrainee.traineeChannelName ||
                              "#suivi-stagiaire"}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold font-mono text-[#0B1F3A]">
                        {formatGradeRioNomP(activeTrainee)}
                      </h3>
                      {activeTrainee.assignmentNote && (
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mt-2">
                          <strong className="text-slate-800">
                            Consigne Pôle Recrutement :
                          </strong>{" "}
                          {activeTrainee.assignmentNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <select
                        value={activeTrainee.stageStatus}
                        disabled={activeTrainee.stageStatus === "titularise"}
                        onChange={(e) =>
                          handleStageStatusChange(
                            activeTrainee.id,
                            e.target.value
                          )
                        }
                        className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                      >
                        <option value="en_formation">En formation terrain</option>
                        <option value="apte_titularisation">
                          Apte à la titularisation
                        </option>
                        <option value="prolongation">
                          Prolongation de stage
                        </option>
                        <option value="titularise">Titularisé</option>
                      </select>

                      {activeTrainee.stageStatus !== "titularise" && (
                        <button
                          type="button"
                          disabled={titularizing}
                          onClick={handleTitularizeActiveTrainee}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>
                            {titularizing
                              ? "Titularisation..."
                              : "Valider titulaire (salon supprimé dans 24 h)"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* FORMULAIRE MINI COMPTE-RENDU DU TUTEUR POUR SON TUTORÉ */}
                  <form
                    onSubmit={handleSendProgressReview}
                    className="rounded-2xl border border-sky-200 bg-sky-50/40 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm sm:text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-[#1D63B8]" />
                          <span>
                            Rédiger un mini compte-rendu de progression pour mon
                            tutoré
                          </span>
                        </h4>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Transmet sa note (/{FICHE_MAX_SCORE}), sa progression
                          et vos conseils directement dans son{" "}
                          <strong>espace personnel de suivi</strong> et dans son{" "}
                          <strong>salon Discord personnel</strong>{" "}
                          <code>
                            {activeTrainee.traineeChannelName ||
                              "#suivi-stagiaire"}
                          </code>
                          .
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Titre du point de suivi *
                        </label>
                        <input
                          type="text"
                          required
                          value={reviewTitle}
                          onChange={(e) => setReviewTitle(e.target.value)}
                          placeholder="Ex: Bilan Semaine 2 / Suite vacation"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Note transmise (/{FICHE_MAX_SCORE}) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={FICHE_MAX_SCORE}
                          required
                          value={reviewScore}
                          onChange={(e) =>
                            setReviewScore(Number(e.target.value))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-bold text-[#0B1F3A] focus:border-[#1D63B8] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Niveau de progression *
                        </label>
                        <select
                          value={reviewStatus}
                          onChange={(e) =>
                            setReviewStatus(
                              e.target.value as
                                | "progression_forte"
                                | "en_bonne_voie"
                                | "a_consolider"
                                | "vigilance"
                            )
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                        >
                          <option value="progression_forte">
                            🚀 Très bonne progression
                          </option>
                          <option value="en_bonne_voie">
                            🟢 En bonne voie
                          </option>
                          <option value="a_consolider">
                            🟠 À consolider
                          </option>
                          <option value="vigilance">
                            🔴 Point de vigilance
                          </option>
                        </select>
                      </div>
                    </div>

                    {activeTraineeReports.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Lier à un rapport de vacation (optionnel)
                        </label>
                        <select
                          value={reviewReportId}
                          onChange={(e) => {
                            setReviewReportId(e.target.value);
                            const found = activeTraineeReports.find(
                              (r) => String(r.id) === e.target.value
                            );
                            if (found) setReviewScore(found.overallScore);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="">
                            — Aucun rapport spécifique (bilan général) —
                          </option>
                          {activeTraineeReports.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.referenceCode} ({r.shiftDate} · {r.patrolCallsign})
                              — {r.overallScore}/{FICHE_MAX_SCORE}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Points forts / Acquis validés
                        </label>
                        <textarea
                          rows={2}
                          value={reviewStrengths}
                          onChange={(e) => setReviewStrengths(e.target.value)}
                          placeholder="Ex: Bonne posture citoyen, tenue impeccable, sécurité maîtrisée..."
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Axes à travailler pour progresser
                        </label>
                        <textarea
                          rows={2}
                          value={reviewImprovements}
                          onChange={(e) =>
                            setReviewImprovements(e.target.value)
                          }
                          placeholder="Ex: Travailler la phraséologie radio et les écrits professionnels..."
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                        Mini compte-rendu / Message au tutoré *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={reviewSummary}
                        onChange={(e) => setReviewSummary(e.target.value)}
                        placeholder="Synthèse transmise directement sur son espace de suivi et son salon perso Discord..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={sendingReview}
                        className="btn-shine inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1D63B8] hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {sendingReview
                            ? "Transmission..."
                            : "Envoyer sur son espace de suivi & salon perso"}
                        </span>
                      </button>
                    </div>
                  </form>

                  {/* Historique des mini comptes-rendus déjà transmis */}
                  {activeTraineeReviews.length > 0 && (
                    <div className="space-y-2.5 pt-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Mini comptes-rendus déjà envoyés à ce tutoré (
                        {activeTraineeReviews.length})
                      </h4>
                      <div className="space-y-2">
                        {activeTraineeReviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#0B1F3A]">
                                {rev.title}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold px-2 py-0.5 rounded bg-[#0B1F3A] text-white">
                                  {rev.scoreOutOf50}/{FICHE_MAX_SCORE}
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-semibold">
                                  {PROGRESSION_LABELS[rev.progressionStatus] ||
                                    rev.progressionStatus}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {new Date(rev.createdAt).toLocaleDateString(
                                    "fr-FR"
                                  )}
                                </span>
                              </div>
                            </div>
                            <p className="text-slate-700">{rev.summary}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Rapports de vacation reçus pour ce stagiaire */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
                  <h4 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#1D63B8]" />
                    <span>
                      Rapports de Vacation reçus ({activeTraineeReports.length})
                    </span>
                  </h4>

                  {activeTraineeReports.length === 0 ? (
                    <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                      Aucun rapport de vacation reçu pour ce Gardien Stagiaire.
                    </div>
                  ) : (
                    activeTraineeReports.map((rep) => {
                      const evaluator = officers.find(
                        (o) => o.id === rep.evaluatorId
                      );
                      const draftVal =
                        feedbackDrafts[rep.id] ?? rep.tutorFeedback ?? "";

                      return (
                        <div
                          key={rep.id}
                          className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#0B1F3A] bg-slate-200/80 px-2 py-0.5 rounded">
                                {rep.referenceCode}
                              </span>
                              <span className="text-xs font-semibold text-slate-800">
                                {rep.patrolCallsign} • {rep.shiftDate} (
                                {rep.shiftHours})
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white">
                                {rep.overallScore}/{FICHE_MAX_SCORE}
                              </span>
                            </div>
                          </div>

                          <FicheSuiviDetail
                            report={rep}
                            traineeDisplay={formatGradeRioNomP(activeTrainee)}
                            evaluatorDisplay={
                              rep.evaluatorLabel ||
                              (evaluator
                                ? formatGradeRioNomP(evaluator)
                                : "Effectif PM")
                            }
                          />

                          <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={draftVal}
                              onChange={(e) =>
                                setFeedbackDrafts((prev) => ({
                                  ...prev,
                                  [rep.id]: e.target.value,
                                }))
                              }
                              placeholder="Note interne tuteur sur cette vacation..."
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingReportId === rep.id}
                              onClick={() =>
                                handleSaveReportFeedback(rep.id, draftVal)
                              }
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D63B8] hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Annoter</span>
                            </button>
                            <button
                              type="button"
                              disabled={savingReportId === rep.id}
                              onClick={() => handleResendReportWebhook(rep.id)}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Renvoyer Salon</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                Sélectionnez un Gardien Stagiaire pour consulter ses rapports et
                lui transmettre son mini compte-rendu de progression.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: INBOX TRANSMISSIONS */}
      {subTab === "inbox" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A]">
                Journal des Transmissions de Dossiers Reçues
              </h3>
              <p className="text-xs text-slate-500">
                Chaque rapport de vacation concernant vos stagiaires est
                automatiquement acheminé ici et dans votre salon Transmission
                Discord.
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition cursor-pointer"
              >
                <CheckCheck className="w-4 h-4 text-[#1D63B8]" />
                <span>Tout marquer comme lu</span>
              </button>
            )}
          </div>

          {myTransmissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aucune transmission reçue pour le moment.
            </div>
          ) : (
            <div className="space-y-3">
              {myTransmissions.map((tr) => (
                <div
                  key={tr.id}
                  className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
                    tr.isRead
                      ? "border-slate-200 bg-white"
                      : "border-sky-300 bg-sky-50/50"
                  }`}
                >
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2">
                      {!tr.isRead && (
                        <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-[#1D63B8] text-white">
                          Nouveau
                        </span>
                      )}
                      <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {tr.transmissionType === "affectation_stagiaire"
                          ? "Association Stagiaire"
                          : "Rapport de Vacation"}
                      </span>
                      <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(tr.createdAt).toLocaleString("fr-FR")}
                      </span>
                    </div>
                    <p className="font-bold text-sm text-slate-900">
                      {tr.title}
                    </p>
                    <p className="text-xs text-slate-600">{tr.summary}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTraineeId(tr.traineeId);
                        if (!tr.isRead) handleMarkOneRead(tr.id);
                        setSubTab("dossiers");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#153259] cursor-pointer"
                    >
                      Ouvrir dossier
                    </button>
                    {!tr.isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkOneRead(tr.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Lu
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: MON SALON TRANSMISSION DE DOSSIER (BOT + WEBHOOK) */}
      {subTab === "webhook" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 h-fit">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[#1D63B8]">
                Salon Transmission de Dossier
              </span>
              <h3 className="text-lg font-bold text-[#0B1F3A] mt-0.5">
                Liaison Discord du Tuteur
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Chaque rapport d&apos;un stagiaire associé à votre nom arrive
                directement dans ce salon Discord privé.
              </p>
            </div>

            {statusBanner && (
              <div
                className={`rounded-xl border p-3.5 text-xs font-medium ${
                  statusBanner.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}
              >
                {statusBanner.text}
              </div>
            )}

            {/* Bouton Bot création auto salon transmission */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#5865F2]" />
                  <span className="text-xs font-bold text-indigo-950">
                    Création auto par le Bot Discord
                  </span>
                </div>
                <button
                  type="button"
                  disabled={provisioningBot}
                  onClick={handleProvisionTutorChannel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>
                    {provisioningBot
                      ? "Création..."
                      : "Créer / lier mon salon"}
                  </span>
                </button>
              </div>
              <p className="text-[11px] text-indigo-900/80">
                Crée votre salon privé <code>#transmission-...</code> et son
                Webhook directement sur votre serveur Discord via le Bot.
              </p>
            </div>

            <form onSubmit={handleSaveWebhookConfig} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Nom du salon Transmission
                </label>
                <div className="relative">
                  <Hash className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="#transmission-blas"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3.5 py-2 text-sm font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  URL Webhook Discord (manuelle ou auto-liée par le Bot)
                </label>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-mono text-slate-900 focus:border-[#1D63B8] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingWebhook}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#153259] text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {savingWebhook ? "Sauvegarde..." : "Enregistrer"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={testingWebhook}
                  onClick={handleTestWebhook}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{testingWebhook ? "Envoi..." : "Tester"}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Flux Embeds du salon Transmission */}
          <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-800 bg-[#313338] text-slate-100 shadow-lg flex flex-col">
            <div className="bg-[#2B2D31] px-5 py-3.5 border-b border-black/30 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Hash className="w-5 h-5 text-slate-400" />
                <span className="font-bold text-sm text-white font-mono">
                  {(
                    currentUser.personalChannelName ||
                    `transmission-${currentUser.lastName.toLowerCase()}`
                  ).replace(/^#/, "")}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-[#5865F2]/30 text-indigo-200 border border-indigo-400/30">
                  Salon Transmission Dossier
                </span>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {myWebhooks.length} message(s)
              </span>
            </div>

            <div className="p-5 space-y-5 max-h-[620px] overflow-y-auto">
              {myWebhooks.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">
                  Aucun rapport ou dossier reçu dans votre salon Transmission
                  pour le moment.
                </div>
              ) : (
                myWebhooks.map((wh) => {
                  const emb = wh.embedPayload;
                  return (
                    <div key={wh.id} className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-[#1D63B8] flex items-center justify-center text-xs font-bold text-white">
                          PM
                        </div>
                        <span className="font-semibold text-sm text-white">
                          {emb.username}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#5865F2] text-white">
                          BOT
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(wh.createdAt).toLocaleString("fr-FR")}
                        </span>
                        <span
                          className={`ml-auto text-[10px] font-mono px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                            wh.deliveryMode === "discord_live" ||
                            wh.deliveryMode === "discord_bot_live"
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                              : wh.deliveryMode === "erreur_webhook"
                              ? "bg-red-500/20 text-red-300 border border-red-500/30"
                              : "bg-slate-700 text-slate-300"
                          }`}
                        >
                          {wh.deliveryMode === "discord_live" ||
                          wh.deliveryMode === "discord_bot_live" ? (
                            <>
                              <ExternalLink className="w-3 h-3" />
                              Discord Live
                            </>
                          ) : wh.deliveryMode === "erreur_webhook" ? (
                            <>Erreur ({wh.httpStatus})</>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-sky-400" />
                              Salon Intégré
                            </>
                          )}
                        </span>
                      </div>

                      <div
                        className="ml-9 rounded-md bg-[#2B2D31] p-4 border-l-4 space-y-3"
                        style={{ borderLeftColor: emb.colorHex || "#1D63B8" }}
                      >
                        <p className="font-bold text-sm text-white">
                          {emb.title}
                        </p>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {emb.description}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          {emb.fields.map((f, idx) => (
                            <div
                              key={idx}
                              className={f.inline ? "col-span-1" : "sm:col-span-2"}
                            >
                              <p className="text-[11px] font-bold text-slate-200">
                                {f.name}
                              </p>
                              <p className="text-xs text-slate-300 whitespace-pre-line mt-0.5">
                                {f.value}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="pt-2 border-t border-white/10 text-[11px] text-slate-400">
                          {emb.footerText}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
