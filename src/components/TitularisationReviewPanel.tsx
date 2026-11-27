"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Award, CheckCircle2, Clock, Save } from "lucide-react";
import type { TitularisationRequestDTO } from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { TITULARISATION_QUESTIONS, type TitularisationQuestionKey } from "@/lib/titularisation";

interface TitularisationReviewPanelProps {
  requests: TitularisationRequestDTO[];
  onRefresh: () => Promise<void>;
}

type ScoreDraft = Partial<Record<TitularisationQuestionKey, string>>;

export default function TitularisationReviewPanel({
  requests,
  onRefresh,
}: TitularisationReviewPanelProps) {
  const [scores, setScores] = useState<Record<number, ScoreDraft>>({});
  const [feedbacks, setFeedbacks] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleReview(event: FormEvent<HTMLFormElement>, request: TitularisationRequestDTO) {
    event.preventDefault();
    const draft = scores[request.id] || {};
    const parsedScores: Record<string, number> = {};
    for (const question of TITULARISATION_QUESTIONS) {
      const value = draft[question.key];
      if (value === undefined || value === "" || !Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 5) {
        setNotice({ type: "err", text: "Attribuez une note entière de 0 à 5 à chacune des huit réponses." });
        return;
      }
      parsedScores[question.key] = Number(value);
    }

    setSavingId(request.id);
    setNotice(null);
    try {
      const response = await apiFetch("/api/titularisation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: request.id,
          scores: parsedScores,
          feedback: feedbacks[request.id] || "",
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice({ type: "err", text: data.error || "La correction n’a pas pu être enregistrée." });
        return;
      }

      setNotice({
        type: data.discordError ? "err" : "ok",
        text: data.discordError
          ? `Correction enregistrée sur le site (${data.request.totalScore}/40), mais l’envoi Discord a échoué : ${data.discordError}`
          : `Correction enregistrée et envoyée dans le salon Discord : ${data.request.totalScore}/40.`,
      });
      try {
        await onRefresh();
      } catch {
        setNotice({
          type: "err",
          text: "Correction enregistrée. Actualisez la page pour afficher les résultats à jour.",
        });
      }
    } catch {
      setNotice({ type: "err", text: "Erreur réseau lors de l’enregistrement de la correction." });
    } finally {
      setSavingId(null);
    }
  }

  async function resendResult(request: TitularisationRequestDTO) {
    setSavingId(request.id);
    setNotice(null);
    try {
      const response = await apiFetch("/api/titularisation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "resend_discord_result",
          resultType: "written",
          requestId: request.id,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice({ type: "err", text: data.error || "Le résultat n’a pas pu être envoyé sur Discord." });
        return;
      }

      setNotice({ type: "ok", text: `Résultat écrit envoyé dans le salon Discord : ${data.request.totalScore}/40.` });
      try {
        await onRefresh();
      } catch {
        setNotice({
          type: "err",
          text: "Résultat envoyé sur Discord. Actualisez la page pour mettre le suivi à jour.",
        });
      }
    } catch {
      setNotice({ type: "err", text: "Erreur réseau lors de l’envoi du résultat sur Discord." });
    } finally {
      setSavingId(null);
    }
  }

  const orderedRequests = [...requests].sort((a, b) => {
    if (a.status === "en_attente" && b.status !== "en_attente") return -1;
    if (b.status === "en_attente" && a.status !== "en_attente") return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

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

      {orderedRequests.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Aucun stagiaire tutoré n’a encore soumis de demande de titularisation.
        </div>
      ) : orderedRequests.map((request) => (
        <article key={request.id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="font-bold text-[#0B1F3A]">
                {request.firstName} {request.lastName}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {request.grade} · RIO {request.matricule}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Soumise le {new Date(request.createdAt).toLocaleString("fr-FR")}
              </p>
            </div>
            {request.status === "en_attente" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                <Clock className="h-3.5 w-3.5" />
                À corriger
              </span>
            ) : request.status === "corrigee" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
                <Award className="h-3.5 w-3.5" />
                Corrigée · {request.totalScore}/40
              </span>
            ) : (
              <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-900">
                Envoi Discord échoué
              </span>
            )}
          </header>

          <div className="space-y-3">
            {TITULARISATION_QUESTIONS.map((question) => (
              <section key={question.key} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h4 className="text-sm font-semibold text-slate-800">{question.label}</h4>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {request.answers[question.key]}
                </p>
                {request.status === "corrigee" && (
                  <p className="mt-2 text-xs font-bold text-blue-800">
                    Note attribuée : {request.scores?.[question.key] ?? 0}/5
                  </p>
                )}
              </section>
            ))}
          </div>

          {request.status === "en_attente" && (
            <form onSubmit={(event) => void handleReview(event, request)} className="space-y-4 border-t border-slate-100 pt-4">
              <h4 className="font-bold text-[#0B1F3A]">Attribuer les points (0 à 5 par réponse)</h4>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {TITULARISATION_QUESTIONS.map((question, index) => (
                  <label key={question.key} className="space-y-1 text-xs font-semibold text-slate-700">
                    <span>{index + 1}. Note /5</span>
                    <input
                      type="number"
                      required
                      min={0}
                      max={5}
                      step={1}
                      value={scores[request.id]?.[question.key] ?? ""}
                      onChange={(event) => setScores((previous) => ({
                        ...previous,
                        [request.id]: {
                          ...previous[request.id],
                          [question.key]: event.target.value,
                        },
                      }))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                ))}
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-700">
                <span>Commentaire au stagiaire (facultatif)</span>
                <textarea
                  maxLength={2000}
                  rows={3}
                  value={feedbacks[request.id] || ""}
                  onChange={(event) => setFeedbacks((previous) => ({
                    ...previous,
                    [request.id]: event.target.value,
                  }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900"
                />
              </label>
              <button
                type="submit"
                disabled={savingId === request.id}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {savingId === request.id ? "Enregistrement..." : "Enregistrer la note sur 40"}
              </button>
            </form>
          )}

          {request.status === "corrigee" && request.tutorFeedback && (
            <p className="whitespace-pre-line rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-950">
              {request.tutorFeedback}
            </p>
          )}
          {request.status === "corrigee" && !request.writtenResultDiscordMessageId && (
            <button
              type="button"
              onClick={() => void resendResult(request)}
              disabled={savingId === request.id}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              {savingId === request.id ? "Envoi..." : "Renvoyer le résultat écrit sur Discord"}
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
