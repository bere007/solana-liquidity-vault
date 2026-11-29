// Клиент программы Liquidity Vault для браузера: чтение состояния и транзакции.
import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import {
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import type { LiquidityVault } from "@/generated/liquidity_vault";
import vaultIdl from "@/generated/liquidity_vault.json";
import {
  CLMM_PROGRAM_ID,
  computeBudget,
  MEMO_PROGRAM_ID,
  metadataPda,
  METADATA_PROGRAM_ID,
  personalPositionPda,
  protocolPositionPda,
  raydiumIdl,
  sqrtPriceX64ToPrice,
  swapRemainingAccounts,
  tickArrayPda,
  tickArrayStart,
} from "./clmm";
import {
  PAIR_MINT,
  POOL,
  POSITION_AUTHORITY,
  POSITION_RECORD,
  SHARE_MINT,
  UNDERLYING_MINT,
  userCardPda,
  VAULT,
} from "./config";

/** Кошелёк только для чтения — когда пользователь ещё не подключился. */
const readOnlyWallet = {
  publicKey: PublicKey.default,
  signTransaction: async <T extends Transaction | VersionedTransaction>(): Promise<T> => {
    throw new Error("Кошелёк не подключён");
  },
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(): Promise<T[]> => {
    throw new Error("Кошелёк не подключён");
  },
} as unknown as AnchorWallet;

export function makePrograms(connection: Connection, wallet?: AnchorWallet | null) {
  const provider = new AnchorProvider(connection, wallet ?? readOnlyWallet, { commitment: "confirmed" });
  return {
    provider,
    vault: new Program<LiquidityVault>(vaultIdl as LiquidityVault, provider),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    clmm: new Program(raydiumIdl as any, provider) as Program<any>,
  };
}
export type Programs = ReturnType<typeof makePrograms>;

const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);

type VaultConfigData = Awaited<ReturnType<Programs["vault"]["account"]["vaultConfig"]["fetch"]>>;
type PositionData = Awaited<ReturnType<Programs["vault"]["account"]["vaultClmmPosition"]["fetch"]>>;
type UserCardData = Awaited<ReturnType<Programs["vault"]["account"]["userPosition"]["fetch"]>>;

// SPL Token account: amount — u64 по смещению 64; SPL Mint: supply — u64 по смещению 36
const tokenAmount = (data?: Buffer) => (data ? Number(data.readBigUInt64LE(64)) : 0);
const mintSupply = (data?: Buffer) => (data ? Number(data.readBigUInt64LE(36)) : 0);

export type VaultState = Awaited<ReturnType<typeof loadState>>;

/**
 * Всё состояние за два запроса к RPC (getMultipleAccountsInfo + getBalance):
 * публичный RPC devnet ограничивает частоту запросов.
 */
export async function loadState(p: Programs, owner?: PublicKey | null) {
  const { connection } = p.provider;
  const keys = [
    VAULT,
    POSITION_RECORD,
    POOL.pool,
    SHARE_MINT,
    ata(UNDERLYING_MINT, VAULT),
    ata(PAIR_MINT, VAULT),
    ...(owner ? [userCardPda(owner), ata(UNDERLYING_MINT, owner), ata(SHARE_MINT, owner), ata(PAIR_MINT, owner)] : []),
  ];
  const [infos, sol] = await Promise.all([
    connection.getMultipleAccountsInfo(keys),
    owner ? connection.getBalance(owner) : Promise.resolve(0),
  ]);
  const data = infos.map((i) => i?.data);
  const vc = p.vault.coder.accounts;

  const config = data[0] ? (vc.decode("vaultConfig", data[0]) as VaultConfigData) : null;
  const position = data[1] ? (vc.decode("vaultClmmPosition", data[1]) as PositionData) : null;
  if (!data[2]) throw new Error("Пул Raydium не найден");
  const pool = p.clmm.coder.accounts.decode("poolState", data[2]) as PoolStateData;
  const shareSupply = mintSupply(data[3]);
  const vaultUnderlying = tokenAmount(data[4]);
  const vaultPair = tokenAmount(data[5]);

  const user = owner
    ? {
        sol,
        card: data[6] ? (vc.decode("userPosition", data[6]) as UserCardData) : null,
        underlying: tokenAmount(data[7]),
        shares: tokenAmount(data[8]),
        pair: tokenAmount(data[9]),
      }
    : null;

  const tickCurrent: number = pool.tickCurrent;
  return {
    config,
    isAuthority: !!(owner && config && config.authority.equals(owner)),
    vaultUnderlying,
    vaultPair,
    shareSupply,
    /** Цена одной доли в underlying (с тем же сдвигом +1, что и в программе). */
    sharePrice: (vaultUnderlying + 1) / (shareSupply + 1),
    position,
    positionInRange: position ? tickCurrent >= position.tickLower && tickCurrent < position.tickUpper : null,
    pool: {
      tick: tickCurrent,
      price: sqrtPriceX64ToPrice(pool.sqrtPriceX64.toString()),
      liquidity: pool.liquidity.toString() as string,
    },
    user,
  };
}

