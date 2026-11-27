/** Identifiants publics des catégories choisies pour ce serveur RP.
 * Les variables d'environnement permettent de les remplacer au déploiement.
 * Aucun jeton ni secret n'est stocké dans ce module.
 */
const DEFAULT_TRANSMISSION_CATEGORY = "1575637662080176178";
const DEFAULT_PROGRESSION_CATEGORY = "1575639181852414234";

export function getDiscordCategories() {
  return {
    tutor: process.env.DISCORD_CATEGORY_TRANSMISSION_ID?.trim() || DEFAULT_TRANSMISSION_CATEGORY,
    trainee: process.env.DISCORD_CATEGORY_SUIVI_ID?.trim() || DEFAULT_PROGRESSION_CATEGORY,
  };
}
