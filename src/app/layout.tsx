import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Police Municipale RP — Rapports de vacation & tutorat",
  description:
    "Intranet Police Municipale RP : connexion par comptes nominatifs, rapports de vacation des effectifs, suivi des stagiaires, tutorat et recrutement.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-[#F4F6F9] text-[#0F172A] antialiased selection:bg-[#1D63B8] selection:text-white">
        {children}
      </body>
    </html>
  );
}
