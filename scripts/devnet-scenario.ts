// Полный сценарий vault в devnet (недели 8–13): каждое действие — реальная транзакция,
// подписи сохраняются в deployments/devnet.json -> раздел "vault".
//
// Запуск (после деплоя программы и scripts/devnet-create-pool.ts):
//   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
//   ANCHOR_WALLET=~/.config/solana/devnet.json \
//   yarn ts-node --transpile-only scripts/devnet-scenario.ts [--from user|swap|position|rebalance]
import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import {
  getAccount,
  getAssociatedTokenAddressSync,
  getOrCreateAssociatedTokenAccount,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  transfer,
} from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import { LiquidityVault } from "../target/types/liquidity_vault";
import idl from "../target/idl/liquidity_vault.json";
import {
  alignTick,
  clmmProgram,
  CLMM_PROGRAM_ID,
  MEMO_PROGRAM_ID,
  poolAddresses,
  sqrtPriceX64ToPrice,
} from "../client/clmm";
import { computeBudget, openWalletPosition, swapRemainingAccounts } from "../client/raydium";
import {
  closeVaultPosition,
  collectFees,
  openVaultPosition,
  positionRecordPda,
  rangeAroundPrice,
  rebalanceIfOutOfRange,
  VaultCtx,
  vaultBalances,
} from "../client/vault";

const DEPLOYMENTS = path.join(__dirname, "..", "deployments", "devnet.json");
const ONE = 1_000_000; // decimals = 6
const HALF_WIDTH = 600; // диапазон позиции ±~6%

// Этапы сценария; --from <этап> продолжает с него (предыдущие уже выполнены в devnet).
const PHASES = ["user", "swap", "position", "rebalance"] as const;
const fromArg = process.argv.indexOf("--from") > 0 ? process.argv[process.argv.indexOf("--from") + 1] : "user";
const runs = (phase: (typeof PHASES)[number]) => PHASES.indexOf(phase) >= PHASES.indexOf(fromArg as (typeof PHASES)[number]);

