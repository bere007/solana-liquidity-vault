# Liquidity Vault

[![CI](https://github.com/bere007/solana-liquidity-vault/actions/workflows/ci.yml/badge.svg)](https://github.com/bere007/solana-liquidity-vault/actions/workflows/ci.yml)

DeFi-хранилище на Solana (Anchor) — учебная версия механики Kamino / Meteora / Yearn.

**Что делает продукт.** Пользователь вносит токены в общий «котёл» и получает share-токены —
квитанцию о своей доле. Собранными средствами управляет администратор: обменивает токены через
биржу Raydium и размещает их в CLMM-пуле с концентрированной ликвидностью, где они зарабатывают
комиссии. Комиссии увеличивают котёл, и каждая доля дорожает. Чтобы выйти, пользователь возвращает
share-токены и забирает свою долю. Деньгами распоряжается программа через PDA — ни администратор,
ни кто-либо ещё не может забрать токены из vault в обход правил.

Работает только в **devnet** (и localnet для тестов), без реальных денег.

- **Веб-интерфейс: https://liquidity-vault.vercel.app** (код в [`web/`](web/)) — подключение Phantom/Solflare, депозит и вывод, страница администратора `/admin`.
- Адреса и транзакции в devnet — раздел [Devnet](#devnet).
- Демо и защита: [docs/demo-day.md](docs/demo-day.md), [docs/defense.md](docs/defense.md), шпаргалка к экзамену — [docs/exam-prep.md](docs/exam-prep.md).

## Прогресс по неделям

| Неделя | Тема | Статус |
|---|---|---|
| 8 | Каркас: аккаунт настроек, PDA пользователя, share-токен | ✅ |
| 9 | Депозит: пользователь вносит токены и получает share-токены | ✅ |
| 10 | CPI и вывод: сжигание долей, возврат токенов с подписью PDA | ✅ |
| 11 | AMM и концентрированная ликвидность: свои токены и CLMM-пул Raydium | ✅ |
| 12 | Swap токенов vault через CLMM-пул Raydium с min_amount_out | ✅ |
| 13 | Позиция vault в CLMM: открыть в диапазоне, собрать комиссии, закрыть, переставить | ✅ |
| 14 | Capstone: веб-интерфейс, страница администратора, программа и сценарий в devnet | ✅ |
| 15 | Demo Day: сценарий выступления, подготовка демо, ответы на вопросы | ✅ |

## Схема аккаунтов

```mermaid
flowchart LR
    P["Программа Liquidity Vault"]
    V["VaultConfig — PDA<br/>['vault', underlying_mint]<br/>админ, токены, пул, настройки"]
    S["Share-mint — PDA<br/>['shares', vault]<br/>mint authority = vault"]
    T["Хранилище TKA<br/>ATA(TKA, vault)"]
    T2["Хранилище TKB<br/>ATA(TKB, vault)"]
    U["UserPosition — PDA<br/>['position', vault, user]<br/>карточка пользователя"]
    C["VaultClmmPosition — PDA<br/>['clmm_position', vault]<br/>диапазон, L, комиссии"]
    A["position_authority — PDA<br/>['position_authority', vault]<br/>владелец NFT позиции"]
    R["Raydium CLMM<br/>пул, NFT позиции"]
    P -- владеет --> V & U & C
    V -- "подписывает mint_to" --> S
    V -- владелец --> T & T2
    A -- "владеет NFT, подписывает CPI" --> R
    T & T2 -- "swap / ликвидность (CPI)" --> R
```

## Devnet

Программа задеплоена в devnet, весь сценарий недель 8–13 выполнен реальными транзакциями
(`scripts/devnet-scenario.ts`; история собрана из сети скриптом `scripts/devnet-report.ts`
в `deployments/devnet.json`).

### Адреса

| Что | Адрес |
|---|---|
| Программа Liquidity Vault | [`9a94zBboh2ukX4SF7NkzFwCwQnFSVsiPK75n4396G48u`](https://explorer.solana.com/address/9a94zBboh2ukX4SF7NkzFwCwQnFSVsiPK75n4396G48u?cluster=devnet) |
| VaultConfig (PDA vault) | [`3RCZ5oroAvxYaELeC5uiocyjtGZXFALvKbQ8SAcEuise`](https://explorer.solana.com/address/3RCZ5oroAvxYaELeC5uiocyjtGZXFALvKbQ8SAcEuise?cluster=devnet) |
| Share-токен (PDA mint) | [`614UZnvWYtDxJfaUBtYEbyzSArtUZ4GW3ezsUMMc6B48`](https://explorer.solana.com/address/614UZnvWYtDxJfaUBtYEbyzSArtUZ4GW3ezsUMMc6B48?cluster=devnet) |
| Токен TKA (underlying vault) | [`JqGwtL9adY1V53TEBM2rXd1PPSDhkZoxk6QtLNPqq9Q`](https://explorer.solana.com/address/JqGwtL9adY1V53TEBM2rXd1PPSDhkZoxk6QtLNPqq9Q?cluster=devnet) |
| Токен TKB (второй токен пула) | [`3sxvCJn32WoFBHycb8m9rhsi46UMe7KRB9qWAHBYfjyj`](https://explorer.solana.com/address/3sxvCJn32WoFBHycb8m9rhsi46UMe7KRB9qWAHBYfjyj?cluster=devnet) |
| CLMM-пул Raydium TKA/TKB | [`4JNiGaJ48DVKJV7Qd9FvKUXXcWSrLW3UfhJKFnarUJ2y`](https://explorer.solana.com/address/4JNiGaJ48DVKJV7Qd9FvKUXXcWSrLW3UfhJKFnarUJ2y?cluster=devnet) (комиссия 0,25%, tick spacing 60) |
| Позиция LP недели 11 (NFT) | [`J8JPiBzKUKVbLitVQQKf6xHkrsnoUdRrDDh5fRwCbvgY`](https://explorer.solana.com/address/J8JPiBzKUKVbLitVQQKf6xHkrsnoUdRrDDh5fRwCbvgY?cluster=devnet) — тики −600…600 |
| Администратор vault (Phantom) | [`5s9dN3kLyokPD1rHfRzw3K8t2fHBsQorEYULyWUg9ZRD`](https://explorer.solana.com/address/5s9dN3kLyokPD1rHfRzw3K8t2fHBsQorEYULyWUg9ZRD?cluster=devnet) — права переданы скриптом `devnet-set-authority.ts` |

### Транзакции по неделям

| Неделя | Действие | Результат | Транзакция |
|---|---|---|---|
| 8 | `initialize_vault` | создан конфиг, share-mint и хранилище | [5U16Cx…](https://explorer.solana.com/tx/5U16CxhnFyNCQs49BvgqyGjBCXkQZTUiDVhiCYahAgqekmQYi4oZqi7UVnRZSGu4EE6Acta14LNJPTV4KJUaacSK?cluster=devnet) |
| 8 | `update_config` | vault привязан к пулу Raydium | [pgZMZf…](https://explorer.solana.com/tx/pgZMZfv5Y6PkpxgPa9KL3rfY141sRX5w9f59kGc9ToiNTb5rDcitGgcabL6mrLYD1hesYBUc8weU42FpT65xr6F?cluster=devnet) |
| 8 | `open_position` | карточка пользователя (PDA) | [2nQ3AF…](https://explorer.solana.com/tx/2nQ3AFTrwPgqP3CjAih2LopnQBKXdNxiaFDAihXkAmjaBh52VbHFjybz8UbiZGPH8peHevpuy27DGyBrk8Hf6HZV?cluster=devnet) |
| 9 | `deposit` 1000 TKA | первый депозит → 1000 долей (1:1) | [4Jt1pe…](https://explorer.solana.com/tx/4Jt1peTeCwVPcFwh84n74jVPMUeazzMPGLf7wikBYRvRK4HhVMZBzx1JTQ8oYVc3knCPFVSnbYLAdxAmKdFuHfdG?cluster=devnet) |
| 10 | `withdraw` 100 долей | сожжено 100 долей, получено 100 TKA | [5cxtJn…](https://explorer.solana.com/tx/5cxtJnVf8w8AGVm2MvepgiFAcH1vWsaCCeR9uZwaHbYFvpwpcxZ4fRdC4WkKYpm75kC6tPSBHKqezVKnjQnohUn3?cluster=devnet) |
| 12 | `swap_via_clmm` 300 TKA → TKB | получено 298,985584 TKB; цена 1,000000 → 0,998234 (тик 0 → −18) | [3cA8nW…](https://explorer.solana.com/tx/3cA8nW2SKxs9othGYqMcNoqk4DFtTwD2PcpUsS9esDRK7N8WGQXJHZmSkRb5cod4X4QAiWXsiMVyVNvdhHKg3psX?cluster=devnet) |
| 12 | `swap_via_clmm` с завышенным минимумом | **отклонён**: ожидалось 99,54 TKB, минимум 104,52 → `TooLittleOutputReceived` | [5ZBw22…](https://explorer.solana.com/tx/5ZBw22Sjc1U2tQdUX6SqYAe3BqcfUpFGn4idW3G5eRa6Y2JH4L8WvYvJnhBVW1KZCh2KusgyPCFBvjx6j3dbpoJy?cluster=devnet) |
| 13 | `open_clmm_position` ±6% | тики −660…600 (цена 0,9361–1,0618), внесено 269,09 TKA + 279,16 TKB | [Xzyf…](https://explorer.solana.com/tx/XzyfFCyZ9afLvcpBsMWeN15PBGhMND4ccKvGaUApcZWEtzxyDSURQyMDXpXQrGroPAXLMzBB2sQ9rnk2uosW5ei?cluster=devnet) |
| 13 | `collect_fees` | после 6 обменов по 5000 с другого кошелька: **0,802041 TKA + 0,802041 TKB** комиссий | [4P3wvc…](https://explorer.solana.com/tx/4P3wvcBz7a9Gx3RJTtx6panNxyxZaYw3CcK6D3JtvbsyfqukFTWPb8vYaJEW6arSWo1sZWChKB8FbaVH7FZMMweu?cluster=devnet) |
| 13 | `close_clmm_position` | вернулось 263,20 TKA + 285,04 TKB | [3oeE9F…](https://explorer.solana.com/tx/3oeE9FEYjn97DSwUER2G91vuuNUfztipKovQkX5fXzB9uotMzuNVE9q9qPA9GT7JGqEGJyhLFUK5Uu6TDfn5gKsp?cluster=devnet) |
| 13 | ребаланс: позиция | тики −660…600, внесено 275,11 TKA + 297,94 TKB | [34vdwJ…](https://explorer.solana.com/tx/34vdwJc4NLufKnR4pyYV1NvJJLFB3GyarUsPQRkyXVXMmr4RhNCrJci7NvPz7xhqrKJSV6hkkmGj6N8vckq9rh9m?cluster=devnet) |
| 13 | ребаланс 1/3: `close_clmm_position(only_if_out_of_range)` | цена ушла на тик −926 (0,9116) — ниже диапазона; позиция целиком в TKA: 583,76 TKA + 0 TKB | [66eHCU…](https://explorer.solana.com/tx/66eHCUoFvEGrJdwcKwyhkxAdH6R6PHCSk1wsvkmEAwB5Uz3799GYjKCdJErAw7cAJhcpUkrCC8NZt9FPaDnvJzeJ?cluster=devnet) |
| 13 | ребаланс 2/3: `swap_via_clmm` | выравнивание 50/50: 447,54 TKA → 406,14 TKB | [8c3u9p…](https://explorer.solana.com/tx/8c3u9pAsywFf71PGMBDE9wfgphawgV6nWQFmVrzA9LvQseq6CwYiDaHS3h7fmPibGst6AtpK2dbJmKcQiE8QVrM?cluster=devnet) |
| 13 | ребаланс 3/3: `open_clmm_position` | новый диапазон вокруг новой цены: тики −1620…−360 (0,8504–0,9646), 410,42 TKA + 401,51 TKB | [4ePW7h…](https://explorer.solana.com/tx/4ePW7hbSwdAWWhubMEbgfzZgJAotEf5jKiExnMGpHWWgDHLdtd91hXh7bKEA5kPpWJBeNNRwUKyj4NGigoYNx65g?cluster=devnet) |
| 13 | `close_clmm_position` | всё вернулось на vault: 410,42 TKA + 401,51 TKB | [2jqg6v…](https://explorer.solana.com/tx/2jqg6vtMxgwHhHX7rWNJ6bMnD3babmCddNfzxzeCbHurjwGMfFmUB4FcAHhZ4QaFSyA9s62vNn9joVzTJxPhEmwT?cluster=devnet) |
| 13 | `swap_via_clmm` TKB → TKA | второй токен обменян обратно, пользователи снова могут выводить | [38Jpcj…](https://explorer.solana.com/tx/38Jpcjra4FkxJnhYM9wPcEZgtJi2KkaUvUNXyYmtyZReSxx94omUw2MXJyMubiQYE7BEbpjf4w6Jz1HPwsLKyDA8?cluster=devnet) |

**CPI в транзакции вывода (неделя 10).** В Explorer у транзакции `withdraw` в разделе
*Inner Instructions* видны два вызова Token Program из нашей программы:
1. `burn` — 100 share-токенов сжигаются со счёта пользователя (подписант — пользователь, его подпись передаётся в CPI);
2. `transferChecked` — 100 TKA из хранилища vault пользователю. Подписант — PDA vault: у него нет ключа,
   программа подписывает через `invoke_signed` с seeds `["vault", underlying_mint, bump]`.

**Цена пула после обмена (неделя 12).** Обмен 300 TKA при ликвидности позиции LP ±6% сдвинул цену
на 18 тиков (≈0,18%): с 1,000000 до 0,998234 TKB за TKA. Получено 298,99 TKB вместо 300 —
0,75 TKB комиссия пула (0,25%) и 0,26 TKB сдвиг цены. Минимум задавался как расчёт симуляцией −1%.

**Диапазон позиции (недели 11, 13).** ±6% вокруг текущей цены: для пары тестовых токенов это обычный размах
колебаний — достаточно узко, чтобы зарабатывать комиссии, и достаточно широко, чтобы не переставлять позицию
после каждой сделки. Когда цена всё же вышла за −6%, позиция целиком перешла в TKA и перестала зарабатывать —
это показано ребалансом выше. В учебном сценарии цену двигали намеренно крупными продажами,
поэтому после ребаланса заметен impermanent loss — плата за концентрированную ликвидность.

## Аккаунты

| Компонент | Тип | Seeds |
|---|---|---|
| `VaultConfig` — аккаунт настроек | PDA | `["vault", underlying_mint]` |
| Share-токен vault | Mint-PDA, mint authority = vault | `["shares", vault]` |
| Хранилище underlying | ATA vault | ATA(`underlying_mint`, `vault`) |
| `UserPosition` — PDA пользователя | PDA | `["position", vault, owner]` |
| `VaultClmmPosition` — активная позиция vault в пуле Raydium | PDA | `["clmm_position", vault]` |
| Position authority — владелец NFT позиции (без данных) | PDA | `["position_authority", vault]` |

## Инструкции

| Инструкция | Что делает |
|---|---|
| `initialize_vault(deposit_cap, fee_bps)` | Создаёт конфиг, share-mint (decimals = как у underlying) и хранилище |
| `update_config(params)` | Только `authority`: лимит, комиссия (≤ 20%), пауза, адрес пула, смена админа |
| `open_position()` | Создаёт PDA-позицию пользователя |
| `deposit(amount, min_shares_out)` | Переводит underlying в хранилище vault и минтит пользователю share-токены |
| `withdraw(shares, min_amount_out)` | Сжигает share-токены и возвращает пользователю его долю underlying |
| `swap_via_clmm(amount_in, min_amount_out, sqrt_price_limit_x64)` | Только `authority`: обмен токенов vault через CLMM-пул Raydium |
| `open_clmm_position(tick_lower, tick_upper, ..., amount0_max, amount1_max, base_flag)` | Только `authority`: позиция vault в CLMM-пуле в заданном диапазоне |
| `collect_fees()` | Только `authority`: забрать накопленные комиссии позиции на vault |
| `close_clmm_position(amount0_min, amount1_min, only_if_out_of_range)` | Только `authority`: закрыть позицию, вернуть ликвидность на vault |

Share-mint создаётся как PDA, и его mint authority — тоже PDA vault, поэтому выпускать
доли может только сама программа. Адрес пула ликвидности (`liquidity_pool`) пока пустой —
он задаётся через `update_config`, когда появится интеграция с пулом.

## Депозит

1. Проверки: vault не на паузе, `amount > 0`, после депозита не превышен `deposit_cap`.
2. Считается количество долей (см. формулу ниже); 0 долей → `AmountTooSmall`,
   меньше `min_shares_out` → `SlippageExceeded`.
3. `transfer_checked`: underlying со счёта пользователя в хранилище vault (подписывает пользователь).
4. `mint_to`: share-токены пользователю (подписывает PDA vault через seeds).
   Share-аккаунт пользователя (ATA) создаётся автоматически, если его ещё нет.
5. В `UserPosition` обновляются `total_deposited` и `last_action_ts`, эмитится событие `Deposited`.

### Расчёт долей

```
shares = amount * (total_shares + 1) / (total_assets + 1)
```

- `total_assets` — баланс хранилища vault, `total_shares` — supply share-токена.
- Первый депозит идёт 1:1. Если активы vault выросли (доход пула), доля дорожает
  и за ту же сумму выдаётся меньше долей — так доход достаётся тем, кто был в vault раньше.
- Виртуальный сдвиг `+1` (как в ERC-4626 OpenZeppelin) защищает от атаки инфляцией цены доли:
  донат в пустой vault больше не позволяет «обнулить» депозит следующего пользователя.
- Округление вниз — в пользу vault. Вычисления в `u128`, переполнение → `MathOverflow`.

## Вывод (CPI с подписью PDA)

```
amount = shares * (total_assets + 1) / (total_shares + 1)
```

1. Проверки: `shares > 0`, `amount > 0`, `amount >= min_amount_out` (slippage).
2. **CPI `burn`** в Token program: доли сжигаются со счёта пользователя, подписывает сам пользователь.
3. **CPI `transfer_checked`** в Token program: underlying из хранилища vault пользователю.
   Владелец хранилища — PDA vault, у которого нет приватного ключа, поэтому программа
   подписывает вызов через `CpiContext::new_with_signer` с seeds `["vault", underlying_mint, bump]`.
   Runtime проверяет, что эти seeds с `program_id` дают адрес vault, — так забрать токены
   из хранилища может только наша программа и только по её правилам.
4. В `UserPosition` обновляются `total_withdrawn` и `last_action_ts`, эмитится событие `Withdrawn`.

Сначала сжигаем, потом переводим: если burn не прошёл (долей не хватает), транзакция
откатывается целиком. Пауза вывод **не** блокирует — пользователь всегда может забрать свои средства.
Цикл deposit → withdraw никогда не даёт прибыли из-за округления вниз (проверено unit-тестом).

## Структура

```
programs/liquidity-vault/src/
├── lib.rs              # точки входа
├── state.rs            # VaultConfig, UserPosition
├── math.rs             # конвертация underlying <-> shares (+ unit-тесты)
├── constants.rs, errors.rs, events.rs
└── instructions/       # initialize_vault, update_config, open_position, deposit, withdraw, swap, clmm_position
client/clmm.ts            # хелперы Raydium CLMM: PDA, цена <-> sqrtPriceX64 <-> тик
client/raydium.ts         # действия с пулом: create_pool, позиция LP, remaining accounts для swap
client/vault.ts           # позиция vault: open / collect / close / rebalance
client/idl/raydium_clmm.json  # полный IDL Raydium CLMM для TS-клиента
idls/raydium_clmm.json    # IDL Raydium для declare_program! (только нужные аккаунты)
scripts/
├── devnet-create-pool.ts   # тестовые токены + CLMM-пул Raydium (неделя 11)
├── devnet-scenario.ts      # весь сценарий недель 8–13 в devnet (--from для продолжения)
├── devnet-report.ts        # история vault из сети -> deployments/devnet.json
├── devnet-fund.ts          # выдать кошельку тестовые SOL и TKA/TKB
├── devnet-set-authority.ts # передать права администратора vault (например, Phantom)
└── devnet-trade.ts         # обмены в пуле, чтобы позиция заработала комиссии
deployments/devnet.json   # адреса и подписи транзакций в devnet
web/                      # веб-интерфейс (Next.js + Wallet Adapter)
docs/amm-clmm.md          # конспект: AMM, концентрированная ликвидность, устройство Raydium CLMM
docs/demo-day.md          # сценарий выступления на Demo Day
docs/defense.md           # ответы на «Проверьте себя» к защите
docs/exam-prep.md         # шпаргалка к экзамену: теория Solana + карта кода
.github/workflows/ci.yml  # CI: тесты программы (Docker, Anchor 0.31.1) и сборка интерфейса
tests/
├── liquidity-vault.ts    # тесты vault
├── raydium-clmm.ts       # тесты пула Raydium CLMM на localnet
├── vault-clmm.ts         # vault + Raydium: swap и позиции
└── fixtures/             # программа Raydium CLMM, Metaplex и AmmConfig, выгруженные из devnet
```

## Raydium CLMM

Разбор AMM и концентрированной ликвидности — в [docs/amm-clmm.md](docs/amm-clmm.md).

**Localnet.** Программа Raydium CLMM (`devi51mZmdwUJGU9hjN27vEz64Gps7uUefqxg27EAtH`),
программа Metaplex Token Metadata и `AmmConfig` (index 1: комиссия 0.25%, tick spacing 60)
выгружены из devnet в `tests/fixtures/` и подключены в `Anchor.toml`, поэтому `anchor test`
работает с настоящим кодом Raydium без выхода в сеть:

```bash
solana program dump -u devnet devi51mZmdwUJGU9hjN27vEz64Gps7uUefqxg27EAtH tests/fixtures/raydium_clmm.so
solana program dump -u devnet metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s tests/fixtures/mpl_token_metadata.so
solana account -u devnet B9H7TR8PSjJT7nuW2tuPkFC63z7drtMZ4LoCtD7PrCN1 --output json -o tests/fixtures/amm_config.json
anchor idl fetch devi51mZmdwUJGU9hjN27vEz64Gps7uUefqxg27EAtH --provider.cluster devnet > raw.json
anchor idl convert raw.json --program-id devi51mZmdwUJGU9hjN27vEz64Gps7uUefqxg27EAtH -o client/idl/raydium_clmm.json
```

**Devnet.** Скрипт создаёт два тестовых токена, CLMM-пул с ценой 1:1 и стартовую позицию
LP в диапазоне ±6%; адреса сохраняются в `deployments/devnet.json`:

```bash
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
ANCHOR_WALLET=~/.config/solana/devnet.json \
yarn ts-node scripts/devnet-create-pool.ts
```

Кошелёк devnet хранится только локально и в репозиторий не попадает.

## Swap через Raydium

`swap_via_clmm` меняет токены, лежащие на vault, через CLMM-пул Raydium (CPI в `swap_v2`):

- CPI-клиент Raydium генерируется макросом `declare_program!(raydium_clmm)` из
  `idls/raydium_clmm.json` — без зависимости от крейта Raydium и конфликтов версий.
- Направление задаётся парой `input_*` / `output_*`: underlying → парный токен и обратно.
  Оба токен-аккаунта принадлежат PDA vault (выходной ATA создаётся при первом swap),
  поэтому `payer` в CPI — сам vault, подпись через seeds `["vault", underlying_mint, bump]`.
- **Slippage.** `min_amount_out` передаётся в Raydium как `other_amount_threshold`
  (при `is_base_input = true` это минимум на выходе — иначе `TooLittleOutputReceived`).
  После CPI vault перечитывает свои балансы и ещё раз проверяет, что получено
  не меньше `min_amount_out`. `min_amount_out = 0` запрещён. Дополнительно можно
  ограничить цену через `sqrt_price_limit_x64` (0 — без ограничения).
- Вызывать может только `authority`, и только через пул, заданный в `VaultConfig::liquidity_pool`
  (`update_config`); пул также проверяется на владельца — программу Raydium.
- В `remaining_accounts` передаются bitmap extension пула и tick arrays по направлению
  движения цены — хелпер `swapRemainingAccounts` в [`client/raydium.ts`](client/raydium.ts).
- Событие `Swapped` фиксирует фактически списанную и полученную сумму.

> Упрощение учебной версии: стоимость vault (`total_assets`) — это underlying на балансе vault.
> Поэтому, пока средства в позиции CLMM, депозит и вывод запрещены (`PositionActive`),
> а перед выводами администратор закрывает позицию и меняет второй токен обратно в underlying.

## Позиция vault в CLMM-пуле

Vault размещает свои токены в CLMM-пуле Raydium в выбранном ценовом диапазоне
(одна активная позиция на vault, запись `VaultClmmPosition`).

**Кто владеет позицией.** Позиция Raydium — это NFT. В `open_position_v2` Raydium использует
`payer` и для оплаты ренты новых аккаунтов (через System program), и как владельца
вносимых токенов. PDA vault — аккаунт программы с данными, System program не может списывать
с него SOL. Поэтому позицией управляет отдельный PDA без данных
`["position_authority", vault]`: он владеет NFT и подписывает все CPI в Raydium.

**open_clmm_position**
1. `position_authority` пополняется SOL от authority (до 0.2 SOL) на ренту NFT, позиции и tick arrays.
2. Vault переводит `amount0_max` / `amount1_max` на токен-аккаунты `position_authority`.
3. CPI `open_position_v2` с `liquidity = 0` и `base_flag`: Raydium сам считает ликвидность `L`
   из base-токена и берёт второй токен по текущей цене (не больше `amount*_max`).
4. Неиспользованный остаток сразу возвращается на vault; `L` записывается в `VaultClmmPosition`.

**collect_fees** — CPI `decrease_liquidity_v2` с `liquidity = 0`: ликвидность не меняется,
накопленные комиссии в обоих токенах приходят на токен-аккаунты vault.
Суммы копятся в `fees_collected0/1`.

**close_clmm_position(amount0_min, amount1_min, only_if_out_of_range)**
1. CPI `decrease_liquidity_v2` на всю ликвидность (минимумы — защита от проскальзывания),
   токены и комиссии приходят на vault.
2. CPI `close_position`: NFT сжигается, аккаунт позиции Raydium закрывается.
3. Запись `VaultClmmPosition` закрывается — можно открыть новую позицию.

С `only_if_out_of_range = true` программа сама читает `tick_current` пула и разрешает
закрытие, только если цена вышла из диапазона `[tick_lower, tick_upper)` (иначе `PositionInRange`).

**Ребаланс** (`rebalanceIfOutOfRange` в [`client/vault.ts`](client/vault.ts)):
цена вышла из диапазона → позиция целиком в одном токене и не зарабатывает комиссии, поэтому
1. `close_clmm_position(only_if_out_of_range = true)`;
2. `swap_via_clmm` выравнивает стоимость токенов примерно 50/50 по текущей цене;
3. `open_clmm_position` в новом диапазоне ±`halfWidth` тиков вокруг текущей цены.

Ребаланс — это несколько транзакций: открытие и закрытие позиции вместе не помещаются
в одну транзакцию (лимит 1232 байта). Открытие позиции и так занимает почти весь лимит,
поэтому authority должен сам платить комиссию транзакции (без отдельного fee payer);
для продакшена стоит использовать Address Lookup Tables.

Для `declare_program!` используется урезанный IDL (`idls/raydium_clmm.json`, из аккаунтов только
`PersonalPositionState`): сгенерированные десериализаторы больших аккаунтов Raydium
(`TickArrayState`, `ObservationState`) не помещаются в стек SBF. Поля `PoolState` и
`PersonalPositionState` программа читает по смещениям с проверкой владельца, дискриминатора и NFT.

## Веб-интерфейс

Next.js (App Router) + TypeScript + Tailwind, кошелёк через Solana Wallet Adapter
(Phantom, Solflare и другие кошельки Wallet Standard).

| Страница | Что можно сделать |
|---|---|
| `/` — пользователь | подключить кошелёк; баланс TKA, свои доли и их стоимость; сколько всего в vault и цена доли; создать карточку; **Внести** / **Вывести** с предпросмотром по формуле программы |
| `/admin` — администратор | цена и тик пула, балансы vault; **обмен** с расчётом ожидаемой суммы (симуляция транзакции) и минимумом −slippage; **открыть позицию** в диапазоне ±N%; **собрать комиссии**; **закрыть позицию**; **ребаланс**, если цена вышла из диапазона |

После каждой транзакции — статус и ссылка на Explorer.

```bash
cd web
npm install
npm run sync   # IDL, типы и адреса devnet из корня проекта -> src/generated
npm run dev    # http://localhost:3000
```

Подготовка кошелька (Phantom → Settings → Developer Settings → Testnet mode → Solana Devnet):

```bash
# тестовые SOL и токены TKA/TKB на ваш адрес
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/devnet.json \
yarn ts-node --transpile-only scripts/devnet-fund.ts <АДРЕС_PHANTOM> 1 5000
# сделать Phantom администратором vault (для страницы /admin)
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/devnet.json \
yarn ts-node --transpile-only scripts/devnet-set-authority.ts <АДРЕС_PHANTOM>
```

Переменные окружения (необязательные): `NEXT_PUBLIC_RPC_URL` — свой RPC devnet,
`NEXT_PUBLIC_SITE_URL` — адрес сайта для sitemap и Open Graph.

## Команда

| Участник | Что сделал | Где в репозитории |
|---|---|---|
| Берекет | Программа vault: аккаунты и PDA, share-токен, депозит и вывод через CPI, формула долей | `programs/liquidity-vault/` |
| Санжар | Интеграция с Raydium CLMM: тестовые токены и пул в devnet, обмен, позиция, комиссии, ребаланс | `client/`, `idls/`, `scripts/`, `programs/liquidity-vault/src/instructions/{swap,clmm_position}.rs` |
| Парасат | Сайт: интерфейс пользователя и администратора, подключение кошелька, деплой на Vercel | `web/` |

## Запуск

Требуется Anchor 0.31.1, Solana CLI 2.1, Node + Yarn. `Cargo.lock` зафиксирован под toolchain Solana 2.1
(в частности `blake3 = 1.5.5`), поэтому собирается без обновления Rust в platform-tools.

```bash
yarn install
anchor keys sync     # подставить ID из локального keypair
anchor test          # сборка + локальный валидатор + тесты
cargo test -p liquidity-vault   # unit-тесты расчёта долей
```

Без локальной установки — через Docker:

```bash
docker run --rm -v "$PWD":/workdir -w /workdir solanafoundation/anchor:v0.31.1 \
  bash -lc "solana-keygen new --no-bip39-passphrase -s -o ~/.config/solana/id.json && yarn install --ignore-engines && anchor keys sync && anchor test"
```
