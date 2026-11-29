// Собирает историю vault прямо из devnet: все транзакции с участием vault, тип инструкции,
// успех/ошибка и события программы (суммы). Результат -> deployments/devnet.json -> vault.history.
//
//   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/devnet.json \
//   yarn ts-node --transpile-only scripts/devnet-report.ts
import * as anchor from "@coral-xyz/anchor";
import { BorshCoder, EventParser, Idl } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import idl from "../target/idl/liquidity_vault.json";
import raydiumIdl from "../client/idl/raydium_clmm.json";

const DEPLOYMENTS = path.join(__dirname, "..", "deployments", "devnet.json");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const provider = anchor.AnchorProvider.env();
  const connection = provider.connection;
  const programId = new PublicKey(idl.address);
  const dep = JSON.parse(fs.readFileSync(DEPLOYMENTS, "utf8"));
  const underlying = new PublicKey(dep.token0);
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), underlying.toBuffer()], programId);
  const [shareMint] = PublicKey.findProgramAddressSync([Buffer.from("shares"), vault.toBuffer()], programId);
  const parser = new EventParser(programId, new BorshCoder(idl as Idl));
  // События Raydium (SwapEvent: цена и тик после обмена) из CPI внутри наших транзакций
  const raydiumParser = new EventParser(new PublicKey(raydiumIdl.address), new BorshCoder(raydiumIdl as Idl));

  const sigs = (await connection.getSignaturesForAddress(vault, { limit: 200 }, "confirmed")).reverse();
  const history = [];
  for (const s of sigs) {
    const tx = await connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    await sleep(150); // бережём лимиты публичного RPC
    const logs = tx?.meta?.logMessages ?? [];
    // Инструкция нашей программы верхнего уровня: строка после "Program <id> invoke [1]"
    const i = logs.findIndex((l) => l === `Program ${programId.toBase58()} invoke [1]`);
    const ix = i >= 0 ? logs[i + 1]?.replace("Program log: Instruction: ", "") : "—";
    const events = [...parser.parseLogs(logs), ...raydiumParser.parseLogs(logs)].map((e) => ({
      name: e.name,
      data: Object.fromEntries(Object.entries(e.data).map(([k, v]) => [k, (v as { toString(): string }).toString()])),
    }));
    const error = tx?.meta?.err ? logs.find((l) => l.includes("Error Code:"))?.replace(/^.*Error Code: /, "") ?? JSON.stringify(tx.meta.err) : null;
    history.push({ sig: s.signature, slot: s.slot, time: s.blockTime, instruction: ix, ok: !tx?.meta?.err, error, events });
    console.log(`${ix}${error ? ` (ошибка: ${error})` : ""} — ${s.signature.slice(0, 16)}…`);
  }

  dep.vault = {
    ...(dep.vault ?? {}),
    program: programId.toBase58(),
    vault: vault.toBase58(),
    shareMint: shareMint.toBase58(),
    history,
  };
  fs.writeFileSync(DEPLOYMENTS, JSON.stringify(dep, null, 2) + "\n");
  console.log(`\n${history.length} транзакций -> ${DEPLOYMENTS}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
