"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  ClipboardList,
  Hash,
  MessageSquareHeart,
  ShieldCheck,
  TrendingUp,
  Webhook,
  Sparkles,
  ExternalLink,
  Trash2,
} from "lucide-react";
import type {
  OfficerDTO,
  TutorProgressReviewDTO,
  TitularisationRequestDTO,
  VacationReportDTO,
  WebhookDispatchDTO,
} from "@/types/panel";
import { formatGradeRioNomP } from "@/lib/formatOfficer";
import { FICHE_MAX_SCORE } from "@/lib/ficheSuiviConstants";
import FicheSuiviDetail from "./FicheSuiviDetail";
import TitularisationRequestForm from "./TitularisationRequestForm";

interface TraineePersonalSpaceProps {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  reports: VacationReportDTO[];
  progressReviews: TutorProgressReviewDTO[];
  titularisationRequests: TitularisationRequestDTO[];
  traineeChannelMessages: WebhookDispatchDTO[];
  onRefresh: () => Promise<void>;
}

const PROGRESSION_META: Record<
  string,
  { label: string; cls: string; barPct: number; barColor: string }
> = {
  progression_forte: {
    label: "Très bonne progression",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    barPct: 92,
    barColor: "bg-emerald-500",
  },
  en_bonne_voie: {
    label: "En bonne voie",
    cls: "bg-sky-50 text-sky-800 border-sky-200",
    barPct: 72,
    barColor: "bg-[#1D63B8]",
  },
  a_consolider: {
    label: "À consolider",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
    barPct: 48,
    barColor: "bg-amber-500",
  },
  vigilance: {
    label: "Point de vigilance",
    cls: "bg-red-50 text-red-800 border-red-200",
    barPct: 26,
    barColor: "bg-red-500",
  },
};

