export const COMPETENCY_DOMAINS = [
  { key: "prise_service", domain: "Prise de service et consignes", maxPoints: 2 },
  { key: "verif_materiel", domain: "Vérification du matériel", maxPoints: 2 },
  { key: "moyens_radio", domain: "Utilisation des moyens radio", maxPoints: 3 },
  { key: "patrouille_pedestre", domain: "Patrouille pédestre", maxPoints: 2 },
  { key: "patrouille_vehiculee", domain: "Patrouille véhiculée", maxPoints: 2 },
  { key: "contact_population", domain: "Contact avec la population", maxPoints: 2 },
  { key: "gestion_conflits", domain: "Gestion des conflits", maxPoints: 3 },
  { key: "observation_analyse", domain: "Observation et analyse", maxPoints: 3 },
  { key: "pouvoirs_police", domain: "Connaissance des pouvoirs de police", maxPoints: 3 },
  { key: "procedures_intervention", domain: "Procédures d'intervention", maxPoints: 3 },
  { key: "ecrits_professionnels", domain: "Rédaction des écrits professionnels", maxPoints: 3 },
  { key: "compte_rendu_hierarchie", domain: "Compte rendu à la hiérarchie", maxPoints: 2 },
  { key: "deontologie", domain: "Respect des règles de déontologie", maxPoints: 3 },
  { key: "securite", domain: "Sécurité individuelle et collective", maxPoints: 3 },
] as const;

export const BEHAVIOR_CRITERIA = [
  { key: "ponctualite", criterion: "Ponctualité et assiduité", maxPoints: 2 },
  { key: "presentation", criterion: "Présentation et tenue réglementaire", maxPoints: 2 },
  { key: "motivation", criterion: "Motivation et implication", maxPoints: 2 },
  { key: "ecoute_consignes", criterion: "Écoute et respect des consignes", maxPoints: 2 },
  { key: "esprit_equipe", criterion: "Esprit d'équipe", maxPoints: 2 },
  { key: "initiative_discernement", criterion: "Initiative et discernement", maxPoints: 2 },
  { key: "posture_administres", criterion: "Posture professionnelle avec les administrés", maxPoints: 2 },
] as const;

export const COMPETENCY_MAX_TOTAL = COMPETENCY_DOMAINS.reduce(
  (sum, item) => sum + item.maxPoints,
  0
); // 36 pts

export const BEHAVIOR_MAX_TOTAL = BEHAVIOR_CRITERIA.reduce(
  (sum, item) => sum + item.maxPoints,
  0
); // 14 pts

export const FICHE_MAX_SCORE = COMPETENCY_MAX_TOTAL + BEHAVIOR_MAX_TOTAL; // 50 pts

export type CompetencyLevel =
  | "acquis"
  | "en_cours"
  | "non_acquis"
  | "non_mobilise"
  | "non_aborde";
export type BehaviorLevel = "exemplaire" | "satisfaisant" | "a_ameliorer" | "insuffisant";

export function isCompetencyExcludedFromScore(level: CompetencyLevel): boolean {
  return level === "non_aborde" || level === "non_mobilise";
}

export function getCompetencyPoints(
  level: CompetencyLevel,
  maxPoints: number
): number {
  if (level === "acquis") return maxPoints;
  if (level === "en_cours") return maxPoints / 2;
  return 0;
}

export function getCompetencyMaxByKey(key: string): number {
  const found = COMPETENCY_DOMAINS.find((d) => d.key === key);
  return found ? found.maxPoints : 2;
}

export function getBehaviorMaxByKey(key: string): number {
  const found = BEHAVIOR_CRITERIA.find((b) => b.key === key);
  return found ? found.maxPoints : 2;
}

export const BEHAVIOR_LEVEL_META: Record<
  BehaviorLevel,
  {
    label: string;
    ratio: number;
    pointsOn2: number;
    activeCls: string;
    badgeCls: string;
  }
> = {
  exemplaire: {
    label: "Exemplaire",
    ratio: 1,
    pointsOn2: 2,
    activeCls: "bg-emerald-600 text-white border-emerald-600 shadow-xs",
    badgeCls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  satisfaisant: {
    label: "Satisfaisant",
    ratio: 0.75,
    pointsOn2: 1.5,
    activeCls: "bg-[#1D63B8] text-white border-[#1D63B8] shadow-xs",
    badgeCls: "bg-sky-50 text-sky-800 border-sky-200",
  },
  a_ameliorer: {
    label: "À améliorer",
    ratio: 0.25,
    pointsOn2: 0.5,
    activeCls: "bg-amber-500 text-white border-amber-500 shadow-xs",
    badgeCls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  insuffisant: {
    label: "Insuffisant",
    ratio: 0,
    pointsOn2: 0,
    activeCls: "bg-red-600 text-white border-red-600 shadow-xs",
    badgeCls: "bg-red-50 text-red-800 border-red-200",
  },
};

export function getBehaviorPoints(
  level: BehaviorLevel,
  maxPoints = 2
): number {
  const meta = BEHAVIOR_LEVEL_META[level] || BEHAVIOR_LEVEL_META.satisfaisant;
  return Number((meta.ratio * maxPoints).toFixed(2));
}

export function formatPts(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace(".", ",");
}
