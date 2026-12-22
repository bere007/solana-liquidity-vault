// Локальный запуск с тестовым кошельком-«пустышкой» (Burner Wallet) — для проверки без Phantom.
// Ключ живёт только в памяти вкладки; пополнить его можно scripts/devnet-fund.ts в корне проекта.
import { spawn } from "node:child_process";

const child = spawn("npx", ["next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, NEXT_PUBLIC_ENABLE_BURNER: "1" },
});
child.on("exit", (code) => process.exit(code ?? 0));
