# token-forecast

## Install / Установка

**EN:** Unpack the archive, then in DSH specify the full path to the plugin folder (example: `C:\path\to\token-forecast`).

**RU:** Распаковать архив, затем в DSH указать полный путь до папки плагина (пример: `C:\path\to\token-forecast`).

<details>
<summary><strong>Overview / Обзор</strong></summary>

<br>

![1](assets/screenshot_1.png)

![2](assets/screenshot_2.png)

![3](assets/screenshot_3.png)

![4](assets/screenshot_4.png)

![5](assets/screenshot_5.png)

![6](assets/screenshot_6.png)

![7](assets/screenshot_7.png)

</details>

---

## 🇬🇧 English

**Runtime cost-control and adaptive optimization layer for DeepSeek Harness**

Not a spend dashboard. A control plane: tracking → forecast → policies → forced savings → session handoff.

> Monitoring is commodity.  
> Runtime cost & agent behaviour control is not.

### Short description

`token-forecast` is **not** a spend dashboard — it is a **control plane** for DeepSeek Harness.

While other plugins only show how much you have already spent, this one stops the agent from wasting tokens: trims huge tool outputs, blocks heavy tests and builds (hands them to you via launcher), compresses context itself, and can move the session into a new chat.

<details>
<summary><strong>Full overview</strong></summary>

**Cost control for DeepSeek + smart token savings for DeepSeek Harness**

The plugin does not just show how much you have spent.  
It **prevents** the agent from burning tokens for nothing: trims huge tool outputs, blocks heavy tests/builds, compresses context itself, and can transfer work into a new chat.

---

#### Why you need it

Long agent sessions get expensive fast:
- the model re-reads enormous logs over and over;
- the agent itself launches `npm test` / `dotnet build` and receives 50 000 lines in response;
- context balloons and you pay for every token.

`token-forecast` solves this at the **runtime** level — before tokens leave for the API.

---

#### What the plugin can do

**1. Accurate accounting and cost forecast**
- Counts real tokens for every model attempt
- Takes DeepSeek peak and off-peak rates into account
- Shows how much has already been spent and how much is roughly left until the end of the current request
- Cost breakdown (attribution)

**2. Smart trimming of tool outputs**
Large `stdout` from tests or builds no longer reaches the model in full.  
The plugin keeps:
- important diagnostic lines,
- the beginning and the end of the output,
- stays within the set limits (characters / lines / tokens).

**3. Favourite feature: tests and renders — to the human, not the agent**
Toggles:
- **handoffHeavyRun** — heavy builds and renders
- **handoffChecks** — tests and checks

The agent tries to run `npm test`, `cargo build`, `dotnet publish`, etc. →  
the plugin **blocks** the command and prepares a ready `.bat` / `.ps1` launcher for you.  
You run it yourself. Tokens are not spent on giant output.

**4. SmartECO — ready savings policies**
One switch, several modes:

| Mode         | Behaviour                                      |
|--------------|------------------------------------------------|
| `auto`       | Adapts itself to chat history                  |
| `max-savings`| Maximum savings                                |
| `balanced`   | Balance of price and quality                   |
| `quality`    | Trims less, preserves more quality             |
| `manual`     | Full manual control                            |

In `auto` the plugin itself turns on the necessary limits when it sees heavy commands, repetitions, huge outputs or high spend in the history.

The subagent control group has its own master switch. Manual changes made while SmartECO is enabled are pinned: SmartECO presets and dynamic recalculation leave those fields alone until SmartECO is turned off and on again.

**5. Context pressure and compression**
- Watches how full the context is
- Can warn or compress automatically
- “Compress now” button + reliable fallback

**6. Smart handoff to a new chat**
When the session becomes too heavy:
1. Collects a summary (from DSH compaction or the last reply)
2. Checks active sub-agents
3. Stops child processes
4. Creates a new chat in the same workspace
5. Sends a ready first message there

You do not lose work and do not drag the whole old mess with you.

**7. Extra**
- SecContext (separate security/control mode)
- Dynamic thresholds based on real usage history
- Notifications about budgets, peaks, cycles and context pressure
- Indicators right on the SMART Mode button
- **Off** option for reasoning on DeepSeek routes

---

#### Who it is for

- Anyone who runs long agents often and already counts the money
- Anyone tired of the model launching heavy tests itself and eating tokens on logs
- Anyone who wants to set the policy once and forget about micromanagement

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
- sub-agent limits + peak policy (the whole group can be disabled with one switch)
- handoff rules + launcher
- extra command patterns

Notifications and SecContext deliberately stay **out** of the presets — they remain under user control.

`manual` keeps the hand-tuned values.

Manual edits made while SmartECO is enabled are remembered per field and persist across restarts. Automatic presets and the dynamic profile skip those fields; turning SmartECO off and on again clears the pins and applies a fresh policy.

#### 5. Dynamic profile
Incremental `usage-index`:
- does not re-read unchanged logs;
- recalculates thresholds on start, on entering auto, on new spend (debounce 8 s, not more often than 1/60 s);
- accounts for sub-agents (`subagentMaxCalls`, warn/stop CNY).

Numeric thresholds move dynamically. Mode structure does not.
Fields changed manually while SmartECO is enabled are left alone by dynamic recalculation until SmartECO is turned off and on again.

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

**Status:** `2.1.0` · stage 17  

Next on the roadmap — user presets (snapshot of the control surface + apply/export/import) without breaking the dynamic profile and the “control vs notifications” separation.

</details>

---

## 🇷🇺 Русский

**Контроль расходов DeepSeek + умная экономия токенов для DeepSeek Harness**

