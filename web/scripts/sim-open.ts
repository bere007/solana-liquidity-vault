// Диагностика: симуляция open_clmm_position от имени адреса (без подписи кошелька).
//   npx tsx scripts/sim-open.ts <АДРЕС_АДМИНА> <TKA> [процент диапазона]
import { BN } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import {
  CLMM_PROGRAM_ID, computeBudget, metadataPda, METADATA_PROGRAM_ID, personalPositionPda, protocolPositionPda,
  rangeAroundTick, tickArrayPda, tickArrayStart,
} from "../src/lib/clmm";
import { POOL, POSITION_AUTHORITY, POSITION_RECORD, RPC_URL, UNIT, VAULT } from "../src/lib/config";
import { loadState, makePrograms } from "../src/lib/vault";

async function main() {
  const owner = new PublicKey(process.argv[2]);
  const amountA = Math.round(Number(process.argv[3]) * UNIT);
  const pct = Number(process.argv[4] ?? 6);
  const connection = new Connection(RPC_URL, "confirmed");
  const p = makePrograms(connection, { publicKey: owner } as AnchorWallet);
  const s = await loadState(p, owner);
  const { tickLower, tickUpper } = rangeAroundTick(s.pool.tick, pct);
  console.log(`vault: ${s.vaultUnderlying / UNIT} TKA, ${s.vaultPair / UNIT} TKB; тик ${s.pool.tick}; диапазон ${tickLower}…${tickUpper}`);

  const nft = Keypair.generate();
  const ata = (m: PublicKey, o: PublicKey) => getAssociatedTokenAddressSync(m, o, true);
  const lo = tickArrayStart(tickLower), up = tickArrayStart(tickUpper);
  const tx = await p.vault.methods
    .openClmmPosition(tickLower, tickUpper, lo, up, new BN(amountA), new BN(s.vaultPair), true)
    .accountsPartial({
      authority: owner, vault: VAULT, positionRecord: POSITION_RECORD, positionAuthority: POSITION_AUTHORITY,
      clmmProgram: CLMM_PROGRAM_ID, poolState: POOL.pool, tokenMint0: POOL.mint0, tokenMint1: POOL.mint1,
      vaultToken0: ata(POOL.mint0, VAULT), vaultToken1: ata(POOL.mint1, VAULT),
      authorityToken0: ata(POOL.mint0, POSITION_AUTHORITY), authorityToken1: ata(POOL.mint1, POSITION_AUTHORITY),
      positionNftMint: nft.publicKey, positionNftAccount: ata(nft.publicKey, POSITION_AUTHORITY),
      metadataAccount: metadataPda(nft.publicKey), protocolPosition: protocolPositionPda(POOL.pool, tickLower, tickUpper),
      tickArrayLower: tickArrayPda(POOL.pool, lo), tickArrayUpper: tickArrayPda(POOL.pool, up),
      personalPosition: personalPositionPda(nft.publicKey), tokenVault0: POOL.vault0, tokenVault1: POOL.vault1,
      metadataProgram: METADATA_PROGRAM_ID, tokenProgram: TOKEN_PROGRAM_ID, tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    })
    .preInstructions([computeBudget()])
    .transaction();
  tx.feePayer = owner;
  tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  tx.partialSign(nft);
  console.log("размер транзакции:", tx.serialize({ requireAllSignatures: false }).length, "байт (лимит 1232)");
  const sim = await connection.simulateTransaction(tx.compileMessage() as never, undefined as never);
  console.log(sim.value.err ? `ОШИБКА: ${JSON.stringify(sim.value.err)}` : "симуляция: OK");
  for (const l of sim.value.logs ?? []) if (/Error|error|failed|Program log: (?!Instruction)/.test(l)) console.log("  ", l);
}

main().catch((e) => { console.error(e); process.exit(1); });
