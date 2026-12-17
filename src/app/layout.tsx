import type { Metadata, Viewport } from "next";
import { Barlow, Bungee, Special_Elite, Tilt_Neon } from "next/font/google";
import "./globals.css";
import Providers from "@/components/providers/SessionProvider";

/* Polices de la DA « Le Casier » : Bungee (titres), Tilt Neon (enseignes néon),
   Special Elite (fiches tapées à la machine), Barlow (texte). Exposées en variables CSS. */
const bungee = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-bungee", display: "swap" });
const tiltNeon = Tilt_Neon({ weight: "400", subsets: ["latin"], variable: "--font-tilt-neon", display: "swap" });
const specialElite = Special_Elite({ weight: "400", subsets: ["latin"], variable: "--font-special-elite", display: "swap" });
const barlow = Barlow({ weight: ["500", "600", "700", "800"], subsets: ["latin"], variable: "--font-barlow", display: "swap" });

export const metadata: Metadata = {
  title: "La Milf TCG — Collecte tes potes en cartes",
  description:
    "Le jeu de cartes à collectionner ultime basé sur les private jokes de ta bande de potes. Ouvre des boosters, collectionne des cartes épiques, et deviens le GOAT.",
  // Icônes : fichiers src/app/favicon.ico, icon.svg et apple-icon.png (convention de fichiers Next).
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#13141c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${bungee.variable} ${tiltNeon.variable} ${specialElite.variable} ${barlow.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
