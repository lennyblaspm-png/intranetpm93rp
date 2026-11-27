import { NextResponse } from "next/server";
import { getAuthenticatedOfficer } from "@/lib/auth";
import { buildPanelBootstrap } from "@/lib/panelBootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser) {
    return NextResponse.json(
      { error: "Authentification requise." },
      { status: 401 }
    );
  }

  const bootstrap = await buildPanelBootstrap(currentUser);
  return NextResponse.json(bootstrap);
}
