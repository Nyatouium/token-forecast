# token-forecast

**Runtime cost-control and adaptive optimization layer for DeepSeek Harness**

Not a spend dashboard. A control plane: tracking → forecast → policies → forced savings → session handoff.

> Monitoring is commodity.  
> Runtime cost & agent behaviour control is not.

---

## 🇬🇧 English

### Overview

`token-forecast` does not just show how much you have already spent.  
It **prevents** the agent from burning tokens for nothing: trims huge tool outputs, blocks heavy tests and builds (hands them to you via launcher), compresses context itself, and can move the session into a new chat.

Long agent sessions get expensive fast:
- the model re-reads enormous logs over and over;
- the agent itself launches `npm test` / `dotnet build` and receives 50 000 lines in response;
- context balloons and you pay for every token.

`token-forecast` solves this at the **runtime** level — before tokens leave for the API.

<details>
<summary><strong>Short description</strong></summary>

token-forecast — not a spend dashboard, but a **control plane** for DeepSeek Harness.

While other plugins only show how much you have already spent, this one stops the agent from wasting tokens: trims huge tool outputs, blocks heavy tests and builds (gives them to you via launcher), compresses context itself, and can hand the session over to a new chat.

Monitoring is commodity.  
Runtime cost control is not.

</details>

<details>
<summary><strong>Technical overview</strong></summary>

### Architecture (bird’s-eye view)

| Module | Role |
|--------|------|
| `forecast.js` | Exact spend from provider-reported usage + heuristic forecast of remaining work |
| `pricing.js` | Peak/off-peak rates, usage normalisation, attribution |
| `optimizer.js` | Task classification, `selectToolExcerpt` (diagnostic-head-tail), economic compaction checks |
| `mode-policies.js` | Owns the entire “Control” surface via automatic policies |
| `smart-auto.js` | Pure rules that choose modes from history signals |
| `usage-index.js` | Incremental log index (mtime/size) for dynamic thresholds |
| `adaptive-controller.js` | Adaptive control |
| `handoff.js` | Preview → check sub-agents → stop → idle → create session → prompt |
| `client.js` + `index.js` | Host/Client, UI, indicators, integration with DSH services |

Client and host are separated. Many contract checks. Static validation + unit tests.

### Key capabilities

#### 1. Accurate accounting + forecast
- Takes provider-reported `TokenUsage` of every billed attempt
- Prices at the **moment** of the call (peak / off-peak)
- Forecasts remaining attempts: prompt complexity → base calls, chain growth, projected context, observed output length, cache-hit ratio

#### 2. Adaptive tool-output control
`selectToolExcerpt`:
- extracts important diagnostic lines;
- keeps head + diagnostic block + tail;
- stays within `toolOutputMaxChars` / `MaxLines` / `MaxTokens`;
- estimates token savings.

Plus `readRequireRange` — forces large files to be read in chunks.

#### 3. Handoff of heavy runs & checks (most practical feature)
Toggles `handoffHeavyRun` and `handoffChecks`:

The agent wants to run a heavy build/render or a batch of tests →  
the plugin **blocks** execution inside the session and prepares a ready launcher (`.bat` / `.ps1` / `.cmd`) for you.

Double saving:
1. No giant tool-output in context.
2. The model does not analyse thousands of log lines.

Patterns are extensible via `heavyCommandPatterns` / `checksCommandPatterns`.

#### 4. SmartECO — policies that really own control
Automatic policies (`auto`, `max-savings`, `balanced`, `quality`) apply presets to the **entire** control surface:

- turn / session budgets (CNY + tokens)
- compact / tool-output modes
- loop policy
- sub-agent limits + peak policy
- handoff rules + launcher
- extra command patterns

Notifications and SecContext deliberately stay **out** of the presets — they remain under user control.

`manual` keeps the hand-tuned values.

#### 5. Dynamic profile
Incremental `usage-index`:
- does not re-read unchanged logs;
- recalculates thresholds on start, on entering auto, on new spend (debounce 8 s, not more often than 1/60 s);
- accounts for sub-agents (`subagentMaxCalls`, warn/stop CNY).

Numeric thresholds move dynamically. Mode structure does not.

#### 6. Smart-auto from history
When SmartECO + `auto` is active the plugin itself chooses modes from observed signals:

- heavy commands / checks → turns handoff toggles on
- 3+ identical calls → `loopPolicy: deny`
- large reads without range → `readRequireRange`
- outputs >20k chars / >400 lines → `toolOutputMode: trim`
- large turn/session tokens → token limits
- presence of spend → `budgetMode: stop`
- sub-agents at peak under SmartECO → always `deny`

#### 7. Session handoff
Not “write a HANDOFF.md”.

