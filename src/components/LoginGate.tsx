"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  BadgeCheck,
  Bot,
  ClipboardList,
  Eye,
  EyeOff,
  GraduationCap,
  LockKeyhole,
  Radio,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  Webhook,
} from "lucide-react";
import type { BootstrapPayload, DiscordConfigStatusDTO } from "@/types/panel";
import { apiFetch, setClientSessionToken } from "@/lib/clientApi";
import { CnfptLogo, PoliceBadge } from "./BrandLogos";
import TiltCard from "./TiltCard";

interface Props {
  discordStatus: DiscordConfigStatusDTO | null;
  initialAuthError?: string | null;
  onAuthenticated: (bootstrap: BootstrapPayload) => void;
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  missing_discord_role:
    "Accès refusé par le Bot : votre compte Discord ne possède aucun rôle autorisé (Police municipale, Tuteur, Responsable ou Stagiaire).",
  not_in_guild:
    "Votre compte Discord n'est pas membre du serveur de la Police Municipale.",
  invalid_state: "Session OAuth2 Discord expirée. Veuillez réessayer.",
  oauth_not_configured:
    "OAuth2 Discord pas encore configuré dans .env — connectez-vous avec votre compte (ex: l.blas) puis ouvrez l'onglet « Bot Discord & Salons ».",
  account_disabled: "Ce compte a été désactivé par le Pôle Recrutement.",
  trainee_not_linked: "Votre fiche stagiaire n'est pas encore liée à votre ID Discord. Le responsable peut le renseigner dans votre dossier.",
  discord_nickname_format: "Configurez votre pseudo de serveur Discord au format GRADE | RIO | NOM.P, puis reconnectez-vous.",
};

const step = (i: number) => ({ "--i": i }) as CSSProperties;

