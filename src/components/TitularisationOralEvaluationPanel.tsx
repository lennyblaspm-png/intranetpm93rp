"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ClipboardCheck, Save } from "lucide-react";
import type { OfficerDTO, TitularisationRequestDTO } from "@/types/panel";
import { apiFetch } from "@/lib/clientApi";
import { TITULARISATION_ORAL_QUESTIONS } from "@/lib/titularisation";

interface TitularisationOralEvaluationPanelProps {
  requests: TitularisationRequestDTO[];
  officers: OfficerDTO[];
  onRefresh: () => Promise<void>;
}

export default function TitularisationOralEvaluationPanel({
  requests,
  officers,
  onRefresh,
}: TitularisationOralEvaluationPanelProps) {
  const [scores, setScores] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [declinedTitularisation, setDeclinedTitularisation] = useState<Record<number, boolean>>({});
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const eligibleRequests = useMemo(
    () => requests.filter((request) => ["en_attente", "corrigee"].includes(request.status)),
    [requests]
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>, request: TitularisationRequestDTO) {
    event.preventDefault();
    const score = Number(scores[request.id]);
    if (!Number.isInteger(score) || score < 0 || score > 50) {
      setNotice({ type: "err", text: "Saisissez une note entière entre 0 et 50." });
      return;
    }

    setSavingId(request.id);
    setNotice(null);
    try {
      const response = await apiFetch("/api/titularisation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "oral_evaluation", requestId: request.id, score }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice({ type: "err", text: data.error || "La note orale n’a pas pu être enregistrée." });
        return;
      }
      setScores((previous) => ({ ...previous, [request.id]: String(score) }));
      setNotice({
        type: data.discordError ? "err" : "ok",
        text: data.discordError
          ? `Note enregistrée sur le site (${score}/50), mais l’envoi Discord a échoué : ${data.discordError}`
          : `Note orale enregistrée et envoyée sur Discord : ${score}/50.`,
      });
      await onRefresh();
    } catch {
      setNotice({ type: "err", text: "Erreur réseau lors de l’enregistrement de la note orale." });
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
        body: JSON.stringify({ action: "resend_discord_result", resultType: "oral", requestId: request.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice({ type: "err", text: data.error || "Le résultat oral n’a pas pu être envoyé sur Discord." });
        return;
      }
      setNotice({ type: "ok", text: `Résultat oral envoyé sur Discord : ${data.request.oralScoreOutOf50}/50.` });
      await onRefresh();
    } catch {
      setNotice({ type: "err", text: "Erreur réseau lors de l’envoi du résultat oral sur Discord." });
    } finally {
      setSavingId(null);
    }
  }

  async function validateTitularisation(request: TitularisationRequestDTO) {
    setSavingId(request.id);
    setNotice(null);
    try {
      const response = await apiFetch("/api/trainees/titularize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId: request.traineeId }),
      });
      const data = await response.json();
      if (!response.ok) {
        setNotice({ type: "err", text: data.error || "La titularisation n’a pas pu être validée." });
        return;
      }
      setNotice({ type: "ok", text: data.message });
      await onRefresh();
    } catch {
      setNotice({ type: "err", text: "Erreur réseau lors de la validation de la titularisation." });
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${notice.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
          {notice.type === "ok" ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {eligibleRequests.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Aucune titularisation à préparer pour le moment. Le stagiaire doit d’abord envoyer sa demande.
        </div>
      ) : eligibleRequests.map((request) => {
        const trainee = officers.find((officer) => officer.id === request.traineeId);
        const isScored = request.oralEvaluatedAt !== null;
        return (
          <article key={request.id} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-bold text-[#0B1F3A]">{request.firstName} {request.lastName}</h3>
                <p className="mt-1 text-xs text-slate-600">{request.grade} · RIO {request.matricule}</p>
                {request.totalScore !== null && <p className="mt-1 text-xs text-slate-500">Écrit : <strong>{request.totalScore}/40</strong></p>}
              </div>
              <div className="rounded-xl bg-[#0B1F3A] px-4 py-2 text-center text-white">
                <span className="block font-mono text-lg font-extrabold">{isScored ? `${request.oralScoreOutOf50}/50` : "—/50"}</span>
                <span className="text-[11px] text-sky-200">{isScored ? "Oral évalué" : "En attente de la note"}</span>
              </div>
            </header>

            <section className="space-y-3">
              <h4 className="flex items-center gap-2 font-bold text-[#0B1F3A]">
                <ClipboardCheck className="h-4 w-4" /> Questions à poser à l’oral
              </h4>
              <div className="grid gap-3 md:grid-cols-2">
                {TITULARISATION_ORAL_QUESTIONS.map((question) => (
                  <div key={question.key} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-bold text-slate-800">{question.label}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{question.prompt}</p>
                  </div>
                ))}
              </div>
            </section>

            {!isScored ? (
              <form onSubmit={(event) => void handleSubmit(event, request)} className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-4">
                <label className="space-y-1 text-sm font-semibold text-slate-700">
                  <span>Note de l’oral</span>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={`Note orale de ${request.firstName} ${request.lastName}`}
                      type="number"
                      min={0}
                      max={50}
                      step={1}
                      required
                      value={scores[request.id] ?? ""}
                      onChange={(event) => setScores((previous) => ({ ...previous, [request.id]: event.target.value }))}
                      className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-lg"
                    />
                    <span className="font-mono text-slate-500">/50</span>
                  </div>
                </label>
                <button type="submit" disabled={savingId === request.id} className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-900 disabled:opacity-50">
                  <Save className="h-4 w-4" />
                  {savingId === request.id ? "Enregistrement..." : "Enregistrer la note"}
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-sm font-semibold text-emerald-950">Note de l’oral : <strong className="font-mono text-lg">{request.oralScoreOutOf50}/50</strong></p>
                {!request.oralResultDiscordMessageId && (
                  <button type="button" onClick={() => void resendResult(request)} disabled={savingId === request.id} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50">
                    {savingId === request.id ? "Envoi..." : "Renvoyer le résultat sur Discord"}
                  </button>
                )}
              </div>
            )}

            {trainee?.stageStatus === "titularise" && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                Titularisation validée.{trainee.traineeChannelDeleteAt && <> Le salon de suivi sera supprimé après le {new Date(trainee.traineeChannelDeleteAt).toLocaleString("fr-FR")}.</>}
              </p>
            )}
            {isScored && trainee && trainee.stageStatus !== "titularise" && (
              declinedTitularisation[request.id] ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">Titularisation non validée. Le suivi continue et le salon reste actif.</p>
              ) : (
                <section className="rounded-xl border border-sky-200 bg-sky-50 p-4">
                  <h4 className="font-bold text-sky-950">Valider la titularisation ?</h4>
                  <p className="mt-1 text-sm text-sky-900">La validation titularise le stagiaire et programme la suppression du salon de suivi dans 24 heures.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void validateTitularisation(request)} disabled={savingId === request.id} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                      {savingId === request.id ? "Validation..." : "Oui, valider"}
                    </button>
                    <button type="button" onClick={() => setDeclinedTitularisation((previous) => ({ ...previous, [request.id]: true }))} className="rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100">
                      Non, continuer le suivi
                    </button>
                  </div>
                </section>
              )
            )}
          </article>
        );
      })}
    </div>
  );
}
