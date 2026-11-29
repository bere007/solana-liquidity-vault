// Передаёт права администратора vault другому кошельку (например, Phantom для страницы /admin).
// Подписывает текущий администратор — ключ из ANCHOR_WALLET.
//
//   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/devnet.json \
//   yarn ts-node --transpile-only scripts/devnet-set-authority.ts <НОВЫЙ_АДМИН>
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import { LiquidityVault } from "../target/types/liquidity_vault";
import idl from "../target/idl/liquidity_vault.json";

async function main() {
  const [address] = process.argv.slice(2);
  if (!address) throw new Error("Укажите адрес нового администратора");
  const provider = anchor.AnchorProvider.env();
  const program = new Program<LiquidityVault>(idl as LiquidityVault, provider);
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", "devnet.json"), "utf8"));
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), new PublicKey(dep.token0).toBuffer()], program.programId);

  const sig = await program.methods
    .updateConfig({ newAuthority: new PublicKey(address), liquidityPool: null, depositCap: null, feeBps: null, paused: null })
    .accountsPartial({ authority: provider.wallet.publicKey, vault })
    .rpc();
  console.log(`Администратор vault -> ${address}\nhttps://explorer.solana.com/tx/${sig}?cluster=devnet`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
