// Smoke-тест клиента интерфейса против devnet — без подписи и отправки транзакций:
// загрузка состояния, расчёт swap (симуляция) и симуляции депозита и вывода от имени адреса.
//
//   npm run smoke -- <АДРЕС_С_TKA_И_ДОЛЯМИ>
import { Connection, PublicKey } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { RPC_URL, UNDERLYING_MINT, UNIT } from "../src/lib/config";
import { depositBuilder, loadState, makePrograms, quoteSwap, withdrawBuilder } from "../src/lib/vault";

async function main() {
  const owner = new PublicKey(process.argv[2]);
  // Кошелёк только с адресом: для simulate подпись не нужна
  const p = makePrograms(new Connection(RPC_URL, "confirmed"), { publicKey: owner } as AnchorWallet);

  const s = await loadState(p, owner);
  console.log(`vault: ${s.vaultUnderlying / UNIT} TKA, ${s.shareSupply / UNIT} долей, цена доли ${s.sharePrice.toFixed(6)}`);
  console.log(`пул: цена ${s.pool.price.toFixed(6)}, тик ${s.pool.tick}; позиция: ${s.position ? "открыта" : "нет"}`);
  console.log(`адрес: ${s.user!.underlying / UNIT} TKA, ${s.user!.shares / UNIT} долей, карточка: ${!!s.user!.card}, админ: ${s.isAuthority}`);

  const out = await quoteSwap(p, owner, UNDERLYING_MINT, 10 * UNIT);
  console.log(`quoteSwap: 10 TKA -> ${out / UNIT} TKB`);

  if (!s.user!.card) {
    console.log("у адреса нет карточки пользователя — симуляции депозита и вывода пропущены");
    return;
  }
  const dep = await depositBuilder(p, owner, 5 * UNIT, 0).simulate();
  const shares = dep.events.find((e) => e.name === "deposited")?.data as { shares: { toString(): string } } | undefined;
  console.log(`simulate deposit 5 TKA -> ${Number(shares?.shares.toString()) / UNIT} долей`);

  const wd = await withdrawBuilder(p, owner, 1 * UNIT, 0).simulate();
  const amount = wd.events.find((e) => e.name === "withdrawn")?.data as { amount: { toString(): string } } | undefined;
  console.log(`simulate withdraw 1 доля -> ${Number(amount?.amount.toString()) / UNIT} TKA`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