Real transfer:
1. Preview from DSH `compaction/summary` (or fallback to last assistant reply)
2. Collect paths and active sub-agents
3. Block if external sub-agents are still running
4. After confirmation: interrupt children → cancel current turn → wait `idle` → `sessionController.create` → `prompt`
5. Open new chat in the same workspace

#### 8. UI / UX
- SMART Mode with SecContext (orange) + SmartECO (blue) indicators
- Notification cards moved to “Forecast”
- “Compress now” via native `compactNow` + forced fallback + queue until idle
- **Off** option for reasoning on DeepSeek routes
- High-contrast handoff buttons in dark theme

### Engineering quality

- 17 development stages with CHANGELOG + STAGE-REPORT + AUDIT
- 70 static checks + 136 unit tests (as of stage 17) — all green
- Runtime, handoff, dynamic-profile, mode-policies, smart-auto contracts
- Launchers `Stage17.Tests.bat` / `.ps1`
- Clean rules in `smart-auto.js`, field ownership explicitly described in `mode-policies.js`
- Host does not block control-field edits while an automatic policy is active (presets are applied on enable / change)

This looks like a product, not a weekend plugin.

### vs typical usage plugins

| Capability | Ordinary usage-plugin | token-forecast |
|------------|-----------------------|----------------|
| Show spend / balance / heatmap | ✅ | ✅ |
| Peak/off-peak exact accounting | ✅ | ✅ |
| Budget stop | sometimes | ✅ |
| Runtime tool-output trimming | ❌ | ✅ |
| Block heavy build/test + launcher for user | ❌ | ✅ |
| Policies that own the whole control panel | ❌ | ✅ |
| Dynamic thresholds from history | ❌ | ✅ |
| Hard handoff with sub-agents and new chat | ❌ | ✅ |
| Large test suite | rare | ✅ |

**Status:** `2.0.0` · stage 17  

Next on the roadmap — user presets (snapshot of the control surface + apply/export/import) without breaking the dynamic profile and the “control vs notifications” separation.

</details>

---

## 🇷🇺 Русский

### Общее описание

`token-forecast` — не дашборд расходов.  
Это **control plane**: учёт → прогноз → политики → принудительная экономия → handoff сессии.

Плагин не просто показывает, сколько ты потратил.  
Он **не даёт** агенту зря жечь токены: режет огромные выводы инструментов, блокирует тяжёлые тесты и сборки (отдаёт их тебе лаунчером), сам сжимает контекст и умеет переносить работу в новый чат.

Долгие сессии с агентом быстро становятся дорогими:
- модель снова и снова читает огромные логи;
- агент сам запускает `npm test` / `dotnet build` и получает 50 000 строк в ответ;
- контекст раздувается, а ты платишь за каждый токен.

`token-forecast` решает это на уровне **runtime** — до того, как токены улетят в API.

<details>
<summary><strong>Краткое описание</strong></summary>

token-forecast — не дашборд расходов, а **control plane** для DeepSeek Harness.

Пока другие плагины только показывают, сколько ты уже потратил, этот не даёт агенту зря жечь токены: режет огромные выводы инструментов, блокирует тяжёлые тесты и сборки (отдаёт их тебе лаунчером), сам сжимает контекст и умеет переносить сессию в новый чат.

Мониторинг — commodity.  
Управление стоимостью в runtime — нет.

</details>

<details>
<summary><strong>Технический обзор</strong></summary>

### Архитектура (высота птичьего полёта)

| Модуль | Роль |
|--------|------|
| `forecast.js` | Точный spend по provider-reported usage + эвристический прогноз оставшейся работы |
| `pricing.js` | Peak/off-peak тарифы, нормализация usage, attribution |
| `optimizer.js` | Классификация задач, `selectToolExcerpt` (diagnostic-head-tail), экономические проверки compaction |
| `mode-policies.js` | Владение всей поверхностью «Контроля» автоматическими политиками |
| `smart-auto.js` | Чистые правила выбора режимов по сигналам истории |
| `usage-index.js` | Инкрементальный индекс логов (mtime/size) для dynamic thresholds |
| `adaptive-controller.js` | Адаптивное управление |
| `handoff.js` | Preview → проверка субагентов → stop → idle → create session → prompt |
| `client.js` + `index.js` | Host/Client, UI, индикаторы, интеграция с DSH-сервисами |

Клиент и хост разделены. Много контрактных проверок. Статическая валидация + unit-тесты.

### Ключевые возможности

#### 1. Точный учёт + прогноз
- Берёт provider-reported `TokenUsage` каждой billed attempt
- Ценообразование по тарифу *момента* вызова (peak/off-peak)
- Прогноз оставшихся попыток: сложность промпта → база вызовов, накопление chain, projected context, observed output length, cache-hit ratio

#### 2. Adaptive tool-output control
`selectToolExcerpt`:
- выделяет важные диагностические строки;
- держит head + diagnostic block + tail;
- укладывается в `toolOutputMaxChars` / `MaxLines` / `MaxTokens`;
- считает приблизительную экономию токенов.

