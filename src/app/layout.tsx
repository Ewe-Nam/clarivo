import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { text } from "@/lib/i18n";
import "./globals.css";

// Downloaded at build time and served from our own address. latin-ext carries the cedi sign.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap" });

export const metadata: Metadata = {
  title: { default: text.brand, template: `%s | ${text.brand}` },
  description: text.description,
};
export const viewport: Viewport = { themeColor: "#121B2E", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is made per request: the security policy needs a new nonce, and money must never sit in a shared cache.
  await connection();
  return (
    <html lang="en-GH" className={jakarta.variable}>
      <body>{children}</body>
    </html>
  );
}
