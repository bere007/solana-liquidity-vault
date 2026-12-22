// Raydium CLMM в браузере: PDA, цена <-> тик, remaining accounts для swap.
// Логика совпадает с client/clmm.ts и client/raydium.ts в корне проекта.
import { Buffer } from "buffer";
import { ComputeBudgetProgram, Connection, PublicKey, type AccountMeta } from "@solana/web3.js";
import raydiumIdl from "@/generated/raydium_clmm.json";

export const CLMM_PROGRAM_ID = new PublicKey(raydiumIdl.address);
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
export const TICK_SPACING = 60;
export const TICK_ARRAY_SIZE = 60;
export { raydiumIdl };

const i32be = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const pda = (seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, CLMM_PROGRAM_ID)[0];

export const tickArrayPda = (pool: PublicKey, start: number) =>
  pda([Buffer.from("tick_array"), pool.toBuffer(), i32be(start)]);
export const personalPositionPda = (nftMint: PublicKey) => pda([Buffer.from("position"), nftMint.toBuffer()]);
export const protocolPositionPda = (pool: PublicKey, lower: number, upper: number) =>
  pda([Buffer.from("position"), pool.toBuffer(), i32be(lower), i32be(upper)]);
export const metadataPda = (mint: PublicKey) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    METADATA_PROGRAM_ID
  )[0];

export const alignTick = (tick: number) => Math.floor(tick / TICK_SPACING) * TICK_SPACING;
export const tickArrayStart = (tick: number) => {
  const span = TICK_SPACING * TICK_ARRAY_SIZE;
  return Math.floor(tick / span) * span;
};

/** Цена token1 за 1 token0 (одинаковые decimals). */
export const tickToPrice = (tick: number) => 1.0001 ** tick;
export const priceToTick = (price: number) => Math.floor(Math.log(price) / Math.log(1.0001));
export const sqrtPriceX64ToPrice = (sqrtPriceX64: string) => {
  const s = Number(BigInt(sqrtPriceX64)) / 2 ** 64;
  return s * s;
};

/** Диапазон ±percent% вокруг текущего тика, границы кратны tick spacing. */
export const rangeAroundTick = (tick: number, percent: number) => {
  // половина ширины в тиках, округлённая вверх до tick spacing (диапазон не уже заданного)
  const raw = Math.log(1 + percent / 100) / Math.log(1.0001);
  const half = Math.max(TICK_SPACING, Math.ceil(raw / TICK_SPACING) * TICK_SPACING);
  const center = alignTick(tick);
  return { tickLower: center - half, tickUpper: center + half + TICK_SPACING };
};

export const computeBudget = (units = 1_000_000) => ComputeBudgetProgram.setComputeUnitLimit({ units });

export type PoolKeys = {
  pool: PublicKey;
  ammConfig: PublicKey;
  mint0: PublicKey;
  mint1: PublicKey;
  vault0: PublicKey;
  vault1: PublicKey;
  observation: PublicKey;
  bitmapExtension: PublicKey;
};

/** bitmap extension + существующие tick arrays по направлению swap (zeroForOne -> цена вниз). */
export async function swapRemainingAccounts(
  connection: Connection,
  p: PoolKeys,
  tickCurrent: number,
  zeroForOne: boolean
): Promise<AccountMeta[]> {
  const step = TICK_SPACING * TICK_ARRAY_SIZE * (zeroForOne ? -1 : 1);
  const start = tickArrayStart(tickCurrent);
  const candidates = Array.from({ length: 8 }, (_, i) => tickArrayPda(p.pool, start + i * step));
  const infos = await connection.getMultipleAccountsInfo(candidates);
  const existing = candidates.filter((_, i) => infos[i] !== null).slice(0, 3);
  return [
    { pubkey: p.bitmapExtension, isSigner: false, isWritable: false },
    ...existing.map((pubkey) => ({ pubkey, isSigner: false, isWritable: true })),
  ];
}

/**
 * Сколько token1 нужно на каждую единицу token0 для позиции [tickLower, tickUpper) при цене price
 * (формулы CLMM: L = a0 / (1/√P − 1/√Pb), a1 = L·(√P − √Pa)). 0 — цена ниже диапазона (нужен только token0),
 * Infinity — цена выше диапазона (token0 не нужен вовсе).
 */
export function token1PerToken0(price: number, tickLower: number, tickUpper: number) {
  const sp = Math.sqrt(price);
  const spa = Math.sqrt(tickToPrice(tickLower));
  const spb = Math.sqrt(tickToPrice(tickUpper));
  if (sp <= spa) return 0;
  if (sp >= spb) return Infinity;
  return (sp - spa) / (1 / sp - 1 / spb);
}
