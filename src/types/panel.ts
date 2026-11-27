import type {
  DiscordEmbedPayload,
  FicheSuiviData,
  QuestionAnswerItem,
} from "@/db/schema";
import type {
  TitularisationAnswers,
  TitularisationOralEvaluation,
  TitularisationScores,
} from "@/lib/titularisation";

export interface OfficerDTO {
  id: number;
  matricule: string; // RIO
  firstName: string;
  lastName: string;
  nomP: string | null;
  grade: string;
  roleType: string; // stagiaire | effectif | tuteur | responsable_recrutement
  hasDiscordTutorRole: boolean;
  hasDiscordPoliceRole: boolean;
  hasDiscordTraineeRole: boolean;
  isRecruitmentHead: boolean;
  discordId: string | null;
  discordUsername: string;
  discordNickname: string | null;
  discordAvatarUrl: string | null;
  login: string | null;
  personalChannelId: string | null;
  personalChannelName: string | null;
  personalWebhookUrl: string | null;
  traineeChannelId: string | null;
  traineeChannelName: string | null;
  traineeWebhookUrl: string | null;
  traineeChannelStatus: string; // non_cree | actif | suppression_en_attente | supprime_titularisation
  traineeChannelDeleteAt: string | null;
  titularizedAt: string | null;
  assignedTutorId: number | null;
  assignmentNote: string | null;
  assignedAt: string | null;
  stageStatus: string; // non_assigne | en_formation | apte_titularisation | titularise | prolongation
  active: boolean;
  createdAt: string;
}

export interface EvaluationQuestionDTO {
  id: number;
  category: string;
  prompt: string;
  hint: string | null;
  questionType: "rating" | "status" | string;
  active: boolean;
  createdAt: string;
}

export interface VacationReportDTO {
  id: number;
  referenceCode: string;
  evaluatorId: number | null;
  evaluatorLabel: string | null;
  evaluatorGrade: string | null;
  evaluatorRio: string | null;
  evaluatorName: string | null;
  traineeId: number;
  recipientTutorId: number | null;
  patrolCallsign: string;
  sector: string;
  shiftDate: string;
  shiftHours: string;
  incidentsSummary: string;
  answersJson: QuestionAnswerItem[];
  formDataJson?: FicheSuiviData | null;
  overallScore: number;
  recommendation: string; // favorable | reserve | a_renforcer
  generalObservation: string;
  tutorFeedback: string | null;
  createdAt: string;
}

export interface TutorProgressReviewDTO {
  id: number;
  tutorId: number;
  traineeId: number;
  vacationReportId: number | null;
  title: string;
  scoreOutOf50: number;
  progressionStatus: string; // progression_forte | en_bonne_voie | a_consolider | vigilance
  strengths: string;
  improvements: string;
  summary: string;
  sentToDiscord: boolean;
  createdAt: string;
}

export interface TitularisationRequestDTO {
  id: number;
  traineeId: number;
  tutorId: number;
  firstName: string;
  lastName: string;
  grade: string;
  matricule: string;
  answers: TitularisationAnswers;
  scores: TitularisationScores | null;
  totalScore: number | null;
  tutorFeedback: string | null;
  oralEvaluation: TitularisationOralEvaluation | null;
  oralScoreOutOf50: number | null;
  oralFeedback: string | null;
  oralEvaluatedAt: string | null;
  writtenResultDiscordMessageId: string | null;
  oralResultDiscordMessageId: string | null;
  status: string;
  discordMessageId: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface DossierTransmissionDTO {
  id: number;
  tutorId: number;
  traineeId: number;
  vacationReportId: number | null;
  transmittedById: number | null;
  transmissionType: string;
  title: string;
  summary: string;
  isRead: boolean;
  createdAt: string;
}

export interface WebhookDispatchDTO {
  id: number;
  tutorId: number;
  traineeId: number | null;
  vacationReportId: number | null;
  targetType: string; // tutor_transmission | trainee_progression
  channelName: string;
  targetWebhookUrl: string | null;
  deliveryMode: string;
  httpStatus: number | null;
  embedPayload: DiscordEmbedPayload;
  createdAt: string;
}

export interface BotChannelEventDTO {
  id: number;
  eventType: string;
  officerId: number | null;
  channelId: string | null;
  channelName: string;
  deliveryMode: string;
  details: string;
  createdAt: string;
}

export interface DiscordConfigStatusDTO {
  entries: Record<string, boolean>;
  botReady: boolean;
  oauthReady: boolean;
  botInviteUrl?: string | null;
  guildId?: string | null;
  categories: { tutor: string; trainee: string };
}

export interface BootstrapPayload {
  currentUser: OfficerDTO;
  officers: OfficerDTO[];
  questions: EvaluationQuestionDTO[];
  reports: VacationReportDTO[];
  progressReviews: TutorProgressReviewDTO[];
  titularisationRequests: TitularisationRequestDTO[];
  myTransmissions: DossierTransmissionDTO[];
  myWebhooks: WebhookDispatchDTO[];
  traineeChannelMessages: WebhookDispatchDTO[];
  botEvents: BotChannelEventDTO[];
  discordStatus: DiscordConfigStatusDTO;
}
