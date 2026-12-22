"use client";

import { ConnectionProvider, useAnchorWallet, useConnection, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { UnsafeBurnerWalletAdapter } from "@solana/wallet-adapter-unsafe-burner";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { RPC_URL } from "@/lib/config";
import { loadState, makePrograms, type Programs, type VaultState } from "@/lib/vault";

type TxState =
  | { status: "idle" }
  | { status: "pending"; label: string }
  | { status: "success"; label: string; sig: string }
  | { status: "error"; label: string; message: string };

type VaultCtx = {
  programs: Programs;
  state: VaultState | null;
  loadError: string | null;
  refresh: () => Promise<void>;
  tx: TxState;
  runTx: (label: string, fn: () => Promise<string>) => Promise<string | null>;
  clearTx: () => void;
};

const Ctx = createContext<VaultCtx | null>(null);

export function useVault() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useVault вне Providers");
  return ctx;
}

/** Понятный текст ошибки: код и сообщение программы, иначе первая строка. */
function errorMessage(e: unknown): string {
  const err = e as { error?: { errorCode?: { code: string }; errorMessage?: string }; message?: string; logs?: string[] };
  const logs = (err?.logs ?? []).join("\n");
  if (/PriceSlippageCheck/.test(logs)) return "Raydium: не хватает второго токена для этого диапазона (PriceSlippageCheck) — уменьшите сумму или сначала обменяйте токены";
  if (/TooLittleOutputReceived/.test(logs)) return "Raydium: пул отдаёт меньше минимума (TooLittleOutputReceived) — пересчитайте обмен или увеличьте проскальзывание";
  if (err?.error?.errorCode) return `${err.error.errorCode.code}: ${err.error.errorMessage ?? ""}`;
  const msg = err?.message ?? String(e);
  if (/User rejected/i.test(msg)) return "Транзакция отклонена в кошельке";
  if (/429|Too Many Requests/i.test(msg)) return "RPC devnet перегружен (429). Данные обновятся автоматически; можно задать свой RPC в NEXT_PUBLIC_RPC_URL.";
  const fromLogs = err?.logs?.find((l) => l.includes("Error Message:"));
  return fromLogs ? fromLogs.split("Error Message:")[1].trim() : msg.split("\n")[0];
}

function VaultProvider({ children }: { children: ReactNode }) {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const programs = useMemo(() => makePrograms(connection, wallet), [connection, wallet]);
  const owner = wallet?.publicKey;
  const [state, setState] = useState<VaultState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tx, setTx] = useState<TxState>({ status: "idle" });

  const refresh = useCallback(async () => {
    try {
      setState(await loadState(programs, owner));
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [programs, owner]);

  useEffect(() => {
    // Первая загрузка и обновление раз в 30 секунд (публичный RPC devnet ограничивает частоту)
    const first = setTimeout(refresh, 0);
    const id = setInterval(refresh, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh]);

  const runTx = useCallback(
    async (label: string, fn: () => Promise<string>) => {
      setTx({ status: "pending", label });
      try {
        const sig = await fn();
        setTx({ status: "success", label, sig });
        await refresh();
        return sig;
      } catch (e) {
        console.warn(label, e);
        setTx({ status: "error", label, message: errorMessage(e) });
        return null;
      }
    },
    [refresh]
  );

  const value = useMemo(
    () => ({ programs, state, loadError, refresh, tx, runTx, clearTx: () => setTx({ status: "idle" }) }),
    [programs, state, loadError, refresh, tx, runTx]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Тестовый кошелёк-«пустышка» только для локальной проверки (npm run dev:burner), в продакшене его нет
const BURNER = process.env.NEXT_PUBLIC_ENABLE_BURNER === "1";

export function Providers({ children }: { children: ReactNode }) {
  // Phantom, Solflare и другие кошельки Wallet Standard находятся автоматически
  const wallets = useMemo(() => (BURNER ? [new UnsafeBurnerWalletAdapter()] : []), []);
  return (
    // disableRetryOnRateLimit: при 429 не зависаем в повторах — показываем ошибку и повторяем по таймеру
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed", disableRetryOnRateLimit: true }}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <VaultProvider>{children}</VaultProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
