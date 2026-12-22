# Подготовка к экзамену по Solana

Шпаргалка: теория курса + где это в нашем проекте. Ответы на «Проверьте себя» недель 8–13 —
в [defense.md](defense.md), сценарий Demo Day — в [demo-day.md](demo-day.md).

## 0. Проект за 60 секунд (выучить)

> Liquidity Vault — DeFi-хранилище на Solana. Пользователь вносит токены TKA и получает share-токены —
> свою долю в общем котле. Администратор через нашу программу обменивает токены в CLMM-пуле Raydium
> и держит там позицию в ценовом диапазоне; комиссии пула увеличивают котёл, и каждая доля дорожает.
> Деньгами распоряжается программа: токены лежат на счетах PDA, у которых нет приватного ключа,
> поэтому ни администратор, ни кто-то ещё не может их забрать в обход правил. Программа на Anchor,
> задеплоена в devnet, интерфейс на Next.js — liquidity-vault.vercel.app.

## 1. Основы Solana

| Понятие | Суть |
|---|---|
| Аккаунт | Всё хранится в аккаунтах: адрес, `lamports`, `data`, `owner` (программа-владелец), `executable`. Менять `data` и списывать lamports может только владелец. |
| Программа | Код в аккаунте с `executable = true`. Программы **stateless**: своё состояние держат в отдельных аккаунтах. Обновляемые программы живут через BPF Upgradeable Loader (program + programdata). |
| Lamports | 1 SOL = 10⁹ lamports. |
| Rent | Аккаунт должен держать минимум lamports, чтобы быть rent-exempt: `(128 + размер_данных) × 6960` lamports (≈ 0,00089 SOL за пустой аккаунт, ≈ 0,007 SOL за КБ). При закрытии аккаунта рента возвращается. |
| Транзакция | Подписи + сообщение: заголовок, список аккаунтов, недавний blockhash, инструкции. Лимит — **1232 байта**. Атомарна: падает одна инструкция → откатывается всё. |
| Инструкция | `program_id` + список аккаунтов (signer / writable) + данные. Программа видит только переданные ей аккаунты. |
| Blockhash | Защищает от повтора; транзакция действительна ~150 блоков (≈ 1 минута). |
| Комиссии | Базовая — 5000 lamports за подпись; priority fee = цена за compute unit × лимит CU. |
| Compute units | По умолчанию 200 000 CU на инструкцию, максимум 1,4 млн на транзакцию; меняется через Compute Budget program (`setComputeUnitLimit`, `setComputeUnitPrice`). Мы ставим 1 млн для CPI в Raydium. |
| Слот / эпоха | Слот ≈ 400 мс; эпоха ≈ 2–3 дня. Порядок событий задаёт Proof of History, консенсус — Tower BFT по стейку валидаторов. |
| Параллельность | Sealevel исполняет транзакции параллельно, если у них не пересекаются writable-аккаунты — поэтому аккаунты объявляются заранее. |
| Commitment | `processed` → `confirmed` (≥ 2/3 стейка проголосовали) → `finalized`. Мы используем `confirmed`. |
| Кластеры | localnet (`solana-test-validator`), devnet (тестовые SOL из faucet), testnet, mainnet-beta. |

## 2. PDA

- **Program Derived Address** — адрес из seeds + `program_id`, подобранный так, чтобы лежать **вне кривой ed25519** → приватного ключа нет.
- `find_program_address(seeds, program_id)` перебирает **bump** от 255 вниз и берёт первый адрес вне кривой — **канонический bump**. Его сохраняют в аккаунте (`vault.bump`) и проверяют, чтобы не принять другой bump.
- До 16 seeds, каждый ≤ 32 байт.
- «Подпись» PDA: программа вызывает `invoke_signed` с seeds + bump, runtime сверяет, что они дают этот адрес для вызывающей программы. Подписать за PDA может только программа, от которой он вычислен.
- Зачем: детерминированные адреса (карточку пользователя находим по его кошельку, без списков) и аккаунты, которыми владеет программа.

**У нас:** `["vault", underlying_mint]`, `["shares", vault]`, `["position", vault, user]`, `["clmm_position", vault]`, `["position_authority", vault]` — `constants.rs`, `state.rs`.

## 3. CPI

- **Cross-Program Invocation** — вызов одной программы из другой: `invoke` (подписи пробрасываются от исходной транзакции) или `invoke_signed` (+ подпись PDA через seeds).
- Привилегии signer / writable можно только **передать дальше**, не добавить: нельзя сделать аккаунт signer, если он им не был (кроме PDA своей программы).
- Глубина вложенности — до 4 уровней CPI. Реентерабельность запрещена, кроме прямой рекурсии.
- В Anchor: `CpiContext::new(program, accounts)` и `CpiContext::new_with_signer(..., signer_seeds)`; в Explorer CPI видны как **Inner Instructions**.

**У нас:** `deposit` → `transfer_checked` (подписывает пользователь) + `mint_to` (PDA vault); `withdraw` → `burn` (пользователь) + `transfer_checked` (PDA vault); `swap_via_clmm` → Raydium `swap_v2`; позиция → `open_position_v2`, `decrease_liquidity_v2`, `close_position`.

## 4. SPL Token

| Понятие | Суть |
|---|---|
| Mint | Аккаунт токена (82 байта): `supply`, `decimals`, `mint_authority`, `freeze_authority`. |
| Token account | Счёт (165 байт): `mint`, `owner`, `amount`. У одного кошелька может быть много счетов одного токена. |
| ATA | Associated Token Account — «основной» счёт: PDA Associated Token Program от `[owner, token_program, mint]`. Владелец ATA может быть PDA (`allowOwnerOffCurve`). |
| transfer vs transfer_checked | `transfer_checked` дополнительно передаёт mint и decimals и проверяет их — обязателен для Token-2022. |
| mint_to / burn | Выпуск — подпись mint authority; сжигание — подпись владельца счёта. |
| Token-2022 | Новая программа токенов с расширениями: transfer fee, transfer hook, metadata, confidential transfers и др. У нас депозит и вывод написаны через `token_interface` (работают с обеими программами), swap и позиция — с классической SPL Token. |

