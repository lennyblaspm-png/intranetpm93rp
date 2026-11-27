import { db } from "@/db";
import {
  botChannelEvents,
  dossierTransmissions,
  evaluationQuestions,
  officers,
  titularisationRequests,
  tutorProgressReviews,
  vacationReports,
  webhookDispatches,
  type Officer,
} from "@/db/schema";
import { and, asc, desc, eq } from "drizzle-orm";
import { toSafeOfficer, toSafeOfficers } from "@/lib/dto";
import { getDiscordConfigStatus } from "@/lib/discordBot";

export async function buildPanelBootstrap(currentUser: Officer) {
  const isHead = currentUser.isRecruitmentHead;
  const isTutor = currentUser.hasDiscordTutorRole;
  const isTrainee =
    currentUser.roleType === "stagiaire" ||
    currentUser.hasDiscordTraineeRole ||
    currentUser.stageStatus === "titularise";

  const [
    allOfficers,
    allQuestions,
    allReports,
    allProgressReviews,
    myTransmissions,
    myTutorWebhooks,
    myTraineeMessages,
    recentBotEvents,
    myTitularisationRequests,
  ] = await Promise.all([
    db
      .select()
      .from(officers)
      .where(eq(officers.active, true))
      .orderBy(asc(officers.id)),
    db
      .select()
      .from(evaluationQuestions)
      .orderBy(asc(evaluationQuestions.id)),
    db
      .select()
      .from(vacationReports)
      .orderBy(desc(vacationReports.createdAt), desc(vacationReports.id)),
    db
      .select()
      .from(tutorProgressReviews)
      .orderBy(
        desc(tutorProgressReviews.createdAt),
        desc(tutorProgressReviews.id)
      ),
    isTutor
      ? db
          .select()
          .from(dossierTransmissions)
          .where(eq(dossierTransmissions.tutorId, currentUser.id))
          .orderBy(
            desc(dossierTransmissions.createdAt),
            desc(dossierTransmissions.id)
          )
      : Promise.resolve([]),
    isTutor
      ? db
          .select()
          .from(webhookDispatches)
          .where(
            and(
              eq(webhookDispatches.tutorId, currentUser.id),
              eq(webhookDispatches.targetType, "tutor_transmission")
            )
          )
          .orderBy(desc(webhookDispatches.createdAt), desc(webhookDispatches.id))
      : Promise.resolve([]),
    isTrainee
      ? db
          .select()
          .from(webhookDispatches)
          .where(
            and(
              eq(webhookDispatches.traineeId, currentUser.id),
              eq(webhookDispatches.targetType, "trainee_progression")
            )
          )
          .orderBy(desc(webhookDispatches.createdAt), desc(webhookDispatches.id))
      : Promise.resolve([]),
    isHead
      ? db
          .select()
          .from(botChannelEvents)
          .orderBy(desc(botChannelEvents.createdAt), desc(botChannelEvents.id))
          .limit(50)
      : Promise.resolve([]),
    isTrainee
      ? db
          .select()
          .from(titularisationRequests)
          .where(eq(titularisationRequests.traineeId, currentUser.id))
          .orderBy(desc(titularisationRequests.createdAt), desc(titularisationRequests.id))
      : isTutor
      ? db
          .select()
          .from(titularisationRequests)
          .where(eq(titularisationRequests.tutorId, currentUser.id))
          .orderBy(desc(titularisationRequests.createdAt), desc(titularisationRequests.id))
      : Promise.resolve([]),
  ]);

  const safeOfficers = toSafeOfficers(
    allOfficers.map((officer) => ({
      ...officer,
      personalWebhookUrl:
        officer.id === currentUser.id || isHead
          ? officer.personalWebhookUrl
          : null,
      traineeWebhookUrl: isHead ? officer.traineeWebhookUrl : null,
    }))
  );

  // Rapports visibles selon les rôles stricts :
  // - Responsable Pôle RC : tous
  // - Tuteur : rapports de ses stagiaires associés + ceux qu'il a rédigés
  // - Effectif Police Municipale : rapports qu'il a rédigés
  // - Stagiaire : ses propres rapports (pour voir ses résultats /50 !)
  const visibleReports = isHead
    ? allReports
    : allReports.filter((report) => {
        if (report.evaluatorId === currentUser.id) return true;
        if (report.traineeId === currentUser.id) return true;
        if (
          isTutor &&
          allOfficers.some(
            (o) =>
              o.id === report.traineeId && o.assignedTutorId === currentUser.id
          )
        ) {
          return true;
        }
        return false;
      });

  // Mini comptes-rendus visibles selon les rôles :
  const visibleReviews = isHead
    ? allProgressReviews
    : allProgressReviews.filter((rev) => {
        if (rev.traineeId === currentUser.id) return true;
        if (rev.tutorId === currentUser.id) return true;
        if (
          isTutor &&
          allOfficers.some(
            (o) => o.id === rev.traineeId && o.assignedTutorId === currentUser.id
          )
        ) {
          return true;
        }
        return false;
      });

  return {
    currentUser: toSafeOfficer({ ...currentUser, traineeWebhookUrl: null }),
    officers: safeOfficers,
    questions: allQuestions,
    reports: visibleReports,
    progressReviews: visibleReviews,
    titularisationRequests: myTitularisationRequests,
    myTransmissions,
    myWebhooks: myTutorWebhooks.map((item) => ({ ...item, targetWebhookUrl: null })),
    traineeChannelMessages: myTraineeMessages.map((item) => ({ ...item, targetWebhookUrl: null })),
    botEvents: recentBotEvents,
    discordStatus: getDiscordConfigStatus(),
  };
}