export default function TraineePersonalSpace({
  currentUser,
  officers,
  reports,
  progressReviews,
  titularisationRequests,
  traineeChannelMessages,
  onRefresh,
}: TraineePersonalSpaceProps) {
  const [subTab, setSubTab] = useState<"suivi" | "rapports" | "salon" | "titularisation">("suivi");

  const myReports = useMemo(
    () => reports.filter((r) => r.traineeId === currentUser.id),
    [reports, currentUser.id]
  );

  const myReviews = useMemo(
    () => progressReviews.filter((rev) => rev.traineeId === currentUser.id),
    [progressReviews, currentUser.id]
  );

  const myTutor = useMemo(
    () => officers.find((o) => o.id === currentUser.assignedTutorId) || null,
    [officers, currentUser.assignedTutorId]
  );

  const averageScore = useMemo(() => {
    if (myReports.length === 0) return null;
    return Math.round(
      myReports.reduce((sum, r) => sum + r.overallScore, 0) / myReports.length
    );
  }, [myReports]);

  const isTitularized = currentUser.stageStatus === "titularise";
  const channelLabel =
    currentUser.traineeChannelName ||
    `#suivi-${currentUser.lastName.toLowerCase()}`;

  return (
    <div className="space-y-6">
      {/* En-tête personnel du Stagiaire */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 shadow-md border border-slate-800 flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-[#1D63B8] text-white">
              ESPACE PERSONNEL STAGIAIRE
            </span>
            {isTitularized ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                <Award className="w-3.5 h-3.5" />
                TITULARISÉ
              </span>
            ) : (
              <span className="text-xs font-mono text-sky-300">
                En formation terrain
              </span>
            )}
          </div>

          <h2 className="text-xl sm:text-2xl font-bold font-mono">
            {formatGradeRioNomP(currentUser)}
          </h2>

          <p className="text-xs sm:text-sm text-slate-300">
            Tuteur référent :{" "}
            <strong className="font-mono text-white">
              {myTutor
                ? formatGradeRioNomP(myTutor)
                : "En attente d'attribution par le Pôle Recrutement"}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center min-w-[115px]">
            <span className="text-xl font-extrabold font-mono text-sky-300 block">
              {averageScore !== null ? `${averageScore}/${FICHE_MAX_SCORE}` : "—"}
            </span>
            <span className="text-[11px] text-slate-300">Moyenne globale</span>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center min-w-[110px]">
            <span className="text-xl font-extrabold font-mono block">
              {myReports.length}
            </span>
            <span className="text-[11px] text-slate-300">Rapport(s)</span>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center min-w-[115px]">
            <span className="text-xl font-extrabold font-mono text-emerald-300 block">
              {myReviews.length}
            </span>
            <span className="text-[11px] text-slate-300">Bilans Tuteur</span>
          </div>
        </div>
      </div>

      {/* Bandeau Titularisation si effectué */}
      {isTitularized && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Award className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-sm text-emerald-950">
              <p className="font-bold">
                Félicitations ! Votre titularisation a été validée.
              </p>
              <p className="text-xs text-emerald-800">
                {currentUser.traineeChannelStatus === "suppression_en_attente" ? (
                  <>La suppression du salon <code>{channelLabel}</code> est programmée pour le {currentUser.traineeChannelDeleteAt ? new Date(currentUser.traineeChannelDeleteAt).toLocaleString("fr-FR") : "dans les 24 heures"}.</>
                ) : (
                  <>Votre suivi est clôturé. Si un salon Discord était associé, sa suppression a été confirmée.</>
                )}{" "}L&apos;historique de vos fiches reste consultable ici.
              </p>
            </div>
          </div>
          {currentUser.titularizedAt && (
            <span className="text-xs font-mono text-emerald-800 bg-emerald-100 border border-emerald-200 px-3 py-1 rounded-lg">
              {new Date(currentUser.titularizedAt).toLocaleDateString("fr-FR")}
            </span>
          )}
        </div>
      )}

      {/* Sous-onglets */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs">
        <button
          type="button"
          onClick={() => setSubTab("suivi")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "suivi"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Suivi &amp; Bilans de mon Tuteur ({myReviews.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("rapports")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "rapports"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>Mes Résultats /50 ({myReports.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("salon")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
            subTab === "salon"
              ? "bg-[#0B1F3A] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Webhook className="w-4 h-4" />
          <span>Mon Salon Discord ({channelLabel})</span>
        </button>
        {!isTitularized && (
          <button
            type="button"
            onClick={() => setSubTab("titularisation")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
              subTab === "titularisation"
                ? "bg-[#0B1F3A] text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Demander ma titularisation</span>
          </button>
        )}
      </div>

      {subTab === "titularisation" && !isTitularized && (
        <TitularisationRequestForm
          currentUser={currentUser}
          tutorName={myTutor ? formatGradeRioNomP(myTutor) : null}
          requests={titularisationRequests}
          onRefresh={onRefresh}
        />
      )}

      {/* SOUS-ONGLET 1 : MINI COMPTES-RENDUS DU TUTEUR */}
      {subTab === "suivi" && (
        <div className="space-y-4">
          {myReviews.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <MessageSquareHeart className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="font-bold text-sm text-slate-800">
                Aucun mini compte-rendu de progression pour le moment
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Dès que votre tuteur rédigera un point de progression sur votre
                dossier, il s&apos;affichera ici avec votre note sur /50, vos
                points forts et vos objectifs, et sera envoyé dans votre salon
                Discord {channelLabel}.
              </p>
            </div>
          ) : (
            myReviews.map((rev) => {
              const tutor = officers.find((o) => o.id === rev.tutorId);
              const meta =
                PROGRESSION_META[rev.progressionStatus] ||
                PROGRESSION_META.en_bonne_voie;
              const linkedRep = rev.vacationReportId
                ? myReports.find((r) => r.id === rev.vacationReportId)
                : null;

              return (
                <div
                  key={rev.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                        {linkedRep && (
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            Lié à {linkedRep.referenceCode}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {new Date(rev.createdAt).toLocaleString("fr-FR")}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A]">
                        {rev.title}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Transmis par votre tuteur :{" "}
                        <strong className="font-mono text-slate-800">
                          {tutor ? formatGradeRioNomP(tutor) : "Tuteur PM"}
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-[#0B1F3A] text-white px-4 py-2 text-center font-mono">
                        <span className="text-lg font-extrabold">
                          {rev.scoreOutOf50}
                        </span>
                        <span className="text-xs text-sky-300">
                          /{FICHE_MAX_SCORE}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Barre de progression visuelle */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-slate-500">
                      <span>Indice de progression</span>
                      <span className="font-mono font-bold text-slate-700">
                        {Math.round((rev.scoreOutOf50 / FICHE_MAX_SCORE) * 100)}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${meta.barColor} transition-all duration-700`}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((rev.scoreOutOf50 / FICHE_MAX_SCORE) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1">
                      <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                        Points forts &amp; Acquis validés
                      </p>
                      <p className="text-emerald-950 whitespace-pre-line">
                        {rev.strengths}
                      </p>
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-1">
                      <p className="font-bold text-amber-900">
                        Axes à améliorer / Objectifs
                      </p>
                      <p className="text-amber-950 whitespace-pre-line">
                        {rev.improvements}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm text-slate-800 space-y-1">
                    <p className="font-bold text-xs uppercase tracking-wider text-[#0B1F3A]">
                      Message de votre tuteur
                    </p>
                    <p className="whitespace-pre-line">{rev.summary}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SOUS-ONGLET 2 : MES RÉSULTATS SUR LES RAPPORTS DE VACATION */}
      {subTab === "rapports" && (
        <div className="space-y-4">
          {myReports.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Aucun rapport de vacation n&apos;a encore été rempli pour votre
              dossier.
            </div>
          ) : (
            myReports.map((rep) => {
              const evaluator = officers.find((o) => o.id === rep.evaluatorId);
              return (
                <div key={rep.id} className="space-y-2">
                  <FicheSuiviDetail
                    report={rep}
                    traineeDisplay={formatGradeRioNomP(currentUser)}
                    evaluatorDisplay={
                      rep.evaluatorLabel ||
                      (evaluator
                        ? formatGradeRioNomP(evaluator)
                        : "Effectif Police Municipale")
                    }
                  />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SOUS-ONGLET 3 : MON SALON DISCORD DE SUIVI */}
      {subTab === "salon" && (
        <div className="rounded-2xl overflow-hidden border border-slate-800 bg-[#313338] text-slate-100 shadow-lg">
          <div className="bg-[#2B2D31] px-5 py-3.5 border-b border-black/30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Hash className="w-5 h-5 text-slate-400" />
              <span className="font-bold text-sm text-white font-mono">
                {channelLabel.replace(/^#/, "")}
              </span>
              {currentUser.traineeChannelStatus === "suppression_en_attente" ? (
                <span className="text-[11px] px-2.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  Suppression programmée
                  {currentUser.traineeChannelDeleteAt ? ` le ${new Date(currentUser.traineeChannelDeleteAt).toLocaleString("fr-FR")}` : ""}
                </span>
              ) : currentUser.traineeChannelStatus === "supprime_titularisation" ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  <Trash2 className="w-3 h-3" />
                  Supprimé auto (Titularisé)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30">
                  <ShieldCheck className="w-3 h-3" />
                  Salon Suivi Progression Actif
                </span>
              )}
            </div>
            <span className="text-xs font-mono text-slate-400">
              {traineeChannelMessages.length} message(s) reçu(s)
            </span>
          </div>

          <div className="p-5 space-y-5 max-h-[600px] overflow-y-auto">
            {traineeChannelMessages.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                Aucun message dans votre salon personnel pour le moment. Les
                mini comptes-rendus envoyés par votre tuteur apparaîtront ici et
                sur Discord.
              </div>
            ) : (
              traineeChannelMessages.map((msg) => {
                const emb = msg.embedPayload;
                return (
                  <div key={msg.id} className="space-y-1.5">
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
                        {new Date(msg.createdAt).toLocaleString("fr-FR")}
                      </span>
                      <span className="ml-auto text-[10px] font-mono px-2 py-0.5 rounded bg-slate-700 text-slate-200 inline-flex items-center gap-1">
                        {msg.deliveryMode === "discord_live" ||
                        msg.deliveryMode === "discord_bot_live" ? (
                          <>
                            <ExternalLink className="w-3 h-3 text-emerald-300" />
                            Envoyé sur Discord
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-sky-300" />
                            Salon Intégré
                          </>
                        )}
                      </span>
                    </div>

                    <div
                      className="ml-9 rounded-md bg-[#2B2D31] p-4 border-l-4 space-y-3"
                      style={{ borderLeftColor: emb.colorHex || "#1D63B8" }}
                    >
                      <p className="font-bold text-sm text-white">{emb.title}</p>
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
      )}
    </div>
  );
}
