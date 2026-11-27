"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Award, CheckCircle2, Clock, Send } from "lucide-react";
import type { OfficerDTO, TitularisationRequestDTO } from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { TITULARISATION_QUESTIONS, type TitularisationAnswers } from "@/lib/titularisation";

interface TitularisationRequestFormProps {
  currentUser: OfficerDTO;
  tutorName: string | null;
  requests: TitularisationRequestDTO[];
  onRefresh: () => Promise<void>;
}

const EMPTY_ANSWERS = Object.fromEntries(
  TITULARISATION_QUESTIONS.map(({ key }) => [key, ""])
) as TitularisationAnswers;

export default function TitularisationRequestForm({
  currentUser,
  tutorName,
  requests,
  onRefresh,
}: TitularisationRequestFormProps) {
  const [answers, setAnswers] = useState<TitularisationAnswers>({ ...EMPTY_ANSWERS });
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const pendingRequest = requests.find((request) => request.status === "en_attente");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      const response = await apiFetch("/api/titularisation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice({ type: "err", text: data.error || "La demande n’a pas pu être envoyée." });
        return;
      }

      setAnswers({ ...EMPTY_ANSWERS });
      setNotice({ type: "ok", text: "Votre demande a été envoyée dans votre salon Discord et votre tuteur a été mentionné." });
      try {
        await onRefresh();
      } catch {
        setNotice({ type: "ok", text: "Demande envoyée. Actualisez la page pour voir son statut." });
      }
    } catch {
      setNotice({ type: "err", text: "Erreur réseau lors de l’envoi de la demande." });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${
          notice.type === "ok"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-red-200 bg-red-50 text-red-900"
        }`}>
          {notice.type === "ok"
            ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {requests.filter((request) => request.status === "corrigee" || request.oralEvaluatedAt).map((request) => (
        <section key={request.id} className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-emerald-950">
              <Award className="h-5 w-5" />
              {request.status === "corrigee"
                ? "Demande corrigée par votre tuteur"
                : "Évaluation orale enregistrée par votre tuteur"}
            </div>
            <strong className="rounded-lg bg-emerald-100 px-3 py-1 font-mono text-emerald-950">
              {request.status === "corrigee"
                ? `${request.totalScore}/40`
                : `${request.oralScoreOutOf50}/50`}
            </strong>
          </div>
          {request.status === "corrigee" && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {TITULARISATION_QUESTIONS.map((question) => (
                  <div key={question.key} className="rounded-lg border border-emerald-100 bg-white/70 p-3 text-xs">
                    <p className="font-semibold text-slate-800">{question.label}</p>
                    <p className="mt-1 text-slate-600">Note : {request.scores?.[question.key] ?? 0}/5</p>
                  </div>
                ))}
              </div>
              {request.tutorFeedback && (
                <p className="whitespace-pre-line rounded-lg bg-white/70 p-3 text-sm text-slate-700">
                  {request.tutorFeedback}
                </p>
              )}
            </>
          )}
          {request.oralEvaluatedAt && request.oralEvaluation && (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-blue-950">Résultat de l’évaluation orale</h3>
                <strong className="rounded-lg bg-white px-3 py-1 font-mono text-blue-950">
                  {request.oralScoreOutOf50}/50
                </strong>
              </div>
              <p className="text-sm text-blue-900">Note attribuée par le tuteur après les questions orales.</p>
            </div>
          )}
        </section>
      ))}

      {!pendingRequest && currentUser.stageStatus !== "titularise" && requests[0]?.status === "echec_envoi" && (
        <section className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-950">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">L’envoi Discord précédent a échoué</p>
            <p className="mt-1 text-sm">Vérifiez votre salon et votre tuteur, puis renvoyez la demande.</p>
          </div>
        </section>
      )}

      {pendingRequest ? (
        <section className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
          <Clock className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">Demande en attente de correction</p>
            <p className="mt-1 text-sm">
              Votre tuteur {tutorName ? <strong>{tutorName}</strong> : ""} a été mentionné dans votre salon Discord.
              Chaque réponse sera notée de 0 à 5 points.
            </p>
          </div>
        </section>
      ) : currentUser.stageStatus === "titularise" ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
          Votre dossier est déjà marqué comme titularisé.
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-bold text-[#0B1F3A]">Vérifiez votre identité</h3>
            <p className="mt-1 text-xs text-slate-500">
              Ces informations proviennent de votre fiche stagiaire et seront transmises au tuteur avec les réponses.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                ["Nom", currentUser.lastName],
                ["Prénom", currentUser.firstName],
                ["Grade", currentUser.grade],
                ["RIO", currentUser.matricule],
              ].map(([label, value]) => (
                <label key={label} className="space-y-1 text-xs font-semibold text-slate-600">
                  <span>{label}</span>
                  <input
                    value={value}
                    readOnly
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800"
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4">
              <h3 className="font-bold text-[#0B1F3A]">Questions de titularisation</h3>
              <p className="mt-1 text-xs text-slate-500">
                Répondez à chaque question. Votre tuteur attribuera directement de 0 à 5 points par réponse (total sur 40).
              </p>
            </div>
            <div className="space-y-4">
              {TITULARISATION_QUESTIONS.map((question, index) => (
                <label key={question.key} className="block space-y-1.5">
                  <span className="text-sm font-semibold text-slate-800">
                    {index + 1}. {question.label}
                  </span>
                  <textarea
                    required
                    maxLength={1000}
                    rows={4}
                    value={answers[question.key]}
                    onChange={(event) => setAnswers((previous) => ({
                      ...previous,
                      [question.key]: event.target.value,
                    }))}
                    placeholder="Écrivez votre réponse..."
                    className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                  <span className="block text-right text-[11px] text-slate-400">
                    {answers[question.key].length}/1000
                  </span>
                </label>
              ))}
            </div>
          </section>

          <button
            type="submit"
            disabled={sending || !tutorName}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {sending ? "Envoi en cours..." : "Envoyer ma demande au tuteur"}
          </button>
          {!tutorName && (
            <p className="text-xs text-amber-800">Votre demande ne peut pas être envoyée tant qu’un tuteur ne vous est pas attribué.</p>
          )}
        </form>
      )}
    </div>
  );
}
