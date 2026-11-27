import crypto from "crypto";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function verifyDiscordEd25519(
  rawBody: string,
  signatureHex: string,
  timestamp: string,
  publicKeyHex: string
): boolean {
  try {
    // Préfixe ASN.1 DER SPKI standard pour une clé publique Ed25519 brute de 32 octets
    const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
    const pubKeyDer = Buffer.concat([
      spkiPrefix,
      Buffer.from(publicKeyHex, "hex"),
    ]);
    const keyObj = crypto.createPublicKey({
      key: pubKeyDer,
      format: "der",
      type: "spki",
    });

    return crypto.verify(
      null,
      Buffer.from(timestamp + rawBody, "utf8"),
      keyObj,
      Buffer.from(signatureHex, "hex")
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const publicKey = process.env.DISCORD_PUBLIC_KEY?.trim();
  if (!publicKey) {
    return NextResponse.json(
      { error: "DISCORD_PUBLIC_KEY non configurée." },
      { status: 500 }
    );
  }

  const signature = request.headers.get("x-signature-ed25519") || "";
  const timestamp = request.headers.get("x-signature-timestamp") || "";
  const rawBody = await request.text();

  if (
    !signature ||
    !timestamp ||
    !verifyDiscordEd25519(rawBody, signature, timestamp, publicKey)
  ) {
    return new NextResponse("Invalid request signature", { status: 401 });
  }

  const interaction = JSON.parse(rawBody) as { type?: number };
  // PING Discord (type 1) -> PONG (type 1)
  if (interaction.type === 1) {
    return NextResponse.json({ type: 1 });
  }

  return NextResponse.json({
    type: 4,
    data: {
      content:
        "Bot **Pole Tuteur — Police Municipale** opérationnel. Connectez-vous sur le panel web pour accéder à votre espace.",
      flags: 64,
    },
  });
}