Плюс `readRequireRange` — заставляет читать большие файлы кусками.

#### 3. Handoff heavy runs & checks (самая практичная фича)
Тумблеры `handoffHeavyRun` и `handoffChecks`:

Агент хочет запустить тяжёлую сборку/рендер или пачку тестов →  
плагин **блокирует** выполнение внутри сессии и готовит пользователю готовый лаунчер (`.bat` / `.ps1` / `.cmd`).

Экономия двойная:
1. Нет гигантского tool-output в контексте.
2. Модель не анализирует тысячи строк логов.

Паттерны расширяются через `heavyCommandPatterns` / `checksCommandPatterns`.

#### 4. SmartECO — политики, которые реально владеют контролем
Автоматические политики (`auto`, `max-savings`, `balanced`, `quality`) применяют пресеты ко **всей** поверхности контроля:

- бюджеты turn/session (CNY + tokens)
- compact / tool-output modes
- loop policy
- subagent limits + peak policy
- handoff rules + launcher
- extra command patterns

Уведомления и SecContext сознательно **не** входят в пресеты — остаются у пользователя.

`manual` сохраняет ручные значения.

#### 5. Dynamic profile
Инкрементальный `usage-index`:
- не перечитывает неизменённые логи;
- пересчитывает пороги при старте, при входе в auto, при новых расходах (debounce 8 с, не чаще 1/60 с);
- учитывает субагентов (`subagentMaxCalls`, warn/stop CNY).

Числовые пороги крутятся динамикой. Структура режимов — нет.

#### 6. Smart-auto по истории
При активации SmartECO + `auto` плагин сам выбирает режимы по наблюдаемым сигналам:

- тяжёлые команды / checks → включает handoff-тумблеры
- 3+ одинаковых вызова → `loopPolicy: deny`
- крупные чтения без range → `readRequireRange`
- выводы >20k символов / >400 строк → `toolOutputMode: trim`
- большие токены хода/сессии → token limits
- наличие расходов → `budgetMode: stop`
- субагенты в пик при SmartECO → всегда `deny`

#### 7. Handoff сессии
Не «напиши HANDOFF.md».

Реальный перенос:
1. Preview из DSH `compaction/summary` (или fallback на последний ответ ассистента)
2. Сбор путей и активных субагентов
3. Блокировка при внешних активных субагентах
4. После подтверждения: interrupt детей → cancel текущего хода → wait `idle` → `sessionController.create` → `prompt`
5. Открытие нового чата в том же workspace

#### 8. UI / UX
- SMART Mode с индикаторами SecContext (оранжевый) + SmartECO (голубой)
- Карточки уведомлений вынесены в «Прогноз»
- «Сжать сейчас» через штатный `compactNow` + forced fallback + очередь до idle
- Пункт **Off** для reasoning на DeepSeek-маршрутах
- Контрастные кнопки handoff в тёмной теме

### Инженерное качество

- 17 стадий разработки с CHANGELOG + STAGE-REPORT + AUDIT
- 70 статических проверок + 136 unit-тестов (на момент stage 17) — всё зелёное
- Контракты runtime, handoff, dynamic-profile, mode-policies, smart-auto
- Лаунчеры `Stage17.Tests.bat` / `.ps1`
- Чистые правила в `smart-auto.js`, владение полями явно описано в `mode-policies.js`
- Host не блокирует правки контрольных полей при активной автоматической политике (пресеты применяются при включении/смене)

Это выглядит как продукт, а не как «написал плагин за выходные».

### Чем это отличается от типичных usage-плагинов

| Возможность | Обычный usage-plugin | token-forecast |
|-------------|----------------------|----------------|
| Показать spend / balance / heatmap | ✅ | ✅ |
| Peak/off-peak точный учёт | ✅ | ✅ |
| Бюджет-стоп | иногда | ✅ |
| Runtime-обрезка tool-output | ❌ | ✅ |
| Блокировка heavy build/test + лаунчер пользователю | ❌ | ✅ |
| Политики, владеющие всей панелью контроля | ❌ | ✅ |
| Dynamic thresholds из истории | ❌ | ✅ |
| Hard handoff с субагентами и новым чатом | ❌ | ✅ |
| Большой тестовый контур | редко | ✅ |

**Статус:** `2.0.0` · stage 17  

Дальше по плану — пользовательские пресеты (снимок поверхности контроля + apply/export/import) без поломки dynamic profile и разделения «контроль vs уведомления».

</details>

---

## Quick start / Быстрый старт

```bash
# install example
dsh plugin --profile web add <path-or-package-name>
```

---

**Мониторинг — commodity.  
Runtime-контроль стоимости и поведения агента — нет.**

`token-forecast` закрывает именно второе.