/** Предпросмотр: доли за депозит и токены за вывод — та же формула, что в программе. */
export const previewShares = (amount: number, assets: number, supply: number) =>
  Math.floor((amount * (supply + 1)) / (assets + 1));
export const previewWithdraw = (shares: number, assets: number, supply: number) =>
  Math.floor((shares * (assets + 1)) / (supply + 1));

// ----------------------------------------------------------------------------
// Пользователь
// ----------------------------------------------------------------------------

const userAccounts = (owner: PublicKey) => ({
  owner,
  vault: VAULT,
  userPosition: userCardPda(owner),
  underlyingMint: UNDERLYING_MINT,
  shareMint: SHARE_MINT,
  vaultTokenAccount: ata(UNDERLYING_MINT, VAULT),
  userTokenAccount: ata(UNDERLYING_MINT, owner),
  userShareAccount: ata(SHARE_MINT, owner),
  tokenProgram: TOKEN_PROGRAM_ID,
});

export const openCard = (p: Programs, owner: PublicKey) =>
  p.vault.methods.openPosition().accountsPartial({ owner, vault: VAULT, userPosition: userCardPda(owner) }).rpc();

/** Builders: интерфейс вызывает .rpc(), smoke-тест — .simulate() (тот же код транзакции). */
export const depositBuilder = (p: Programs, owner: PublicKey, amount: number, minShares: number) =>
  p.vault.methods.deposit(new BN(amount), new BN(minShares)).accountsPartial(userAccounts(owner));
export const withdrawBuilder = (p: Programs, owner: PublicKey, shares: number, minAmount: number) =>
  p.vault.methods.withdraw(new BN(shares), new BN(minAmount)).accountsPartial(userAccounts(owner));

export const deposit = (p: Programs, owner: PublicKey, amount: number, minShares: number) =>
  depositBuilder(p, owner, amount, minShares).rpc();
export const withdraw = (p: Programs, owner: PublicKey, shares: number, minAmount: number) =>
  withdrawBuilder(p, owner, shares, minAmount).rpc();

// ----------------------------------------------------------------------------
// Администратор
// ----------------------------------------------------------------------------

async function swapBuilder(p: Programs, authority: PublicKey, inputMint: PublicKey, amountIn: number, minOut: number) {
  const zeroForOne = inputMint.equals(POOL.mint0);
  const outputMint = zeroForOne ? POOL.mint1 : POOL.mint0;
  const state = await fetchPool(p);
  return p.vault.methods
    .swapViaClmm(new BN(amountIn), new BN(minOut), new BN(0))
    .accountsPartial({
      authority,
      vault: VAULT,
      clmmProgram: CLMM_PROGRAM_ID,
      ammConfig: POOL.ammConfig,
      poolState: POOL.pool,
      inputTokenAccount: ata(inputMint, VAULT),
      outputTokenAccount: ata(outputMint, VAULT),
      inputVault: zeroForOne ? POOL.vault0 : POOL.vault1,
      outputVault: zeroForOne ? POOL.vault1 : POOL.vault0,
      observationState: POOL.observation,
      inputVaultMint: inputMint,
      outputVaultMint: outputMint,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: MEMO_PROGRAM_ID,
    })
    .remainingAccounts(await swapRemainingAccounts(p.provider.connection, POOL, state.tickCurrent, zeroForOne))
    .preInstructions([computeBudget()]);
}

/** Ожидаемый результат swap: симуляция транзакции (без подписи) и событие Swapped. */
export async function quoteSwap(p: Programs, authority: PublicKey, inputMint: PublicKey, amountIn: number) {
  const sim = await (await swapBuilder(p, authority, inputMint, amountIn, 1)).simulate();
  const ev = sim.events.find((e) => e.name === "swapped");
  if (!ev) throw new Error("Симуляция не вернула событие Swapped");
  return Number((ev.data as { amountOut: BN }).amountOut.toString());
}