export default function LoginGate({
  discordStatus,
  initialAuthError,
  onAuthenticated,
}: Props) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialAuthError
      ? AUTH_ERROR_MESSAGES[initialAuthError] ||
          "Erreur lors de la connexion Discord."
      : null
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const [inIframe, setInIframe] = useState(false);

  useEffect(() => {
    try {
      setInIframe(window.self !== window.top);
    } catch {
      setInIframe(true);
    }
  }, []);

  const oauthReady = Boolean(discordStatus?.oauthReady);
  const botReady = Boolean(discordStatus?.botReady);

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: login.trim().toLowerCase(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Identifiant ou mot de passe incorrect.");
        return;
      }
      if (data.sessionToken) {
        setClientSessionToken(data.sessionToken);
      }
      if (data.bootstrap) {
        onAuthenticated(data.bootstrap as BootstrapPayload);
        return;
      }
      const bootRes = await apiFetch("/api/panel/bootstrap", {
        cache: "no-store",
      });
      if (bootRes.ok) {
        const bootData = (await bootRes.json()) as BootstrapPayload;
        onAuthenticated(bootData);
        return;
      }
      setError("Connexion acceptée mais impossible de charger vos ressources.");
    } catch {
      setError("Impossible de joindre le service de connexion.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      ref={rootRef}
      onMouseMove={handleMouseMove}
      className="login-surface min-h-screen text-white overflow-hidden"
    >
      <div className="orb orb-a" aria-hidden="true" />
      <div className="orb orb-b" aria-hidden="true" />
      <div className="orb orb-c" aria-hidden="true" />
      <div className="pm-tricolore-bar h-1 w-full relative z-10" />
      <div className="login-grid" aria-hidden="true" />

      <header className="relative z-10 max-w-7xl mx-auto px-6 lg:px-10 h-24 flex items-center justify-between gap-4 border-b border-white/10 animate-expand">
        <div className="flex items-center gap-3.5">
          <PoliceBadge height={54} />
          <div>
            <div className="text-sm font-extrabold tracking-[.14em] leading-tight">
              POLICE MUNICIPALE
            </div>
            <div className="text-[10px] font-mono tracking-[.18em] text-blue-200 mt-1">
              PÔLE RECRUTEMENT &amp; TUTORAT · BOT DISCORD SÉCURISÉ
            </div>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2.5 text-[11px] font-medium text-slate-200 px-3.5 py-2 rounded-full border border-white/15 bg-white/5 backdrop-blur">
          <span
            className={`dot-live h-2 w-2 rounded-full ${
              botReady ? "bg-emerald-400" : "bg-amber-400"
            }`}
          />
          <Bot className="w-3.5 h-3.5 text-sky-300" />
          <span>
            {botReady
              ? "Bot Discord actif & associé"
              : "Accès sécurisé par rôles Discord"}
          </span>
        </div>
      </header>

      <main className="relative z-10 max-w-7xl mx-auto px-6 lg:px-10 py-10 lg:py-14 grid lg:grid-cols-[1fr_500px] gap-12 lg:gap-16 items-center">
        {/* Colonne gauche */}
        <div className="max-w-xl">
          <div className="flex flex-wrap items-center gap-6 mb-8 animate-rise">
            <div className="animate-float">
              <div className="relative h-[160px] w-[160px] shrink-0">
                <span className="pulse-ring" />
                <span className="pulse-ring" />
                <span className="pulse-ring" />
                <div className="medallion absolute inset-0 rounded-full flex items-center justify-center">
                  <TiltCard max={18}>
                    <PoliceBadge height={118} sheen />
                  </TiltCard>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[10px] font-mono tracking-[.2em] text-sky-300 font-bold">
                EN PARTENARIAT AVEC
              </p>
              <div className="partner-plate rounded-2xl px-5 py-3.5 inline-flex items-center gap-4">
                <CnfptLogo height={56} />
              </div>
              <p className="text-[11px] text-slate-400 max-w-[200px] leading-snug">
                Centre national de la fonction publique territoriale
              </p>
            </div>
          </div>

          <div className="animate-rise" style={{ animationDelay: ".1s" }}>
            <div className="inline-flex gap-2 items-center rounded-full border border-sky-300/20 bg-sky-300/10 px-3 py-1.5 text-xs text-sky-200 font-semibold mb-5">
              <span className="dot-live h-1.5 w-1.5 rounded-full bg-sky-300" />{" "}
              SÉCURITÉ BOT DISCORD • RÔLES VÉRIFIÉS
            </div>
            <h1 className="text-[clamp(2.3rem,4.8vw,4.3rem)] leading-[1.05] font-extrabold tracking-[-.055em]">
              Suivi terrain,
              <br />
              <span className="headline-gradient">relié au Discord.</span>
            </h1>
            <p className="mt-5 text-slate-300 text-sm sm:text-base leading-relaxed max-w-lg">
              Accès strictement contrôlé par les rôles Discord (
              <strong className="text-white">Police municipale</strong>,{" "}
              <strong className="text-white">Tuteur</strong>,{" "}
              <strong className="text-white">Responsable</strong>,{" "}
              <strong className="text-white">Stagiaire</strong>). Le Bot crée
              automatiquement les salons de suivi des stagiaires, les salons de
              transmission des tuteurs et supprime le salon dès la
              titularisation.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-2.5">
            <div className="login-feature" style={step(0)}>
              <ClipboardList size={16} className="text-sky-300" />
              <span>Fiche officielle /50 signée</span>
            </div>
            <div className="login-feature" style={step(1)}>
              <GraduationCap size={16} className="text-sky-300" />
              <span>Espace perso stagiaire</span>
            </div>
            <div className="login-feature" style={step(2)}>
              <Bot size={16} className="text-sky-300" />
              <span>Salons créés &amp; supprimés auto</span>
            </div>
            <div className="login-feature" style={step(3)}>
              <Webhook size={16} className="text-sky-300" />
              <span>Transmission tuteur directe</span>
            </div>
          </div>
        </div>

        {/* Colonne droite : Carte Connexion Discord + Compte */}
        <div className="animate-rise-delayed w-full">
          <div className="glow-border">
            <div className="login-card rounded-[28.5px] overflow-hidden text-slate-900 p-7 sm:p-8 relative space-y-5">
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-800 via-sky-400 to-red-500" />

              <div className="flex items-center justify-between gap-3">
                <div className="rounded-2xl bg-[#eef2ff] w-11 h-11 flex items-center justify-center text-[#5865F2]">
                  <Bot className="w-6 h-6" />
                </div>
                <span className="text-[10px] tracking-[.13em] font-mono font-bold px-2.5 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
                  CONNEXION OBLIGATOIRE
                </span>
              </div>

              <div>
                <div className="text-xs font-bold text-[#2862bd] tracking-[.15em]">
                  CONTRÔLE DES RÔLES DISCORD
                </div>
                <h2 className="text-2xl font-extrabold tracking-tight text-[#0a1d37] mt-1">
                  Connexion Sécurisée.
                </h2>
              </div>

              {/* 4 Rôles Discord */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="login-role" style={step(0)}>
                  <span className="h-8 w-8 bg-blue-50 text-blue-700 rounded-lg flex items-center justify-center shrink-0">
                    <Radio size={15} />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs text-slate-900">
                      Police municipale
                    </strong>
                    <small className="text-[11px] text-slate-500">
                      Effectuer un rapport /50
                    </small>
                  </span>
                </div>

                <div className="login-role" style={step(1)}>
                  <span className="h-8 w-8 bg-amber-50 text-amber-700 rounded-lg flex items-center justify-center shrink-0">
                    <Sparkles size={15} />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs text-slate-900">
                      Responsable
                    </strong>
                    <small className="text-[11px] text-slate-500">
                      Pôle RC, tableau &amp; Bot
                    </small>
                  </span>
                </div>

                <div className="login-role" style={step(2)}>
                  <span className="h-8 w-8 bg-violet-50 text-violet-700 rounded-lg flex items-center justify-center shrink-0">
                    <Shield size={15} />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs text-slate-900">
                      Tuteur
                    </strong>
                    <small className="text-[11px] text-slate-500">
                      Transmission &amp; suivi tutoré
                    </small>
                  </span>
                </div>

                <div className="login-role" style={step(3)}>
                  <span className="h-8 w-8 bg-emerald-50 text-emerald-700 rounded-lg flex items-center justify-center shrink-0">
                    <GraduationCap size={15} />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-xs text-slate-900">
                      Stagiaire
                    </strong>
                    <small className="text-[11px] text-slate-500">
                      Résultats &amp; salon suivi
                    </small>
                  </span>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="animate-pop p-3 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs font-medium"
                >
                  {error}
                </div>
              )}

              {/* Bouton Discord OAuth2 */}
              {oauthReady ? (
                <div className="space-y-1.5">
                  <a
                    href="/api/auth/discord"
                    target={inIframe ? "_blank" : undefined}
                    rel={inIframe ? "noopener noreferrer" : undefined}
                    className="login-cta btn-shine flex items-center justify-center gap-3 rounded-xl w-full px-5 py-3.5 bg-[#5865F2] text-white font-bold text-sm hover:bg-[#4752c4] transition"
                  >
                    <ShieldCheck size={17} />
                    <span>Se connecter avec Discord (Rôles vérifiés)</span>
                    <ArrowRight size={17} className="ml-auto" />
                  </a>
                  {inIframe && (
                    <p className="text-[10px] text-slate-400 text-center">
                      S&apos;ouvre dans un nouvel onglet (sécurité Discord OAuth2)
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] text-indigo-950 flex items-start gap-2.5">
                  <Bot className="w-4 h-4 text-[#5865F2] shrink-0 mt-0.5" />
                  <span>
                    <strong>Connexion Discord non configurée</strong> : l’accès local est provisoire. Connectez-vous
                    ci-dessous avec votre compte Responsable puis configurez le
                    Bot et vos IDs de rôles dans l&apos;onglet{" "}
                    <strong>Bot Discord &amp; Salons</strong>.
                  </span>
                </div>
              )}

              {!oauthReady && <>
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  accès local provisoire
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              {/* Formulaire provisoire pour configurer Discord */}
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="login"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                  >
                    Identifiant
                  </label>
                  <input
                    id="login"
                    type="text"
                    required
                    autoComplete="username"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder="ex. l.blas"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#1D63B8] focus:bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="password"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1"
                  >
                    Mot de passe
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 pr-12 text-sm text-slate-900 outline-none focus:border-[#1D63B8] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword
                          ? "Masquer le mot de passe"
                          : "Afficher le mot de passe"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-shine flex items-center justify-center gap-3 rounded-xl w-full px-5 py-3 bg-[#0B1F3A] text-white font-bold text-sm hover:bg-[#153259] disabled:opacity-60 transition cursor-pointer"
                >
                  <LockKeyhole size={16} />
                  <span>
                    {loading ? "Connexion en cours..." : "Se connecter"}
                  </span>
                  <ArrowRight size={16} className="ml-auto" />
                </button>
              </form>
              </>}

              <div className="flex items-center gap-2 text-[11px] text-slate-400 justify-center pt-1">
                <BadgeCheck size={13} className="text-emerald-600" />
                <span>{oauthReady ? "Rôles Discord vérifiés côté serveur" : "Accès local de configuration uniquement"}</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 max-w-7xl mx-auto w-full px-6 lg:px-10 pb-8 text-[11px] text-slate-400 flex justify-between items-center gap-3 flex-wrap">
        <span>
          © Police Municipale RP · Pôle Recrutement &amp; Tutorat · Avec le CNFPT
        </span>
        <span>
          Bot Discord associé · Espaces Stagiaires &amp; Tuteurs · Barème /50
        </span>
        <span className="text-slate-500">by Lenny BLAS</span>
      </footer>
    </div>
  );
}
