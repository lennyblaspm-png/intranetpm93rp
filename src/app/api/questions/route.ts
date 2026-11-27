import { NextResponse } from "next/server";
import { db } from "@/db";
import { evaluationQuestions } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAuthenticatedOfficer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser || !currentUser.isRecruitmentHead) {
    return NextResponse.json(
      { error: "Réservé au Responsable du Centre de Recrutement." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const category = String(body.category || "").trim();
    const prompt = String(body.prompt || "").trim();
    const hint = String(body.hint || "").trim();
    const questionType =
      body.questionType === "status" ? "status" : "rating";

    if (!category || !prompt) {
      return NextResponse.json(
        { error: "Catégorie et intitulé de question requis." },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(evaluationQuestions)
      .values({
        category,
        prompt,
        hint: hint || null,
        questionType,
        active: true,
      })
      .returning();

    return NextResponse.json({ ok: true, question: created });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de l'ajout de la question." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const currentUser = await getAuthenticatedOfficer();
  if (!currentUser || !currentUser.isRecruitmentHead) {
    return NextResponse.json(
      { error: "Réservé au Responsable du Centre de Recrutement." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = Number(body.id);
    const active = Boolean(body.active);

    const [updated] = await db
      .update(evaluationQuestions)
      .set({ active })
      .where(eq(evaluationQuestions.id, id))
      .returning();

    return NextResponse.json({ ok: true, question: updated });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la modification de la question." },
      { status: 500 }
    );
  }
}
