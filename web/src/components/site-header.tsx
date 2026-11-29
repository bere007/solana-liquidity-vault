"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Vault } from "lucide-react";

// Кнопка кошелька рендерится только на клиенте (иначе расхождение при гидрации)
const BaseWalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.BaseWalletMultiButton),
  { ssr: false, loading: () => <div className="h-11 w-40 rounded-xl bg-surface-muted" aria-hidden /> }
);

const WALLET_LABELS = {
  "no-wallet": "Подключить кошелёк",
  "has-wallet": "Подключить",
  connecting: "Подключение…",
  "copy-address": "Скопировать адрес",
  copied: "Скопировано",
  "change-wallet": "Сменить кошелёк",
  disconnect: "Отключить",
};

const NAV = [
  { href: "/", label: "Vault" },
  { href: "/admin", label: "Администратор" },
];

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="relative z-40 border-b border-border bg-background/85 backdrop-blur sm:sticky sm:top-0">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground">
            <Vault className="size-4.5" aria-hidden />
          </span>
          <span className="hidden sm:inline">Liquidity Vault</span>
          <span className="sr-only sm:hidden">Liquidity Vault</span>
          <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-xs font-medium text-warning">devnet</span>
        </Link>
        <nav aria-label="Основная навигация" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${active ? "bg-accent-soft text-accent" : "text-muted hover:text-foreground"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <BaseWalletMultiButton labels={WALLET_LABELS} />
        </div>
      </div>
    </header>
  );
}
