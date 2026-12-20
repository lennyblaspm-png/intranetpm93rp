import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import type {
  TitularisationAnswers,
  TitularisationOralEvaluation,
  TitularisationScores,
} from "@/lib/titularisation";

export interface QuestionAnswerItem {
  questionId: number;
  category: string;
  prompt: string;
  questionType: "rating" | "status";
  ratingScore?: number; // 1 to 5
  statusValue?: "acquis" | "en_cours" | "a_revoir";
  comment?: string;
}

export interface CompetencyRatingItem {
  key: string;
  domain: string;
  level: "acquis" | "en_cours" | "non_acquis" | "non_mobilise" | "non_aborde";
  maxPoints?: number;
  earnedPoints?: number;
}

export interface BehaviorRatingItem {
  key: string;
  criterion: string;
  level: "exemplaire" | "satisfaisant" | "a_ameliorer" | "insuffisant";
  maxPoints?: number;
  earnedPoints?: number;
}

export interface FicheSuiviData {
  evaluationType?: "vacation" | "titularisation_finale";
  competencies: CompetencyRatingItem[];
  acquiredSummary: string;
  toImproveSummary: string;
  situationsEncountered: string;
  behaviors: BehaviorRatingItem[];
  generalAppreciation: string;
  nextObjectives: string;
  signatureDataUrl: string | null;
  competencyPoints?: number;
  competencyEvaluatedMax?: number;
  behaviorPoints?: number;
  behaviorMax?: number;
  totalEarnedPoints?: number;
  totalEvaluatedMax?: number;
  maxScale?: number; // 50
}

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbedPayload {
  username: string;
  channelLabel: string;
  title: string;
  description: string;
  colorHex: string;
  fields: DiscordEmbedField[];
  footerText: string;
  timestampIso: string;
}

