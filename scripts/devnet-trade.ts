// Торговля в пуле с отдельного кошелька: обмены туда-обратно, чтобы позиция vault заработала комиссии.
//
//   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/devnet.json \
//   yarn ts-node --transpile-only scripts/devnet-trade.ts [ОБМЕНОВ=3] [СУММА=5000]
import * as anchor from "@coral-xyz/anchor";
import { BN } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import { clmmProgram, MEMO_PROGRAM_ID, poolAddresses, sqrtPriceX64ToPrice } from "../client/clmm";
import { computeBudget, swapRemainingAccounts } from "../client/raydium";

async function main() {
  const [roundsArg = "3", amountArg = "5000"] = process.argv.slice(2);
  const provider = anchor.AnchorProvider.env();
  const trader = provider.wallet.publicKey;
  const clmm = clmmProgram(provider);
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", "devnet.json"), "utf8"));
  const p = poolAddresses(new PublicKey(dep.token0), new PublicKey(dep.token1));
  const amount = Number(amountArg) * 10 ** dep.decimals;
  const ata = (mint: PublicKey) => getAssociatedTokenAddressSync(mint, trader);

  const swapOnce = async (zeroForOne: boolean) => {
    const state = await clmm.account.poolState.fetch(p.pool);
    return clmm.methods
      .swapV2(new BN(amount), new BN(0), new BN(0), true)
      .accountsPartial({
        payer: trader,
        ammConfig: p.ammConfig,
        poolState: p.pool,
        inputTokenAccount: ata(zeroForOne ? p.mint0 : p.mint1),
        outputTokenAccount: ata(zeroForOne ? p.mint1 : p.mint0),
        inputVault: zeroForOne ? p.vault0 : p.vault1,
        outputVault: zeroForOne ? p.vault1 : p.vault0,
        observationState: p.observation,
        tokenProgram: TOKEN_PROGRAM_ID,
        tokenProgram2022: TOKEN_2022_PROGRAM_ID,
        memoProgram: MEMO_PROGRAM_ID,
        inputVaultMint: zeroForOne ? p.mint0 : p.mint1,
        outputVaultMint: zeroForOne ? p.mint1 : p.mint0,
      })
      .remainingAccounts(await swapRemainingAccounts(provider.connection, p, state.tickCurrent, zeroForOne))
      .preInstructions([computeBudget()])
      .rpc();
  };

  for (let i = 0; i < Number(roundsArg); i++) {
    console.log("TKA -> TKB", await swapOnce(true));
    console.log("TKB -> TKA", await swapOnce(false));
  }
  const s = await clmm.account.poolState.fetch(p.pool);
  console.log(`Цена пула: ${sqrtPriceX64ToPrice(BigInt(s.sqrtPriceX64.toString()), dep.decimals, dep.decimals)}, тик ${s.tickCurrent}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
