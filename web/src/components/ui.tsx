"use client";

import { CheckCircle2, ExternalLink, Loader2, X, XCircle } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { DECIMALS, explorerAddress, explorerTx, UNIT } from "@/lib/config";
import { useVault } from "./providers";

export const fmt = (raw: number, digits = 2) =>
  (raw / UNIT).toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: digits });

/** "12,5" / "12.5" -> минимальные единицы токена; null если ввод некорректный. */
export function parseAmount(input: string): number | null {
  const s = input.replace(",", ".").trim();
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") return null;
  const [int, frac = ""] = s.split(".");
  if (frac.length > DECIMALS) return null;
  return Number(int || "0") * UNIT + Number(frac.padEnd(DECIMALS, "0"));
}

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function Card({ title, description, children, className = "" }: { title?: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-border bg-surface p-5 sm:p-6 ${className}`}>
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className={title || description ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

/** value = undefined — данные ещё загружаются (скелетон). */
export function Stat({ label, value, hint }: { label: string; value?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-muted p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums sm:text-xl">
        {value === undefined ? <span className="inline-block h-7 w-24 animate-pulse rounded-md bg-border" aria-label="Загрузка" /> : value}
      </dd>
      {hint && <dd className="mt-1 text-sm text-muted">{hint}</dd>}
    </div>
  );
}

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const styles = {
    primary: "bg-accent text-accent-foreground hover:bg-accent-hover",
    secondary: "border border-border bg-surface hover:bg-surface-muted",
    danger: "border border-danger/40 bg-danger-soft text-danger hover:border-danger",
  }[variant];
  return (
    <button
      {...props}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors ${styles} disabled:cursor-not-allowed disabled:border disabled:border-border disabled:bg-surface-muted disabled:text-muted ${className}`}
    />
  );
}

export function Field({ label, hint, error, suffix, id, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null; suffix?: string; id: string }) {
  const hintId = `${id}-hint`;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className={`mt-1.5 flex items-center rounded-xl border bg-surface focus-within:ring-2 focus-within:ring-accent/40 ${error ? "border-danger" : "border-border focus-within:border-accent"}`}>
        <input id={id} aria-invalid={!!error} aria-describedby={error || hint ? hintId : undefined} {...props} className="h-11 w-full min-w-0 rounded-xl bg-transparent px-3 tabular-nums outline-none" />
        {suffix && <span className="pr-3 text-sm text-muted">{suffix}</span>}
      </div>
      {(error || hint) && (
        <p id={hintId} className={`mt-1.5 text-sm ${error ? "text-danger" : "text-muted"}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "danger"; children: ReactNode }) {
  const styles = {
    info: "bg-accent-soft text-foreground",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
  }[tone];
  return <div className={`rounded-xl px-4 py-3 text-sm ${styles}`}>{children}</div>;
}

export function AddressLink({ address, label }: { address: string; label?: string }) {
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-sm text-accent underline-offset-2 hover:underline">
      {label ?? short(address)}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/** Статус последней транзакции со ссылкой на Explorer. */
export function TxStatus() {
  const { tx, clearTx } = useVault();
  if (tx.status === "idle") return null;
  const tone = {
    pending: "border-border bg-surface",
    success: "border-success/40 bg-success-soft",
    error: "border-danger/40 bg-danger-soft",
  }[tx.status];
  return (
    <div role="status" aria-live="polite" className={`fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border p-4 shadow-lg sm:inset-x-auto sm:right-6 ${tone}`}>
      <div className="flex items-start gap-3">
        {tx.status === "pending" && <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-accent" aria-hidden />}
        {tx.status === "success" && <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />}
        {tx.status === "error" && <XCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />}
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">
            {tx.label}
            {tx.status === "pending" && " — подтвердите в кошельке…"}
            {tx.status === "success" && " — готово"}
          </p>
          {tx.status === "success" && (
            <a href={explorerTx(tx.sig)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline">
              Открыть в Explorer <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
          {tx.status === "error" && <p className="mt-1 break-words text-danger">{tx.message}</p>}
        </div>
        {tx.status !== "pending" && (
          <button onClick={clearTx} className="rounded-lg p-1 text-muted hover:text-foreground" aria-label="Закрыть уведомление">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
