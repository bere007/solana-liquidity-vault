// Копирует IDL, типы программы и адреса devnet из корня проекта в web/src/generated.
// Запуск: npm run sync (после `anchor build` и devnet-скриптов).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(web, "..");
const out = join(web, "src", "generated");
mkdirSync(out, { recursive: true });

const files = [
  ["target/idl/liquidity_vault.json", "liquidity_vault.json"],
  ["target/types/liquidity_vault.ts", "liquidity_vault.ts"],
  ["client/idl/raydium_clmm.json", "raydium_clmm.json"],
  ["deployments/devnet.json", "devnet.json"],
];
for (const [from, to] of files) {
  copyFileSync(join(root, from), join(out, to));
  console.log(`${from} -> src/generated/${to}`);
}