const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const connection = provider.connection;
  const admin = (provider.wallet as anchor.Wallet).payer;
  const program = new Program<LiquidityVault>(idl as LiquidityVault, provider);
  const clmm = clmmProgram(provider);

  const dep = JSON.parse(fs.readFileSync(DEPLOYMENTS, "utf8"));
  const underlying = new PublicKey(dep.token0);
  const pair = new PublicKey(dep.token1);
  const p = poolAddresses(underlying, pair);
  if (!p.pool.equals(new PublicKey(dep.pool))) throw new Error("пул из deployments/devnet.json не совпадает");

  const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), underlying.toBuffer()], program.programId);
  const [shareMint] = PublicKey.findProgramAddressSync([Buffer.from("shares"), vault.toBuffer()], program.programId);
  const [userCard] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), vault.toBuffer(), admin.publicKey.toBuffer()],
    program.programId
  );
  const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);
  const balance = async (a: PublicKey) => Number((await getAccount(connection, a)).amount);
  const poolPrice = async () => {
    const s = await clmm.account.poolState.fetch(p.pool);
    return { tick: s.tickCurrent as number, price: sqrtPriceX64ToPrice(BigInt(s.sqrtPriceX64.toString()), 6, 6) };
  };

  const txs: Record<string, any> = dep.vault?.txs ?? {};
  const save = () => {
    dep.vault = {
      program: program.programId.toBase58(),
      vault: vault.toBase58(),
      shareMint: shareMint.toBase58(),
      vaultTokenAccount: ata(underlying, vault).toBase58(),
      pairTokenAccount: ata(pair, vault).toBase58(),
      userCard: userCard.toBase58(),
      authority: admin.publicKey.toBase58(),
      txs,
    };
    fs.writeFileSync(DEPLOYMENTS, JSON.stringify(dep, null, 2) + "\n");
  };
  const step = (name: string, sig: string, extra: Record<string, any> = {}) => {
    txs[name] = { sig, ...extra };
    console.log(`✔ ${name}: ${explorer(sig)}`, Object.keys(extra).length ? extra : "");
    save();
  };

  const userAccounts = {
    owner: admin.publicKey,
    vault,
    userPosition: userCard,
    underlyingMint: underlying,
    shareMint,
    vaultTokenAccount: ata(underlying, vault),
    userTokenAccount: ata(underlying, admin.publicKey),
    userShareAccount: ata(shareMint, admin.publicKey),
    tokenProgram: TOKEN_PROGRAM_ID,
  };

  const swapBuilder = async (inputMint: PublicKey, amountIn: number, minOut: number) => {
    const zeroForOne = inputMint.equals(p.mint0);
    const outputMint = zeroForOne ? p.mint1 : p.mint0;
    const state = await clmm.account.poolState.fetch(p.pool);
    return program.methods
      .swapViaClmm(new BN(amountIn), new BN(minOut), new BN(0))
      .accountsPartial({
        authority: admin.publicKey,
        vault,
        clmmProgram: CLMM_PROGRAM_ID,
        ammConfig: p.ammConfig,
        poolState: p.pool,
        inputTokenAccount: ata(inputMint, vault),
        outputTokenAccount: ata(outputMint, vault),
        inputVault: zeroForOne ? p.vault0 : p.vault1,
        outputVault: zeroForOne ? p.vault1 : p.vault0,
        observationState: p.observation,
        inputVaultMint: inputMint,
        outputVaultMint: outputMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        tokenProgram2022: TOKEN_2022_PROGRAM_ID,
        memoProgram: MEMO_PROGRAM_ID,
      })
      .remainingAccounts(await swapRemainingAccounts(connection, p, state.tickCurrent, zeroForOne))
      .preInstructions([computeBudget()]);
  };

  /** Ожидаемая сумма swap: симулируем транзакцию и читаем событие Swapped. */
  const quote = async (inputMint: PublicKey, amountIn: number) => {
    const sim = await (await swapBuilder(inputMint, amountIn, 1)).simulate();
    const ev = sim.events.find((e) => e.name === "swapped");
    if (!ev) throw new Error("нет события Swapped в симуляции");
    return Number(ev.data.amountOut.toString());
  };

  console.log("Программа:", program.programId.toBase58());
  console.log("Vault:", vault.toBase58());

  // --- Неделя 8: каркас ------------------------------------------------------
  if (!(await connection.getAccountInfo(vault))) {
    step("week08_initialize_vault", await program.methods
      .initializeVault(new BN(0), 100)
      .accountsPartial({ authority: admin.publicKey, underlyingMint: underlying, tokenProgram: TOKEN_PROGRAM_ID })
      .rpc());
    step("week08_set_pool", await program.methods
      .updateConfig({ newAuthority: null, liquidityPool: p.pool, depositCap: null, feeBps: null, paused: null })
      .accountsPartial({ authority: admin.publicKey, vault })
      .rpc());
  }
  if (!(await connection.getAccountInfo(userCard))) {
    step("week08_open_user_card", await program.methods
      .openPosition()
      .accountsPartial({ owner: admin.publicKey, vault, userPosition: userCard })
      .rpc());
  }

  // Второй кошелёк-трейдер: делает обмены в пуле, чтобы позиция заработала комиссии.
  const trader = Keypair.generate();
  await provider.sendAndConfirm(
    new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: trader.publicKey, lamports: 0.1 * LAMPORTS_PER_SOL }))
  );
  for (const m of [p.mint0, p.mint1]) {
    const to = await getOrCreateAssociatedTokenAccount(connection, admin, m, trader.publicKey);
    await transfer(connection, admin, ata(m, admin.publicKey), to.address, admin, 20_000 * ONE);
  }
  const traderSwap = async (zeroForOne: boolean, amount: number) => {
    const state = await clmm.account.poolState.fetch(p.pool);
    return clmm.methods
      .swapV2(new BN(amount), new BN(0), new BN(0), true)
      .accountsPartial({
        payer: trader.publicKey,
        ammConfig: p.ammConfig,
        poolState: p.pool,
        inputTokenAccount: ata(zeroForOne ? p.mint0 : p.mint1, trader.publicKey),
        outputTokenAccount: ata(zeroForOne ? p.mint1 : p.mint0, trader.publicKey),
        inputVault: zeroForOne ? p.vault0 : p.vault1,
        outputVault: zeroForOne ? p.vault1 : p.vault0,
        observationState: p.observation,
        tokenProgram: TOKEN_PROGRAM_ID,
        tokenProgram2022: TOKEN_2022_PROGRAM_ID,
        memoProgram: MEMO_PROGRAM_ID,
        inputVaultMint: zeroForOne ? p.mint0 : p.mint1,
        outputVaultMint: zeroForOne ? p.mint1 : p.mint0,
      })
      .remainingAccounts(await swapRemainingAccounts(connection, p, state.tickCurrent, zeroForOne))
      .preInstructions([computeBudget()])
      .signers([trader])
      .rpc();
  };
  const c: VaultCtx = { program, clmm, connection, authority: admin, vault, pool: p };
  const recordPda = positionRecordPda(program.programId, vault);

  if (runs("user")) {
  // --- Неделя 9: депозит -----------------------------------------------------
  step("week09_deposit", await program.methods.deposit(new BN(1_000 * ONE), new BN(0)).accountsPartial(userAccounts).rpc(), {
    amount: 1_000,
  });
  txs.week09_deposit.shares = (await balance(ata(shareMint, admin.publicKey))) / ONE;
  save();

  // --- Неделя 10: вывод (CPI burn + transfer с подписью PDA) ------------------
  const before10 = await balance(ata(underlying, admin.publicKey));
  step("week10_withdraw", await program.methods.withdraw(new BN(100 * ONE), new BN(0)).accountsPartial(userAccounts).rpc());
  txs.week10_withdraw.received = ((await balance(ata(underlying, admin.publicKey))) - before10) / ONE;
  save();
  }

  if (runs("swap")) {
  // --- Неделя 12: swap через Raydium ------------------------------------------
  const price0 = await poolPrice();
  const amountIn = 300 * ONE;
  const expected = await quote(underlying, amountIn);
  const minOut = Math.floor(expected * 0.99);
  step("week12_swap_ok", await (await swapBuilder(underlying, amountIn, minOut)).rpc(), {
    amountIn: amountIn / ONE,
    expectedOut: expected / ONE,
    minOut: minOut / ONE,
    priceBefore: price0.price,
    priceAfter: (await poolPrice()).price,
  });

  // Отклонённый swap: минимум выше ожидаемого. skipPreflight -> транзакция попадает в сеть и падает.
  const expected2 = await quote(underlying, 100 * ONE);
  const badTx = new Transaction().add(...(await (await swapBuilder(underlying, 100 * ONE, Math.floor(expected2 * 1.05))).transaction()).instructions);
  badTx.feePayer = admin.publicKey;
  badTx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  badTx.sign(admin);
  const badSig = await connection.sendRawTransaction(badTx.serialize(), { skipPreflight: true });
  const badRes = await connection.confirmTransaction(badSig, "confirmed");
  step("week12_swap_rejected_slippage", badSig, {
    expectedOut: expected2 / ONE,
    minOut: Math.floor(expected2 * 1.05) / ONE,
    error: JSON.stringify(badRes.value.err),
  });
  }

  if (runs("position")) {
  // --- Неделя 13: позиция в CLMM ----------------------------------------------
  const { tick } = await poolPrice();
  const range = rangeAroundPrice(tick, HALF_WIDTH);
  const bal = await vaultBalances(c);
  const base0 = Math.floor(Math.min(bal.amount0, bal.amount1) * 0.9);
  const nft = await openVaultPosition(c, range.tickLower, range.tickUpper, base0, bal.amount1, true);
  const afterOpen = await vaultBalances(c);
  const rec = await program.account.vaultClmmPosition.fetch(positionRecordPda(program.programId, vault));
  step("week13_open_position", await lastSig(connection, vault), {
    nftMint: nft.toBase58(),
    tickLower: range.tickLower,
    tickUpper: range.tickUpper,
    priceLower: 1.0001 ** range.tickLower,
    priceUpper: 1.0001 ** range.tickUpper,
    deposited0: (bal.amount0 - afterOpen.amount0) / ONE,
    deposited1: (bal.amount1 - afterOpen.amount1) / ONE,
    liquidity: rec.liquidity.toString(),
  });

  const traderSigs: string[] = [];
  for (let i = 0; i < 3; i++) {
    traderSigs.push(await traderSwap(true, 5_000 * ONE));
    traderSigs.push(await traderSwap(false, 5_000 * ONE));
  }
  txs.week13_trader_swaps = traderSigs;
  save();

  const beforeFees = await vaultBalances(c);
  step("week13_collect_fees", await collectFees(c));
  const afterFees = await vaultBalances(c);
  txs.week13_collect_fees.fee0 = (afterFees.amount0 - beforeFees.amount0) / ONE;
  txs.week13_collect_fees.fee1 = (afterFees.amount1 - beforeFees.amount1) / ONE;
  save();

  step("week13_close_position", await closeVaultPosition(c, false));
  const afterClose = await vaultBalances(c);
  txs.week13_close_position.returned0 = (afterClose.amount0 - afterFees.amount0) / ONE;
  txs.week13_close_position.returned1 = (afterClose.amount1 - afterFees.amount1) / ONE;
  save();

  }

  if (runs("rebalance")) {
  // Ребаланс: позиция -> трейдер уводит цену за диапазон -> закрыть и открыть вокруг новой цены
  if (!(await connection.getAccountInfo(recordPda))) {
    const t2 = (await poolPrice()).tick;
    const r2 = rangeAroundPrice(t2, HALF_WIDTH);
    const b2 = await vaultBalances(c);
    await openVaultPosition(c, r2.tickLower, r2.tickUpper, Math.floor(Math.min(b2.amount0, b2.amount1) * 0.9), b2.amount1, true);
    step("week13_rebalance_open_old", await lastSig(connection, vault), { tickLower: r2.tickLower, tickUpper: r2.tickUpper });
  }
  const old = await program.account.vaultClmmPosition.fetch(recordPda);
  // Широкая позиция LP с кошелька: за диапазоном vault тоже должна быть ликвидность,
  // иначе цену не сдвинуть (Raydium: LiquidityInsufficient).
  const tw = alignTick((await poolPrice()).tick);
  await openWalletPosition(clmm, admin, p, tw - 3000, tw + 3060, 30_000 * ONE, 35_000 * ONE);
  let moved = (await poolPrice()).tick;
  while (moved >= old.tickLower) {
    await traderSwap(true, 3_000 * ONE);
    moved = (await poolPrice()).tick;
  }
  txs.week13_rebalance_price_moved = { tick: moved, price: (await poolPrice()).price };
  const res = await rebalanceIfOutOfRange(c, HALF_WIDTH);
  if (!res.rebalanced) throw new Error("ребаланс не произошёл");
  step("week13_rebalance_open_new", await lastSig(connection, vault), { tickLower: res.tickLower, tickUpper: res.tickUpper });

  // Финал: закрыть позицию и вернуть парный токен в underlying — пользователи снова могут выводить
  step("final_close_position", await closeVaultPosition(c, false));
  const pairLeft = (await vaultBalances(c))[p.mint0.equals(underlying) ? "amount1" : "amount0"];
  if (pairLeft > 0) {
    const q = await quote(pair, pairLeft);
    step("final_swap_back", await (await swapBuilder(pair, pairLeft, Math.floor(q * 0.99))).rpc());
  }
  }
  console.log("\nГотово. Подписи сохранены в", DEPLOYMENTS);
}

/** Последняя транзакция с участием vault (для действий, где хелпер не возвращает подпись). */
async function lastSig(connection: anchor.web3.Connection, vault: PublicKey) {
  const [s] = await connection.getSignaturesForAddress(vault, { limit: 1 }, "confirmed");
  return s.signature;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
