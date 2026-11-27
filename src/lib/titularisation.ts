import type {
  BehaviorLevel,
  CompetencyLevel,
} from "@/lib/ficheSuiviConstants";

export const TITULARISATION_QUESTIONS = [
  { key: "article_122_5", label: "Qu’est-ce que l’article 122-5 ?" },
  { key: "article_122_7", label: "Qu’est-ce que l’article 122-7 ?" },
  { key: "article_803", label: "Qu’est-ce que l’article 803 ?" },
  { key: "article_r434_10", label: "Qu’est-ce que l’article R. 434-10 ?" },
  { key: "article_r434_14", label: "Qu’est-ce que l’article R. 434-14 ?" },
  { key: "ist_c", label: "Qu’est-ce que les IST-C ?" },
  { key: "cevital", label: "Qu’est-ce que le CEVITAL ?" },
  { key: "amer", label: "Qu’est-ce que l’AMER ?" },
] as const;

export type TitularisationQuestionKey =
  (typeof TITULARISATION_QUESTIONS)[number]["key"];

export type TitularisationAnswers = Record<TitularisationQuestionKey, string>;
export type TitularisationScores = Record<TitularisationQuestionKey, number>;

export const TITULARISATION_ORAL_QUESTIONS = [
  {
    key: "article_122_5",
    label: "Article 122-5 — légitime défense",
    prompt:
      "Expliquez les conditions et les limites à vérifier avant de retenir la légitime défense. Donnez un exemple opérationnel.",
  },
  {
    key: "article_122_7",
    label: "Article 122-7 — état de nécessité",
    prompt:
      "Expliquez l’état de nécessité et distinguez-le de la légitime défense à l’aide d’une situation concrète.",
  },
  {
    key: "article_803",
    label: "Article 803 — menottes et entraves",
    prompt:
      "Dans quelles circonstances l’article 803 permet-il le recours aux menottes ou entraves, et quelles précautions prenez-vous ?",
  },
  {
    key: "article_r434_10",
    label: "Article R. 434-10",
    prompt:
      "Quelle règle de déontologie étudiez-vous avec l’article R. 434-10 et comment l’appliqueriez-vous lors d’une intervention ?",
  },
  {
    key: "article_r434_14",
    label: "Article R. 434-14",
    prompt:
      "Présentez les obligations déontologiques associées à l’article R. 434-14 et illustrez-les par une situation de service.",
  },
  {
    key: "ist_c",
    label: "IST-C",
    prompt:
      "Que signifie IST-C dans votre formation, quand l’utilisez-vous et quelles en sont les étapes principales ?",
  },
  {
    key: "cevital",
    label: "CEVITAL",
    prompt:
      "Expliquez la méthode CEVITAL et montrez comment vous la mettriez en œuvre dans une situation de terrain.",
  },
  {
    key: "amer",
    label: "AMER",
    prompt:
      "Expliquez la méthode AMER et donnez un exemple de son application pendant une intervention.",
  },
] as const;

export type TitularisationOralQuestionKey =
  (typeof TITULARISATION_ORAL_QUESTIONS)[number]["key"];

export interface TitularisationOralEvaluation {
  questions: Record<
    TitularisationOralQuestionKey,
    { asked: true; notes: string }
  >;
  competencies?: Record<string, CompetencyLevel>;
  behaviors?: Record<string, BehaviorLevel>;
}
