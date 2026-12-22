"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { ArrowLeftRight, Calculator, Coins, LogOut, PlusCircle, RefreshCw, Wallet } from "lucide-react";
import { useState } from "react";
import { rangeAroundTick, tickToPrice, token1PerToken0 } from "@/lib/clmm";
import { PAIR_MINT, POOL, UNDERLYING_MINT } from "@/lib/config";
import { closeClmmPosition, collectFees, loadState, openClmmPosition, quoteSwap, swap } from "@/lib/vault";
import { useVault } from "./providers";
import { AddressLink, Button, Card, Field, fmt, Notice, parseAmount, Stat, TxStatus } from "./ui";

export function AdminDashboard() {
  const { state, loadError, programs, runTx, tx } = useVault();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const busy = tx.status === "pending";
  const canAct = !!publicKey && !!state?.isAuthority && !busy;

  // swap
  const [direction, setDirection] = useState<"AtoB" | "BtoA">("AtoB");
  const [swapInput, setSwapInput] = useState("");
  const [slippage, setSlippage] = useState("1");
  const [quote, setQuote] = useState<{ amountIn: number; out: number } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const inputMint = direction === "AtoB" ? UNDERLYING_MINT : PAIR_MINT;
  const [inLabel, outLabel] = direction === "AtoB" ? ["TKA", "TKB"] : ["TKB", "TKA"];
  const swapAmount = parseAmount(swapInput);
  const slippagePct = Number(slippage.replace(",", "."));
  const minOut = quote ? Math.floor(quote.out * (1 - slippagePct / 100)) : 0;

  // позиция
  const [rangePct, setRangePct] = useState("6");
  const [positionInput, setPositionInput] = useState("");
  const pct = Number(rangePct.replace(",", "."));
  const range = state && pct > 0 ? rangeAroundTick(state.pool.tick, pct) : null;
  const positionAmount = parseAmount(positionInput);
  // Сколько TKB потребуется на введённые TKA по текущей цене и сколько TKA максимум покрывает TKB на vault
  const ratio = state && range ? token1PerToken0(state.pool.price, range.tickLower, range.tickUpper) : 0;
  const needB = positionAmount ? Math.ceil(positionAmount * ratio) : 0;
  const maxA = state ? Math.floor(Math.min(state.vaultUnderlying, ratio > 0 ? (state.vaultPair / ratio) * 0.99 : state.vaultUnderlying)) : 0;

  const vaultA = state?.vaultUnderlying ?? 0;
  const vaultB = state?.vaultPair ?? 0;

  // Почему действия недоступны — показываем рядом с кнопками
  const blocked = !publicKey ? "Подключите кошелёк администратора" : !state?.isAuthority ? "Кошелёк не администратор vault — режим просмотра" : busy ? "Дождитесь подтверждения транзакции" : null;
  const swapHint = blocked ?? (!swapAmount ? "Введите сумму и нажмите «Рассчитать»" : !quote ? "Нажмите «Рассчитать», чтобы узнать ожидаемую сумму" : null);
  const openHint = blocked ?? (!positionAmount ? "Введите сумму TKA" : positionAmount > vaultA ? "Сумма больше баланса TKA на vault" : !range ? "Укажите ширину диапазона" : needB > vaultB ? `Не хватает TKB: нужно ≈ ${fmt(needB)}, на vault ${fmt(vaultB)}. Уменьшите сумму («Максимум») или обменяйте ещё TKA на TKB` : null);

  async function onQuote() {
    if (!publicKey || !swapAmount) return;
    setQuoteError(null);
    try {
      setQuote({ amountIn: swapAmount, out: await quoteSwap(programs, publicKey, inputMint, swapAmount) });
    } catch (e) {
      setQuote(null);
      setQuoteError((e as Error).message);
    }
  }

  /** Ребаланс: закрыть (только если вне диапазона) -> выровнять 50/50 swap'ом -> открыть вокруг новой цены. */
  async function onRebalance() {
    if (!publicKey || !range) return;
    const closed = await runTx("Ребаланс 1/3: закрытие позиции", () => closeClmmPosition(programs, publicKey, true));
    if (!closed) return;
    let s = await loadState(programs, publicKey);
    const price = s.pool.price; // TKB за 1 TKA
    const valueA = s.vaultUnderlying * price;
    const sellA = valueA > s.vaultPair;
    const sellAmount = sellA ? Math.floor((valueA - s.vaultPair) / 2 / price) : Math.floor((s.vaultPair - valueA) / 2);
    if (sellAmount > 0) {
      const mint = sellA ? UNDERLYING_MINT : PAIR_MINT;
      const out = await quoteSwap(programs, publicKey, mint, sellAmount);
      const swapped = await runTx("Ребаланс 2/3: выравнивание токенов", () => swap(programs, publicKey, mint, sellAmount, Math.floor(out * 0.99)));
      if (!swapped) return;
      s = await loadState(programs, publicKey);
    }
    const r = rangeAroundTick(s.pool.tick, pct);
    await runTx("Ребаланс 3/3: новая позиция", () =>
      openClmmPosition(programs, publicKey, r.tickLower, r.tickUpper, Math.floor(s.vaultUnderlying * 0.9), s.vaultPair)
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Управление vault</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Обмен через CLMM-пул Raydium, позиция в выбранном ценовом диапазоне, сбор комиссий и ребаланс. Все действия
          подписывает программа от имени PDA vault — администратор лишь даёт команду.
        </p>
      </section>

      {loadError && <Notice tone="danger">Не удалось загрузить данные: {loadError}</Notice>}
      {!publicKey && (
        <Notice>
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>Подключите кошелёк администратора vault. Без него страница работает в режиме просмотра.</span>
            <Button onClick={() => setVisible(true)}>
              <Wallet className="size-4" aria-hidden /> Подключить
            </Button>
          </div>
        </Notice>
      )}
      {publicKey && state?.config && !state.isAuthority && (
        <Notice tone="warning">
          Подключённый кошелёк не администратор vault. Администратор: <AddressLink address={state.config.authority.toBase58()} />.
          Просматривать можно, действия недоступны.
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="CLMM-пул Raydium" description={<>Пул: <AddressLink address={POOL.pool.toBase58()} /> · комиссия 0,25% · цены — TKB за 1 TKA</>}>
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Цена" value={state ? `${state.pool.price.toFixed(4)}` : undefined} hint="TKB за 1 TKA" />
            <Stat label="Текущий тик" value={state ? state.pool.tick : undefined} hint="Цена = 1,0001^тик" />
          </dl>
        </Card>
        <Card title="Балансы vault" description="Свободные токены на счетах vault (без учёта позиции).">
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="TKA" value={state ? fmt(vaultA) : undefined} hint={<AddressLink address={UNDERLYING_MINT.toBase58()} label="mint TKA" />} />
            <Stat label="TKB" value={state ? fmt(vaultB) : undefined} hint={<AddressLink address={PAIR_MINT.toBase58()} label="mint TKB" />} />
          </dl>
        </Card>
      </div>

      <Card title="Обмен через Raydium" description="Сначала рассчитайте ожидаемую сумму: программа симулирует обмен в сети. Минимум получения = расчёт минус допустимое проскальзывание.">
        <div className="grid gap-4 md:grid-cols-[auto_1fr_10rem] md:items-start">
          <div>
            <p className="text-sm font-medium">Направление</p>
            <Button variant="secondary" className="mt-1.5 w-full" onClick={() => { setDirection(direction === "AtoB" ? "BtoA" : "AtoB"); setQuote(null); }}>
            <ArrowLeftRight className="size-4" aria-hidden /> {inLabel} → {outLabel}
            </Button>
          </div>
          <Field id="swap-amount" label={`Отдать ${inLabel}`} inputMode="decimal" autoComplete="off" placeholder="0" suffix={inLabel}
            value={swapInput} onChange={(e) => { setSwapInput(e.target.value); setQuote(null); }}
            hint={`На vault: ${fmt(direction === "AtoB" ? vaultA : vaultB)} ${inLabel}`} />
          <Field id="slippage" label="Проскальзывание" inputMode="decimal" suffix="%" value={slippage} onChange={(e) => setSlippage(e.target.value)} />
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button variant="secondary" disabled={!canAct || !swapAmount} onClick={onQuote}>
            <Calculator className="size-4" aria-hidden /> Рассчитать
          </Button>
          {quote && (
            <p className="text-sm">
              Ожидается <b className="tabular-nums">{fmt(quote.out, 6)} {outLabel}</b>, минимум{" "}
              <b className="tabular-nums">{fmt(minOut, 6)} {outLabel}</b>
            </p>
          )}
          {quoteError && <p className="text-sm text-danger">{quoteError}</p>}
          <Button className="sm:ml-auto" disabled={!canAct || !quote || !(slippagePct >= 0)}
            onClick={() => quote && runTx(`Обмен ${inLabel} → ${outLabel}`, () => swap(programs, publicKey!, inputMint, quote.amountIn, minOut)).then(() => setQuote(null))}>
            Обменять
          </Button>
        </div>
        {swapHint && <p className="mt-3 text-sm text-muted">{swapHint}</p>}
      </Card>

      <Card title="Позиция в CLMM-пуле" description="Vault кладёт оба токена в выбранный диапазон и зарабатывает комиссии, пока цена внутри.">
        {state?.position ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Диапазон цены" value={`${tickToPrice(state.position.tickLower).toFixed(4)} – ${tickToPrice(state.position.tickUpper).toFixed(4)}`}
                hint={`Тики ${state.position.tickLower} … ${state.position.tickUpper}`} />
              <Stat label="Статус" value={state.positionInRange ? "В диапазоне" : "Вне диапазона"}
                hint={state.positionInRange ? "Зарабатывает комиссии" : "Не зарабатывает — нужен ребаланс"} />
              <Stat label="Собрано комиссий" value={`${fmt(state.position.feesCollected0.toNumber(), 4)} TKA`} hint={`${fmt(state.position.feesCollected1.toNumber(), 4)} TKB`} />
              <Stat label="NFT позиции" value={<AddressLink address={state.position.nftMint.toBase58()} />} hint="Владелец — PDA vault" />
            </dl>
            {blocked && <p className="text-sm text-muted">{blocked}</p>}
            <div className="flex flex-wrap gap-3">
              <Button disabled={!canAct} onClick={() => runTx("Сбор комиссий", () => collectFees(programs, publicKey!))}>
                <Coins className="size-4" aria-hidden /> Собрать комиссии
              </Button>
              <Button variant="danger" disabled={!canAct} onClick={() => runTx("Закрытие позиции", () => closeClmmPosition(programs, publicKey!, false))}>
                <LogOut className="size-4" aria-hidden /> Закрыть позицию
              </Button>
              <Button variant="secondary" disabled={!canAct || !!state.positionInRange} onClick={onRebalance}
                title={state.positionInRange ? "Цена внутри диапазона — ребаланс не нужен" : undefined}>
                <RefreshCw className="size-4" aria-hidden /> Ребаланс
              </Button>
            </div>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (!publicKey || !range || !positionAmount) return;
            runTx("Открытие позиции", () => openClmmPosition(programs, publicKey, range.tickLower, range.tickUpper, positionAmount, vaultB));
          }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="range" label="Ширина диапазона, ±" inputMode="decimal" suffix="%" value={rangePct} onChange={(e) => setRangePct(e.target.value)}
                hint={range ? `Цена ${tickToPrice(range.tickLower).toFixed(4)} – ${tickToPrice(range.tickUpper).toFixed(4)} (тики ${range.tickLower} … ${range.tickUpper})` : "Укажите процент"} />
              <Field id="position-amount" label="Внести TKA" inputMode="decimal" autoComplete="off" placeholder="0" suffix="TKA"
                value={positionInput} onChange={(e) => setPositionInput(e.target.value)}
                hint={positionAmount ? `Потребуется ≈ ${fmt(needB)} TKB (на vault ${fmt(vaultB)})` : `TKB берётся по текущей цене; максимум сейчас ≈ ${fmt(maxA)} TKA`} />
            </div>
            {vaultB === 0 && <Notice>Для позиции в диапазоне нужны оба токена — сначала обменяйте часть TKA на TKB.</Notice>}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <Button type="button" variant="secondary" disabled={!maxA} onClick={() => setPositionInput(String(maxA / 1e6))}>
                Максимум
              </Button>
              <Button type="submit" disabled={!canAct || !range || !positionAmount || positionAmount > vaultA || needB > vaultB}>
                <PlusCircle className="size-4" aria-hidden /> Открыть позицию
              </Button>
              {openHint && <p className="text-sm text-muted">{openHint}</p>}
            </div>
          </form>
        )}
      </Card>

      <TxStatus />
    </div>
  );
}