Не дашборд расходов. Control plane: учёт → прогноз → политики → принудительная экономия → handoff сессии.

> Мониторинг — commodity.  
> Управление стоимостью в runtime — нет.

### Краткое описание

`token-forecast` — **не** дашборд расходов, а **control plane** для DeepSeek Harness.

Пока другие плагины только показывают, сколько ты уже потратил, этот не даёт агенту зря жечь токены: режет огромные выводы инструментов, блокирует тяжёлые тесты и сборки (отдаёт их тебе лаунчером), сам сжимает контекст и умеет переносить сессию в новый чат.

<details>
<summary><strong>Общее описание (полное)</strong></summary>

**Контроль расходов DeepSeek + умная экономия токенов для DeepSeek Harness**

Плагин не просто показывает, сколько ты потратил.  
Он **не даёт** агенту зря жечь токены: режет огромные выводы инструментов, блокирует тяжёлые тесты/сборки, сам сжимает контекст и умеет переносить работу в новый чат.

---

#### Зачем это нужно

Долгие сессии с агентом быстро становятся дорогими:
- модель снова и снова читает огромные логи;
- агент сам запускает `npm test` / `dotnet build` и получает 50 000 строк в ответ;
- контекст раздувается, а ты платишь за каждый токен.

`token-forecast` решает это на уровне **runtime** — до того, как токены улетят в API.

---

#### Что умеет плагин

**1. Точный учёт и прогноз расходов**
- Считает реальные токены по каждой попытке модели
- Учитывает пиковые и ночные тарифы DeepSeek
- Показывает, сколько уже потрачено и сколько примерно уйдёт до конца текущего запроса
- Разбивка по стоимости (attribution)

**2. Умная обрезка выводов инструментов**
Большой `stdout` от тестов или сборки больше не попадает в модель целиком.  
Плагин оставляет:
- важные диагностические строки,
- начало и конец вывода,
- укладывается в заданные лимиты (символы / строки / токены).

**3. Любимая фича: тесты и рендер — человеку, а не агенту**
Тумблеры:
- **handoffHeavyRun** — тяжёлые сборки и рендеры
- **handoffChecks** — тесты и проверки

Агент пытается запустить `npm test`, `cargo build`, `dotnet publish` и т.п. →  
плагин **блокирует** команду и готовит тебе готовый `.bat` / `.ps1` лаунчер.  
Ты запускаешь сам. Токены не тратятся на гигантский вывод.

**4. SmartECO — готовые политики экономии**
Один переключатель, несколько режимов:

| Режим        | Поведение                                      |
|--------------|------------------------------------------------|
| `auto`       | Сам подстраивается под историю чата            |
| `max-savings`| Максимальная экономия                          |
| `balanced`   | Баланс цены и качества                         |
| `quality`    | Меньше режет, больше сохраняет качество        |
| `manual`     | Полный ручной контроль                         |

В `auto` плагин сам включает нужные ограничения, если видит в истории тяжёлые команды, повторы, огромные выводы или большой расход.

У группы «Субагенты» есть общий тумблер. Ручные изменения, сделанные при включённом SmartECO, закрепляются: пресеты и динамический пересчёт не трогают эти поля до выключения и повторного включения SmartECO.

**5. Давление контекста и сжатие**
- Следит, насколько заполнен контекст
- Может предупреждать или автоматически сжимать
- Кнопка «Сжать сейчас» + надёжный fallback

**6. Умный перенос в новый чат (Handoff)**
Когда сессия становится слишком тяжёлой:
1. Собирает сводку (из DSH compaction или последнего ответа)
2. Проверяет активных субагентов
3. Останавливает дочерние процессы
4. Создаёт новый чат в том же workspace
5. Отправляет туда готовое первое сообщение

Ты не теряешь работу и не тащишь за собой весь старый мусор.

**7. Дополнительно**
- SecContext (отдельный режим безопасности/контроля)
- Динамические пороги по реальной истории использования
- Уведомления о бюджетах, пиках, циклах и давлении контекста
- Индикаторы прямо на кнопке SMART Mode
- Пункт **Off** для reasoning у DeepSeek-маршрутов

---

#### Для кого

- Кто часто гоняет длинных агентов и уже считает деньги
- Кто устал, что модель сама запускает тяжёлые тесты и жрёт токены на логи
- Кто хочет один раз настроить политику и забыть про микроменеджмент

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
- subagent limits + peak policy (всю группу можно выключить одним тумблером)
- handoff rules + launcher
- extra command patterns

Уведомления и SecContext сознательно **не** входят в пресеты — остаются у пользователя.

`manual` сохраняет ручные значения.

Ручные изменения при включённом SmartECO запоминаются по полям и переживают перезапуск. Пресеты и динамический профиль обходят эти поля; выключение и повторное включение SmartECO сбрасывает блокировки и заново применяет политику.

#### 5. Dynamic profile
Инкрементальный `usage-index`:
- не перечитывает неизменённые логи;
- пересчитывает пороги при старте, при входе в auto, при новых расходах (debounce 8 с, не чаще 1/60 с);
- учитывает субагентов (`subagentMaxCalls`, warn/stop CNY).

Числовые пороги крутятся динамикой. Структура режимов — нет.
Поля, которые пользователь изменил вручную при включённом SmartECO, динамика не трогает до выключения и повторного включения SmartECO.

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

**Статус:** `2.1.0` · stage 17  

Дальше по плану — пользовательские пресеты (снимок поверхности контроля + apply/export/import) без поломки dynamic profile и разделения «контроль vs уведомления».

</details>

## License

This project is licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
You are free to use, modify, and distribute this software in accordance with the terms of the Apache License 2.0.
