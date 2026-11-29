import { Buffer } from "buffer";
import { PublicKey } from "@solana/web3.js";
import deployment from "@/generated/devnet.json";
import vaultIdl from "@/generated/liquidity_vault.json";
import { CLMM_PROGRAM_ID, type PoolKeys } from "./clmm";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const CLUSTER = "devnet";
export const DECIMALS = deployment.decimals;
export const UNIT = 10 ** DECIMALS;

export const PROGRAM_ID = new PublicKey(vaultIdl.address);
export const UNDERLYING_MINT = new PublicKey(deployment.token0);
export const PAIR_MINT = new PublicKey(deployment.token1);

const vaultPda = (seed: string, ...keys: PublicKey[]) =>
  PublicKey.findProgramAddressSync([Buffer.from(seed), ...keys.map((k) => k.toBuffer())], PROGRAM_ID)[0];

export const VAULT = vaultPda("vault", UNDERLYING_MINT);
export const SHARE_MINT = vaultPda("shares", VAULT);
export const POSITION_RECORD = vaultPda("clmm_position", VAULT);
export const POSITION_AUTHORITY = vaultPda("position_authority", VAULT);
export const userCardPda = (owner: PublicKey) => vaultPda("position", VAULT, owner);

const pool = new PublicKey(deployment.pool);
export const POOL: PoolKeys = {
  pool,
  ammConfig: new PublicKey(deployment.ammConfig),
  mint0: new PublicKey(deployment.token0),
  mint1: new PublicKey(deployment.token1),
  vault0: new PublicKey(deployment.vault0),
  vault1: new PublicKey(deployment.vault1),
  observation: new PublicKey(deployment.observation),
  bitmapExtension: PublicKey.findProgramAddressSync(
    [Buffer.from("pool_tick_array_bitmap_extension"), pool.toBuffer()],
    CLMM_PROGRAM_ID
  )[0],
};

export const TOKEN_LABEL: Record<string, string> = {
  [UNDERLYING_MINT.toBase58()]: "TKA",
  [PAIR_MINT.toBase58()]: "TKB",
};

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${CLUSTER}`;
export const explorerAddress = (a: string) => `https://explorer.solana.com/address/${a}?cluster=${CLUSTER}`;
