import { db } from "@/db";
import { evaluationQuestions } from "@/db/schema";
import { count } from "drizzle-orm";

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

async function runSeed() {
  const [{ value: existingQuestionsCount }] = await db
    .select({ value: count() })
    .from(evaluationQuestions);

  if (existingQuestionsCount === 0) {
    await db.insert(evaluationQuestions).values([
      {
        category: "Radio & Transmissions",
        prompt:
          "Clarté, concision et respect de la phraséologie radio (indicatifs, codes d'état et annonces de position)",
        hint: "Évaluer la capacité du stagiaire à transmettre un message radio clair sans saturer la fréquence.",
        questionType: "rating",
      },
      {
        category: "Sécurité & Placement Tactique",
        prompt:
          "Respect du triangle de sécurité, vigilance périphérique et port conforme des équipements de protection (EPI)",
        hint: "Placement vis-à-vis de l'administré, main libre, couverture du chef de bord.",
        questionType: "rating",
      },
      {
        category: "Contrôle Routier & Code de la Route",
        prompt:
          "Méthodologie lors d'un contrôle routier (sécurisation, présentation réglementaire, motif et vérification des titres)",
        hint: "Positionnement du véhicule sérigraphié et fluidité de la procédure.",
        questionType: "rating",
      },
      {
        category: "Déontologie & Relation Citoyen",
        prompt:
          "Courtoisie, vouvoiement systématique, sang-froid et pédagogie face aux usagers sur la voie publique",
        hint: "Capacité à désamorcer un conflit verbal tout en restant ferme.",
        questionType: "rating",
      },
      {
        category: "Conduite Opérationnelle",
        prompt:
          "Maîtrise du véhicule de patrouille et usage proportionné des avertisseurs lumineux et sonores (deux-tons)",
        hint: "Prudence aux intersections, souplesse de conduite en patrouille.",
        questionType: "rating",
      },
      {
        category: "Arrêtés Municipaux & Verbalisation",
        prompt:
          "Identification des infractions municipales (stationnement, salubrité, tranquillité publique) et saisie PVe",
        hint: "Pertinence de la qualification retenue.",
        questionType: "status",
      },
      {
        category: "Esprit d'Équipe & Discipline",
        prompt:
          "Écoute active des directives du chef d'équipage, réactivité et respect du cadre hiérarchique",
        hint: "Comportement général durant toute la durée de la vacation.",
        questionType: "rating",
      },
      {
        category: "Topographie & Repérage",
        prompt:
          "Connaissance des quartiers, axes structurants et rapidité d'orientation vers un point d'appel",
        hint: "Autonomie GPS / repères visuels en ville.",
        questionType: "status",
      },
      {
        category: "Compte-Rendu & Synthèse",
        prompt:
          "Précision des informations relevées sur intervention (identités, plaques, chronologie) pour la main courante",
        hint: "Qualité de prise de notes sur le terrain.",
        questionType: "rating",
      },
      {
        category: "Gestion de l'Urgence & Stress",
        prompt:
          "Maintien du calme lors d'une situation dégradée (individu virulent, refus d'obtempérer ou secours urgent)",
        hint: "Absence de précipitation et discernement.",
        questionType: "rating",
      },
      {
        category: "Secours à Personne & Protection",
        prompt:
          "Mise en sécurité d'un périmètre d'accident et clarté du bilan transmis aux Sapeurs-Pompiers / SAMU",
        hint: "Balisage et gestes de première urgence.",
        questionType: "status",
      },
      {
        category: "Tenue & Prise de Service",
        prompt:
          "Ponctualité au briefing, port réglementaire de l'uniforme PM et vérification du matériel radio/caméra-piéton",
        hint: "Rigueur dès l'entrée en service.",
        questionType: "status",
      },
    ]);
  }
}
