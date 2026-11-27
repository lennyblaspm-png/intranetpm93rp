import { processDueTraineeChannelDeletions } from "@/lib/discordBot";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return Response.json({ error: "CRON_SECRET non configuré." }, { status: 500 });
  }

  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Non autorisé." }, { status: 401 });
  }

  await processDueTraineeChannelDeletions();
  return Response.json({ ok: true });
}