export const swap = async (p: Programs, authority: PublicKey, inputMint: PublicKey, amountIn: number, minOut: number) =>
  (await swapBuilder(p, authority, inputMint, amountIn, minOut)).rpc();

export async function openClmmPosition(
  p: Programs,
  authority: PublicKey,
  tickLower: number,
  tickUpper: number,
  amount0Max: number,
  amount1Max: number
) {
  const nftMint = Keypair.generate();
  const lowerStart = tickArrayStart(tickLower);
  const upperStart = tickArrayStart(tickUpper);
  return p.vault.methods
    .openClmmPosition(tickLower, tickUpper, lowerStart, upperStart, new BN(amount0Max), new BN(amount1Max), true)
    .accountsPartial({
      authority,
      vault: VAULT,
      positionRecord: POSITION_RECORD,
      positionAuthority: POSITION_AUTHORITY,
      clmmProgram: CLMM_PROGRAM_ID,
      poolState: POOL.pool,
      tokenMint0: POOL.mint0,
      tokenMint1: POOL.mint1,
      vaultToken0: ata(POOL.mint0, VAULT),
      vaultToken1: ata(POOL.mint1, VAULT),
      authorityToken0: ata(POOL.mint0, POSITION_AUTHORITY),
      authorityToken1: ata(POOL.mint1, POSITION_AUTHORITY),
      positionNftMint: nftMint.publicKey,
      positionNftAccount: ata(nftMint.publicKey, POSITION_AUTHORITY),
      metadataAccount: metadataPda(nftMint.publicKey),
      protocolPosition: protocolPositionPda(POOL.pool, tickLower, tickUpper),
      tickArrayLower: tickArrayPda(POOL.pool, lowerStart),
      tickArrayUpper: tickArrayPda(POOL.pool, upperStart),
      personalPosition: personalPositionPda(nftMint.publicKey),
      tokenVault0: POOL.vault0,
      tokenVault1: POOL.vault1,
      metadataProgram: METADATA_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    })
    .preInstructions([computeBudget()])
    .signers([nftMint])
    .rpc();
}

async function manageAccounts(p: Programs, authority: PublicKey) {
  const r = await p.vault.account.vaultClmmPosition.fetch(POSITION_RECORD);
  return {
    authority,
    vault: VAULT,
    positionRecord: POSITION_RECORD,
    positionAuthority: POSITION_AUTHORITY,
    clmmProgram: CLMM_PROGRAM_ID,
    poolState: r.pool,
    positionNftMint: r.nftMint,
    positionNftAccount: ata(r.nftMint, POSITION_AUTHORITY),
    personalPosition: personalPositionPda(r.nftMint),
    protocolPosition: protocolPositionPda(POOL.pool, r.tickLower, r.tickUpper),
    tokenVault0: POOL.vault0,
    tokenVault1: POOL.vault1,
    tickArrayLower: tickArrayPda(POOL.pool, tickArrayStart(r.tickLower)),
    tickArrayUpper: tickArrayPda(POOL.pool, tickArrayStart(r.tickUpper)),
    tokenMint0: POOL.mint0,
    tokenMint1: POOL.mint1,
    vaultToken0: ata(POOL.mint0, VAULT),
    vaultToken1: ata(POOL.mint1, VAULT),
    tokenProgram: TOKEN_PROGRAM_ID,
    tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    memoProgram: MEMO_PROGRAM_ID,
  };
}

export const collectFees = async (p: Programs, authority: PublicKey) =>
  p.vault.methods
    .collectFees()
    .accountsPartial(await manageAccounts(p, authority))
    .preInstructions([computeBudget()])
    .rpc();

export const closeClmmPosition = async (p: Programs, authority: PublicKey, onlyIfOutOfRange: boolean) =>
  p.vault.methods
    .closeClmmPosition(new BN(0), new BN(0), onlyIfOutOfRange)
    .accountsPartial(await manageAccounts(p, authority))
    .preInstructions([computeBudget()])
    .rpc();

// IDL Raydium типизирован как any — явный тип для нужных полей PoolState
type PoolStateData = { tickCurrent: number; sqrtPriceX64: BN; liquidity: BN };
function fetchPool(p: Programs): Promise<PoolStateData> {
  return (p.clmm.account as unknown as Record<string, { fetch: (a: PublicKey) => Promise<PoolStateData> }>).poolState.fetch(POOL.pool);
}
