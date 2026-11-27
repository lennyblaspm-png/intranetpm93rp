export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL !== "1") {
    const { startTraineeChannelDeletionWorker } = await import("./lib/discordBot");
    startTraineeChannelDeletionWorker();
  }
}
