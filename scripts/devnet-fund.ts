// Выдаёт кошельку в devnet тестовые SOL и токены TKA/TKB (минтит их ключ из ANCHOR_WALLET).
//
//   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/devnet.json \
//   yarn ts-node --transpile-only scripts/devnet-fund.ts <АДРЕС_КОШЕЛЬКА> [SOL=0.5] [ТОКЕНОВ=5000]
import * as anchor from "@coral-xyz/anchor";
import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const [address, solArg = "0.5", tokensArg = "5000"] = process.argv.slice(2);
  if (!address) throw new Error("Укажите адрес кошелька: devnet-fund.ts <АДРЕС> [SOL] [ТОКЕНОВ]");
  const to = new PublicKey(address);
  const provider = anchor.AnchorProvider.env();
  const payer = (provider.wallet as anchor.Wallet).payer;
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", "devnet.json"), "utf8"));
  const unit = 10 ** dep.decimals;

  const sol = Number(solArg);
  if (sol > 0) {
    const sig = await provider.sendAndConfirm(
      new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: to, lamports: Math.round(sol * LAMPORTS_PER_SOL) }))
    );
    console.log(`SOL: ${sol} -> ${address} (${sig})`);
  }
  for (const [label, mint] of [["TKA", dep.token0], ["TKB", dep.token1]]) {
    const acc = await getOrCreateAssociatedTokenAccount(provider.connection, payer, new PublicKey(mint), to);
    const sig = await mintTo(provider.connection, payer, new PublicKey(mint), acc.address, payer, Number(tokensArg) * unit);
    console.log(`${label}: ${tokensArg} -> ${acc.address.toBase58()} (${sig})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
