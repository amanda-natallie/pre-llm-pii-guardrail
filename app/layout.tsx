import type { Metadata } from "next";
import { Atkinson_Hyperlegible, Newsreader } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

export const dynamic = "force-dynamic";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});

const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pre-LLM PII Guardrail Playground",
  description:
    "Deterministic intake pipeline that redacts PII before any LLM call.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  await headers();

  return (
    <html lang="en" className={`${newsreader.className} ${atkinson.className}`}>
      <body>{children}</body>
    </html>
  );
}
