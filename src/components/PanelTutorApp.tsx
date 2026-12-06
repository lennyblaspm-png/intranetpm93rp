"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Bot,
  ClipboardList,
  FilePlus2,
  GraduationCap,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { BootstrapPayload, DiscordConfigStatusDTO } from "@/types/panel";
import { apiFetch, clearClientSessionToken } from "@/lib/clientApi";
import LoginGate from "./LoginGate";
import VacationReportForm from "./VacationReportForm";
import TraineePersonalSpace from "./TraineePersonalSpace";
import TraineeManagementTab from "./TraineeManagementTab";
import DiscordBotTab from "./DiscordBotTab";
import ReportsRegistryTab from "./ReportsRegistryTab";
import AnimatedNumber from "./AnimatedNumber";
import { LogoPlate, PoliceBadge } from "./BrandLogos";

interface Props {
  initialAuthError?: string | null;
}

type ActiveTab =
  | "liste_stagiaires"
  | "espace_stagiaire"
  | "gestion_stagiaires"
  | "bot_discord"
  | "registre"
  | "nouveau_rapport";

type NavItem = {
  id: ActiveTab;
  label: string;
  icon: typeof FilePlus2;
  badge?: number;
};

function NavTabs({
  items,
  active,
  onSelect,
}: {
  items: NavItem[];
  active: ActiveTab;
  onSelect: (id: ActiveTab) => void;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pos, setPos] = useState({ left: 0, width: 0, ready: false });
  const signature = items.map((i) => `${i.id}:${i.badge ?? ""}`).join("|");

  useEffect(() => {
    const measure = () => {
      const el = refs.current[active];
      if (el) setPos({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
    };
    measure();
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [active, signature]);

  return (
    <nav
      aria-label="Navigation principale"
      className="relative flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar border-t border-white/10 pt-3 pb-0"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[item.id] = el;
            }}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`nav-tab relative flex shrink-0 items-center gap-2 px-3 sm:px-3.5 py-3.5 text-xs sm:text-sm font-semibold cursor-pointer ${
              isActive ? "text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            <Icon size={16} className={isActive ? "text-sky-300" : ""} />
            {item.label}
            {item.badge !== undefined && item.badge > 0 && (
              <span
                key={item.badge}
                className={`badge-pop text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                  isActive
                    ? "bg-sky-400/20 text-sky-200"
                    : "bg-white/10 text-slate-300"
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
      <span
        className="nav-indicator"
        style={{
          transform: `translateX(${pos.left}px)`,
          width: pos.width,
          opacity: pos.ready ? 1 : 0,
        }}
      />
    </nav>
  );
}

function getDefaultTab(boot: BootstrapPayload): ActiveTab {
  const u = boot.currentUser;
  if (u.isRecruitmentHead || u.hasDiscordPoliceRole) return "liste_stagiaires";
  if (u.hasDiscordPoliceRole) return "nouveau_rapport";
  if (u.hasDiscordTutorRole) return "registre";
  if (
    u.roleType === "stagiaire" ||
    u.hasDiscordTraineeRole ||
    u.stageStatus === "titularise"
  )
    return "espace_stagiaire";
  return "registre";
}

export default function PanelTutorApp({ initialAuthError }: Props) {
  const [loadingSession, setLoadingSession] = useState(true);
  const [panelData, setPanelData] = useState<BootstrapPayload | null>(null);
  const [discordStatus, setDiscordStatus] =
    useState<DiscordConfigStatusDTO | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("gestion_stagiaires");
  const [selectedTraineeId, setSelectedTraineeId] = useState<number | null>(null);
  const [forumSyncNotice, setForumSyncNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadBootstrapData = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      const res = await apiFetch("/api/panel/bootstrap", { cache: "no-store" });
      if (res.status === 401) {
        clearClientSessionToken();
        setPanelData(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as BootstrapPayload;
        setPanelData(data);
        setDiscordStatus(data.discordStatus);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const checkSession = useCallback(async () => {
    setLoadingSession(true);
    try {
      const res = await apiFetch("/api/auth/session", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.discordStatus) {
          setDiscordStatus(data.discordStatus as DiscordConfigStatusDTO);
        }
        if (data.authenticated && data.bootstrap) {
          const boot = data.bootstrap as BootstrapPayload;
          setPanelData(boot);
          setActiveTab(getDefaultTab(boot));
          return;
        }
      }
      clearClientSessionToken();
      setPanelData(null);
    } catch {
      setPanelData(null);
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (!panelData?.currentUser.isRecruitmentHead) return;
    let active = true;
    void (async () => {
      try {
        const sync = async (action: string) => {
          const response = await apiFetch("/api/discord-bot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          });
          return {
            response,
            result: (await response.json()) as {
              createdCount?: number;
              failedCount?: number;
              pendingCount?: number;
              total?: number;
              deletedCount?: number;
              duplicateCount?: number;
            },
          };
        };

        const cleanup = await sync("cleanup_trainee_text_channels");
        const deletedChannels = cleanup.result.deletedCount || 0;
        if (!cleanup.response.ok && cleanup.result.failedCount === undefined) {
          cleanup.result.failedCount = 1;
        }
        const traineeSync = await sync("sync_trainee_forum_posts");
        let traineeCreated = traineeSync.result.createdCount || 0;
        let failedCount = (traineeSync.result.failedCount || 0) + (cleanup.result.failedCount || 0);
        let reportCreated = 0;
        let duplicateCount = traineeSync.result.duplicateCount || 0;
        let remainingReports = 0;

        if (traineeSync.response.ok) {
          let keepSyncing = true;
          while (active && keepSyncing) {
            const reportSync = await sync("sync_historical_forum_reports");
            reportCreated += reportSync.result.createdCount || 0;
            duplicateCount += reportSync.result.duplicateCount || 0;
            failedCount += reportSync.result.failedCount || 0;
            remainingReports = reportSync.result.pendingCount || 0;
            keepSyncing = reportSync.response.ok && failedCount === 0 && remainingReports > 0;
            if (!reportSync.response.ok && failedCount === 0) failedCount = 1;
          }
        } else if (failedCount === 0) {
          failedCount = 1;
        }

        if (!active) return;
        if (failedCount > 0) {
          setForumSyncNotice(
            `Migration incomplète : ${deletedChannels} ancien(s) salon(s) supprimé(s), ${duplicateCount} doublon(s) de forum supprimé(s), ${reportCreated} fiche(s) déplacée(s) dans le fil du stagiaire, ${failedCount} échec(s).`
          );
        } else if (traineeCreated > 0 || reportCreated > 0 || duplicateCount > 0) {
          setForumSyncNotice(
            `${deletedChannels} ancien(s) salon(s) supprimé(s) ; ${duplicateCount} doublon(s) supprimé(s) ; ${reportCreated} fiche(s) regroupée(s) dans leur fil stagiaire.`
          );
        } else if (remainingReports > 0) {
          setForumSyncNotice("La synchronisation des anciennes fiches reste à terminer.");
        } else if (!cleanup.response.ok) {
          setForumSyncNotice("Le nettoyage des anciens salons de suivi a échoué.");
        }
      } catch {
        if (active) setForumSyncNotice("Impossible de synchroniser les posts du forum des stagiaires.");
      }
    })();
    return () => {
      active = false;
    };
  }, [panelData?.currentUser.id, panelData?.currentUser.isRecruitmentHead]);

  function handleAuthenticated(bootstrap: BootstrapPayload) {
    setPanelData(bootstrap);
    setDiscordStatus(bootstrap.discordStatus);
    setActiveTab(getDefaultTab(bootstrap));
  }

  async function handleLogout() {
    await apiFetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    clearClientSessionToken();
    setPanelData(null);
  }

  if (loadingSession) {
    return (
      <div className="login-surface min-h-screen text-white flex flex-col items-center justify-center gap-6 overflow-hidden">
        <div className="orb orb-a" aria-hidden="true" />
        <div className="orb orb-b" aria-hidden="true" />
        <div className="relative z-10 flex flex-col items-center gap-6">
          <div className="relative h-32 w-32 animate-pop">
            <span className="pulse-ring" />
            <span className="pulse-ring" />
            <div className="medallion absolute inset-0 rounded-full flex items-center justify-center">
              <PoliceBadge height={92} sheen />
            </div>
          </div>
          <p className="text-xs font-mono tracking-[.25em] text-sky-200">
            VÉRIFICATION DES RÔLES DISCORD
          </p>
          <div className="loader-bar" />
        </div>
      </div>
    );
  }

  if (!panelData) {
    return (
      <LoginGate
        discordStatus={discordStatus}
        initialAuthError={initialAuthError}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const {
    currentUser,
    officers,
    questions,
    reports,
    progressReviews,
    myTransmissions,
    traineeChannelMessages,
    botEvents,
  } = panelData;

  const profileDisplayName =
    currentUser.discordNickname ||
    currentUser.login ||
    `@${currentUser.discordUsername}`;
  const isHead = currentUser.isRecruitmentHead;
  const isTutor = currentUser.hasDiscordTutorRole;
  const isPolice = currentUser.hasDiscordPoliceRole;
  const isTrainee =
    currentUser.roleType === "stagiaire" || currentUser.hasDiscordTraineeRole;
  const canViewTraineeSpace =
    isTrainee || currentUser.stageStatus === "titularise";

  const unread = myTransmissions.filter((t) => !t.isRead).length;
  const trainees = officers.filter(
    (o) => o.roleType === "stagiaire" || o.hasDiscordTraineeRole
  );
  const myTraineeReportsCount = reports.filter(
    (r) => r.traineeId === currentUser.id
  ).length;
  const myTraineeReviewsCount = progressReviews.filter(
    (r) => r.traineeId === currentUser.id
  ).length;

  const nav: NavItem[] = [
    ...((isHead || isPolice)
      ? [{ id: "liste_stagiaires" as ActiveTab, label: "Gardiens stagiaires", icon: GraduationCap, badge: trainees.length }]
      : []),
    ...(canViewTraineeSpace
      ? [
          {
            id: "espace_stagiaire" as ActiveTab,
            label: "Mon espace stagiaire",
            icon: GraduationCap,
            badge: myTraineeReviewsCount,
          },
        ]
      : []),
    ...(isHead
      ? [
          {
            id: "gestion_stagiaires" as ActiveTab,
            label: "Gestion des stagiaires",
            icon: GraduationCap,
            badge: trainees.length,
          },
          {
            id: "bot_discord" as ActiveTab,
            label: "Bot Discord & Salons",
            icon: Bot,
          },
        ]
      : []),
    ...(isPolice && !isTrainee
      ? [
          {
            id: "nouveau_rapport" as ActiveTab,
            label: "Remplir un rapport (/50)",
            icon: FilePlus2,
          },
        ]
      : []),
    ...(!isTrainee
      ? [
          {
            id: "registre" as ActiveTab,
            label: isTutor || isHead ? "Registre des vacations" : "Mes rapports",
            icon: ClipboardList,
            badge: reports.length,
          },
        ]
      : []),
  ];

  const visibleTab = nav.some((t) => t.id === activeTab)
    ? activeTab
    : nav[0].id;

  const title: Record<ActiveTab, string> = {
    liste_stagiaires: "Liste des Gardiens Stagiaires",
    espace_stagiaire: "Mon Espace Personnel Stagiaire",
    gestion_stagiaires: "Gestion des Gardiens Stagiaires",
    bot_discord: "Bot Discord & Gestion Automatique des Salons",
    registre:
      isTutor || isHead
        ? "Registre des Rapports de Vacation"
        : "Mes Rapports de Vacation",
    nouveau_rapport: "Fiche de Suivi – Évaluation par Vacation (/50)",
  };

  const subtitles: Record<ActiveTab, string> = {
    liste_stagiaires: "Tous les stagiaires et l’accès direct à leur trame d’évaluation.",
    espace_stagiaire:
      "Consultez vos résultats, votre suivi et votre salon Discord, ou demandez votre titularisation.",
    gestion_stagiaires:
      "Ajoutez les Gardiens Stagiaires (salon suivi créé auto par le Bot) et validez leur titularisation (suppression auto du salon).",
    bot_discord:
      "Pilotez le Bot Discord associé au serveur, les permissions de rôles et la création/suppression automatique des salons.",
    registre:
      "Consultez l'historique détaillé des fiches de suivi notées sur /50.",
    nouveau_rapport:
      "Réservé au rôle « Police municipale » — évaluez un Gardien Stagiaire sur /50 avec signature manuscrite.",
  };

  const roleLabel = isHead
    ? "Responsable Pôle Recrutement"
    : isTutor
    ? "Tuteur Police Municipale"
    : currentUser.stageStatus === "titularise"
    ? "Gardien Titulaire"
    : isTrainee
    ? "Gardien Stagiaire"
    : "Effectif Police Municipale";

  const delay = (i: number) => ({ animationDelay: `${i * 90}ms` });

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f7fb]">
      <div className="pm-tricolore-bar h-1 w-full" />
      <header className="panel-header text-white">
        <div className="panel-header-grid pointer-events-none absolute inset-0" />
        <span className="header-scan" />
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8">
          <div className="min-h-[84px] flex flex-wrap items-center justify-between gap-4 border-b border-white/10 py-4">
            <div className="flex items-center gap-4 animate-expand">
              <LogoPlate badgeHeight={46} cnfptHeight={32} />
              <div className="hidden md:block">
                <p className="text-[10px] font-mono tracking-[.18em] text-sky-300 font-bold">
                  INTRANET · POLICE MUNICIPALE
                </p>
                <p className="font-bold text-base tracking-tight">
                  Pôle Recrutement &amp; Tutorat{" "}
                  <span className="text-slate-400 font-normal">
                    / Bot Discord associé
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-bold tracking-wide">
                {isHead && (
                  <span className="inline-flex items-center gap-1 text-amber-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    RESPONSABLE
                  </span>
                )}
                {isTutor && (
                  <span className="inline-flex items-center gap-1 text-violet-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                    TUTEUR
                  </span>
                )}
                {isPolice && (
                  <span className="inline-flex items-center gap-1 text-sky-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                    POLICE MUNICIPALE
                  </span>
                )}
                {isTrainee && currentUser.stageStatus !== "titularise" && !isHead && (
                  <span className="inline-flex items-center gap-1 text-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    STAGIAIRE
                  </span>
                )}
                {currentUser.stageStatus === "titularise" && !isHead && !isTutor && (
                  <span className="inline-flex items-center gap-1 text-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    TITULAIRE
                  </span>
                )}
              </span>

              <button
                type="button"
                onClick={() => void loadBootstrapData()}
                title="Actualiser les données"
                className="p-2.5 hover:bg-white/10 border border-white/10 rounded-xl cursor-pointer"
              >
                <RefreshCw
                  size={16}
                  className={refreshing ? "animate-spin" : ""}
                />
              </button>

              <button
                type="button"
                onClick={handleLogout}
                title="Se déconnecter"
                className="p-2.5 hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 rounded-xl cursor-pointer"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>

          <div className="py-8 sm:py-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div key={visibleTab} className="animate-rise">
              <div className="flex flex-wrap items-center gap-2 mb-2.5">
                <span className="px-2.5 py-1 rounded-md bg-sky-400/15 border border-sky-300/20 text-sky-200 text-[10px] font-mono tracking-wider">
                  ESPACE DE TRAVAIL
                </span>
                <span className="text-slate-400 text-xs">/</span>
                <span className="text-xs text-slate-300">{roleLabel}</span>
              </div>
              <h1 className="text-[clamp(1.8rem,3.2vw,2.7rem)] font-extrabold tracking-[-.04em] leading-tight">
                {title[visibleTab]}
              </h1>
              <p className="text-slate-300 text-sm sm:text-base mt-2 max-w-2xl">
                {subtitles[visibleTab]}
              </p>
            </div>

            <div className="flex items-center gap-3 bg-white/7 backdrop-blur border border-white/15 rounded-2xl p-3.5 min-w-[275px] animate-rise-delayed hover:bg-white/10 hover:-translate-y-0.5 transition">
              <div className="w-11 h-11 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-sky-400 to-blue-700 flex items-center justify-center font-bold shadow-lg shadow-blue-950/30">
                {currentUser.discordAvatarUrl ? (
                  <Image
                    src={currentUser.discordAvatarUrl}
                    alt={`Photo de profil de ${profileDisplayName}`}
                    width={44}
                    height={44}
                    sizes="44px"
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <>
                    {(
                      currentUser.firstName?.[0] ||
                      currentUser.lastName?.[0] ||
                      "P"
                    ).toUpperCase()}
                    {(currentUser.lastName?.[0] || "M").toUpperCase()}
                  </>
                )}
              </div>
              <div className="min-w-0">
                <p className="font-mono text-xs font-bold truncate">
                  {profileDisplayName}
                </p>
                <p className="text-[11px] text-sky-200 truncate mt-0.5">
                  @{currentUser.discordUsername}
                </p>
              </div>
            </div>
          </div>

          <NavTabs items={nav} active={visibleTab} onSelect={setActiveTab} />
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-5 sm:px-8 pt-7 pb-14 flex-1">
        {forumSyncNotice && (
          <p role="status" className="mb-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
            {forumSyncNotice}
          </p>
        )}
        {/* Cartes de synthèse adaptées au profil */}
        {!isTrainee || isHead ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-7">
            <div className="metric-card animate-rise" style={delay(0)}>
              <span className="metric-icon bg-cyan-50 text-cyan-700">
                <GraduationCap size={19} />
              </span>
              <span className="metric-value">
                <AnimatedNumber value={trainees.length} pad={2} />
              </span>
              <span className="metric-label">Gardiens stagiaires</span>
              <span className="metric-foot text-cyan-700">Suivi direct dans le forum</span>
            </div>

            <div className="metric-card animate-rise" style={delay(1)}>
              <span className="metric-icon bg-violet-50 text-violet-700">
                <Users size={19} />
              </span>
              <span className="metric-value"><AnimatedNumber value={reports.length} pad={2} /></span>
              <span className="metric-label">Rapports de vacation</span>
              <span className="metric-foot text-violet-700"><ShieldCheck size={12} /> Envoyés par la Police municipale</span>
            </div>

            <div className="metric-card animate-rise" style={delay(2)}>
              <span className="metric-icon bg-blue-50 text-blue-700">
                <ClipboardList size={19} />
              </span>
              <span className="metric-value">
                <AnimatedNumber value={reports.length} pad={2} />
              </span>
              <span className="metric-label">Fiches de suivi (/50)</span>
              <span className="metric-foot text-blue-700">
                <Activity size={12} /> Enregistrées &amp; signées
              </span>
            </div>

            <div className="metric-card animate-rise" style={delay(3)}>
              <span className="metric-icon bg-amber-50 text-amber-700">
                <Bell size={19} />
              </span>
              <span className="metric-value">
                <AnimatedNumber value={unread} pad={2} />
              </span>
              <span className="metric-label">Transmissions non lues</span>
              <span className="metric-foot text-amber-700">
                <ArrowUpRight size={12} /> Salon Transmission Tuteur
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-7">
            <div className="metric-card animate-rise" style={delay(0)}>
              <span className="metric-icon bg-blue-50 text-blue-700">
                <ClipboardList size={19} />
              </span>
              <span className="metric-value">
                <AnimatedNumber value={myTraineeReportsCount} pad={2} />
              </span>
              <span className="metric-label">Mes rapports évalués</span>
              <span className="metric-foot text-blue-700">
                <Activity size={12} /> Barème officiel /50
              </span>
            </div>
            <div className="metric-card animate-rise" style={delay(1)}>
              <span className="metric-icon bg-emerald-50 text-emerald-700">
                <GraduationCap size={19} />
              </span>
              <span className="metric-value">
                <AnimatedNumber value={myTraineeReviewsCount} pad={2} />
              </span>
              <span className="metric-label">Bilans de mon Tuteur</span>
              <span className="metric-foot text-emerald-700">
                <ArrowUpRight size={12} /> Suivi progression
              </span>
            </div>
            <div className="metric-card animate-rise col-span-2 lg:col-span-1" style={delay(2)}>
              <span className="metric-icon bg-indigo-50 text-indigo-700">
                <Bot size={19} />
              </span>
              <span className="metric-value text-lg">
                {currentUser.traineeChannelStatus === "supprime_titularisation"
                  ? "Titularisé"
                  : "Actif"}
              </span>
              <span className="metric-label">Forum Discord de suivi</span>
              <span className="metric-foot text-indigo-700">
                <ShieldCheck size={12} /> Forum commun des stagiaires
              </span>
            </div>
          </div>
        )}

        <div
          key={`${visibleTab}-${currentUser.id}`}
          className="animate-panel-in panel-stage"
        >
          {visibleTab === "liste_stagiaires" && (isPolice || isHead) && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-bold text-[#0B1F3A]">Tous les Gardiens Stagiaires</h2>
              {trainees.length === 0 ? (
                <p className="text-sm text-slate-500">Aucun compte stagiaire n’est encore lié au rôle Discord dédié.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {trainees.map((trainee) => (
                    <li key={trainee.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-semibold text-slate-800">{trainee.grade} · {trainee.firstName} {trainee.lastName}</p>
                        <p className="text-xs text-slate-500">RIO {trainee.matricule} · {trainee.stageStatus.replaceAll("_", " ")}</p>
                      </div>
                      {isPolice && !isTrainee && trainee.stageStatus !== "titularise" && (
                        <button type="button" onClick={() => { setSelectedTraineeId(trainee.id); setActiveTab("nouveau_rapport"); }} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">
                          <FilePlus2 size={16} /> Remplir une trame
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {visibleTab === "espace_stagiaire" && canViewTraineeSpace && (
            <TraineePersonalSpace
              currentUser={currentUser}
              officers={officers}
              reports={reports}
              progressReviews={progressReviews}
              titularisationRequests={panelData.titularisationRequests}
              traineeChannelMessages={traineeChannelMessages}
              onRefresh={loadBootstrapData}
            />
          )}

          {visibleTab === "gestion_stagiaires" && isHead && (
            <TraineeManagementTab
              currentUser={currentUser}
              officers={officers}
              reports={reports}
              questions={questions}
              onRefresh={loadBootstrapData}
            />
          )}


          {visibleTab === "bot_discord" && isHead && (
            <DiscordBotTab
              currentUser={currentUser}
              officers={officers}
              botEvents={botEvents}
              discordStatus={panelData.discordStatus}
              onRefresh={loadBootstrapData}
            />
          )}


          {visibleTab === "registre" && (
            <ReportsRegistryTab
              officers={officers}
              reports={reports}
              onRefresh={loadBootstrapData}
            />
          )}

          {visibleTab === "nouveau_rapport" && (isPolice || isTutor) && !isTrainee && (
            <VacationReportForm
              currentUser={currentUser}
              officers={officers}
              questions={questions}
              initialTraineeId={selectedTraineeId}
              onReportSubmitted={loadBootstrapData}
            />
          )}
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-5 flex justify-between items-center flex-wrap gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-3">
            <PoliceBadge height={26} />
            <span className="font-semibold text-slate-500">
              POLICE MUNICIPALE RP{" "}
              <span className="font-normal">
                · Pôle Recrutement &amp; Tutorat · Avec le CNFPT
              </span>
            </span>
          </span>
          <span>
            Bot Discord associé · Rapports sécurisés (Police municipale) · Suivi
            Stagiaires &amp; Tuteurs
          </span>
          <span className="text-slate-500">by Lenny BLAS</span>
        </div>
      </footer>
    </div>
  );
}
