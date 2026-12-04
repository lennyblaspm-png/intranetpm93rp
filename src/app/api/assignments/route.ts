import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(
    { error: "L'affectation de tuteurs a été désactivée. Les rapports sont désormais envoyés directement dans le forum de suivi des stagiaires." },
    { status: 410 }
  );
}