export const officers = pgTable("officers", {
  id: serial("id").primaryKey(),
  matricule: text("matricule").notNull().unique(), // RIO
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  nomP: text("nom_p"), // Format NOM.P (ex: BLAS.L)
  grade: text("grade").notNull(),
  roleType: text("role_type").notNull().default("effectif"), // stagiaire | effectif | tuteur | responsable_recrutement
  hasDiscordTutorRole: boolean("has_discord_tutor_role").notNull().default(false),
  hasDiscordPoliceRole: boolean("has_discord_police_role").notNull().default(false),
  hasDiscordTraineeRole: boolean("has_discord_trainee_role").notNull().default(false),
  isRecruitmentHead: boolean("is_recruitment_head").notNull().default(false),
  discordId: text("discord_id"),
  discordUsername: text("discord_username").notNull(),
  discordNickname: text("discord_nickname"),
  discordAvatarUrl: text("discord_avatar_url"),
  login: text("login").unique(),
  passwordHash: text("password_hash"),
  // Salon Discord "Transmission de dossier" du Tuteur
  personalChannelId: text("personal_channel_id"),
  personalChannelName: text("personal_channel_name"),
  personalWebhookUrl: text("personal_webhook_url"),
  // Salon Discord "Suivi de progression" du Stagiaire (supprimé auto à la titularisation)
  traineeChannelId: text("trainee_channel_id"),
  traineeChannelName: text("trainee_channel_name"),
  traineeWebhookUrl: text("trainee_webhook_url"),
  traineeChannelStatus: text("trainee_channel_status").notNull().default("non_cree"), // non_cree | actif | suppression_en_attente | supprime_titularisation
  traineeChannelDeleteAt: timestamp("trainee_channel_delete_at"),
  titularizedAt: timestamp("titularized_at"),
  assignedTutorId: integer("assigned_tutor_id"),
  assignmentNote: text("assignment_note"),
  assignedAt: timestamp("assigned_at"),
  stageStatus: text("stage_status").notNull().default("en_formation"), // non_assigne | en_formation | apte_titularisation | titularise | prolongation
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const evaluationQuestions = pgTable("evaluation_questions", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  prompt: text("prompt").notNull(),
  hint: text("hint"),
  questionType: text("question_type").notNull().default("rating"), // rating | status
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const vacationReports = pgTable("vacation_reports", {
  id: serial("id").primaryKey(),
  referenceCode: text("reference_code").notNull().unique(),
  evaluatorId: integer("evaluator_id"),
  evaluatorLabel: text("evaluator_label"),
  evaluatorGrade: text("evaluator_grade"),
  evaluatorRio: text("evaluator_rio"),
  evaluatorName: text("evaluator_name"),
  traineeId: integer("trainee_id").notNull(),
  recipientTutorId: integer("recipient_tutor_id"),
  patrolCallsign: text("patrol_callsign").notNull(),
  sector: text("sector").notNull(),
  shiftDate: text("shift_date").notNull(),
  shiftHours: text("shift_hours").notNull(),
  incidentsSummary: text("incidents_summary").notNull(),
  answersJson: jsonb("answers_json").$type<QuestionAnswerItem[]>().notNull(),
  formDataJson: jsonb("form_data_json").$type<FicheSuiviData>(),
  overallScore: integer("overall_score").notNull(), // out of 50
  recommendation: text("recommendation").notNull(), // favorable | reserve | a_renforcer
  generalObservation: text("general_observation").notNull(),
  tutorFeedback: text("tutor_feedback"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const tutorProgressReviews = pgTable("tutor_progress_reviews", {
  id: serial("id").primaryKey(),
  tutorId: integer("tutor_id").notNull(),
  traineeId: integer("trainee_id").notNull(),
  vacationReportId: integer("vacation_report_id"),
  title: text("title").notNull(),
  scoreOutOf50: integer("score_out_of_50").notNull(),
  progressionStatus: text("progression_status").notNull().default("en_bonne_voie"), // progression_forte | en_bonne_voie | a_consolider | vigilance
  strengths: text("strengths").notNull(),
  improvements: text("improvements").notNull(),
  summary: text("summary").notNull(),
  sentToDiscord: boolean("sent_to_discord").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const titularisationRequests = pgTable("titularisation_requests", {
  id: serial("id").primaryKey(),
  traineeId: integer("trainee_id").notNull(),
  tutorId: integer("tutor_id").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  grade: text("grade").notNull(),
  matricule: text("matricule").notNull(),
  answers: jsonb("answers").$type<TitularisationAnswers>().notNull(),
  scores: jsonb("scores").$type<TitularisationScores>(),
  totalScore: integer("total_score"),
  tutorFeedback: text("tutor_feedback"),
  oralEvaluation: jsonb("oral_evaluation").$type<TitularisationOralEvaluation>(),
  oralScoreOutOf50: integer("oral_score_out_of_50"),
  oralFeedback: text("oral_feedback"),
  oralEvaluatedAt: timestamp("oral_evaluated_at"),
  writtenResultDiscordMessageId: text("written_result_discord_message_id"),
  oralResultDiscordMessageId: text("oral_result_discord_message_id"),
  status: text("status").notNull().default("en_attente"), // en_attente | corrigee | echec_envoi
  discordMessageId: text("discord_message_id"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const dossierTransmissions = pgTable("dossier_transmissions", {
  id: serial("id").primaryKey(),
  tutorId: integer("tutor_id").notNull(),
  traineeId: integer("trainee_id").notNull(),
  vacationReportId: integer("vacation_report_id"),
  transmittedById: integer("transmitted_by_id"),
  transmissionType: text("transmission_type").notNull(), // nouveau_rapport | affectation_stagiaire | relance_dossier
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const webhookDispatches = pgTable("webhook_dispatches", {
  id: serial("id").primaryKey(),
  tutorId: integer("tutor_id").notNull(),
  traineeId: integer("trainee_id"),
  vacationReportId: integer("vacation_report_id"),
  targetType: text("target_type").notNull().default("tutor_transmission"), // tutor_transmission | trainee_progression
  channelName: text("channel_name").notNull(),
  targetWebhookUrl: text("target_webhook_url"),
  deliveryMode: text("delivery_mode").notNull(), // discord_live | discord_bot_live | espace_personnel_simule | erreur_webhook
  httpStatus: integer("http_status"),
  embedPayload: jsonb("embed_payload").$type<DiscordEmbedPayload>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const botChannelEvents = pgTable("bot_channel_events", {
  id: serial("id").primaryKey(),
  eventType: text("event_type").notNull(), // create_tutor_channel | create_trainee_channel | create_trainee_forum_post | delete_trainee_channel_titularisation | send_progression_review | sync_permissions
  officerId: integer("officer_id"),
  channelId: text("channel_id"),
  channelName: text("channel_name").notNull(),
  deliveryMode: text("delivery_mode").notNull(), // discord_bot_live | simule_local | erreur_bot
  details: text("details").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const scheduledTraineeChannelDeletions = pgTable("scheduled_trainee_channel_deletions", {
  id: serial("id").primaryKey(),
  officerId: integer("officer_id").notNull(),
  channelId: text("channel_id").notNull().unique(),
  channelName: text("channel_name").notNull(),
  scheduledFor: timestamp("scheduled_for").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Officer = typeof officers.$inferSelect;
export type NewOfficer = typeof officers.$inferInsert;
export type EvaluationQuestion = typeof evaluationQuestions.$inferSelect;
export type VacationReport = typeof vacationReports.$inferSelect;
export type TutorProgressReview = typeof tutorProgressReviews.$inferSelect;
export type TitularisationRequest = typeof titularisationRequests.$inferSelect;
export type DossierTransmission = typeof dossierTransmissions.$inferSelect;
export type WebhookDispatch = typeof webhookDispatches.$inferSelect;
export type BotChannelEvent = typeof botChannelEvents.$inferSelect;
