import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "cyrillic"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin", "cyrillic"] });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Liquidity Vault — DeFi-хранилище на Solana",
    template: "%s · Liquidity Vault",
  },
  description:
    "Учебный DeFi-vault на Solana devnet: вносите токены, получайте share-токены, а vault размещает средства в CLMM-пуле Raydium и зарабатывает комиссии.",
  openGraph: {
    title: "Liquidity Vault",
    description: "Депозит, share-токены и концентрированная ликвидность Raydium — на Solana devnet.",
    type: "website",
    locale: "ru_RU",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0d14" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Providers>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
          <footer className="border-t border-border px-4 py-6 text-center text-sm text-muted">
            Учебный проект курса Solana · работает только в devnet, без реальных денег
          </footer>
        </Providers>
      </body>
    </html>
  );
}
