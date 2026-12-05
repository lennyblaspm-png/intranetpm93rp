import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { isDiscordOAuthConfigured } from "@/lib/discordBot";
import { getPublicOrigin, isHttpsRequest } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = getPublicOrigin(request);
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  if (!clientId || !isDiscordOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/?authError=oauth_not_configured", origin)
    );
  }

  const state = randomBytes(24).toString("hex");
  const redirectUri =
    process.env.DISCORD_REDIRECT_URI?.trim() ||
    `${origin}/api/auth/discord/callback`;
  const redirectOrigin = new URL(redirectUri).origin;
  const requestHost = request.headers
    .get("host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const callbackHost = new URL(redirectOrigin).host.toLowerCase();

  // The OAuth state cookie is host-only. Start OAuth on the callback host so
  // Discord's cross-site redirect returns it to the same host that set it.
  if (requestHost && requestHost !== callbackHost) {
    return NextResponse.redirect(
      new URL("/api/auth/discord", redirectOrigin),
      307
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify guilds.members.read",
    state,
  });

  const https = isHttpsRequest(request);
  const response = NextResponse.redirect(
    `https://discord.com/oauth2/authorize?${params.toString()}`
  );
  response.cookies.set("pm_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: https,
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}