**У нас:** share-mint — PDA, его mint authority — PDA vault (`initialize_vault.rs`): доли может выпустить только программа.

## 5. Anchor

- `#[program]` — точки входа; `#[derive(Accounts)]` — список аккаунтов инструкции с **проверками (constraints)**; `#[account]` — тип данных аккаунта.
- **Дискриминатор**: первые 8 байт данных = `sha256("account:<Имя>")[..8]` (инструкции — `sha256("global:<имя>")`). Защищает от подмены аккаунта другого типа (type cosplay).
- Типы: `Account<T>` (проверяет владельца и дискриминатор), `Signer`, `Program`, `SystemAccount`, `InterfaceAccount` (Token / Token-2022), `UncheckedAccount` (никаких проверок — обязателен `/// CHECK:` и своя проверка).
- Constraints: `init` / `init_if_needed` (+ `payer`, `space`), `seeds` + `bump`, `has_one`, `address`, `owner`, `constraint = … @ Ошибка`, `mut`, `close = кому`, `token::mint` / `token::authority`, `associated_token::…`, `mint::authority`.
- `space = 8 + INIT_SPACE` (8 — дискриминатор; `#[derive(InitSpace)]` считает остальное).
- `#[error_code]` — свои ошибки (коды с 6000); `emit!` — события в логах; `require!` / `require_keys_eq!`.
- IDL — описание интерфейса программы для клиентов (TS). `declare_program!` генерирует CPI-клиент чужой программы из её IDL — так мы подключили Raydium без их крейта.
- Ограничения SBF: стек 4 КБ на кадр (поэтому `Box<…>` для больших аккаунтов), куча 32 КБ.

## 6. DeFi

| Понятие | Суть |
|---|---|
| AMM `x·y = k` | Пул из двух токенов, цена = отношение резервов. Крупная сделка относительно пула — хуже цена (**price impact**). Ликвидность размазана от 0 до ∞. |
| CLMM | Ликвидность в выбранном диапазоне `[P_a, P_b]`: та же сумма даёт больше глубины и комиссий, пока цена внутри. Вне диапазона — позиция в одном токене и без дохода → нужен **ребаланс**. |
| Тики | `цена = 1,0001^tick`; границы кратны `tick_spacing` (у нас 60). Цена хранится как `sqrt_price_x64 = √P · 2^64`. Позиция Raydium — NFT. |
| Slippage | Разница ожидаемой и фактической цены; защита — **минимум на выходе** (`other_amount_threshold`, наш `min_amount_out`). |
| Impermanent loss | Потеря LP относительно простого хранения токенов при движении цены; в узком диапазоне сильнее. |
| Share-токены (ERC-4626) | `доли = вклад × supply / активы`; первый вклад 1:1. Сдвиг `+1` защищает от **inflation attack** (донат в пустой vault). Округление — в пользу vault. |

## 7. Безопасность программ (частые вопросы)

| Уязвимость | Чем закрыто у нас |
|---|---|
| Нет проверки подписи | `Signer<'info>` у owner / authority |
| Нет проверки владельца аккаунта | `Account<T>` проверяет owner; у Raydium-аккаунтов `owner = raydium_clmm::ID` |
| Подмена аккаунта | `has_one`, `seeds` + сохранённый `bump`, `address = …`, `token::authority = owner` |
| Подмена типа | дискриминатор Anchor; данные Raydium читаем с проверкой дискриминатора и NFT |
| Переполнение | `checked_*`, `u128` в формуле долей, `overflow-checks = true` |
| Повторная инициализация | `init` падает, если аккаунт уже существует |
| Злоупотребление админа | у админа нет инструкции «вывести себе»; swap только через пул из настроек и с `min_amount_out > 0` |
| Проскальзывание / sandwich | `min_shares_out`, `min_amount_out`, `amount0/1_min` |

## 8. Карта кода (на защите показывать отсюда)

| Вопрос | Файл |
|---|---|
| Какие аккаунты и что в них | `programs/liquidity-vault/src/state.rs`, `constants.rs` |
| Создание vault, share-mint | `instructions/initialize_vault.rs` |
| Формула долей | `math.rs` (+ unit-тесты) |
| Депозит / вывод, CPI в Token Program | `instructions/deposit.rs`, `instructions/withdraw.rs` |
| Swap через Raydium | `instructions/swap.rs` |
| Позиция, комиссии, закрытие, проверка «вне диапазона» | `instructions/clmm_position.rs` |
| Тесты | `tests/*.ts` (47 интеграционных, Raydium из devnet на localnet) |
| Транзакции в devnet | README → раздел Devnet |
| Интерфейс | `web/src/lib/vault.ts` (транзакции), `web/src/components/*` |

## 9. Чек-лист накануне

- [ ] Рассказать проект за 60 секунд (раздел 0) без бумажки.
- [ ] Ответить на все вопросы [defense.md](defense.md) своими словами.
- [ ] Открыть в Explorer транзакцию вывода и показать inner instructions (`burn`, `transferChecked`).
- [ ] Прогнать демо целиком на liquidity-vault.vercel.app (Phantom в devnet, админ — Phantom).
- [ ] Позиция закрыта, TKB обменян обратно — пользователи могут вносить и выводить.
- [ ] Запасное видео демо записано.
