"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { ArrowDownToLine, ArrowUpFromLine, IdCard, Wallet } from "lucide-react";
import { useState } from "react";
import { POSITION_RECORD, SHARE_MINT, UNDERLYING_MINT, VAULT } from "@/lib/config";
import { deposit, openCard, previewShares, previewWithdraw, withdraw } from "@/lib/vault";
import { useVault } from "./providers";
import { AddressLink, Button, Card, Field, fmt, Notice, parseAmount, Stat, TxStatus } from "./ui";

export function UserDashboard() {
  const { state, loadError, programs, runTx, tx } = useVault();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [depositInput, setDepositInput] = useState("");
  const [withdrawInput, setWithdrawInput] = useState("");
  const busy = tx.status === "pending";

  const assets = state?.vaultUnderlying ?? 0;
  const supply = state?.shareSupply ?? 0;
  const user = state?.user;
  const positionActive = !!state?.position;

  const depositAmount = parseAmount(depositInput);
  const depositShares = depositAmount ? previewShares(depositAmount, assets, supply) : 0;
  const withdrawShares = parseAmount(withdrawInput);
  const withdrawAmount = withdrawShares ? previewWithdraw(withdrawShares, assets, supply) : 0;

  const depositError =
    depositAmount === null && depositInput ? "Введите число, до 6 знаков после запятой" :
    depositAmount === 0 ? "Сумма должна быть больше нуля" :
    depositAmount && user && depositAmount > user.underlying ? "Недостаточно токенов на кошельке" : null;
  const withdrawError =
    withdrawShares === null && withdrawInput ? "Введите число, до 6 знаков после запятой" :
    withdrawShares === 0 ? "Количество долей должно быть больше нуля" :
    withdrawShares && user && withdrawShares > user.shares ? "У вас меньше share-токенов" : null;

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Общий котёл, честные доли</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Внесите токены TKA — vault выдаст share-токены, отражающие вашу долю. Администратор размещает средства в
          CLMM-пуле Raydium, комиссии пула увеличивают котёл, и каждая доля дорожает. Выйти можно в любой момент,
          когда средства не заняты в позиции.
        </p>
      </section>

      {loadError && <Notice tone="danger">Не удалось загрузить данные vault: {loadError}</Notice>}
      {state && !state.config && (
        <Notice tone="warning">Vault ещё не создан в devnet. Запустите scripts/devnet-scenario.ts — см. README.</Notice>
      )}

      {!publicKey && (
        <Card>
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Подключите кошелёк</h2>
              <p className="mt-1 text-sm text-muted">Phantom или Solflare, переключённый на devnet.</p>
            </div>
            <Button onClick={() => setVisible(true)}>
              <Wallet className="size-4" aria-hidden /> Подключить
            </Button>
          </div>
        </Card>
      )}

      <Card title="Vault" description={<>Адрес: <AddressLink address={VAULT.toBase58()} /></>}>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Всего в vault" value={state ? `${fmt(assets)} TKA` : undefined} hint="Свободные токены в хранилище" />
          <Stat label="Выпущено долей" value={state ? fmt(supply) : undefined} hint={<AddressLink address={SHARE_MINT.toBase58()} label="share-токен" />} />
          <Stat label="Цена доли" value={state ? `${state.sharePrice.toFixed(4)} TKA` : undefined} hint="Растёт, когда vault зарабатывает" />
          <Stat
            label="Средства"
            value={state ? (positionActive ? "В позиции" : "Свободны") : undefined}
            hint={positionActive ? <AddressLink address={POSITION_RECORD.toBase58()} label="позиция CLMM" /> : "Депозит и вывод доступны"}
          />
        </dl>
      </Card>

      {publicKey && (
        <>
          <Card title="Мой кошелёк" description={<>Адрес: <AddressLink address={publicKey.toBase58()} /></>}>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="SOL" value={user ? (user.sol / 1e9).toFixed(3) : undefined} hint="Для оплаты комиссий сети" />
              <Stat label="TKA на кошельке" value={user ? fmt(user.underlying) : undefined} hint={<AddressLink address={UNDERLYING_MINT.toBase58()} label="токен TKA" />} />
              <Stat label="Мои доли" value={user ? fmt(user.shares) : undefined} hint={user ? `≈ ${fmt(previewWithdraw(user.shares, assets, supply))} TKA` : undefined} />
              <Stat
                label="Внесено / выведено"
                value={user?.card ? `${fmt(user.card.totalDeposited.toNumber())} / ${fmt(user.card.totalWithdrawn.toNumber())}` : "—"}
                hint="По данным вашей карточки"
              />
            </dl>
          </Card>

          {user && !user.card ? (
            <Card title="Карточка пользователя" description="Один раз создайте карточку — PDA, где vault ведёт учёт ваших депозитов и выводов. Её адрес вычисляется из вашего кошелька.">
              <Button disabled={busy || !state?.config} onClick={() => runTx("Создание карточки", () => openCard(programs, publicKey))}>
                <IdCard className="size-4" aria-hidden /> Создать карточку
              </Button>
            </Card>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              <Card title="Внести" description="Токены переходят в хранилище vault, взамен программа выпускает вам share-токены.">
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!depositAmount || depositError) return;
                    // защита от изменения цены доли, пока транзакция идёт в сеть: −1%
                    const min = Math.floor(depositShares * 0.99);
                    runTx("Депозит", () => deposit(programs, publicKey, depositAmount, min)).then((s) => s && setDepositInput(""));
                  }}
                >
                  <Field
                    id="deposit"
                    label="Сумма"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    suffix="TKA"
                    value={depositInput}
                    onChange={(e) => setDepositInput(e.target.value)}
                    error={depositError}
                    hint={(depositAmount ? `Вы получите ≈ ${fmt(depositShares, 4)} долей` : `Доступно: ${user ? fmt(user.underlying) : "…"} TKA`)}
                  />
                  <Button type="submit" className="w-full" disabled={busy || !depositAmount || !!depositError || positionActive}>
                    <ArrowDownToLine className="size-4" aria-hidden /> Внести
                  </Button>
                </form>
              </Card>

              <Card title="Вывести" description="Share-токены сжигаются, vault возвращает вашу долю токенов, подписывая перевод от имени PDA.">
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!withdrawShares || withdrawError) return;
                    const min = Math.floor(withdrawAmount * 0.99);
                    runTx("Вывод", () => withdraw(programs, publicKey, withdrawShares, min)).then((s) => s && setWithdrawInput(""));
                  }}
                >
                  <Field
                    id="withdraw"
                    label="Количество долей"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    suffix="долей"
                    value={withdrawInput}
                    onChange={(e) => setWithdrawInput(e.target.value)}
                    error={withdrawError}
                    hint={(withdrawShares ? `Вы получите ≈ ${fmt(withdrawAmount, 4)} TKA` : `Доступно: ${user ? fmt(user.shares) : "…"} долей`)}
                  />
                  <div className="flex gap-2">
                    <Button type="button" variant="secondary" disabled={!user?.shares} onClick={() => user && setWithdrawInput(String(user.shares / 1e6))}>
                      Всё
                    </Button>
                    <Button type="submit" className="flex-1" disabled={busy || !withdrawShares || !!withdrawError || positionActive}>
                      <ArrowUpFromLine className="size-4" aria-hidden /> Вывести
                    </Button>
                  </div>
                </form>
              </Card>
            </div>
          )}

          {positionActive && (
            <Notice tone="warning">
              Сейчас средства vault размещены в позиции CLMM-пула, поэтому депозит и вывод временно недоступны. Администратор
              закроет позицию и вернёт токены в хранилище — после этого операции снова откроются.
            </Notice>
          )}
          {user && user.underlying === 0 && (
            <Notice>
              На кошельке нет TKA. Тестовые токены выдаёт скрипт <code className="font-mono">scripts/devnet-fund.ts</code> (см. README).
            </Notice>
          )}
        </>
      )}
      <TxStatus />
    </div>
  );
}
