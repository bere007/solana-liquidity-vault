# Liquidity Vault — веб-интерфейс

Next.js (App Router) + TypeScript + Tailwind, кошелёк через Solana Wallet Adapter. Работает с devnet.

Деплой: **https://liquidity-vault.vercel.app** (Vercel).

```bash
npm install
npm run sync    # IDL, типы и адреса devnet из корня проекта -> src/generated
npm run dev     # http://localhost:3000
npm run smoke -- <АДРЕС>   # проверка клиента против devnet: состояние, расчёт swap, симуляции депозита и вывода
npm run build
npx tsx scripts/sim-open.ts <АДРЕС_АДМИНА> <TKA> [±%]   # симуляция открытия позиции: хватит ли TKB
npm run dev:burner   # локально с тестовым Burner Wallet (без Phantom), порт по умолчанию 3000
```

`dev:burner` добавляет в список кошельков Burner Wallet: ключ создаётся при подключении и живёт
только во вкладке. Пополнить его тестовыми SOL и TKA — `scripts/devnet-fund.ts <адрес>` в корне
проекта (адрес показан в карточке «Мой кошелёк»). В сборке для Vercel его нет.

- `/` — пользователь: баланс, доли, депозит и вывод.
- `/admin` — администратор vault: обмен через Raydium, позиция в CLMM-пуле, сбор комиссий, ребаланс.

Переменные окружения: `NEXT_PUBLIC_RPC_URL` (свой RPC devnet), `NEXT_PUBLIC_SITE_URL` (адрес сайта для sitemap/OG).
Подробности — в README в корне репозитория.
