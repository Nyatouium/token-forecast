/*
 * Browser half of @local/token-forecast.
 *
 * - registers the «Прогнозирование расходов» page of the right sidebar and its
 *   card in the «Старт» guide (the same discovery surface as «Хронология»);
 * - shows forecast, balance, request history and settings in that page;
 * - renders visible forecast / warning notices above the composer; they are
 *   pure UI and are never added to the model context.
 */
window.__ModuleLoader__.load({
  id: '@local/token-forecast',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const NS = 'tokenForecast'
    const PACKAGE = '@local/token-forecast'
    const REMOTE_ID = 'tokenForecast'
    const STATS_TAB_ID = PACKAGE + '/stats'
    const STATS_KIND = 'token-forecast-stats'
    // The right dock is widened only while a detached statistics pane is open.
    const statsColumnState = { baseline: null, sessions: new Set(), suppressRestore: false }

    const DICTIONARIES = {
      ru: {
        title: 'Прогнозирование расходов',
        subtitle: 'Оценка стоимости задач и остатка баланса DeepSeek',
        guide: 'Прогноз расходов токенов и баланса',
        refresh: 'Обновить баланс',
        refreshing: 'Обновление…',
        loading: 'Загрузка прогноза…',
        loadError: 'Не удалось загрузить прогноз',
        tabForecast: 'Прогноз',
        tabHistory: 'История',
        tabChronology: 'Хронология',
        tabPeak: 'Пик-период',
        tabControl: 'Контроль',
        balance: 'Баланс DeepSeek',
        balanceRecharge: 'Основной: {value}',
        balanceBonus: 'Бонусный: {value}',
        balanceUpdated: 'обновлён в {time}',
        balanceLoading: 'Баланс загружается…',
        balanceSignedOut: 'Войдите в DeepSeek, чтобы видеть баланс и предупреждения.',
        balanceFailed: 'Не удалось обновить баланс.',
        balanceStale: 'устаревшие данные',
        balanceUnsupported: 'Поддерживается только кошелёк CNY (юани).',
        balanceUnknown: 'Баланс неизвестен',
        currentForecast: 'Прогноз на текущий запрос',
        pendingForecast: 'Новый запрос · ожидает запуска',
        noCurrentTitle: 'Активного запроса нет',
        noCurrentDesc: 'Отправьте сообщение — здесь появится прогноз.',
        forecastEstimate: 'Ориентировочно',
        forecastRange: 'Диапазон: {low} – {high}',
        tokensForecast: 'Токенов по прогнозу: {tokens}',
        percentBalance: '{percent} от баланса',
        remainingAfter: 'Останется после задачи: {value}',
        shortfall: 'Не хватает: {value}',
        reserveGap: 'До запаса не хватает: {value}',
        balanceUnavailable: 'Баланс недоступен',
        spentNow: 'Уже потрачено',
        remainingForecast: 'Осталось по прогнозу',
        model: 'Модель',
        tariff: 'Тариф',
        tariffPeak: 'пик',
        tariffOffpeak: 'обычный',
        peakUntilOffpeak: 'До off-peak осталось:',
        peakUntilPeak: 'До пика осталось:',
        peakStatusPeak: 'ПИК',
        peakStatusOffpeak: 'OFF-PEAK',
        peakNowDescPeak: 'Пиковый тариф: цены ×2.',
        peakNowDescOffpeak: 'Сейчас off-peak: базовые цены.',
        peakHolidayNote: 'Праздник КНР: {name} — весь день off-peak.',
        peakWeekendNote: 'Выходной в Китае — весь день off-peak.',
        peakWorkdayNote: 'Обычный рабочий день в Китае.',
        peakWorkday: 'рабочий день',
        peakBeijingZone: 'Пекин · UTC+8',
        peakMoscowZone: 'Москва · UTC+3',
        peakCurrent: 'Тариф сейчас',
        peakScheduleTitle: 'Ближайшие 7 дней',
        peakScheduleHint: 'Только окна off-peak. Выходные и праздники КНР — весь день off-peak.',
        peakOffpeakFixedTitle: 'Ближайшее окно off-peak (Пн–Пт)',
        peakOffpeakAllDayNote: 'Выходные и праздники КНР — off-peak весь день.',
        peakOffpeakAllDay: 'OFF-PEAK весь день',
        peakWeekend: 'выходной',
        peakHoliday: 'праздник: {name}',
        peakBeijingShort: 'Пекин',
        peakMoscowShort: 'Москва',
        peakCalendarTitle: 'Праздники КНР',
        peakCalendarSourceNetwork: 'Календарь обновлён из интернета: {time}',
        peakCalendarSourceCache: 'Используется сохранённый календарь: {time}',
        peakCalendarSourceBundled: 'Используется встроенный календарь',
        peakCalendarError: 'Календарь не обновился — используется сохранённая или встроенная копия.',
        peakCalendarRefreshNote: 'Обновляется при старте DSH и раз в 6 часов. Без сети — из кэша.',
        peakCalendarNote: 'Выходные и праздники КНР — off-peak весь день.',
        peakCalendarYears: 'Годы в календаре: {years}',
        peakUpcomingTitle: 'Ближайшие праздники',
        peakNoUpcoming: 'Ближайших праздников нет.',
        peakUnavailable: 'Данные о тарифе пока недоступны.',
        controlSettingsTitle: 'Настройки контроля',
        budgetSection: 'Бюджеты',
        compactSection: 'Контекст',
        outputsSection: 'Выводы и чтение',
        loopSection: 'Повторы и циклы',
        subagentSection: 'Субагенты',
        smartSection: 'SmartECO и защита ядра',
        controlWarningsTitle: 'Активные предупреждения',
        controlNoWarnings: 'Предупреждений нет',
        controlUnavailable: 'Данные контроля пока недоступны.',
        controlContextTitle: 'Давление контекста',
        controlContextUsed: 'Занято: {used} / {window} ({percent})',
        controlContextNoWindow: 'Занято: {used} токенов; окно неизвестно',
        controlContextUnavailable: 'Давление контекста пока недоступно',
        controlContextWarnThreshold: 'Предупреждение: {percent}',
        controlContextCompactThreshold: 'Сжатие: {percent}',
        controlCompactButton: 'Сжать сейчас',
        controlCompacting: 'Сжатие…',
        controlCompactHint: 'Отдельный платный запрос, как /compact. Во время ответа сжатие подождёт.',
        controlCompactDone: 'Сжатие выполнено; освобождено ~{tokens} токенов.',
        controlCompactForcedDone: 'Принудительное сжатие выполнено; освобождено ~{tokens} токенов.',
        controlCompactNothing: 'Сжимать нечего: в чате нет истории сообщений.',
        controlCompactTooSmall: 'DSH не смог сделать сводку короче текущего контекста — сжимать здесь уже нечего.',
        controlCompactScheduled: 'Сжатие запланировано: начнётся сразу после завершения текущего ответа.',
        controlCompactFailed: 'Не удалось сжать: {error}',
        controlStepsTitle: 'Шаги и стоимость',
        controlLastStep: 'Последний шаг: {cost} · {tokens} токенов',
        controlLastStepEmpty: 'Стоимость шага пока неизвестна',
        controlAverageStep: 'Средняя стоимость шага: {cost}',
        controlCallsCount: 'Вызовов модели: {count}',
        controlCacheTitle: 'Кеш',
        controlCacheHit: 'Cache hit: {percent}',
        controlCacheRead: 'Из кеша: {tokens}',
        controlCacheMiss: 'Новый вход: {tokens}',
        controlCacheWrite: 'Запись в кеш: {tokens}',
        controlCacheOutput: 'Выход: {tokens}',
        controlTopOutputsTitle: 'Топ выводов инструментов',
        controlTopOutputsEmpty: 'Выводов инструментов ещё нет',
        controlTopOutputRow: '{name}: {chars} симв. / {lines} строк ({results} вызовов)',
        controlLoopTitle: 'Повторяющиеся вызовы',
        controlLoopNow: 'Сейчас подряд: {count} (порог {threshold})',
        controlLoopMax: 'Максимум подряд: {count}',
        controlLoopNone: 'Повторов подряд нет',
        controlBudgetsTitle: 'Бюджеты',
        controlTurnBudget: 'Ход: {cost} · порог {limit}',
        controlSessionBudget: 'Сессия: {cost} · порог {limit}',
        controlBudgetOff: 'Бюджетные предупреждения выключены',
        controlTokenBudget: 'Токены: ход {turn}, сессия {session}',
        controlSubagentsTitle: 'Субагенты',
        controlSubagentsNone: 'Субагентов нет',
        controlSubagentRow: '{name}: {calls} вызовов, {cost}{active}',
        controlSubagentActive: ' · активен',
        controlSubagentOverCalls: ' · лимит вызовов',
        controlSubagentWarnCost: ' · порог стоимости',
        controlSubagentLimits: 'Лимит вызовов: {calls} · предупреждение с {cost}',
        controlSubagentDisabled: 'Ограничения субагентов выключены',
        controlSubagentBuiltinHint: 'Параллельность и глубина: Plugins → Subagent.',
        benchmarkTitle: 'A/B Benchmark',
        integrationTitle: 'DSH integration', integrationConnected: 'Required host service detected', integrationDegraded: 'Required host service unavailable', integrationUnverified: 'Live DSH end-to-end test has not been run', integrationVerified: 'Live session and storage probes passed', integrationSamples: 'Persisted benchmark samples',
        benchmarkMeasured: 'Фактические данные текущей сессии',
        benchmarkEvidence: 'Источник: usage провайдера',
        benchmarkNoUsage: 'Фактические usage-данные пока отсутствуют',
        benchmarkInput: 'Входные токены',
        benchmarkOutput: 'Выходные токены',
        benchmarkReasoning: 'Reasoning tokens',
        benchmarkCache: 'Cache read / write',
        benchmarkCalls: 'Вызовы с usage',
        benchmarkCost: 'Подтверждённая стоимость',
        benchmarkNoPair: 'A/B-сравнение недоступно: нет сохранённой контрольной выборки.',
        benchmarkEstimateOnly: 'Оценочные данные не считаются доказательством экономии.',
        benchmarkTaskKey: 'Ключ сопоставимой задачи', benchmarkQualityScore: 'Оценка качества (1–5, необязательно)', benchmarkVariant: 'Тип замера', benchmarkBaseline: 'Контрольный', benchmarkOptimized: 'Оптимизированный', benchmarkSave: 'Сохранить замер текущей сессии', benchmarkSaved: 'Замер сохранён', benchmarkDuplicate: 'Этот замер уже сохранён; повторная запись не создана.', benchmarkSaveError: 'Не удалось сохранить замер', benchmarkPairs: 'Сопоставленные задачи', benchmarkNoPairs: 'Пока нет пар контрольных и оптимизированных замеров.', benchmarkInputSaving: 'Экономия входных токенов', benchmarkCostSaving: 'Экономия стоимости провайдера', benchmarkFullSaving: 'Экономия полной стоимости', benchmarkCacheDelta: 'Изменение Cache Hit', benchmarkQuality: 'Изменение качества (баллы)', benchmarkFullCostUnavailable: 'Полная стоимость учитывается только при подтверждённых расходах провайдера, субагентов и compaction. Неизвестные расходы не подменяются нулём.', benchmarkModelMatched: 'модель совпадает', benchmarkModelMismatch: 'модель не подтверждена/различается', benchmarkClear: 'Очистить замеры', benchmarkSamples: 'Сохранено замеров',
        controlSmartTitle: 'SmartECO',
        smartDescription: 'Защита и экономия токенов под задачу.',
        adaptiveControllerLabel: 'Адаптивный контроллер', adaptiveControllerDesc: 'Меняет профиль по сложности задачи и откатывается при ошибке. Без лишних запросов к модели.',
        smartProfileLabel: 'Профиль оптимизации', smartProfileDesc: 'Авто-политики задают все значения контроля. Ручной профиль сохраняет ваши.',
        profileAuto: 'Автоматический', profileMaxSavings: 'Максимальная экономия', profileBalanced: 'Сбалансированный', profileQuality: 'Приоритет качества', profileManual: 'Ручной',
        dynamicProfile: 'Динамически пересчитывать пороги',
        dynamicProfileDesc: 'Пересчитывать лимиты по истории расходов при старте DSH, смене режима и новых тратах.',
        outputTokenBudgetLabel: 'Ориентировочный лимит вывода (токены)',
        smartButtonEnable: 'Включить SmartECO',
        smartButtonRecalc: 'Пересчитать SmartECO',
        smartButtonBusy: 'Сканирую чаты…',
        smartButtonDisabling: 'Отключаю режим…',
        smartButtonDisable: 'Отключить SmartECO',
        smartEnabledBadge: 'SmartECO включён',
        smartDisabledBadge: 'Обычные настройки',
        smartAppliedNotice: 'SmartECO включён: лимиты рассчитаны по расходам.',
        smartPolicyAppliedNotice: 'SmartECO включён: применён числовой пресет выбранной политики.',
        smartManualNotice: 'SmartECO включён в ручном режиме: ваши числа сохранены.',
        smartDisabledNotice: 'SmartECO выключен; текущие лимиты сохранены.',
        smartApplyFailed: 'Не удалось включить SmartECO: {error}',
        smartReportSummary: 'Чатов: {sessions} ({roots} основных, {children} субагентских), ходов: {turns}.',
        smartReportDate: 'Расчёт от {time}',
        smartReportDynamic: 'динамически пересчитано',
        smartReportThresholds: 'Ход: {turnWarn} / стоп {turnStop} · Сессия: {sessionWarn} / стоп {sessionStop}',
        smartReportSubagent: 'Субагент: {calls} вызовов; предупреждение {warn}, стоп {stop}',
        coreInlineLabel: 'Защита ядра',
        coreInlineDesc: 'Экономия работает, лимиты — не ниже «Приоритета качества». Модель и reasoning не меняются.',
        controlSmartContextTitle: 'SecContext',
        smartContextDescription: 'Совет по reasoning effort и напоминание цели. Вкл. или выкл.',
        smartContextStatusOn: 'SecContext включён',
        smartContextStatusOff: 'SecContext выключен',
        smartModeStatusOn: 'SmartECO включён',
        smartModeStatusOff: 'SmartECO выключен',
        smartContextEnabledLabel: 'SecContext',
        smartContextEnabledDesc: 'Совет по reasoning и якорь цели. В «Защите ядра» совет должен быть выключен.',
        smartContextReasoningLabel: 'Советовать reasoning effort',
        smartContextReasoningDesc: 'Показывать совет и кнопку «Применить». Выкл. — reasoning не меняется.',
        smartContextReasoningOn: 'Совет reasoning effort включён.',
        smartContextReasoningOff: 'Совет reasoning effort выключен — SecContext не меняет reasoning.',
        smartContextAnchorLabel: 'Напоминать агенту цель',
        smartContextAnchorDesc: 'Короткое напоминание цели на границе шага. По умолчанию раз за ход.',
        smartContextLoading: 'Данные SecContext появятся после обновления прогноза.',
        smartContextCurrent: 'Сейчас: {model} · {effort}',
        smartContextCurrentUnknown: 'Текущая модель и reasoning effort пока не определены.',
        smartContextEffortDefault: 'по умолчанию',
        smartContextRecommendation: 'Рекомендуется: {effort}',
        smartContextNoChange: 'Оставить текущий уровень',
        smartContextRecommendationOff: 'Совет по reasoning выключен',
        smartContextReasonSimple: 'Короткий запрос без кода — можно снизить усилие рассуждений.',
        smartContextReasonComplex: 'Признаки сложной или кодовой задачи — уровень лучше не снижать.',
        smartContextReasonNormal: 'Оценка нейтральная — оставьте текущий уровень.',
        smartContextReasonAlreadyLow: 'Уровень уже минимальный.',
        smartContextReasonAlreadyHigh: 'Уровень уже достаточный для сложной задачи.',
        smartContextReasonDisabled: 'SecContext выключен.',
        smartContextReasonReasoningOff: 'Совет reasoning effort выключен: SecContext не меняет reasoning и совместим с «Защитой ядра».',
        smartContextReasonCore: 'В «Защите ядра» отключите совет reasoning, чтобы включить SecContext.',
        smartContextReasonUnsupported: 'У модели нет вариантов reasoning effort.',
        smartContextReasonUnavailable: 'Сервис выбора модели пока недоступен.',
        smartContextReasonNoText: 'Недостаточно текста для оценки.',
        smartContextApply: 'Применить',
        smartContextApplying: 'Применяю…',
        smartContextApplied: 'Применено: {effort}',
        smartContextApplyFailed: 'Не удалось применить: {error}',
        smartContextApplyNote: 'Меняется только reasoning effort, не модель.',
        smartContextGoalTitle: 'Цель задачи',
        smartContextGoalAuto: 'авто',
        smartContextGoalUser: 'задана вручную',
        smartContextGoalPlaceholder: 'Цель текущей задачи…',
        smartContextGoalSave: 'Сохранить цель',
        smartContextGoalSaving: 'Сохранение…',
        smartContextGoalReset: 'Сбросить на авто',
        smartContextGoalSaved: 'Цель сохранена.',
        smartContextGoalFailed: 'Не удалось сохранить цель: {error}',
        smartContextGoalEmpty: 'Цель пока не определена.',
        smartContextEffect: 'Reasoning-токены за сессию: {reasoning} · выход: {output}',
        smartContextEffectLastStep: 'Последний шаг: {tokens} reasoning-токенов',
        smartContextLastAction: 'Последнее действие: {action}',
        smartContextLastInjection: 'Якорь цели: {status}',
        smartContextAnchorOn: 'включён',
        smartContextAnchorOff: 'выключен',
        smartContextActionApply: 'применён effort',
        smartContextActionSetGoal: 'цель изменена',
        smartContextActionResetGoal: 'цель сброшена на авто',
        smartContextActionInject: 'якорь цели добавлен',
        smartContextActionNone: 'действий пока нет',
        smartContextMenuAria: 'SecContext',
        smartContextToggleOn: 'SecContext: вкл',
        smartContextToggleOff: 'SecContext: выкл',
        smartContextOnOption: 'SecContext вкл',
        smartContextOffOption: 'SecContext выкл',
        smartContextMenuTitle: 'SecContext',
        smartContextMenuHint: 'Только совет по reasoning effort и напоминание цели.',
        smartContextMenuControlHint: 'Подробности и цель — в «Контроле».',
        smartContextMenuApplyEffort: 'Применить: {effort}',
        smartContextMenuLoading: 'Оцениваю запрос…',
        smartContextMenuError: 'Ошибка SecContext',
        smartContextToggleFailed: 'Не удалось сохранить настройку: {error}',
        smartContextDockTitle: 'SecContext',
        smartContextDockText: 'Сейчас: {model} · {current} → рекомендуется {recommended}',
        smartContextDockTextNoModel: 'Рекомендуется: {recommended}',
        smartContextDockDismiss: 'Скрыть рекомендацию',
        smartContextErrorInvalid: 'Некорректный запрос.',
        smartContextErrorDisabled: 'SecContext выключен.',
        smartContextErrorCore: 'Режим защиты ядра включён.',
        smartContextErrorReasoningOff: 'Совет reasoning effort выключен в настройках SecContext.',
        smartContextErrorUnavailable: 'Сервис выбора модели недоступен.',
        smartContextErrorUnsupportedEffort: 'Этот reasoning effort недоступен для текущей модели.',
        smartContextErrorInvalidGoal: 'Цель слишком длинная или некорректная.',
        notifyContextPressure: 'Уведомлять о давлении контекста',
        notifyContextPressureDesc: 'Предупреждать в чате при достижении порога.',
        autoCompactLabel: 'Автоматически сжимать',
        autoCompactDesc: 'Сжимать в простое при достижении порога. Выкл. — только предупреждение и кнопка.',
        statsDisclosureTitle: 'Статистика',
        statsDisclosureSummary: 'Шаги, кеш, бюджеты, выводы, повторы и субагенты.',
        statsShow: 'Показать статистику',
        statsHide: 'Скрыть статистику',
        statsDetach: 'Открепить статистику',
        statsDetachedNotice: 'Статистика открыта слева; «Контроль» остался справа.',
        statsDetachFailed: 'Не удалось открыть левую колонку статистики.',
        statsPanelTitle: 'Статистика контроля',
        statsPanelSubtitle: 'Метрики текущего чата, обновляются автоматически.',
        statsLoading: 'Загрузка статистики…',
        smartModesMenu: 'SMART Mode', smartContextGroup: 'SecContext', smartModeGroup: 'SmartECO',
        smartBack: 'Назад', smartPowerLabel: 'Включение', smartPolicyMenuLabel: 'Режимы политик',
        smartPowerOn: 'Включено', smartPowerOff: 'Выключено', smartEnableOption: 'Включить', smartDisableOption: 'Выключить',
        reasoningOffLabel: 'Off', reasoningOffAria: 'Отключить рассуждения для текущей модели',
        reasoningOffFailed: 'Не удалось отключить рассуждения: {error}',
        smartContextModeOff: 'Выключен', smartContextModeAuto: 'Автоматический', smartContextModeEconomy: 'Экономия контекста', smartContextModeWork: 'Рабочий', smartContextModeFull: 'Полный контекст', smartContextModeManual: 'Ручной',
        smartModeOff: 'Выключен', smartModeAuto: 'Автоматический', smartModeMaxSavings: 'Максимальная экономия', smartModeBalanced: 'Сбалансированный', smartModeQuality: 'Приоритет качества', smartModeManual: 'Ручной',
        smartModeEnableError: 'Не удалось включить SmartECO: {error}',
        controlOutputsTitle: 'Сохранённые выводы',
        controlOutputsStats: 'Сокращено выводов: {trimmed}; сохранено символов: {saved}',
        controlOutputsLast: 'Последний файл: {file}',
        controlOutputsOversize: 'Последний крупный вывод: {tool}, {chars} симв. — {action}',
        controlOutputsOversizeTrimmed: 'сокращён',
        controlOutputsOversizeKept: 'оставлен целиком',
        controlOutputsNone: 'Пока ничего не сокращалось',
        controlCoreModeOn: 'Защита ядра включена',
        controlCoreModeOff: 'Обычный режим',
        controlAlertBudgetTurnTitle: 'Бюджет хода',
        controlAlertBudgetTurnText: 'Ход: {cost} из порога {limit}.',
        controlAlertBudgetSessionTitle: 'Бюджет сессии',
        controlAlertBudgetSessionText: 'Сессия: {cost} из порога {limit}.',
        controlAlertBudgetTurnTokensTitle: 'Лимит токенов хода',
        controlAlertBudgetTurnTokensText: 'Ход: {tokens} токенов (лимит {limit}).',
        controlAlertBudgetSessionTokensTitle: 'Лимит токенов сессии',
        controlAlertBudgetSessionTokensText: 'Сессия: {tokens} токенов (лимит {limit}).',
        controlAlertContextTitle: 'Контекст заполняется',
        controlAlertContextText: 'Занято {percent} окна ({used} / {window}). Предупреждение с {warn}; сжатие с {compact}.',
        controlAlertContextCompactText: 'Занято {percent} окна ({used} / {window}) — пора сжимать (порог {compact}).',
        controlAlertLoopTitle: 'Повторяющиеся вызовы',
        controlAlertLoopText: 'Инструмент {tool} повторён {count} раз подряд (порог {threshold}).',
        controlAlertSubagentCallsTitle: 'Лимит вызовов субагента',
        controlAlertSubagentCallsText: 'Субагент {name}: {calls} вызовов (лимит {limit}).',
        controlAlertSubagentCostTitle: 'Бюджет субагента',
        controlAlertSubagentCostText: 'Субагент {name}: {cost} (порог {limit}).',
        controlAlertSubagentPeakTitle: 'Субагенты в пик',
        controlAlertSubagentPeakText: 'Пик ×2: субагенты дороже обычного.',
        controlAlertStoppedTitle: 'Работа остановлена',
        controlAlertStoppedText: 'Причина: {detail}.',
        controlAlertHandoffTitle: 'Нужен ручной запуск',
        controlAlertHandoffBuildText: 'Скрипт: {launcher}. Лог: {log}. Запустите вручную и сообщите DSH.',
        controlAlertHandoffChecksText: 'Скрипт: {launcher}. Лог: {log}. Сводка: {summary}. Запустите вручную и сообщите DSH.',
        controlHandoffTitle: 'Ручной запуск',
        controlHandoffKindBuild: 'Тяжёлая сборка/рендер',
        controlHandoffKindChecks: 'Проверки',
        controlHandoffLauncher: 'Лаунчер: {path}',
        controlHandoffLog: 'Полный лог: {path}',
        controlHandoffSummary: 'Сводка: {path}',
        controlHandoffCopy: 'Скопировать путь',
        controlHandoffCopied: 'Путь скопирован',
        controlHandoffHint: 'Запустите скрипт вручную и передайте лог агенту.',
        handoffBannerTitle: 'Контекст заполняется',
        handoffBannerText: 'Занято {percent} окна ({used} / {window}). Начните новый чат с памятью или сожмите текущий контекст.',
        handoffBannerTextCompact: 'Занято {percent} окна ({used} / {window}) — пора выбрать: новый чат с памятью или сжатие.',
        handoffGo: 'Перейти',
        handoffCompact: 'Сжать контекст',
        handoffCompacting: 'Сжимаю…',
        handoffBannerDismiss: 'Скрыть предложение',
        handoffDialogTitle: 'Новый чат с памятью',
        handoffDialogIntro: 'В новый чат в том же проекте перейдёт готовый контекст. Новый запрос к модели для суммирования не создаётся.',
        handoffSummaryTitle: 'Краткая сводка',
        handoffSummaryCompaction: 'Источник: готовая сводка DSH compaction.',
        handoffSummaryAssistant: 'Готовая сводка DSH не найдена. Переносится последний ответ ассистента; новый LLM-запрос не выполнялся.',
        handoffSummaryNone: 'Готовой сводки нет — в истории не найден текст ответа ассистента.',
        handoffPathsTitle: 'Файлы и пути ({count})',
        handoffPathsMore: '…и ещё {count}',
        handoffNoPaths: 'Пути к файлам не найдены.',
        handoffTasksTitle: 'Незавершённые задачи ({count})',
        handoffNoTasks: 'Активных задач нет.',
        handoffTaskRoot: 'Текущий чат',
        handoffTaskSubagent: 'Субагент {name}',
        handoffTaskMissing: 'текст задачи не найден в журнале; идентификатор чата сохранён',
        handoffPromptTitle: 'Исходный запрос пользователя — без изменений',
        handoffStopWarningTitle: 'Будут остановлены активные задачи',
        handoffStopWarningText: 'Текущий ответ и активные субагенты ({count}) будут остановлены после подтверждения. Их задачи уже включены в перенос. Отменить переход можно до нажатия «Перейти».',
        handoffExternalWarning: 'Среди активных есть внешние субагенты, которых DSH не может гарантированно остановить. Переход заблокирован, чтобы не оставить фоновую работу.',
        handoffPreviewLoading: 'Собираю память…',
        handoffCancel: 'Отмена',
        handoffConfirm: 'Перейти и остановить',
        handoffConfirming: 'Останавливаю и перехожу…',
        handoffAfterGo: 'Чат создан. Открываю…',
        handoffOpenFailed: 'Чат создан ({id}), но не открылся автоматически. Откройте его в списке чатов.',
        handoffPreviewFailed: 'Не удалось собрать память для перехода: {error}',
        handoffNoPrompt: 'В этом чате нет сообщения пользователя, которое можно перенести без изменений.',
        handoffBusyError: 'Перенос уже выполняется.',
        handoffSummaryIncomplete: 'Список активных задач изменился во время подготовки. Переход отменён; повторите попытку.',
        handoffStopFailed: 'Не удалось гарантированно остановить активные задачи ({detail}). Новый чат не создан.',
        handoffExternalActive: 'Активные внешние субагенты не могут быть гарантированно остановлены. Новый чат не создан.',
        handoffCreateUnavailable: 'DSH не предоставил API создания сессии и отправки сообщения. Новый чат не создан.',
        handoffCreateFailed: 'Не удалось создать новый чат: {detail}',
        handoffPromptFailed: 'Чат создан, но первое сообщение не отправлено: {detail}',
        handoffDialogClose: 'Закрыть',
        optionOff: 'выкл.', optionWarn: 'предупреждать', optionStop: 'останавливать', optionAllow: 'разрешать', optionDeny: 'запрещать', optionAdvise: 'советовать', optionAuto: 'авто', optionBat: 'BAT', optionPs1: 'PS1', optionCmd: 'CMD',
        budgetModeLabel: 'Режим бюджетов',
        budgetModeDesc: 'off — не останавливать; stop — останавливать. Уведомления — в «Прогнозе».',
        turnWarnCnyLabel: 'Порог хода, ¥',
        turnStopCnyLabel: 'Стоп хода, ¥',
        sessionWarnCnyLabel: 'Порог сессии, ¥',
        sessionStopCnyLabel: 'Стоп сессии, ¥',
        tokenLimitsEnabledLabel: 'Учитывать лимиты в токенах',
        tokenLimitsEnabledDesc: 'Сырые токены включают cacheRead. Обычно лучше не включать.',
        turnStopTokensLabel: 'Лимит токенов хода',
        sessionStopTokensLabel: 'Лимит токенов сессии',
        contextWarnRatioLabel: 'Предупреждение о контексте, % окна',
        contextCompactRatioLabel: 'Порог сжатия, % окна',
        compactModeLabel: 'Контекст: режим',
        compactModeDesc: 'off — выкл.; warn — предупреждать; auto — сжимать в простое.',
        toolOutputModeLabel: 'Сокращать большие выводы',
        toolOutputModeDesc: 'Большие выводы: начало и конец в контекст, полный файл сохраняется.',
        toolOutputWarnCharsLabel: 'Порог предупреждения, символов',
        toolOutputMaxCharsLabel: 'Максимум символов вывода',
        toolOutputMaxLinesLabel: 'Максимум строк вывода',
        readRequireRangeLabel: 'Требовать offset/limit для больших файлов',
        readRequireRangeDesc: 'Файлы больше ~200 КБ нужно читать частями.',
        loopPolicyLabel: 'Режим повторяющихся вызовов',
        loopPolicyDesc: 'off — не блокировать; deny — блокировать повтор. Уведомление — в «Прогнозе».',
        loopRepeatThresholdLabel: 'Порог повторов подряд',
        subagentsEnabledLabel: 'Ограничения субагентов',
        subagentsEnabledDesc: 'Общий переключатель лимитов и запрета в пик. Выключено — плагин не ограничивает субагентов.',
        subagentMaxCallsLabel: 'Лимит вызовов на субагента',
        subagentWarnCnyLabel: 'Порог стоимости субагента, ¥',
        subagentStopCnyLabel: 'Стоп субагента, ¥',
        subagentPeakPolicyLabel: 'Субагенты в пик',
        subagentPeakPolicyDesc: 'allow — разрешать; deny — запрещать в пик ×2. Уведомление — в «Прогнозе».',
        notifySubagentPeak: 'Уведомлять о субагентах в пик',
        notifySubagentPeakDesc: 'Предупреждать в чате о субагентах в пик.',
        subagentBuiltinHintShort: 'Параллельность и глубина — в DSH: Plugins → Subagent (обычно 3 и 1).',
        coreModeLabel: 'Защита ядра (core mode)',
        coreModeDesc: 'Экономия работает, лимиты — не ниже «Приоритета качества». Модель и reasoning не меняются.',
        handoffSection: 'Ручной запуск сборок и проверок',
        handoffHeavyRunLabel: 'Тяжёлые сборки/рендеры — вручную',
        handoffHeavyRunDesc: 'Не запускать сборки/рендеры; плагин создаст скрипт для ручного запуска.',
        handoffChecksLabel: 'Проверки/тесты/линтеры — вручную',
        handoffChecksDesc: 'Не запускать проверки; плагин создаст скрипт с логом и сводкой.',
        handoffLauncherLabel: 'Тип лаунчера',
        handoffLauncherDesc: 'bat — .ps1 + .bat; ps1 — только .ps1; cmd — .ps1 + .cmd.',
        heavyCommandPatternsLabel: 'Доп. паттерны тяжёлых команд',
        heavyCommandPatternsDesc: 'Через запятую или с новой строки. Без учёта регистра.',
        checksCommandPatternsLabel: 'Доп. паттерны проверок',
        checksCommandPatternsDesc: 'Через запятую или с новой строки. Например, свои verify-скрипты.',
        calls: 'Вызовов модели: {observed} → ожидается {expected}',
        riskOk: 'В пределах баланса',
        riskUnknown: 'Баланс не проверен',
        complexitySimple: 'один короткий ответ',
        complexityNormal: 'короткий ответ',
        complexityStandard: 'запрос с действиями',
        complexityComplex: 'крупная задача',
        complexityChain: 'длинная цепочка: план / аудит / делегирование',
        complexityBackground: 'фоновые субагенты',
        complexityLine: 'Профиль запроса: {profile}',
        subagentsTitle: 'Субагенты',
        subagentsActiveBadge: 'активно: {count}',
        subagentsIdleBadge: 'всего: {count}',
        subagentsSession: 'Расход субагентов за сессию: {cost}',
        subagentsMeta: 'Токенов: {tokens} · вызовов: {calls} · потомков: {count}',
        subagentsCurrent: 'В текущем запросе: уже {spent} · осталось по прогнозу {future}',
        subagentsBackground: 'Фоновые субагенты в прогнозе: {cost}',
        subagentsExternalUnsupported: 'Внешние субагенты без локального журнала не оценены: {count}.',
        subagentsReadErrors: 'Не удалось прочитать часть ветвей субагентов: {count}.',
        sessionSpentSubagents: 'За сессию (с субагентами)',
        riskIncrease: 'Высокий ожидаемый расход',
        riskReserve: 'Запас не обеспечен',
        riskExceed: 'Прогноза недостаточно для оплаты',
        sessionSpent: 'За сессию',
        sessionSpentMeta: 'Токенов: {tokens}, вызовов: {calls}',
        historyTitle: 'История запросов',
        historyEmpty: 'Запросов пока нет.',
        historyLoading: 'Загрузка истории…',
        historyLoadError: 'Не удалось загрузить историю',
        historyRetry: 'Повторить',
        historyTotal: 'Запросов: {total}',
        historyRefresh: 'Обновить историю',
        historyRowMeta: '{cost} · {tokens} токенов · {calls} вызовов',
        historySubBadge: 'субагенты: {count} · +{cost}',
        historySubTitle: 'Субагенты: {count} · {tokens} токенов · {calls} вызовов',
        backgroundForecast: 'Фоновые субагенты',
        historyRunning: 'выполняется',
        historyDone: 'завершён',
        historyMeta: 'Токенов: {tokens} · вызовов: {calls}',
        settingsTitle: 'Уведомление о повышении',
        warnIncrease: 'Предупреждать о повышении',
        warnIncreaseDesc: 'Предупреждение в чате, когда прогноз превышает порог.',
        thresholdLabel: 'Порог повышения, ¥',
        thresholdHint: 'По умолчанию 2.5 ¥',
        warnExceed: 'Предупреждать о превышении',
        warnExceedDesc: 'Предупреждение, когда прогноз больше баланса.',
        useReserve: 'Учитывать запас',
        useReserveDesc: 'Учитывать резерв при проверке баланса.',
        reserveLabel: 'Запас, ¥',
        notifyEach: 'Уведомлять о каждом запросе',
        notifyEachDesc: 'Показывать прогноз в чате на каждый новый запрос.',
        notifySessionBudget: 'Уведомлять о бюджете сессии',
        notifySessionBudgetDesc: 'Предупреждать, когда расход сессии достиг порога.',
        notifyTurnBudget: 'Уведомлять о бюджете хода',
        notifyTurnBudgetDesc: 'Предупреждать, когда расход хода достиг порога.',
        notifyLoop: 'Уведомлять о повторах вызовов',
        notifyLoopDesc: 'Предупреждать о повторах вызовов подряд.',
        agentChronology: 'Агент ведёт хронологию расходов',
        agentChronologyDesc: 'Агент записывает итог и стоимость запроса. Тратит токены.',
        notificationsTitle: 'Уведомления',
        notificationsHint: 'Уведомления не зависят от SmartECO. Правила — в «Контроле».',
        warnPeak: 'Предупреждать, когда off-peak не активен',
        warnPeakDesc: 'Предупреждать в пиковые часы (цены ×2).',
        saved: 'Настройки сохранены',
        saving: 'Сохранение…',
        unsaved: 'Число изменено — нажмите Enter или покиньте поле.',
        saveFailed: 'Не удалось сохранить настройки',
        invalidNumber: 'Введите неотрицательное число.',
        chronologyTitle: 'Хронология расходов',
        chronologyEnabled: 'Агент ведёт хронологию: включено.',
        chronologyDisabled: 'Хронология выключена. Включите «{label}» на вкладке «Прогноз».',
        chronologyEmptyEnabled: 'Записей пока нет. Они появятся после завершения запросов.',
        chronologyEmptyDisabled: 'Записей нет.',
        chronologyAgentTag: 'записал агент',
        chronologyEntryMeta: 'Токенов: {tokens} · Стоимость: {cost}',
        chronologySubagentCost: 'В том числе субагенты: {cost}',
        chronologyBalanceAfter: 'Баланс по последнему снимку: {value}',
        chronologyCostNote: 'Стоимость на момент записи, без финального ответа. Баланс из кэша до 30 с.',
        chronologyOnShort: 'включено',
        chronologyOff: 'выкл.',
        clearChronology: 'Очистить хронологию',
        clearConfirm: 'Подтвердить очистку',
        cancel: 'Отмена',
        sessionInput: 'Вход: {tokens}',
        sessionOutput: 'Выход: {tokens}',
        dockAria: 'Предупреждения о расходе токенов',
        dismissNotice: 'Закрыть уведомление',
        noticeTitle: 'Прогноз расхода',
        noticeWithBalance: 'Новый запрос: ориентировочно {cost} ({percent} баланса), около {tokens} токенов.',
        noticeNoBalance: 'Новый запрос: ориентировочно {cost}, около {tokens} токенов.',
        increaseTitle: 'Прогноз расходов вырос',
        increaseFirstText: 'Прогноз — {cost}, выше порога {threshold}.',
        increaseRepeatText: 'Прогноз вырос: {prev} → {cost}. Порог {threshold} превышен.',
        exceedTitle: 'Недостаточно средств',
        exceedText: 'Прогноз задачи — {cost}, баланс — {balance}. Не хватает {shortfall}.',
        exceedReserveText: 'Нужно {cost} + резерв {reserve}, баланс {balance}. Не хватает {shortfall}.',
        reserveShortTitle: 'Запас не обеспечен',
        reserveShortText: 'Останется {remaining} — меньше резерва {reserve}. Не хватает {shortfall}.',
        peakWarnTitle: 'Сейчас пик — off-peak не активен',
        peakWarnText: 'Действует двойной тариф. До off-peak осталось {remaining}.',
        peakWarnTextNoTime: 'Действует двойной тариф: off-peak сейчас не активен.',
        dismissFailed: 'Не удалось закрыть уведомление',
        clearing: 'Очистка…',
        noPromptText: '(без текста запроса)',
      },
      en: {
        title: 'Spending forecast',
        subtitle: 'Estimated task cost against your DeepSeek balance',
        guide: 'Token spending forecast and balance',
        refresh: 'Refresh balance',
        refreshing: 'Refreshing…',
        loading: 'Loading forecast…',
        loadError: 'Could not load the forecast',
        tabForecast: 'Forecast',
        tabHistory: 'History',
        tabChronology: 'Chronology',
        tabPeak: 'Peak period',
        tabControl: 'Control',
        balance: 'DeepSeek balance',
        balanceRecharge: 'Main: {value}',
        balanceBonus: 'Bonus: {value}',
        balanceUpdated: 'updated at {time}',
        balanceLoading: 'Loading balance…',
        balanceSignedOut: 'Sign in to DeepSeek to see your balance and warnings.',
        balanceFailed: 'Could not refresh the balance.',
        balanceStale: 'stale data',
        balanceUnsupported: 'Only a CNY (yuan) wallet is supported.',
        balanceUnknown: 'Balance unknown',
        currentForecast: 'Forecast for the current request',
        pendingForecast: 'New request · waiting to start',
        noCurrentTitle: 'No active request',
        noCurrentDesc: 'Send a message to see its forecast here.',
        forecastEstimate: 'Approximately',
        forecastRange: 'Range: {low} – {high}',
        tokensForecast: 'Forecast tokens: {tokens}',
        percentBalance: '{percent} of balance',
        remainingAfter: 'Left after the task: {value}',
        shortfall: 'Short by: {value}',
        reserveGap: 'Short by this much to cover the reserve: {value}',
        balanceUnavailable: 'Balance unavailable',
        spentNow: 'Spent so far',
        remainingForecast: 'Remaining estimate',
        model: 'Model',
        tariff: 'Tariff',
        tariffPeak: 'peak',
        tariffOffpeak: 'off-peak',
        peakUntilOffpeak: 'Until off-peak:',
        peakUntilPeak: 'Until peak:',
        peakStatusPeak: 'PEAK',
        peakStatusOffpeak: 'OFF-PEAK',
        peakNowDescPeak: 'Peak tariff: prices ×2.',
        peakNowDescOffpeak: 'Off-peak: base prices.',
        peakHolidayNote: 'Chinese public holiday: {name} — off-peak all day.',
        peakWeekendNote: 'Weekend in China — off-peak all day.',
        peakWorkdayNote: 'Regular working day in China.',
        peakWorkday: 'working day',
        peakBeijingZone: 'Beijing · UTC+8',
        peakMoscowZone: 'Moscow · UTC+3',
        peakCurrent: 'Current tariff',
        peakScheduleTitle: 'Next 7 days',
        peakScheduleHint: 'Off-peak windows only. Weekends and Chinese holidays are off-peak all day.',
        peakOffpeakFixedTitle: 'Nearest off-peak window (Mon–Fri)',
        peakOffpeakAllDayNote: 'Weekends and Chinese public holidays are off-peak all day.',
        peakOffpeakAllDay: 'OFF-PEAK all day',
        peakWeekend: 'weekend',
        peakHoliday: 'holiday: {name}',
        peakBeijingShort: 'Beijing',
        peakMoscowShort: 'Moscow',
        peakCalendarTitle: 'Chinese holidays',
        peakCalendarSourceNetwork: 'Calendar updated from the internet: {time}',
        peakCalendarSourceCache: 'Using the saved calendar: {time}',
        peakCalendarSourceBundled: 'Using the built-in calendar',
        peakCalendarError: 'Calendar refresh failed; using the saved or built-in copy.',
        peakCalendarRefreshNote: 'Updates at DSH start and every 6 hours; offline uses the cache.',
        peakCalendarNote: 'Weekends and Chinese holidays are off-peak all day.',
        peakCalendarYears: 'Years in the calendar: {years}',
        peakUpcomingTitle: 'Upcoming holidays',
        peakNoUpcoming: 'No upcoming holidays.',
        peakUnavailable: 'Tariff data is not available yet.',
        controlSettingsTitle: 'Control settings',
        budgetSection: 'Budgets',
        compactSection: 'Context',
        outputsSection: 'Outputs and reads',
        loopSection: 'Repeats and loops',
        subagentSection: 'Subagents',
        smartSection: 'SmartECO and core protection',
        controlWarningsTitle: 'Active warnings',
        controlNoWarnings: 'No warnings',
        controlUnavailable: 'Control data is not available yet.',
        controlContextTitle: 'Context pressure',
        controlContextUsed: 'Used: {used} / {window} ({percent})',
        controlContextNoWindow: 'Used: {used} tokens; window unknown',
        controlContextUnavailable: 'Context pressure is not available yet',
        controlContextWarnThreshold: 'Warning: {percent}',
        controlContextCompactThreshold: 'Compaction: {percent}',
        controlCompactButton: 'Compact now',
        controlCompacting: 'Compacting…',
        controlCompactHint: 'A separate paid request, like /compact. It waits until the reply finishes.',
        controlCompactDone: 'Compaction finished; about {tokens} tokens freed.',
        controlCompactForcedDone: 'Forced compaction finished; about {tokens} tokens freed.',
        controlCompactNothing: 'Nothing to compact: the chat has no message history.',
        controlCompactTooSmall: 'DSH could not make a summary shorter than the current context — nothing left to compact here.',
        controlCompactScheduled: 'Compaction scheduled: it will start as soon as the current response finishes.',
        controlCompactFailed: 'Could not compact: {error}',
        controlStepsTitle: 'Steps and cost',
        controlLastStep: 'Last step: {cost} · {tokens} tokens',
        controlLastStepEmpty: 'Step cost is not known yet',
        controlAverageStep: 'Average step cost: {cost}',
        controlCallsCount: 'Model calls: {count}',
        controlCacheTitle: 'Cache',
        controlCacheHit: 'Cache hit: {percent}',
        controlCacheRead: 'From cache: {tokens}',
        controlCacheMiss: 'New input: {tokens}',
        controlCacheWrite: 'Cache write: {tokens}',
        controlCacheOutput: 'Output: {tokens}',
        controlTopOutputsTitle: 'Top tool outputs',
        controlTopOutputsEmpty: 'No tool outputs yet',
        controlTopOutputRow: '{name}: {chars} chars / {lines} lines ({results} calls)',
        controlLoopTitle: 'Repeated calls',
        controlLoopNow: 'Current streak: {count} (threshold {threshold})',
        controlLoopMax: 'Max streak: {count}',
        controlLoopNone: 'No consecutive repeats',
        controlBudgetsTitle: 'Budgets',
        controlTurnBudget: 'Turn: {cost} · threshold {limit}',
        controlSessionBudget: 'Session: {cost} · threshold {limit}',
        controlBudgetOff: 'Budget warnings are off',
        controlTokenBudget: 'Tokens: turn {turn}, session {session}',
        controlSubagentsTitle: 'Subagents',
        controlSubagentsNone: 'No subagents',
        controlSubagentRow: '{name}: {calls} calls, {cost}{active}',
        controlSubagentActive: ' · active',
        controlSubagentOverCalls: ' · call limit',
        controlSubagentWarnCost: ' · cost threshold',
        controlSubagentLimits: 'Call limit: {calls} · warning from {cost}',
        controlSubagentDisabled: 'Subagent controls are off',
        controlSubagentBuiltinHint: 'Parallelism and depth: DSH → Plugins → Subagent.',
        integrationTitle: 'Интеграция DSH', integrationConnected: 'Обязательная служба хоста обнаружена', integrationDegraded: 'Обязательная служба хоста недоступна', integrationUnverified: 'Сквозная проверка в работающем DSH не проводилась', integrationVerified: 'Проверка реальной сессии и хранилища пройдена', integrationSamples: 'Сохранённые замеры Benchmark',
        benchmarkTitle: 'A/B Benchmark',
        benchmarkMeasured: 'Measured data for the current session',
        benchmarkEvidence: 'Source: provider usage',
        benchmarkNoUsage: 'No actual provider usage data yet',
        benchmarkInput: 'Input tokens',
        benchmarkOutput: 'Output tokens',
        benchmarkReasoning: 'Reasoning tokens',
        benchmarkCache: 'Cache read / write',
        benchmarkCalls: 'Calls with usage',
        benchmarkCost: 'Verified cost',
        benchmarkNoPair: 'A/B comparison unavailable: no saved control cohort.',
        benchmarkEstimateOnly: 'Estimated data is not treated as proof of savings.',
        benchmarkTaskKey: 'Matched task key', benchmarkQualityScore: 'Quality score (1–5, optional)', benchmarkVariant: 'Sample type', benchmarkBaseline: 'Baseline', benchmarkOptimized: 'Optimized', benchmarkSave: 'Save current session sample', benchmarkSaved: 'Sample saved', benchmarkDuplicate: 'This sample is already saved; no duplicate was created.', benchmarkSaveError: 'Could not save sample', benchmarkPairs: 'Matched tasks', benchmarkNoPairs: 'No matched baseline/optimized pairs yet.', benchmarkInputSaving: 'Input token savings', benchmarkCostSaving: 'Provider cost savings', benchmarkFullSaving: 'Full task cost savings', benchmarkCacheDelta: 'Cache Hit change', benchmarkQuality: 'Quality delta (score points)', benchmarkFullCostUnavailable: 'Full task cost is shown only when provider, subagent and compaction costs are verified. Unknown costs are never treated as zero.', benchmarkModelMatched: 'same model set', benchmarkModelMismatch: 'model unverified/mismatch', benchmarkClear: 'Clear samples', benchmarkSamples: 'Saved samples',
        controlSmartTitle: 'SmartECO',
        smartDescription: 'Protects against overspend and saves tokens for the task.',
        adaptiveControllerLabel: 'Adaptive controller', adaptiveControllerDesc: 'Changes the profile by task complexity and rolls back on errors. No extra model calls.',
        smartProfileLabel: 'Optimization profile', smartProfileDesc: 'Automatic policies set all control values. Manual keeps yours.',
        profileAuto: 'Automatic', profileMaxSavings: 'Maximum savings', profileBalanced: 'Balanced', profileQuality: 'Quality first', profileManual: 'Manual',
        dynamicProfile: 'Recalculate thresholds dynamically',
        dynamicProfileDesc: 'Recalculate limits from spend history on DSH start, mode switch and new spending.',
        outputTokenBudgetLabel: 'Approximate output budget (tokens)',
        smartButtonEnable: 'Enable SmartECO',
        smartButtonRecalc: 'Recalculate SmartECO',
        smartButtonBusy: 'Scanning chats…',
        smartButtonDisabling: 'Turning off SmartECO…',
        smartButtonDisable: 'Turn off SmartECO',
        smartEnabledBadge: 'SmartECO is on',
        smartDisabledBadge: 'Normal settings',
        smartAppliedNotice: 'SmartECO is on: limits are based on your spending.',
        smartPolicyAppliedNotice: 'SmartECO enabled: the selected policy preset was applied.',
        smartManualNotice: 'SmartECO enabled in manual mode: your numbers were preserved.',
        smartDisabledNotice: 'SmartECO is off; the current limits are kept.',
        smartApplyFailed: 'Could not enable SmartECO: {error}',
        smartReportSummary: 'Chats: {sessions} ({roots} main, {children} subagent), turns: {turns}.',
        smartReportDate: 'Calculated at {time}',
        smartReportThresholds: 'Turn: {turnWarn} / stop {turnStop} · Session: {sessionWarn} / stop {sessionStop}',
        smartReportSubagent: 'Subagent: {calls} calls; warning {warn}, stop {stop}',
        coreInlineLabel: 'Core protection',
        coreInlineDesc: 'Savings stay on with Quality-first minimums. Model and reasoning stay unchanged.',
        controlSmartContextTitle: 'SecContext',
        smartContextDescription: 'Suggests reasoning effort and reminds the agent of the goal. On or off.',
        smartContextStatusOn: 'SecContext is on',
        smartContextStatusOff: 'SecContext is off',
        smartModeStatusOn: 'SmartECO is on',
        smartModeStatusOff: 'SmartECO is off',
        smartContextEnabledLabel: 'SecContext',
        smartContextEnabledDesc: 'Reasoning advice and goal anchor. In core protection, advice must be off.',
        smartContextReasoningLabel: 'Advise on reasoning effort',
        smartContextReasoningDesc: 'Show the advice and Apply button. Off keeps reasoning unchanged.',
        smartContextReasoningOn: 'Reasoning-effort advice is on.',
        smartContextReasoningOff: 'Reasoning-effort advice is off — SecContext does not change reasoning.',
        smartContextAnchorLabel: 'Remind the agent of the goal',
        smartContextAnchorDesc: 'A short goal reminder at a step boundary. Once per turn by default.',
        smartContextLoading: 'Smart-context data will appear after the forecast refreshes.',
        smartContextCurrent: 'Now: {model} · {effort}',
        smartContextCurrentUnknown: 'Current model and reasoning effort are not known yet.',
        smartContextEffortDefault: 'default',
        smartContextRecommendation: 'Recommended: {effort}',
        smartContextNoChange: 'Keep the current level',
        smartContextRecommendationOff: 'Reasoning advice is off',
        smartContextReasonSimple: 'Short request without code — reasoning effort can be lowered.',
        smartContextReasonComplex: 'Signs of a complex or coding task — do not lower the level.',
        smartContextReasonNormal: 'Neutral assessment — keep the current level.',
        smartContextReasonAlreadyLow: 'The level is already the lowest.',
        smartContextReasonAlreadyHigh: 'The level is already sufficient for a complex task.',
        smartContextReasonDisabled: 'SecContext is off.',
        smartContextReasonReasoningOff: 'Reasoning-effort advice is off: SecContext does not change reasoning and works with core protection.',
        smartContextReasonCore: 'In core protection, turn off reasoning advice to use SecContext.',
        smartContextReasonUnsupported: 'This model has no reasoning-effort options.',
        smartContextReasonUnavailable: 'The model-selection service is not available yet.',
        smartContextReasonNoText: 'Not enough text to assess.',
        smartContextApply: 'Apply',
        smartContextApplying: 'Applying…',
        smartContextApplied: 'Applied: {effort}',
        smartContextApplyFailed: 'Could not apply: {error}',
        smartContextApplyNote: 'Only reasoning effort changes, not the model.',
        smartContextGoalTitle: 'Task goal',
        smartContextGoalAuto: 'auto',
        smartContextGoalUser: 'set manually',
        smartContextGoalPlaceholder: 'Current task goal…',
        smartContextGoalSave: 'Save goal',
        smartContextGoalSaving: 'Saving…',
        smartContextGoalReset: 'Reset to auto',
        smartContextGoalSaved: 'Goal saved.',
        smartContextGoalFailed: 'Could not save the goal: {error}',
        smartContextGoalEmpty: 'No goal has been detected yet.',
        smartContextEffect: 'Reasoning tokens for the session: {reasoning} · output: {output}',
        smartContextEffectLastStep: 'Last step: {tokens} reasoning tokens',
        smartContextLastAction: 'Last action: {action}',
        smartContextLastInjection: 'Goal anchor: {status}',
        smartContextAnchorOn: 'on',
        smartContextAnchorOff: 'off',
        smartContextActionApply: 'effort applied',
        smartContextActionSetGoal: 'goal changed',
        smartContextActionResetGoal: 'goal reset to auto',
        smartContextActionInject: 'goal anchor added',
        smartContextActionNone: 'no actions yet',
        smartContextMenuAria: 'SecContext',
        smartContextToggleOn: 'SecContext: on',
        smartContextToggleOff: 'SecContext: off',
        smartContextOnOption: 'SecContext on',
        smartContextOffOption: 'SecContext off',
        smartContextMenuTitle: 'SecContext',
        smartContextMenuHint: 'Only reasoning-effort advice and a goal reminder.',
        smartContextMenuControlHint: 'Details and goal are in Control.',
        smartContextMenuApplyEffort: 'Apply: {effort}',
        smartContextMenuLoading: 'Assessing the request…',
        smartContextMenuError: 'Smart-context error',
        smartContextToggleFailed: 'Could not save the setting: {error}',
        smartContextDockTitle: 'SecContext',
        smartContextDockText: 'Now: {model} · {current} → recommended: {recommended}',
        smartContextDockTextNoModel: 'Recommended: {recommended}',
        smartContextDockDismiss: 'Hide this recommendation',
        smartContextErrorInvalid: 'Invalid request.',
        smartContextErrorDisabled: 'SecContext is off.',
        smartContextErrorCore: 'Core protection is enabled.',
        smartContextErrorReasoningOff: 'Reasoning-effort advice is disabled in SecContext settings.',
        smartContextErrorUnavailable: 'The model-selection service is unavailable.',
        smartContextErrorUnsupportedEffort: 'This reasoning effort is not available for the current model.',
        smartContextErrorInvalidGoal: 'The goal is too long or invalid.',
        notifyContextPressure: 'Notify about context pressure',
        notifyContextPressureDesc: 'Warn in chat when the threshold is reached.',
        autoCompactLabel: 'Compact automatically',
        autoCompactDesc: 'Compact when idle at the threshold. Off shows only a warning and the button.',
        statsDisclosureTitle: 'Statistics',
        statsDisclosureSummary: 'Steps, cache, budgets, outputs, repeats and subagents.',
        statsShow: 'Show statistics',
        statsHide: 'Hide statistics',
        statsDetach: 'Detach statistics',
        statsDetachedNotice: 'Statistics opened on the left; Control stays on the right.',
        statsDetachFailed: 'Could not open the left statistics column.',
        statsPanelTitle: 'Control statistics',
        statsPanelSubtitle: 'Current chat metrics, updated automatically.',
        statsLoading: 'Loading statistics…',
        smartModesMenu: 'SMART Mode', smartContextGroup: 'SecContext', smartModeGroup: 'SmartECO',
        smartBack: 'Back', smartPowerLabel: 'On / off', smartPolicyMenuLabel: 'Policies',
        smartPowerOn: 'On', smartPowerOff: 'Off', smartEnableOption: 'Enable', smartDisableOption: 'Disable',
        reasoningOffLabel: 'Off', reasoningOffAria: 'Turn off reasoning for the current model',
        reasoningOffFailed: 'Could not turn off reasoning: {error}',
        smartContextModeOff: 'Off', smartContextModeAuto: 'Automatic', smartContextModeEconomy: 'Context savings', smartContextModeWork: 'Work', smartContextModeFull: 'Full context', smartContextModeManual: 'Manual',
        smartModeOff: 'Off', smartModeAuto: 'Automatic', smartModeMaxSavings: 'Maximum savings', smartModeBalanced: 'Balanced', smartModeQuality: 'Quality priority', smartModeManual: 'Manual',
        smartModeEnableError: 'Could not enable SmartECO: {error}',
        controlOutputsTitle: 'Saved outputs',
        controlOutputsStats: 'Trimmed outputs: {trimmed}; saved chars: {saved}',
        controlOutputsLast: 'Last file: {file}',
        controlOutputsOversize: 'Last large output: {tool}, {chars} chars - {action}',
        controlOutputsOversizeTrimmed: 'trimmed',
        controlOutputsOversizeKept: 'kept intact',
        controlOutputsNone: 'Nothing trimmed yet',
        controlCoreModeOn: 'Core protection is on',
        controlCoreModeOff: 'Normal mode',
        controlAlertBudgetTurnTitle: 'Turn budget',
        controlAlertBudgetTurnText: 'Turn: {cost} against threshold {limit}.',
        controlAlertBudgetSessionTitle: 'Session budget',
        controlAlertBudgetSessionText: 'Session: {cost} against threshold {limit}.',
        controlAlertBudgetTurnTokensTitle: 'Turn token limit',
        controlAlertBudgetTurnTokensText: 'Turn: {tokens} tokens (limit {limit}).',
        controlAlertBudgetSessionTokensTitle: 'Session token limit',
        controlAlertBudgetSessionTokensText: 'Session: {tokens} tokens (limit {limit}).',
        controlAlertContextTitle: 'Context is filling up',
        controlAlertContextText: 'Using {percent} of the window ({used} / {window}). Warning from {warn}; compaction from {compact}.',
        controlAlertContextCompactText: 'Using {percent} of the window ({used} / {window}) - time to compact (threshold {compact}).',
        controlAlertLoopTitle: 'Repeated calls',
        controlAlertLoopText: 'Tool {tool} repeated {count} times in a row (threshold {threshold}).',
        controlAlertSubagentCallsTitle: 'Subagent call limit',
        controlAlertSubagentCallsText: 'Subagent {name}: {calls} calls (limit {limit}).',
        controlAlertSubagentCostTitle: 'Subagent budget',
        controlAlertSubagentCostText: 'Subagent {name}: {cost} (threshold {limit}).',
        controlAlertSubagentPeakTitle: 'Subagents at peak',
        controlAlertSubagentPeakText: 'Peak ×2: subagents cost more.',
        controlAlertStoppedTitle: 'Work stopped',
        controlAlertStoppedText: 'Reason: {detail}.',
        controlAlertHandoffTitle: 'Manual run required',
        controlAlertHandoffBuildText: 'Script: {launcher}. Log: {log}. Run it manually and tell DSH.',
        controlAlertHandoffChecksText: 'Script: {launcher}. Log: {log}. Summary: {summary}. Run it manually and tell DSH.',
        controlHandoffTitle: 'Manual run',
        controlHandoffKindBuild: 'Heavy build/render',
        controlHandoffKindChecks: 'Checks',
        controlHandoffLauncher: 'Launcher: {path}',
        controlHandoffLog: 'Full log: {path}',
        controlHandoffSummary: 'Summary: {path}',
        controlHandoffCopy: 'Copy path',
        controlHandoffCopied: 'Path copied',
        controlHandoffHint: 'Run the script manually and share the log with the agent.',
        handoffBannerTitle: 'Context is filling up',
        handoffBannerText: 'Using {percent} of the window ({used} / {window}). Start a new chat with memory or compact the current context.',
        handoffBannerTextCompact: 'Using {percent} of the window ({used} / {window}) — choose a new chat with memory or compaction.',
        handoffGo: 'Move',
        handoffCompact: 'Compact context',
        handoffCompacting: 'Compacting…',
        handoffBannerDismiss: 'Dismiss suggestion',
        handoffDialogTitle: 'New chat with memory',
        handoffDialogIntro: 'The prepared context moves into a new chat in the same project. No new model request is made for summarization.',
        handoffSummaryTitle: 'Brief summary',
        handoffSummaryCompaction: 'Source: the existing DSH compaction summary.',
        handoffSummaryAssistant: 'No DSH compaction summary exists. The last assistant answer is carried over; no new LLM request was made.',
        handoffSummaryNone: 'No prepared summary is available — no assistant answer text was found in the history.',
        handoffPathsTitle: 'Files and paths ({count})',
        handoffPathsMore: '…and {count} more',
        handoffNoPaths: 'No file paths were found.',
        handoffTasksTitle: 'Unfinished tasks ({count})',
        handoffNoTasks: 'No active tasks.',
        handoffTaskRoot: 'Current chat',
        handoffTaskSubagent: 'Subagent {name}',
        handoffTaskMissing: 'task text was not found in the log; the chat identifier is preserved',
        handoffPromptTitle: 'Original user prompt — unchanged',
        handoffStopWarningTitle: 'Active work will be stopped',
        handoffStopWarningText: 'The current reply and active subagents ({count}) will be stopped after confirmation. Their tasks are already included in the handoff. You can cancel before pressing Move.',
        handoffExternalWarning: 'Some active subagents are external and cannot be guaranteed to stop through DSH. The move is blocked so no background work is left behind.',
        handoffPreviewLoading: 'Preparing memory…',
        handoffCancel: 'Cancel',
        handoffConfirm: 'Move and stop',
        handoffConfirming: 'Stopping and moving…',
        handoffAfterGo: 'Chat created. Opening…',
        handoffOpenFailed: 'The chat was created ({id}) but did not open automatically. Open it from the chat list.',
        handoffPreviewFailed: 'Could not prepare the handoff memory: {error}',
        handoffNoPrompt: 'This chat has no user message that can be moved unchanged.',
        handoffBusyError: 'A move is already in progress.',
        handoffSummaryIncomplete: 'The active task list changed while preparing. The move was cancelled; try again.',
        handoffStopFailed: 'Could not guarantee that active work stopped ({detail}). No new chat was created.',
        handoffExternalActive: 'Active external subagents cannot be guaranteed to stop. No new chat was created.',
        handoffCreateUnavailable: 'DSH did not expose the session creation and prompt API. No new chat was created.',
        handoffCreateFailed: 'Could not create a new chat: {detail}',
        handoffPromptFailed: 'The chat was created, but its first message was not sent: {detail}',
        handoffDialogClose: 'Close',
        optionOff: 'off', optionWarn: 'warn', optionStop: 'stop', optionAllow: 'allow', optionDeny: 'deny', optionAdvise: 'advise', optionAuto: 'auto', optionBat: 'BAT', optionPs1: 'PS1', optionCmd: 'CMD',
        budgetModeLabel: 'Budget mode',
        budgetModeDesc: 'off - no hard stop; stop - stop on limit. Notifications are in Forecast.',
        turnWarnCnyLabel: 'Turn threshold, ¥',
        turnStopCnyLabel: 'Turn stop, ¥',
        sessionWarnCnyLabel: 'Session threshold, ¥',
        sessionStopCnyLabel: 'Session stop, ¥',
        tokenLimitsEnabledLabel: 'Use token limits',
        tokenLimitsEnabledDesc: 'Raw tokens include cacheRead. Usually keep off.',
        turnStopTokensLabel: 'Turn token limit',
        sessionStopTokensLabel: 'Session token limit',
        contextWarnRatioLabel: 'Context warning, % of window',
        contextCompactRatioLabel: 'Compaction threshold, % of window',
        compactModeLabel: 'Context mode',
        compactModeDesc: 'off - off; warn - warn; auto - compact when idle.',
        toolOutputModeLabel: 'Trim large outputs',
        toolOutputModeDesc: 'Large outputs: head and tail in context, full file saved.',
        toolOutputWarnCharsLabel: 'Warning threshold, chars',
        toolOutputMaxCharsLabel: 'Max output chars',
        toolOutputMaxLinesLabel: 'Max output lines',
        readRequireRangeLabel: 'Require offset/limit for large files',
        readRequireRangeDesc: 'Files over ~200 KB must be read in chunks.',
        loopPolicyLabel: 'Repeated-call policy',
        loopPolicyDesc: 'off - allow repeats; deny - block the next repeat. Alerts are in Forecast.',
        loopRepeatThresholdLabel: 'Repeat threshold',
        subagentsEnabledLabel: 'Subagent controls',
        subagentsEnabledDesc: 'Master switch for limits and the peak-price ban. When off, the plugin does not restrict subagents.',
        subagentMaxCallsLabel: 'Calls limit per subagent',
        subagentWarnCnyLabel: 'Subagent cost threshold, ¥',
        subagentStopCnyLabel: 'Subagent stop, ¥',
        subagentPeakPolicyLabel: 'Subagents at peak',
        subagentPeakPolicyDesc: 'allow - allow; deny - forbid at peak ×2. Notifications are in Forecast.',
        notifySubagentPeak: 'Warn about subagents at peak',
        notifySubagentPeakDesc: 'Warn in chat about subagents at peak.',
        subagentBuiltinHintShort: 'Parallelism and depth are set in DSH: Plugins → Subagent (usually 3 and 1).',
        coreModeLabel: 'Core protection (core mode)',
        coreModeDesc: 'Savings stay on with Quality-first minimums. Model and reasoning stay unchanged.',
        handoffSection: 'Manual runs for builds and checks',
        handoffHeavyRunLabel: 'Heavy builds/renders - manual only',
        handoffHeavyRunDesc: 'Do not run builds/renders; the plugin creates a script to run manually.',
        handoffChecksLabel: 'Checks/tests/linters - manual only',
        handoffChecksDesc: 'Do not run checks; the plugin creates a script with log and summary.',
        handoffLauncherLabel: 'Launcher type',
        handoffLauncherDesc: 'bat - .ps1 + .bat; ps1 - .ps1 only; cmd - .ps1 + .cmd.',
        heavyCommandPatternsLabel: 'Extra heavy-command patterns',
        heavyCommandPatternsDesc: 'Comma- or newline-separated. Case-insensitive.',
        checksCommandPatternsLabel: 'Extra check patterns',
        checksCommandPatternsDesc: 'Comma- or newline-separated. E.g. custom verify scripts.',
        calls: 'Model calls: {observed} → expected {expected}',
        riskOk: 'Within balance',
        riskUnknown: 'Balance not checked',
        complexitySimple: 'one short answer',
        complexityNormal: 'short answer',
        complexityStandard: 'action request',
        complexityComplex: 'large task',
        complexityChain: 'long chain: plan / audit / delegation',
        complexityBackground: 'background subagents',
        complexityLine: 'Request profile: {profile}',
        subagentsTitle: 'Subagents',
        subagentsActiveBadge: 'active: {count}',
        subagentsIdleBadge: 'total: {count}',
        subagentsSession: 'Subagent spend for the session: {cost}',
        subagentsMeta: 'Tokens: {tokens} · calls: {calls} · descendants: {count}',
        subagentsCurrent: 'Current request: spent {spent} · remaining forecast {future}',
        subagentsBackground: 'Background subagents in the forecast: {cost}',
        subagentsExternalUnsupported: 'External subagents without a local log were not priced: {count}.',
        subagentsReadErrors: 'Could not read some subagent branches: {count}.',
        sessionSpentSubagents: 'Session total (with subagents)',
        riskIncrease: 'High expected spending',
        riskReserve: 'Reserve not covered',
        riskExceed: 'Forecast exceeds available funds',
        sessionSpent: 'Session total',
        sessionSpentMeta: 'Tokens: {tokens}, calls: {calls}',
        historyTitle: 'Request history',
        historyEmpty: 'No requests yet.',
        historyLoading: 'Loading history…',
        historyLoadError: 'Could not load history',
        historyRetry: 'Retry',
        historyTotal: 'Requests: {total}',
        historyRefresh: 'Refresh history',
        historyRowMeta: '{cost} · {tokens} tokens · {calls} calls',
        historySubBadge: 'subagents: {count} · +{cost}',
        historySubTitle: 'Subagents: {count} · {tokens} tokens · {calls} calls',
        backgroundForecast: 'Background subagents',
        historyRunning: 'running',
        historyDone: 'completed',
        historyMeta: 'Tokens: {tokens} · calls: {calls}',
        settingsTitle: 'Increase notification',
        warnIncrease: 'Warn about an increase',
        warnIncreaseDesc: 'Chat warning when the forecast exceeds the threshold.',
        thresholdLabel: 'Increase threshold, ¥',
        thresholdHint: 'Default: 2.5 ¥',
        warnExceed: 'Warn about exceeding the balance',
        warnExceedDesc: 'Chat warning when the forecast exceeds the balance.',
        useReserve: 'Keep a reserve',
        useReserveDesc: 'Include the reserve in balance checks.',
        reserveLabel: 'Reserve, ¥',
        notifyEach: 'Notify for every request',
        notifyEachDesc: 'Show a forecast notice for every new request.',
        notifySessionBudget: 'Notify about the session budget',
        notifySessionBudgetDesc: 'Warn when session spend reaches the threshold.',
        notifyTurnBudget: 'Notify about the turn budget',
        notifyTurnBudgetDesc: 'Warn when the turn spend reaches the threshold.',
        notifyLoop: 'Notify about repeated calls',
        notifyLoopDesc: 'Warn about repeated calls in a row.',
        agentChronology: 'Agent keeps a spending chronology',
        agentChronologyDesc: 'The agent records each request result and cost. Uses tokens.',
        notificationsTitle: 'Notifications',
        notificationsHint: 'Notifications are independent of SmartECO. Rules are in Control.',
        warnPeak: 'Warn when off-peak is not active',
        warnPeakDesc: 'Warn during peak hours (prices ×2).',
        saved: 'Settings saved',
        saving: 'Saving…',
        unsaved: 'Number changed — press Enter or leave the field.',
        saveFailed: 'Could not save settings',
        invalidNumber: 'Enter a non-negative number.',
        chronologyTitle: 'Spending chronology',
        chronologyEnabled: 'Agent chronology is enabled.',
        chronologyDisabled: 'Chronology is off. Enable “{label}” on the Forecast tab.',
        chronologyEmptyEnabled: 'No entries yet. They appear after requests finish.',
        chronologyEmptyDisabled: 'No entries.',
        chronologyAgentTag: 'written by the agent',
        chronologyEntryMeta: 'Tokens: {tokens} · Cost: {cost}',
        chronologySubagentCost: 'Of which subagents: {cost}',
        chronologyBalanceAfter: 'Balance from the latest snapshot: {value}',
        chronologyCostNote: 'Cost at write time, before the final answer. Balance cached up to 30 s.',
        chronologyOnShort: 'on',
        chronologyOff: 'off',
        clearChronology: 'Clear chronology',
        clearConfirm: 'Confirm clear',
        cancel: 'Cancel',
        sessionInput: 'Input: {tokens}',
        sessionOutput: 'Output: {tokens}',
        dockAria: 'Token spending notices',
        dismissNotice: 'Dismiss notification',
        noticeTitle: 'Spending forecast',
        noticeWithBalance: 'New request: approximately {cost} ({percent} of balance), about {tokens} tokens.',
        noticeNoBalance: 'New request: approximately {cost}, about {tokens} tokens.',
        increaseTitle: 'Spending forecast increased',
        increaseFirstText: 'Forecast is {cost}, above the {threshold} threshold.',
        increaseRepeatText: 'Forecast grew: {prev} → {cost}. Threshold {threshold} exceeded.',
        exceedTitle: 'Insufficient funds',
        exceedText: 'Task forecast is {cost}, balance is {balance}. Short by {shortfall}.',
        exceedReserveText: 'Need {cost} plus {reserve} reserve; balance is {balance}. Short by {shortfall}.',
        reserveShortTitle: 'Reserve not covered',
        reserveShortText: 'Remaining {remaining} is below the {reserve} reserve; short by {shortfall}.',
        peakWarnTitle: 'Peak is active — off-peak is not',
        peakWarnText: 'Peak (2×) rates are in effect. Off-peak starts in {remaining}.',
        peakWarnTextNoTime: 'Peak (2×) rates are in effect: off-peak is not active.',
        dismissFailed: 'Could not dismiss the notification',
        clearing: 'Clearing…',
        noPromptText: '(request without text)',
      },
    }

    /* ----------------------- Typert Remote contribution ----------------------- */

    function permissiveCodec(typeSymbol) {
      return {
        mode: 'strict',
        typeSymbol: PACKAGE + '/types#' + typeSymbol,
        create() { return { parse(value) { return value } } },
      }
    }
    function requestCodec(typeSymbol, check) {
      return {
        mode: 'strict',
        typeSymbol: PACKAGE + '/types#' + typeSymbol,
        create() { return { parse(value) { if (value === null || typeof value !== 'object') throw new TypeError('token-forecast: invalid request'); check(value); return value } } },
      }
    }
    const sessionCheck = (v) => { if (typeof v.sessionId !== 'string' || v.sessionId.length === 0) throw new TypeError('token-forecast: sessionId is required') }
    const settingsCheck = (v) => { if (v.settings === null || typeof v.settings !== 'object') throw new TypeError('token-forecast: settings are required') }
    const dismissCheck = (v) => { sessionCheck(v); if (typeof v.noticeId !== 'string' || v.noticeId.length === 0) throw new TypeError('token-forecast: noticeId is required') }
    const historyCheck = (v) => {
      sessionCheck(v)
      if (!Number.isSafeInteger(v.offset) || v.offset < 0) throw new TypeError('token-forecast: offset must be a non-negative integer')
      if (!Number.isSafeInteger(v.limit) || v.limit < 1 || v.limit > 100) throw new TypeError('token-forecast: limit must be between 1 and 100')
    }
    const smartContextCheck = (v) => {
      sessionCheck(v)
      if (v.draft !== undefined && (typeof v.draft !== 'string' || v.draft.length > 20000)) throw new TypeError('token-forecast: draft must be a string')
    }
    const applySmartContextEffortCheck = (v) => {
      sessionCheck(v)
      if (typeof v.reasoningEffort !== 'string' || v.reasoningEffort.length === 0) throw new TypeError('token-forecast: reasoningEffort is required')
    }
    const setSmartContextGoalCheck = (v) => {
      sessionCheck(v)
      if (v.goal !== null && typeof v.goal !== 'string') throw new TypeError('token-forecast: goal must be a string or null')
    }
    const emptyCheck = () => {}

    const REMOTE_DEFINITIONS = [
      { method: 'getDashboard', check: sessionCheck, paramType: 'SessionRequest', resultType: 'ForecastDashboard' },
      { method: 'getHistory', check: historyCheck, paramType: 'HistoryRequest', resultType: 'HistoryPage' },
      { method: 'saveSettings', check: settingsCheck, paramType: 'SaveSettingsRequest', resultType: 'SettingsResult' },
      { method: 'refreshBalance', check: emptyCheck, paramType: 'EmptyRequest', resultType: 'BalanceState' },
      { method: 'applySmartMode', check: emptyCheck, paramType: 'EmptyRequest', resultType: 'SmartModeResult' },
      { method: 'compactNow', check: sessionCheck, paramType: 'SessionRequest', resultType: 'CompactNowResult' },
      { method: 'dismissNotice', check: dismissCheck, paramType: 'DismissNoticeRequest', resultType: 'DismissNoticeResult' },
      { method: 'clearChronology', check: sessionCheck, paramType: 'SessionRequest', resultType: 'ClearChronologyResult' },
      { method: 'getSmartContext', check: smartContextCheck, paramType: 'SmartContextRequest', resultType: 'SmartContextView' },
      { method: 'applySmartContextEffort', check: applySmartContextEffortCheck, paramType: 'SmartContextApplyRequest', resultType: 'SmartContextApplyResult' },
      { method: 'setSmartContextGoal', check: setSmartContextGoalCheck, paramType: 'SmartContextGoalRequest', resultType: 'SmartContextGoalResult' },
      { method: 'previewHandoff', check: sessionCheck, paramType: 'SessionRequest', resultType: 'HandoffResult' },
      { method: 'handoffToNewChat', check: sessionCheck, paramType: 'SessionRequest', resultType: 'HandoffResult' },
    ]
    const TYPERT_REMOTE = {
      package: PACKAGE,
      descriptors: REMOTE_DEFINITIONS.map(definition => ({
        id: PACKAGE + '#' + REMOTE_ID + '/' + definition.method,
        service: REMOTE_ID,
        namespace: REMOTE_ID,
        method: definition.method,
        invocation: { kind: 'direct' },
        parameters: [{
          name: 'request', wire: 'request', source: 'json',
          codec: requestCodec(definition.paramType, definition.check),
          strictCodec: requestCodec(definition.paramType, definition.check),
        }],
        result: permissiveCodec(definition.resultType),
      })),
    }

    /* ----------------------------- small utilities ---------------------------- */

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        set(next) { if (Object.is(next, value)) return; value = next; for (const listener of [...listeners]) listener() },
      }
    }
    /** Subscribe to the browser API or a supported store without remounting the panel. */
    function useStoreValue(getSnapshot, subscribe) {
      const [value, setValue] = React.useState(getSnapshot)
      const snapshotRef = React.useRef(value)
      snapshotRef.current = value
      React.useEffect(() => {
        const update = () => {
          const next = getSnapshot()
          if (!Object.is(snapshotRef.current, next)) { snapshotRef.current = next; setValue(next) }
        }
        update()
        return subscribe(update)
      }, [getSnapshot, subscribe])
      return value
    }
    /** BCP 47 tag used only for number/date formatting; UI copy comes from dictionaries. */
    let formatLocale = 'ru-RU'
    function setFormatLocale(active) {
      formatLocale = typeof active === 'string' && active.toLowerCase().startsWith('ru') ? 'ru-RU' : 'en-US'
    }
    function cny(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      const abs = Math.abs(value)
      const digits = abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4
      return value.toLocaleString(formatLocale, { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' ¥'
    }
    function tokens(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      return Math.round(value).toLocaleString(formatLocale)
    }
    function percent(ratio) {
      if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return '—'
      const p = ratio * 100
      const digits = p >= 10 ? 1 : p >= 1 ? 2 : 3
      return p.toLocaleString(formatLocale, { minimumFractionDigits: 0, maximumFractionDigits: digits }) + '%'
    }
    function clock(value, withSeconds = false) {
      if (typeof value !== 'number') return '—'
      try {
        return new Date(value).toLocaleTimeString(formatLocale, { hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}) })
      } catch { return '—' }
    }
    function dateTime(value) {
      if (typeof value !== 'number') return '—'
      try { return new Date(value).toLocaleString(formatLocale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) } catch { return '—' }
    }
    function formatInZone(value, timeZone, options) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      try { return new Intl.DateTimeFormat(formatLocale, { timeZone, ...options }).format(new Date(value)) } catch { return '—' }
    }
    function timeInZone(value, timeZone, withSeconds = false) {
      return formatInZone(value, timeZone, { hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}) })
    }
    function scheduleDayLabel(day) {
      const noon = typeof day?.dayStartAt === 'number' ? day.dayStartAt + 12 * 3600 * 1000 : undefined
      return formatInZone(noon, 'Asia/Shanghai', { weekday: 'short', day: '2-digit', month: '2-digit' })
    }
    function formatDateKey(key) {
      if (typeof key !== 'string') return '—'
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
      if (match === null) return key
      try {
        return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
          .toLocaleDateString(formatLocale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
      } catch { return key }
    }
    /** HH:MM:SS countdown; hours may exceed 23 for weekend/holiday gaps. */
    function formatCountdown(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
      const total = Math.max(0, Math.ceil(ms / 1000))
      const hours = Math.floor(total / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const seconds = total % 60
      return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0')
    }
    function minutesInZone(value, timeZone) {
      try {
        const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value))
        let hour = 0
        let minute = 0
        for (const part of parts) {
          if (part.type === 'hour') hour = Number(part.value) % 24
          else if (part.type === 'minute') minute = Number(part.value)
        }
        return hour * 60 + minute
      } catch { return 0 }
    }
    function windowMinutes(text) {
      const match = /^(\d{1,2}):(\d{2})$/.exec(String(text))
      return match === null ? NaN : Number(match[1]) * 60 + Number(match[2])
    }
    /**
     * Pick the nearest off-peak window for one zone in its local wall-clock time:
     * the currently active window when off-peak is on, otherwise the next one
     * (wrapping to the first window of the next day). All-day off-peak periods
     * (weekends and Chinese public holidays) return { allDay: true }.
     */
    function nearestOffpeakWindow(windows, now, timeZone, allDay) {
      if (allDay === true) return { allDay: true }
      const list = (Array.isArray(windows) ? windows : [])
        .map(window => ({
          from: window?.from,
          to: window?.to,
          fromMin: windowMinutes(window?.from),
          toMin: windowMinutes(window?.to),
        }))
        .filter(window => typeof window.from === 'string' && typeof window.to === 'string'
          && Number.isFinite(window.fromMin) && Number.isFinite(window.toMin) && window.toMin > window.fromMin)
      if (list.length === 0) return null
      const current = minutesInZone(now, timeZone)
      const active = list.find(window => current >= window.fromMin && current < window.toMin)
      if (active !== undefined) return { from: active.from, to: active.to, active: true }
      const next = list.find(window => window.fromMin > current)
      if (next !== undefined) return { from: next.from, to: next.to, active: false }
      return { from: list[0].from, to: list[0].to, active: false, nextDay: true }
    }
    /** Local one-second clock used only for visible countdowns; costs no tokens or network calls. */
    function useNow(intervalMs = 1000) {
      const [now, setNow] = React.useState(() => Date.now())
      React.useEffect(() => {
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), intervalMs)
        return () => clearInterval(timer)
      }, [intervalMs])
      return now
    }

    /* --------------------------------- icons ---------------------------------- */

    function ForecastIcon(props) {
      const size = props && props.size ? props.size : 24
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, className: props && props.className },
        h('rect', { x: 3.2, y: 4.2, width: 17.6, height: 15.6, rx: 3, stroke: 'currentColor', strokeWidth: 1.6 }),
        h('path', { d: 'M7 15.2l3.1-3.3 2.6 2.1 4.3-5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('circle', { cx: 17, cy: 9, r: 1.2, fill: 'currentColor' }))
    }
    function RefreshIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M13 6.2A5.5 5.5 0 1 0 13.4 10M13 2.8v3.7H9.3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }
    function CloseIcon() {
      // DSH product icon close-outline, regular 1px stroke, rendered at 14px.
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1, 'aria-hidden': true, 'data-icon': 'close-outline' },
        h('path', { vectorEffect: 'non-scaling-stroke', d: 'M2.5 2.5L13.5 13.5', stroke: 'currentColor' }),
        h('path', { vectorEffect: 'non-scaling-stroke', d: 'M13.5 2.5L2.5 13.5', stroke: 'currentColor' }))
    }

    /* -------------------------------- styles ---------------------------------- */

    const CSS = [
      '.tf-panel{box-sizing:border-box;display:flex;flex-direction:column;gap:14px;width:100%;height:100%;min-height:0;overflow:hidden;padding:16px 16px 14px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;}',
      '.tf-panel *,.tf-dock *{box-sizing:border-box;}',
      '.tf-header{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex:none;}',
      '.tf-title{margin:0;font-size:17px;line-height:24px;font-weight:600;letter-spacing:-.01em;}',
      '.tf-subtitle{margin-top:3px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.tf-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,9px);background:var(--dsw-alias-bg-layer-2,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap;}',
      '.tf-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2));}',
      '.tf-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.tf-btn:disabled{opacity:.5;cursor:default;}',
      '.tf-btn-primary{border-color:transparent;background:color-mix(in srgb,var(--dsw-alias-button-info-fill,var(--dsw-alias-state-business-primary)) 86%,var(--dsw-alias-label-primary));color:var(--dsw-alias-label-primary-foreground);font-weight:600;}',
      '.tf-btn-primary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-button-info-fill,var(--dsw-alias-state-business-primary)) 78%,var(--dsw-alias-label-primary));}',
      '.tf-btn-small{height:28px;padding:0 9px;font-size:11px;line-height:16px;}',
      '.tf-tabs{display:flex;flex-wrap:wrap;gap:2px;row-gap:2px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l1);}',
      '.tf-tab{position:relative;padding:8px 10px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;cursor:pointer;border-radius:6px 6px 0 0;white-space:nowrap;}',
      '.tf-tab:hover{color:var(--dsw-alias-label-primary);}',
      '.tf-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary);font-weight:500;}',
      '.tf-tab[aria-selected="true"]::after{content:"";position:absolute;left:10px;right:10px;bottom:-1px;height:2px;border-radius:1px;background:var(--dsw-alias-brand-primary);}',
      '.tf-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;}',
      '.tf-tab-body{display:flex;flex-direction:column;gap:14px;flex:1 1 auto;min-height:0;overflow-y:auto;padding-bottom:16px;}',
      '.tf-tab-body[hidden]{display:none;}',
      '.tf-tab-body>.tf-card{flex:none;}',
      '.tf-card{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);scroll-margin-top:16px;}',
      '.tf-section-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0;font-size:13px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);}',
      '.tf-muted{color:var(--dsw-alias-label-secondary);}',
      '.tf-small{font-size:12px;line-height:18px;}',
      '.tf-tiny{font-size:11px;line-height:16px;}',
      '.tf-num{font-variant-numeric:tabular-nums;}',
      '.tf-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;}',
      '.tf-big{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums;}',
      '.tf-balance-main{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}',
      '.tf-badge{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;padding:3px 8px;border-radius:999px;font-size:11px;line-height:16px;font-weight:500;border:1px solid transparent;}',
      '.tf-badge-ok{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 9%,transparent);}',
      '.tf-badge-increase,.tf-badge-reserve{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 38%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);}',
      '.tf-badge-exceed{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 38%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent);}',
      '.tf-badge-idle{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1);}',
      '.tf-peak-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none;padding:9px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:18px;}',
      '.tf-peak-bar-on{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 38%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 7%,var(--dsw-alias-bg-layer-1));}',
      '.tf-peak-bar-off{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,var(--dsw-alias-bg-layer-1));}',
      '.tf-offpeak-badge{font-weight:700;letter-spacing:.02em;}',
      '.tf-peak-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-warn-primary);}',
      '.tf-peak-label{font-weight:500;}',
      '.tf-peak-timer{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums;color:var(--dsw-alias-state-warn-primary);}',
      '.tf-peak-status-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '.tf-peak-big-timer{font-size:20px;line-height:26px;font-weight:600;font-variant-numeric:tabular-nums;}',
      '.tf-clocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px;}',
      '.tf-clock-box{display:flex;flex-direction:column;gap:1px;padding:10px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));}',
      '.tf-clock-zone{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.tf-clock-time{font-size:20px;line-height:26px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.01em;}',
      '.tf-clock-date{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.tf-offpeak-fixed-head{display:flex;flex-direction:column;gap:2px;margin-top:2px;}',
      '.tf-offpeak-fixed-title{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary);}',
      '.tf-offpeak-box{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 28%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 5%,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base)));}',
      '.tf-offpeak-time{font-size:14px;line-height:20px;font-weight:600;font-variant-numeric:tabular-nums;white-space:normal;}',
      '.tf-offpeak-note{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.tf-day-list{display:flex;flex-direction:column;gap:8px;}',
      '.tf-day-row{display:flex;flex-direction:column;gap:4px;padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));}',
      '.tf-day-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;}',
      '.tf-day-date{font-weight:500;}',
      '.tf-day-kind{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);text-align:right;overflow-wrap:anywhere;}',
      '.tf-day-offpeak{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-state-success-primary);}',
      '.tf-day-windows{display:flex;flex-direction:column;gap:2px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;}',
      '.tf-holiday-list{display:flex;flex-direction:column;gap:5px;}',
      '.tf-holiday-row{display:flex;justify-content:space-between;gap:10px;font-size:12px;line-height:18px;}',
      '.tf-holiday-notes{display:flex;flex-direction:column;gap:4px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.tf-control-section{display:flex;flex-direction:column;gap:10px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1);}',
      '.tf-control-section:first-child{border-top:0;padding-top:0;}',
      '.tf-control-section-title{margin:0;font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-secondary);}',
      '.tf-control-list{display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:18px;}',
      '.tf-control-row{display:flex;justify-content:space-between;gap:10px;align-items:baseline;}',
      '.tf-control-row>span:last-child{text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}',
      '.tf-control-path{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;font-variant-numeric:tabular-nums;}',
      '.tf-control-warn{color:var(--dsw-alias-state-warn-primary);}',
      '.tf-control-ok{color:var(--dsw-alias-state-success-primary);}',
      '.tf-smart-card{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 36%,var(--dsw-alias-border-l1));background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1) 62%);}',
      '.tf-smart-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.tf-smart-title{display:flex;flex-direction:column;gap:3px;min-width:0;}',
      '.tf-smart-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap;}',
      '.tf-smart-btn{flex:1 1 190px;min-height:44px;padding:0 16px;border-radius:var(--dsw-radius-md,12px);font-size:14px;line-height:20px;}',
      '.tf-smart-core{flex:1 1 220px;min-width:0;}',
      '.tf-smart-core .tf-switch-row{align-items:center;gap:10px;}',
      '.tf-smart-core .tf-switch-desc{font-size:11px;line-height:16px;}',
      '.tf-smart-disabled{margin-top:-2px;}',
      '.tf-smart-report{display:flex;flex-direction:column;gap:4px;padding:10px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-bg-base) 45%,transparent);}',
      '.tf-sc-root{position:relative;display:inline-flex;align-items:center;flex:none;}',
      '.tf-model-off{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:34px;padding:0 8px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:400;line-height:18px;text-align:left;cursor:pointer;}',
      '.tf-model-off:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);}',
      '.tf-model-off:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;}',
      '.tf-model-off:disabled{opacity:.55;cursor:default;}',
      '.tf-model-off-check{flex:none;color:var(--dsw-alias-state-business-primary);font-weight:700;}',
      '.tf-sc-trigger{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 36%,var(--dsw-alias-border-l1));border-radius:var(--dsw-radius-md,9px);background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1) 62%);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer;}',
      '.tf-sc-trigger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,var(--dsw-alias-bg-layer-1));}',
      '.tf-sc-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.tf-sc-trigger:disabled{opacity:.5;cursor:default;}',
      '.tf-sc-trigger[aria-expanded="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,var(--dsw-alias-bg-layer-1));}',
      /* Indicator colour and glow never affect the trigger or menu geometry. */
      '.tf-sc-status-dot{box-sizing:border-box;display:inline-block;flex:none;width:7px;height:7px;padding:0;border-radius:50%;background:#686a6e;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-secondary) 15%,transparent);transition:background-color .16s ease,box-shadow .16s ease;}',
      '.tf-sc-status-dot[data-tf-indicator="context"][data-active="true"]{background:#f09555;box-shadow:0 0 4px 1px rgba(240,149,85,.30);}',
      '.tf-sc-status-dot[data-tf-indicator="smart"][data-active="true"]{background:#65bbec;box-shadow:0 0 4px 1px rgba(101,187,236,.30);}',
      '@media (prefers-reduced-motion:reduce){.tf-sc-status-dot{transition:none;}}',
      '.tf-sc-trigger-rec{color:var(--dsw-alias-state-business-primary);font-weight:600;}',
      '.tf-sc-panel{position:fixed;z-index:1100;box-sizing:border-box;width:min(270px,calc(100vw - 16px));padding:6px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 36%,var(--dsw-alias-border-l1));border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-prominent);backdrop-filter:var(--dsw-menu-backdrop-filter,none);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);}',
      '.tf-sc-trigger-chevron{flex:none;font-size:9px;line-height:1;color:var(--dsw-alias-label-secondary);transition:transform .12s ease;}',
      '.tf-sc-trigger-chevron[data-open="true"]{transform:rotate(180deg);}',
      '.tf-sc-panel-title{margin:0;font-size:13px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);}',
      '.tf-sc-panel-hint{margin-top:2px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.tf-sc-menu{display:flex;flex-direction:column;gap:2px;}',
      '.tf-sc-group{display:flex;flex-direction:column;gap:2px;} .tf-sc-group+.tf-sc-group{border-top:1px solid var(--dsw-alias-border-l1);padding-top:4px;margin-top:4px;}',
      '.tf-sc-group-head{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;}',
      '.tf-sc-group-head:focus-visible,.tf-sc-back:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.tf-sc-home-status{margin-left:auto;color:var(--dsw-alias-label-secondary);font-size:11px;}',
      '.tf-sc-back{display:flex;align-items:center;gap:8px;width:100%;min-height:34px;margin-bottom:6px;padding:6px 8px;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);border-radius:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;text-align:left;cursor:pointer;}',
      '.tf-sc-view-title{padding:3px 8px 7px;font-weight:650;font-size:13px;color:var(--dsw-alias-label-primary);}',
      '.tf-sc-group-head:hover{background:var(--dsw-alias-interactive-bg-hover);}',
      '.tf-sc-group-current{margin-left:auto;color:var(--dsw-alias-label-secondary);white-space:nowrap;}',
      '.tf-sc-group-chevron{flex:none;color:var(--dsw-alias-label-secondary);}',
      '.tf-sc-options{display:flex;flex-direction:column;gap:1px;padding:2px 0 2px 8px;}',
      '.tf-sc-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:32px;padding:6px 10px;border:1px solid transparent;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer;}',
      '.tf-sc-item:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);}',
      '.tf-sc-item:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.tf-sc-item[aria-checked="true"]{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 36%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,transparent);font-weight:600;}',
      '.tf-sc-item:disabled{opacity:.55;cursor:default;}',
      '.tf-sc-item-check{flex:none;color:var(--dsw-alias-state-business-primary);font-weight:700;}',
      '.tf-sc-section{margin-top:10px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:4px;}',
      '.tf-sc-section-title{font-weight:600;color:var(--dsw-alias-label-primary);}',
      '.tf-sc-muted{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.tf-sc-panel-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px;}',
      '.tf-sc-panel-error{color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;margin-top:4px;}',
      '.tf-sc-panel-ok{color:var(--dsw-alias-state-success-primary);font-size:11px;line-height:16px;margin-top:4px;}',
      '.tf-sc-goal{width:100%;min-height:64px;resize:vertical;box-sizing:border-box;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:19px;}',
      '.tf-sc-goal:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.tf-sc-goal-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.tf-sc-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.tf-alert.tf-sc-suggest{align-items:center;flex-wrap:wrap;border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 36%,var(--dsw-alias-border-l1));background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1) 62%);}',
      '.tf-alert.tf-sc-suggest .tf-alert-icon{color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent);}',
      '.tf-sc-suggest-reason{margin-top:2px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.tf-btn.tf-sc-suggest-apply{flex:none;width:auto;height:30px;padding:0 14px;font-size:13px;line-height:18px;}',
      '.tf-alert.tf-sc-suggest .tf-alert-close{align-self:center;width:32px;height:32px;margin:0 -4px 0 0;}',
      '.tf-alert.tf-sc-suggest .tf-alert-close svg{width:18px;height:18px;}',
      '.tf-stats-head{display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.tf-stats-toggle{display:flex;align-items:center;gap:8px;min-width:0;flex:1;padding:2px 0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;}',
      '.tf-stats-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:4px;}',
      '.tf-stats-chevron{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));font-size:11px;line-height:18px;}',
      '.tf-stats-heading{display:flex;flex-direction:column;gap:2px;min-width:0;}',
      '.tf-stats-body{display:flex;flex-direction:column;gap:12px;padding-top:4px;}',
      '.tf-stats-body>.tf-card{padding:12px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));}',
      '.tf-stats-panel-body{gap:12px;}',
      '.tf-notice{padding:9px 11px;border-radius:8px;font-size:12px;line-height:18px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));}',
      '.tf-notice-error{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l1));}',
      '.tf-notice-warn{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,var(--dsw-alias-border-l1));}',
      '.tf-progress{height:8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-border-l1));overflow:hidden;}',
      '.tf-progress-fill{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .25s ease;}',
      '.tf-progress-fill[data-risk="increase"],.tf-progress-fill[data-risk="reserve"]{background:var(--dsw-alias-state-warn-primary);}',
      '.tf-progress-fill[data-risk="exceed"]{background:var(--dsw-alias-state-error-primary);}',
      '.tf-kv{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;font-size:12px;line-height:18px;}',
      '.tf-kv dt{margin:0;color:var(--dsw-alias-label-secondary);}',
      '.tf-kv dd{margin:0;text-align:right;font-variant-numeric:tabular-nums;min-width:0;overflow-wrap:anywhere;}',
      '.tf-prompt{margin:0;padding:8px 10px;border-left:2px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:0 6px 6px 0;background:var(--dsw-alias-bg-layer-2,transparent);}',
      '.tf-history-body{overflow:hidden;gap:10px;padding-bottom:0;}',
      '.tf-history-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;min-height:32px;}',
      '.tf-history-scroll{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);scrollbar-gutter:stable;}',
      '.tf-history-scroll:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.tf-history-spacer{position:relative;width:100%;}',
      '.tf-vrow{position:absolute;left:0;right:0;height:100px;padding:8px 8px 0;}',
      '.tf-history-item{height:100%;overflow:hidden;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));border:1px solid var(--dsw-alias-border-l1);display:flex;flex-direction:column;gap:2px;}',
      '.tf-history-head{display:flex;justify-content:space-between;gap:8px;align-items:baseline;}',
      '.tf-history-prompt{font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;}',
      '.tf-history-meta{display:flex;justify-content:space-between;gap:8px;min-width:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;}',
      '.tf-history-meta>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;}',
      '.tf-history-subbadge{flex:none;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary));font-variant-numeric:tabular-nums;}',
      '.tf-history-loading{padding:8px;display:flex;flex-direction:column;gap:8px;}',
      '.tf-history-skeleton{height:92px;border-radius:8px;background:linear-gradient(100deg,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base)) 20%,var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-border-l1)) 50%,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base)) 80%);background-size:240% 100%;animation:tf-shimmer 1.4s linear infinite;}',
      '.tf-history-error{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l1));color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;flex:none;}',
      '@keyframes tf-shimmer{to{background-position:-240% 0;}}',
      '.tf-settings{display:flex;flex-direction:column;gap:13px;}',
      '.tf-switch-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;}',
      '.tf-switch-text{min-width:0;}',
      '.tf-switch-label{display:block;font-weight:500;color:var(--dsw-alias-label-primary);}',
      '.tf-switch-desc{margin-top:2px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:17px;}',
      '.tf-switch{position:relative;flex:none;width:36px;height:20px;margin-top:1px;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-border-l1));cursor:pointer;transition:background .15s ease,border-color .15s ease;}',
      '.tf-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.tf-switch-thumb{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:transform .15s ease,background .15s ease;}',
      '.tf-switch.tf-on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);}',
      '.tf-switch.tf-on .tf-switch-thumb{transform:translateX(16px);background:var(--dsw-alias-bg-base);}',
      '.tf-switch:disabled{opacity:.45;cursor:not-allowed;}',
      '.tf-inputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;}',
      '.tf-field{display:flex;flex-direction:column;gap:4px;min-width:0;}',
      '.tf-field-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.tf-input-wrap{display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base);}',
      '.tf-input-wrap:focus-within{border-color:var(--dsw-alias-brand-primary);}',
      '.tf-input-wrap[data-disabled="true"]{opacity:.5;}',
      '.tf-input-wrap[data-invalid="true"]{border-color:var(--dsw-alias-state-error-primary);}',
      '.tf-input{flex:1;min-width:0;width:100%;border:0;outline:none;background-color:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;font-variant-numeric:tabular-nums;}',
      '.tf-input::placeholder{color:var(--dsw-alias-label-secondary);}',
      '.tf-input option{background-color:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}',
      '.tf-input:disabled{cursor:not-allowed;color:var(--dsw-alias-label-secondary);}',
      '.tf-select{width:100%;min-height:36px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;}',
      '.tf-divider{height:1px;margin:10px 0;background:var(--dsw-alias-border-l1);}',
      '.tf-input-unit{flex:none;color:var(--dsw-alias-label-secondary);font-size:12px;}',
      '.tf-check{display:flex;align-items:flex-start;gap:8px;cursor:pointer;}',
      '.tf-check[data-disabled="true"]{cursor:not-allowed;opacity:.55;}',
      '.tf-check input{flex:none;width:16px;height:16px;margin:2px 0 0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;}',
      '.tf-check input:disabled{cursor:not-allowed;}',
      '.tf-check-text{display:block;min-width:0;}',
      '.tf-check-title{display:block;font-weight:500;}',
      '.tf-suboption{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));}',
      '.tf-save-line{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:18px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);}',
      '.tf-save-line[data-tone="error"]{color:var(--dsw-alias-state-error-primary);}',
      '.tf-save-line[data-tone="ok"]{color:var(--dsw-alias-state-success-primary);}',
      '.tf-empty{display:flex;flex-direction:column;gap:4px;padding:4px 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}',
      '.tf-empty strong{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;}',
      '.tf-chron-entry{display:flex;flex-direction:column;gap:4px;padding:10px 11px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));}',
      '.tf-chron-head{display:flex;justify-content:space-between;gap:8px;align-items:baseline;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.tf-chron-tag{font-weight:500;color:var(--dsw-alias-label-secondary);}',
      '.tf-chron-note{margin:0;font-size:13px;line-height:19px;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;}',
      '.tf-chron-meta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;}',
      '.tf-spin{animation:tf-spin 1.1s linear infinite;}',
      '@keyframes tf-spin{to{transform:rotate(360deg);}}',
      '@media (prefers-reduced-motion:reduce){.tf-spin,.tf-history-skeleton{animation:none;}.tf-progress-fill,.tf-switch,.tf-switch-thumb{transition:none;}}',
      '.tf-dock{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;width:calc(100% - 2 * var(--dsh-composer-side-clearance,0px) - 4 * var(--dsh-composer-dock-inset,0px));margin:0 auto 8px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;}',
      '.tf-alert{display:flex;align-items:flex-start;gap:10px;width:100%;max-width:calc(var(--dsh-composer-card-max-width,720px) - 4 * var(--dsh-composer-dock-inset,0px));margin:0 auto;padding:10px 12px;border-radius:var(--dsw-radius-md,10px);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-panel,0 4px 16px rgba(0,0,0,.12));backdrop-filter:var(--dsw-menu-backdrop-filter,none);}',
      '.tf-alert-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin-top:0;border-radius:50%;font-size:12px;line-height:20px;font-weight:700;}',
      '.tf-alert-body{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1;}',
      '.tf-alert-title{font-weight:600;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);}',
      '.tf-alert-text{font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;}',
      '.tf-alert-close{flex:none;align-self:center;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;margin:0 -4px 0 0;padding:0;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;}',
      '@media (hover:hover){.tf-alert-close:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);}}',
      '.tf-alert-close:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active,var(--dsw-alias-interactive-bg-hover));}',
      '.tf-alert-close:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}',
      '.tf-alert-close:disabled{opacity:.4;cursor:not-allowed;}',
      '.tf-alert-info .tf-alert-icon{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);}',
      '.tf-alert-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 32%,var(--dsw-alias-border-l1));}',
      '.tf-alert-warn .tf-alert-icon{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 15%,transparent);}',
      '.tf-alert-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 38%,var(--dsw-alias-border-l1));}',
      '.tf-alert-error .tf-alert-icon{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);}',
      '.tf-handoff-banner{align-items:center;flex-wrap:wrap;border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 38%,var(--dsw-alias-border-l1));background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-state-business-primary) 11%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1) 64%);}',
      '.tf-handoff-banner .tf-alert-icon{color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 15%,transparent);}',
      '.tf-handoff-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none;}',
      '.tf-btn.tf-handoff-primary,.tf-btn.tf-handoff-secondary{height:32px;padding:0 14px;border-radius:999px;font-size:12px;font-weight:600;transition:transform .15s ease,box-shadow .15s ease,background-color .15s ease,border-color .15s ease;}',
      '.tf-btn.tf-handoff-primary{border-color:transparent;background:var(--dsw-alias-button-info-fill);color:var(--dsw-alias-label-on-color);font-weight:700;box-shadow:0 4px 12px color-mix(in srgb,var(--dsw-alias-button-info-fill) 34%,transparent);}',
      '.tf-btn.tf-handoff-primary:hover:not(:disabled){background:var(--dsw-alias-button-info-hover);box-shadow:0 6px 16px color-mix(in srgb,var(--dsw-alias-button-info-fill) 46%,transparent);}',
      '.tf-btn.tf-handoff-secondary{border-color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 12%,transparent);color:var(--dsw-alias-state-business-primary);font-weight:600;box-shadow:0 2px 8px color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent);}',
      '.tf-btn.tf-handoff-secondary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 20%,transparent);box-shadow:0 4px 12px color-mix(in srgb,var(--dsw-alias-state-business-primary) 28%,transparent);}',
      '@media (hover:hover){.tf-btn.tf-handoff-primary:hover:not(:disabled),.tf-btn.tf-handoff-secondary:hover:not(:disabled){transform:translateY(-1px);}}',
      '.tf-btn.tf-handoff-primary:disabled,.tf-btn.tf-handoff-secondary:disabled{opacity:.55;cursor:not-allowed;box-shadow:none;transform:none;}',
      '.tf-btn.tf-handoff-primary:focus-visible,.tf-btn.tf-handoff-secondary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
      '.tf-handoff-backdrop{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.42);}',
      '.tf-handoff-modal .tf-btn.tf-handoff-secondary{border-color:var(--dsw-alias-button-info-fill);background:var(--dsw-alias-button-info-fill);color:var(--dsw-alias-label-on-color);box-shadow:0 4px 12px color-mix(in srgb,var(--dsw-alias-button-info-fill) 32%,transparent);}',
      '.tf-handoff-modal .tf-btn.tf-handoff-secondary:hover:not(:disabled){background:var(--dsw-alias-button-info-hover);}',
      '.tf-handoff-modal{box-sizing:border-box;display:flex;flex-direction:column;gap:12px;width:min(720px,100%);max-height:min(86vh,820px);overflow:auto;padding:18px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-panel,0 18px 50px rgba(0,0,0,.32));font-size:13px;line-height:20px;}',
      '.tf-handoff-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;}',
      '.tf-handoff-title{margin:0 0 4px;font-size:16px;line-height:22px;font-weight:650;}',
      '.tf-handoff-section{display:flex;flex-direction:column;gap:5px;min-width:0;}',
      '.tf-handoff-label{font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary);}',
      '.tf-handoff-summary{max-height:140px;overflow:auto;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;}',
      '.tf-handoff-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:18px;}',
      '.tf-handoff-list li{overflow-wrap:anywhere;}',
      '.tf-handoff-paths code{font-family:var(--dsw-font-mono,ui-monospace,monospace);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);}',
      '.tf-handoff-prompt{margin:0;max-height:180px;overflow:auto;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));font:inherit;font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;}',
      '.tf-handoff-warning{display:flex;flex-direction:column;gap:2px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 38%,var(--dsw-alias-border-l1));border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);font-size:12px;line-height:18px;}',
      '.tf-handoff-warning-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);}',
      '.tf-handoff-error{padding:9px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere;}',
      '.tf-handoff-modal .tf-handoff-actions{justify-content:flex-end;padding-top:2px;}',
      '@media (max-width:640px){.tf-handoff-backdrop{padding:10px;}.tf-handoff-modal{padding:14px;max-height:92vh;}.tf-handoff-banner .tf-alert-body{flex:1 1 100%;min-width:0;}.tf-handoff-banner>.tf-handoff-actions{order:2;width:100%;flex:1 1 100%;flex-wrap:nowrap;}.tf-handoff-banner>.tf-alert-close{order:1;margin-left:auto;}.tf-handoff-banner .tf-handoff-actions .tf-btn{flex:1 1 0;min-width:0;height:34px;}}',
      '@media (prefers-reduced-motion:reduce){.tf-btn.tf-handoff-primary,.tf-btn.tf-handoff-secondary{transition:none;}}',
    ].join('\n')

    /* ------------------------------ remote client ----------------------------- */

    class ForecastClient {
      constructor(ctx) {
        this.ctx = ctx
        this.sessions = new Map()
        this.disposed = false
        this.intervalMs = 1500
      }
      entry(sessionId) {
        let entry = this.sessions.get(sessionId)
        if (entry === undefined) {
          entry = { sessionId, listeners: new Set(), state: { status: 'loading', data: null, error: null }, timer: null, inFlight: null }
          this.sessions.set(sessionId, entry)
        }
        return entry
      }
      getSnapshot(sessionId) { return this.entry(sessionId).state }
      setState(entry, next) {
        entry.state = next
        for (const listener of [...entry.listeners]) listener(next)
      }
      subscribe(sessionId, listener) {
        const entry = this.entry(sessionId)
        entry.listeners.add(listener)
        listener(entry.state)
        if (entry.timer === null) {
          void this.refresh(sessionId)
          entry.timer = setInterval(() => { void this.refresh(sessionId) }, this.intervalMs)
        }
        return () => {
          entry.listeners.delete(listener)
          if (entry.listeners.size === 0 && entry.timer !== null) {
            clearInterval(entry.timer)
            entry.timer = null
          }
        }
      }
      async refresh(sessionId) {
        const entry = this.entry(sessionId)
        if (this.disposed) return
        if (entry.inFlight !== null) return entry.inFlight
        const task = (async () => {
          try {
            const result = await this.ctx.remote.tokenForecast.getDashboard({ sessionId })
            if (this.disposed) return
            if (result.ok) {
              this.setState(entry, { status: 'ready', data: result.value, error: null })
            } else {
              this.setState(entry, { status: entry.state.data === null ? 'error' : 'stale', data: entry.state.data, error: result.error?.message ?? 'request failed' })
            }
          } catch (error) {
            if (!this.disposed) this.setState(entry, { status: entry.state.data === null ? 'error' : 'stale', data: entry.state.data, error: String(error?.message ?? error) })
          } finally {
            if (entry.inFlight === task) entry.inFlight = null
          }
        })()
        entry.inFlight = task
        return task
      }
      async refreshAfterMutation(sessionId) {
        const entry = this.entry(sessionId)
        if (entry.inFlight !== null) { try { await entry.inFlight } catch { /* ignore */ } }
        await this.refresh(sessionId)
      }
      async refreshAllAfterMutation() {
        const entries = [...this.sessions.values()]
        await Promise.all(entries.map(async entry => {
          if (entry.inFlight !== null) { try { await entry.inFlight } catch { /* ignore */ } }
          await this.refresh(entry.sessionId)
        }))
      }
      async recordBenchmarkSample(sessionId, taskKey, variant, qualityScore = null) {
        try {
          const request = { sessionId, taskKey, variant }
          if (Number.isFinite(qualityScore)) request.qualityScore = qualityScore
          const result = await this.ctx.remote.tokenForecast.recordBenchmarkSample(request)
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'benchmark save failed' }
          await this.refreshAfterMutation(sessionId)
          return { ok: true, ...(result.value ?? {}) }
        } catch (error) { return { ok: false, error: String(error?.message ?? error) } }
      }
      async clearBenchmarkSamples() {
        try {
          const result = await this.ctx.remote.tokenForecast.clearBenchmarkSamples({})
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'benchmark clear failed' }
          await this.refreshAllAfterMutation()
          return { ok: true, ...(result.value ?? {}) }
        } catch (error) { return { ok: false, error: String(error?.message ?? error) } }
      }
      async getHistory(sessionId, offset, limit, anchorTurn = null) {
        try {
          const request = { sessionId, offset, limit }
          if (Number.isSafeInteger(anchorTurn)) request.anchorTurn = anchorTurn
          const result = await this.ctx.remote.tokenForecast.getHistory(request)
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'history request failed' }
          return { ok: true, ...result.value }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async saveSettings(settings) {
        try {
          const result = await this.ctx.remote.tokenForecast.saveSettings({ settings })
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'save failed' }
          await this.refreshAllAfterMutation()
          return { ok: true, settings: result.value.settings }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async refreshBalance() {
        try {
          const result = await this.ctx.remote.tokenForecast.refreshBalance({})
          await this.refreshAllAfterMutation()
          return { ok: result.ok, error: result.ok ? null : (result.error?.message ?? 'refresh failed') }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async applySmartMode() {
        try {
          const result = await this.ctx.remote.tokenForecast.applySmartMode({})
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'SmartECO failed' }
          await this.refreshAllAfterMutation()
          return { ok: true, settings: result.value.settings, report: result.value.report }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async compactNow(sessionId) {
        try {
          const result = await this.ctx.remote.tokenForecast.compactNow({ sessionId })
          return result ?? { ok: false, compacted: false, error: 'no result' }
        } catch (error) {
          return { ok: false, compacted: false, error: String(error?.message ?? error) }
        }
      }
      async previewHandoff(sessionId) {
        try {
          const result = await this.ctx.remote.tokenForecast.previewHandoff({ sessionId })
          const value = result?.value ?? result
          if (value === null || typeof value !== 'object') return { ok: false, error: 'empty handoff preview' }
          if (value.ok === false) return { ...value, ok: false, error: value.error ?? 'handoff-preview-failed' }
          return value
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async handoffToNewChat(sessionId) {
        try {
          const result = await this.ctx.remote.tokenForecast.handoffToNewChat({ sessionId })
          const value = result?.value ?? result
          if (value === null || typeof value !== 'object') return { ok: false, error: 'empty handoff result' }
          return value
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      openSession(sessionId) {
        try {
          if (typeof sessionId !== 'string' || sessionId.length === 0) return false
          const workspace = this.ctx.uiWorkspace ?? this.ctx.get?.('uiWorkspace')
          if (workspace === undefined || typeof workspace.openSession !== 'function') return false
          workspace.openSession(sessionId)
          return true
        } catch {
          return false
        }
      }
      async dismissNotice(sessionId, noticeId) {
        try {
          const result = await this.ctx.remote.tokenForecast.dismissNotice({ sessionId, noticeId })
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'dismiss failed' }
          await this.refreshAfterMutation(sessionId)
          return { ok: true }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async clearChronology(sessionId) {
        try {
          const result = await this.ctx.remote.tokenForecast.clearChronology({ sessionId })
          if (!result.ok) return { ok: false, error: result.error?.message ?? 'clear failed' }
          await this.refreshAfterMutation(sessionId)
          return { ok: true }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async getSmartContext(sessionId, draft) {
        try {
          const request = { sessionId }
          if (typeof draft === 'string' && draft.length > 0) request.draft = draft.slice(0, 20000)
          const result = await this.ctx.remote.tokenForecast.getSmartContext(request)
          if (result === null || typeof result !== 'object') return { ok: false, error: 'empty SecContext result' }
          if (result.ok === false) return { ok: false, error: result.error?.message ?? 'SecContext failed' }
          const value = result.value !== undefined ? result.value : result
          if (value === null || typeof value !== 'object') return { ok: false, error: 'empty SecContext result' }
          return { ok: true, view: value }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async applySmartContextEffort(sessionId, reasoningEffort) {
        try {
          const result = await this.ctx.remote.tokenForecast.applySmartContextEffort({ sessionId, reasoningEffort })
          if (result === null || typeof result !== 'object') return { ok: false, error: 'empty result' }
          if (result.ok === false) return { ok: false, error: typeof result.error === 'string' ? result.error : (result.error?.message ?? 'apply failed') }
          const value = result.value !== undefined ? result.value : result
          if (value === null || typeof value !== 'object' || value.ok !== true) return { ok: false, error: value?.error ?? 'apply failed' }
          await this.refreshAfterMutation(sessionId)
          return { ok: true, selected: value.selected ?? null }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      async setSmartContextGoal(sessionId, goal) {
        try {
          const result = await this.ctx.remote.tokenForecast.setSmartContextGoal({ sessionId, goal: goal === null || goal === undefined ? null : String(goal) })
          if (result === null || typeof result !== 'object') return { ok: false, error: 'empty result' }
          if (result.ok === false) return { ok: false, error: typeof result.error === 'string' ? result.error : (result.error?.message ?? 'goal save failed') }
          const value = result.value !== undefined ? result.value : result
          if (value === null || typeof value !== 'object' || value.ok !== true) return { ok: false, error: value?.error ?? 'goal save failed' }
          await this.refreshAfterMutation(sessionId)
          return { ok: true, goal: value.goal ?? null }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error) }
        }
      }
      dispose() {
        this.disposed = true
        for (const entry of this.sessions.values()) {
          if (entry.timer !== null) clearInterval(entry.timer)
          entry.listeners.clear()
        }
        this.sessions.clear()
      }
    }

    function useForecast(client, sessionId) {
      const getSnapshot = React.useCallback(() => client.getSnapshot(sessionId), [client, sessionId])
      const subscribe = React.useCallback(listener => client.subscribe(sessionId, listener), [client, sessionId])
      return useStoreValue(getSnapshot, subscribe)
    }

    /* ------------------------------- components ------------------------------- */

    function SwitchRow({ id, label, description, checked, onChange, disabled }) {
      const descId = description ? id + '-desc' : undefined
      return h('div', { className: 'tf-switch-row' },
        h('div', { className: 'tf-switch-text' },
          h('label', { htmlFor: id, className: 'tf-switch-label' }, label),
          description ? h('div', { id: descId, className: 'tf-switch-desc' }, description) : null),
        h('button', {
          id, type: 'button', role: 'switch', 'aria-checked': checked === true, 'aria-label': label,
          'aria-describedby': descId, className: 'tf-switch' + (checked === true ? ' tf-on' : ''),
          disabled: disabled === true, onClick: () => { if (!disabled) onChange(!checked) },
        }, h('span', { className: 'tf-switch-thumb', 'aria-hidden': true })))
    }

    function SettingsCard({ client, data, t, cardRef }) {
      const stored = data.settings
      const storedKey = JSON.stringify(stored)
      const [saving, setSaving] = React.useState(false)
      const savingRef = React.useRef(false)
      const [thresholdText, setThresholdText] = React.useState(String(stored.increaseThresholdCny))
      const [reserveText, setReserveText] = React.useState(String(stored.reserveCny))
      const [draft, setDraft] = React.useState(() => JSON.parse(storedKey))
      const [error, setError] = React.useState(null)
      const [errorField, setErrorField] = React.useState(null)
      const [flash, setFlash] = React.useState(false)
      React.useEffect(() => {
        setDraft(JSON.parse(storedKey))
        setThresholdText(String(stored.increaseThresholdCny))
        setReserveText(String(stored.reserveCny))
      }, [storedKey])
      React.useEffect(() => {
        if (!flash) return undefined
        const timer = setTimeout(() => setFlash(false), 1800)
        return () => clearTimeout(timer)
      }, [flash])

      const save = async patch => {
        if (savingRef.current) return
        savingRef.current = true
        setError(null)
        setErrorField(null)
        setFlash(false)
        setSaving(true)
        const result = await client.saveSettings(patch)
        savingRef.current = false
        setSaving(false)
        if (!result.ok) {
          setError(result.error || t('saveFailed'))
          return
        }
        setDraft(previous => ({ ...previous, ...patch }))
        setFlash(true)
      }
      const parseNumber = (text) => {
        const normalized = String(text).replace(',', '.').trim()
        if (normalized === '') return NaN
        const value = Number(normalized)
        return Number.isFinite(value) && value >= 0 ? Math.round(value * 10000) / 10000 : NaN
      }
      const storedNum = Number(stored.increaseThresholdCny)
      const storedReserve = Number(stored.reserveCny)
      const parsedThreshold = parseNumber(thresholdText)
      const parsedReserve = parseNumber(reserveText)
      const reserveActive = draft.warnExceed && draft.useReserve
      const thresholdDirty = Number.isFinite(parsedThreshold) ? parsedThreshold !== storedNum : thresholdText !== String(storedNum)
      const reserveDirty = reserveActive && (Number.isFinite(parsedReserve) ? parsedReserve !== storedReserve : reserveText !== String(storedReserve))
      const dirty = thresholdDirty || reserveDirty
      const commitNumbers = () => {
        const threshold = parseNumber(thresholdText)
        const reserve = parseNumber(reserveText)
        if (!Number.isFinite(threshold)) {
          setError(t('invalidNumber'))
          setErrorField('threshold')
          setThresholdText(String(stored.increaseThresholdCny))
          return
        }
        if (reserveActive && !Number.isFinite(reserve)) {
          setError(t('invalidNumber'))
          setErrorField('reserve')
          setReserveText(String(stored.reserveCny))
          return
        }
        if (!dirty) { setError(null); setErrorField(null); return }
        void save({ increaseThresholdCny: threshold, reserveCny: reserveActive ? reserve : draft.reserveCny })
      }
      const onKeyDown = (event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }

      const statusText = saving ? t('saving') : error ? error : dirty ? t('unsaved') : flash ? t('saved') : ''
      const statusTone = error ? 'error' : (!saving && !dirty && flash) ? 'ok' : undefined
      return h('section', { className: 'tf-card', 'aria-label': t('settingsTitle'), ref: cardRef },
        h('h3', { className: 'tf-section-title' }, t('settingsTitle')),
        h('div', { id: 'tf-save-line', className: 'tf-save-line', 'data-tone': statusTone, 'data-tf-feedback': statusTone || (saving ? 'saving' : 'idle'), role: error ? 'alert' : 'status', 'aria-live': error ? undefined : 'polite', 'aria-label': statusText || undefined },
          statusText ? h('span', null, statusText) : null),
        h('div', { className: 'tf-settings' },
          h(SwitchRow, { id: 'tf-warn-increase', label: t('warnIncrease'), description: t('warnIncreaseDesc'), checked: draft.warnIncrease, disabled: saving, onChange: (value) => { void save({ warnIncrease: value }) } }),
          h('div', { className: 'tf-inputs' },
            h('label', { className: 'tf-field', htmlFor: 'tf-threshold' },
              h('span', { className: 'tf-field-label' }, t('thresholdLabel')),
              h('span', { className: 'tf-input-wrap', 'data-invalid': errorField === 'threshold' ? 'true' : undefined },
                h('input', { id: 'tf-threshold', className: 'tf-input', type: 'number', inputMode: 'decimal', min: '0', step: '0.01', value: thresholdText, 'aria-invalid': errorField === 'threshold' ? true : undefined, 'aria-describedby': 'tf-threshold-hint', onChange: (event) => { setThresholdText(event.target.value); setError(null); setErrorField(null) }, onBlur: commitNumbers, onKeyDown }),
                h('span', { className: 'tf-input-unit', 'aria-hidden': true }, '¥'))),
            h('span', { id: 'tf-threshold-hint', className: 'tf-field-label', style: { alignSelf: 'end', paddingBottom: '9px' } }, t('thresholdHint'))),
          h('div', { className: 'tf-suboption', 'data-disabled': draft.warnExceed ? 'false' : 'true' },
            h('label', { className: 'tf-check', 'data-disabled': draft.warnExceed ? 'false' : 'true' },
              h('input', {
                id: 'tf-use-reserve', type: 'checkbox', checked: draft.useReserve === true, disabled: saving || !draft.warnExceed,
                onChange: (event) => { void save({ useReserve: event.target.checked }) },
              }),
              h('span', { className: 'tf-check-text' },
                h('span', { className: 'tf-check-title' }, t('useReserve')),
                h('span', { className: 'tf-switch-desc' }, t('useReserveDesc')))),
            h('label', { className: 'tf-field', htmlFor: 'tf-reserve' },
              h('span', { className: 'tf-field-label' }, t('reserveLabel')),
              h('span', { className: 'tf-input-wrap', 'data-disabled': reserveActive ? 'false' : 'true', 'data-invalid': errorField === 'reserve' ? 'true' : undefined },
                h('input', {
                  id: 'tf-reserve', className: 'tf-input', type: 'number', inputMode: 'decimal', min: '0', step: '0.01',
                  value: reserveText, disabled: !reserveActive, 'aria-invalid': errorField === 'reserve' ? true : undefined,
                  onChange: (event) => { setReserveText(event.target.value); setError(null); setErrorField(null) }, onBlur: commitNumbers, onKeyDown,
                }),
                h('span', { className: 'tf-input-unit', 'aria-hidden': true }, '¥')))),
          h(SwitchRow, { id: 'tf-agent-chronology', label: t('agentChronology'), description: t('agentChronologyDesc'), checked: draft.agentChronology, disabled: saving, onChange: (value) => { void save({ agentChronology: value }) } })))
    }

    function BalanceCard({ data, client, t }) {
      const balance = data.balance
      const [busy, setBusy] = React.useState(false)
      const refresh = async () => {
        if (busy) return
        setBusy(true)
        await client.refreshBalance()
        setBusy(false)
      }
      const ready = balance.status === 'ready' && typeof balance.totalCny === 'number'
      return h('section', { className: 'tf-card', 'aria-label': t('balance') },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, t('balance')),
          h('button', { type: 'button', className: 'tf-btn', disabled: busy, onClick: () => { void refresh() } },
            h('span', { className: busy ? 'tf-spin' : undefined, style: { display: 'inline-flex' } }, h(RefreshIcon)), busy ? t('refreshing') : t('refresh'))),
        ready || (balance.totalCny !== null && balance.totalCny !== undefined)
          ? h(React.Fragment, null,
            h('div', { className: 'tf-balance-main' },
              h('span', { className: 'tf-big', 'data-tf-balance': String(balance.totalCny) }, cny(balance.totalCny)),
              balance.status !== 'ready' ? h('span', { className: 'tf-badge tf-badge-increase' }, t('balanceStale')) : null),
            h('div', { className: 'tf-muted tf-small tf-num' },
              t('balanceRecharge', { value: cny(balance.rechargeCny) }) + '  ·  ' + t('balanceBonus', { value: cny(balance.bonusCny) })),
            balance.updatedAt ? h('div', { className: 'tf-muted tf-tiny tf-num' }, t('balanceUpdated', { time: clock(balance.updatedAt, true) })) : null)
          : null,
        balance.status === 'signed-out' ? h('div', { className: 'tf-notice tf-notice-warn' }, t('balanceSignedOut')) : null,
        balance.status === 'unsupported' ? h('div', { className: 'tf-notice tf-notice-warn' }, t('balanceUnsupported')) : null,
        balance.status === 'failed' ? h('div', { className: 'tf-notice tf-notice-error' }, t('balanceFailed')) : null,
        balance.status === 'idle' || balance.status === 'loading' ? h('div', { className: 'tf-muted tf-small' }, t('balanceLoading')) : null)
    }

    function TariffClockBar({ clock, t }) {
      useNow(1000)
      if (clock === null || clock === undefined) return null
      if (clock.band === 'offpeak') {
        return h('div', { className: 'tf-peak-bar tf-peak-bar-off', 'data-tf-tariff': 'offpeak', role: 'status' },
          h('span', { className: 'tf-badge tf-badge-ok tf-offpeak-badge' }, t('peakStatusOffpeak')))
      }
      const remaining = typeof clock.nextChangeAt === 'number' ? Math.max(0, clock.nextChangeAt - Date.now()) : null
      return h('div', { className: 'tf-peak-bar tf-peak-bar-on', 'data-tf-tariff': 'peak', role: 'status' },
        h('span', { className: 'tf-peak-dot', 'aria-hidden': true }),
        h('span', { className: 'tf-peak-label' }, t('peakUntilOffpeak')),
        h('span', { className: 'tf-peak-timer' }, remaining === null ? '—' : formatCountdown(remaining)))
    }

    /**
     * All notification switches live on the Forecast tab, separately from the
     * Control rules. SmartECO only changes numeric limits; it never turns
     * notifications on or off.
     */
    function NotificationsCard({ data, client, t, cardRef }) {
      const settings = data?.settings ?? {}
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [flash, setFlash] = React.useState(false)
      React.useEffect(() => {
        if (!flash) return undefined
        const timer = setTimeout(() => setFlash(false), 1800)
        return () => clearTimeout(timer)
      }, [flash])
      const save = async patch => {
        if (busy) return
        setBusy(true)
        setError(null)
        setFlash(false)
        const result = await client.saveSettings(patch)
        setBusy(false)
        if (!result.ok) { setError(result.error || t('saveFailed')); return }
        setFlash(true)
      }
      const row = (id, labelKey, descKey, checked, field) => h(SwitchRow, {
        id, label: t(labelKey), description: t(descKey), checked, disabled: busy,
        onChange: value => { void save({ [field]: value === true }) },
      })
      return h('section', { className: 'tf-card', 'aria-label': t('notificationsTitle'), ref: cardRef, 'data-tf-notifications': '' },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, t('notificationsTitle')),
          flash ? h('span', { className: 'tf-badge tf-badge-ok' }, t('saved')) : null),
        h('div', { className: 'tf-muted tf-small' }, t('notificationsHint')),
        h('div', { className: 'tf-settings' },
          row('tf-notify-each', 'notifyEach', 'notifyEachDesc', settings.notifyEachRequest !== false, 'notifyEachRequest'),
          row('tf-notify-turn-budget', 'notifyTurnBudget', 'notifyTurnBudgetDesc', settings.notifyTurnBudget !== false, 'notifyTurnBudget'),
          row('tf-notify-session-budget', 'notifySessionBudget', 'notifySessionBudgetDesc', settings.notifySessionBudget !== false, 'notifySessionBudget'),
          row('tf-notify-exceed', 'warnExceed', 'warnExceedDesc', settings.warnExceed !== false, 'warnExceed'),
          row('tf-notify-peak', 'warnPeak', 'warnPeakDesc', settings.warnPeak === true, 'warnPeak'),
          row('tf-notify-context', 'notifyContextPressure', 'notifyContextPressureDesc', settings.notifyContextPressure !== false, 'notifyContextPressure'),
          row('tf-notify-loop', 'notifyLoop', 'notifyLoopDesc', settings.notifyLoop !== false, 'notifyLoop'),
          row('tf-notify-subagents-peak', 'notifySubagentPeak', 'notifySubagentPeakDesc', settings.notifySubagentPeak !== false, 'notifySubagentPeak')),
        error ? h('div', { className: 'tf-small tf-control-warn', role: 'alert' }, error) : null)
    }

    function PeakTab({ clock, t }) {
      const now = useNow(1000)
      if (clock === null || clock === undefined) {
        return h('div', { className: 'tf-empty' }, t('peakUnavailable'))
      }
      const isPeak = clock.band === 'peak'
      const remaining = typeof clock.nextChangeAt === 'number' ? Math.max(0, clock.nextChangeAt - now) : null
      const statusBadge = isPeak
        ? h('span', { className: 'tf-badge tf-badge-increase' }, t('peakStatusPeak'))
        : h('span', { className: 'tf-badge tf-badge-ok tf-offpeak-badge' }, t('peakStatusOffpeak'))
      const reasonNote = clock.holidayName
        ? t('peakHolidayNote', { name: clock.holidayName })
        : clock.isWeekend ? t('peakWeekendNote') : t('peakWorkdayNote')
      const calendar = clock.calendar ?? {}
      const sourceLine = calendar.source === 'network'
        ? t('peakCalendarSourceNetwork', { time: dateTime(calendar.fetchedAt) })
        : calendar.source === 'cache'
          ? t('peakCalendarSourceCache', { time: dateTime(calendar.fetchedAt ?? calendar.checkedAt) })
          : t('peakCalendarSourceBundled')
      const upcoming = Array.isArray(clock.upcomingHolidays) ? clock.upcomingHolidays : []
      const schedule = Array.isArray(clock.schedule) ? clock.schedule : []
      const offpeakLocal = clock.offpeakLocal !== null && typeof clock.offpeakLocal === 'object'
        ? clock.offpeakLocal
        : {
          beijing: [{ from: '00:00', to: '09:00' }, { from: '12:00', to: '14:00' }, { from: '18:00', to: '24:00' }],
          moscow: [{ from: '00:00', to: '04:00' }, { from: '07:00', to: '09:00' }, { from: '13:00', to: '24:00' }],
        }
      const windowsText = windows => (Array.isArray(windows) ? windows : [])
        .filter(window => window !== null && typeof window === 'object' && typeof window.from === 'string' && typeof window.to === 'string')
        .map(window => window.from + '–' + window.to)
        .join(', ')
      const clocks = h('div', { className: 'tf-clocks' },
        h('div', { className: 'tf-clock-box' },
          h('div', { className: 'tf-clock-zone' }, t('peakBeijingZone')),
          h('div', { className: 'tf-clock-time' }, timeInZone(now, 'Asia/Shanghai', true)),
          h('div', { className: 'tf-clock-date' }, formatInZone(now, 'Asia/Shanghai', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }))),
        h('div', { className: 'tf-clock-box' },
          h('div', { className: 'tf-clock-zone' }, t('peakMoscowZone')),
          h('div', { className: 'tf-clock-time' }, timeInZone(now, 'Europe/Moscow', true)),
          h('div', { className: 'tf-clock-date' }, formatInZone(now, 'Europe/Moscow', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }))))
      const fixedWindows = h('div', { className: 'tf-offpeak-fixed-head' },
        h('div', { className: 'tf-offpeak-fixed-title' }, t('peakOffpeakFixedTitle')),
        h('div', { className: 'tf-offpeak-note' }, t('peakOffpeakAllDayNote')))
      const allDayOffpeak = clock.band === 'offpeak' && (clock.isWeekend === true || clock.isHoliday === true)
      const nearestBeijing = nearestOffpeakWindow(offpeakLocal.beijing, now, 'Asia/Shanghai', allDayOffpeak)
      const nearestMoscow = nearestOffpeakWindow(offpeakLocal.moscow, now, 'Europe/Moscow', allDayOffpeak)
      const nearestText = window => window === null ? '—'
        : window.allDay === true ? t('peakOffpeakAllDay')
          : window.from + '–' + window.to
      const fixedClocks = h('div', { className: 'tf-clocks', 'data-tf-offpeak-local': '' },
        h('div', { className: 'tf-clock-box tf-offpeak-box' },
          h('div', { className: 'tf-clock-zone' }, t('peakBeijingZone')),
          h('div', { className: 'tf-clock-time tf-offpeak-time', 'data-tf-offpeak-window': 'beijing' }, nearestText(nearestBeijing))),
        h('div', { className: 'tf-clock-box tf-offpeak-box' },
          h('div', { className: 'tf-clock-zone' }, t('peakMoscowZone')),
          h('div', { className: 'tf-clock-time tf-offpeak-time', 'data-tf-offpeak-window': 'moscow' }, nearestText(nearestMoscow))))
      const currentCard = h('section', { className: 'tf-card', 'aria-label': t('peakCurrent'), 'data-tf-tariff': clock.band },
        h('div', { className: 'tf-peak-status-row' },
          h('h3', { className: 'tf-section-title' }, t('peakCurrent')),
          statusBadge),
        h('div', { className: 'tf-muted tf-small' }, isPeak ? t('peakNowDescPeak') : t('peakNowDescOffpeak')),
        h('div', { className: 'tf-peak-status-row' },
          h('span', { className: 'tf-small tf-muted' }, isPeak ? t('peakUntilOffpeak') : t('peakUntilPeak')),
          h('span', { className: 'tf-peak-big-timer' }, remaining === null ? '—' : formatCountdown(remaining))),
        h('div', { className: 'tf-muted tf-small' }, reasonNote),
        clocks,
        fixedWindows,
        fixedClocks)
      const scheduleCard = h('section', { className: 'tf-card', 'aria-label': t('peakScheduleTitle') },
        h('h3', { className: 'tf-section-title' }, t('peakScheduleTitle')),
        h('div', { className: 'tf-muted tf-small' }, t('peakScheduleHint')),
        h('div', { className: 'tf-day-list' }, schedule.map(day => {
          const kindText = day.kind === 'weekend'
            ? (day.holidayName ? t('peakWeekend') + ' · ' + t('peakHoliday', { name: day.holidayName }) : t('peakWeekend'))
            : day.kind === 'holiday' ? t('peakHoliday', { name: day.holidayName }) : t('peakWorkday')
          return h('div', { key: day.date, className: 'tf-day-row', 'data-day-kind': day.kind },
            h('div', { className: 'tf-day-head' },
              h('span', { className: 'tf-day-date' }, scheduleDayLabel(day)),
              h('span', { className: 'tf-day-kind' }, kindText)),
            day.offpeakAllDay
              ? h('div', { className: 'tf-day-offpeak' }, t('peakOffpeakAllDay'))
              : h('div', { className: 'tf-day-windows' },
                h('span', null, t('peakBeijingShort') + ': ' + windowsText(offpeakLocal.beijing)),
                h('span', null, t('peakMoscowShort') + ': ' + windowsText(offpeakLocal.moscow))))
        })))
      const holidaysCard = h('section', { className: 'tf-card', 'aria-label': t('peakCalendarTitle') },
        h('h3', { className: 'tf-section-title' }, t('peakCalendarTitle')),
        h('div', { className: 'tf-muted tf-small' }, sourceLine),
        calendar.error ? h('div', { className: 'tf-notice tf-notice-warn' }, t('peakCalendarError')) : null,
        Array.isArray(calendar.years) && calendar.years.length > 0
          ? h('div', { className: 'tf-muted tf-tiny' }, t('peakCalendarYears', { years: calendar.years.join(', ') }))
          : null,
        h('div', { className: 'tf-small', style: { fontWeight: 500, color: 'var(--dsw-alias-label-primary)' } }, t('peakUpcomingTitle')),
        upcoming.length > 0
          ? h('div', { className: 'tf-holiday-list' }, upcoming.map(group => h('div', { key: group.name + group.startDate, className: 'tf-holiday-row' },
            h('span', null, group.name),
            h('span', { className: 'tf-muted tf-num' }, group.startDate === group.endDate
              ? formatDateKey(group.startDate)
              : formatDateKey(group.startDate) + ' – ' + formatDateKey(group.endDate)))))
          : h('div', { className: 'tf-muted tf-small' }, t('peakNoUpcoming')),
        h('div', { className: 'tf-holiday-notes' },
          h('span', null, t('peakCalendarNote')),
          h('span', null, t('peakCalendarRefreshNote'))))
      return h(React.Fragment, null, currentCard, scheduleCard, holidaysCard)
    }

    function controlAlertItem(alert, t) {
      if (alert === null || typeof alert !== 'object') return null
      const data = alert.data ?? {}
      const base = { key: alert.id, kind: alert.kind, tone: alert.tone === 'error' ? 'error' : 'warn', icon: '!', title: '', text: '' }
      switch (alert.kind) {
        case 'budgetTurn':
          return { ...base, title: t('controlAlertBudgetTurnTitle'), text: t('controlAlertBudgetTurnText', { cost: cny(data.costCny), limit: cny(data.limitCny) }) }
        case 'budgetSession':
          return { ...base, title: t('controlAlertBudgetSessionTitle'), text: t('controlAlertBudgetSessionText', { cost: cny(data.costCny), limit: cny(data.limitCny) }) }
        case 'budgetTurnTokens':
          return { ...base, title: t('controlAlertBudgetTurnTokensTitle'), text: t('controlAlertBudgetTurnTokensText', { tokens: tokens(data.tokens), limit: tokens(data.limit) }) }
        case 'budgetSessionTokens':
          return { ...base, title: t('controlAlertBudgetSessionTokensTitle'), text: t('controlAlertBudgetSessionTokensText', { tokens: tokens(data.tokens), limit: tokens(data.limit) }) }
        case 'contextHigh': {
          const percentValue = typeof data.ratio === 'number' ? percent(data.ratio) : '—'
          const used = typeof data.usedTokens === 'number' ? tokens(data.usedTokens) : '—'
          const window = typeof data.contextWindow === 'number' ? tokens(data.contextWindow) : '—'
          const text = data.compactDue === true
            ? t('controlAlertContextCompactText', { percent: percentValue, used, window, compact: percent(data.compactRatio) })
            : t('controlAlertContextText', { percent: percentValue, used, window, warn: percent(data.warnRatio), compact: percent(data.compactRatio) })
          return { ...base, title: t('controlAlertContextTitle'), text }
        }
        case 'loop':
          return { ...base, icon: '↻', title: t('controlAlertLoopTitle'), text: t('controlAlertLoopText', { tool: data.tool ?? 'tool', count: String(data.count ?? '—'), threshold: String(data.threshold ?? '—') }) }
        case 'subagentCalls':
          return { ...base, title: t('controlAlertSubagentCallsTitle'), text: t('controlAlertSubagentCallsText', { name: data.name ?? '—', calls: String(data.calls ?? '—'), limit: String(data.limit ?? '—') }) }
        case 'subagentCost':
          return { ...base, title: t('controlAlertSubagentCostTitle'), text: t('controlAlertSubagentCostText', { name: data.name ?? '—', cost: cny(data.costCny), limit: cny(data.limitCny) }) }
        case 'subagentPeak':
          return { ...base, title: t('controlAlertSubagentPeakTitle'), text: t('controlAlertSubagentPeakText') }
        case 'stopped':
          return { ...base, tone: 'error', title: t('controlAlertStoppedTitle'), text: t('controlAlertStoppedText', { detail: data.detail ?? data.kind ?? '—' }) }
        case 'handoff': {
          const text = data.kind === 'checks'
            ? t('controlAlertHandoffChecksText', { launcher: data.launcherPath ?? '—', log: data.logPath ?? '—', summary: data.summaryPath ?? '—' })
            : t('controlAlertHandoffBuildText', { launcher: data.launcherPath ?? '—', log: data.logPath ?? '—' })
          return { ...base, icon: '▶', title: t('controlAlertHandoffTitle'), text }
        }
        default:
          return null
      }
    }

    function ContextCard({ data, client, t, idPrefix = 'tf-ctl' }) {
      const control = data.control ?? {}
      const settings = data.settings ?? {}
      const context = control.context ?? {}
      const [compactBusy, setCompactBusy] = React.useState(false)
      const [compactMessage, setCompactMessage] = React.useState(null)
      const [compactTone, setCompactTone] = React.useState(null)
      const [autoBusy, setAutoBusy] = React.useState(false)
      const [autoError, setAutoError] = React.useState(null)
      const compact = async () => {
        if (compactBusy) return
        setCompactBusy(true)
        setCompactMessage(null)
        setCompactTone(null)
        const result = await client.compactNow(data.sessionId)
        setCompactBusy(false)
        if (!result.ok) {
          const error = result.error || '—'
          setCompactMessage(/not smaller|smaller summary/i.test(error)
            ? t('controlCompactTooSmall')
            : t('controlCompactFailed', { error }))
          setCompactTone('error')
        } else if (result.scheduled === true) {
          setCompactMessage(t('controlCompactScheduled'))
          setCompactTone('ok')
        } else if (result.compacted) {
          setCompactMessage(t(result.forced === true ? 'controlCompactForcedDone' : 'controlCompactDone', {
            tokens: tokens(result.shadowedTokenCount ?? 0),
          }))
          setCompactTone('ok')
        } else {
          setCompactMessage(t('controlCompactNothing'))
          setCompactTone('ok')
        }
      }
      const toggleAuto = async value => {
        if (autoBusy) return
        setAutoBusy(true)
        setAutoError(null)
        const result = await client.saveSettings({ compactMode: value ? 'auto' : 'warn' })
        setAutoBusy(false)
        if (!result.ok) setAutoError(result.error || t('saveFailed'))
      }
      const contextValue = typeof context.usedTokens === 'number' && Number.isFinite(context.usedTokens)
        ? (typeof context.contextWindow === 'number' && context.contextWindow > 0
          ? t('controlContextUsed', { used: tokens(context.usedTokens), window: tokens(context.contextWindow), percent: percent(context.ratio) })
          : t('controlContextNoWindow', { used: tokens(context.usedTokens) }))
        : t('controlContextUnavailable')
      return h('section', { className: 'tf-card', 'aria-label': t('controlContextTitle'), 'data-tf-context': '' },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, t('controlContextTitle')),
          context.compactDue === true || context.warn === true ? h('span', { className: 'tf-badge tf-badge-increase' }, context.compactDue === true ? t('controlAlertContextTitle') : '!') : null),
        h('div', { className: 'tf-control-list' },
          h('div', { className: 'tf-control-row' }, h('span', null, contextValue)),
          h('div', { className: 'tf-control-row' }, h('span', null, t('controlContextWarnThreshold', { percent: percent(context.warnRatio) })), h('span', null, t('controlContextCompactThreshold', { percent: percent(context.compactRatio) })))),
        h(SwitchRow, {
          id: idPrefix + '-auto-compact', label: t('autoCompactLabel'), description: t('autoCompactDesc'),
          checked: settings.compactMode === 'auto', disabled: autoBusy,
          onChange: value => { void toggleAuto(value) },
        }),
        autoError ? h('div', { className: 'tf-small tf-control-warn', role: 'alert' }, autoError) : null,
        h('div', { className: 'tf-row', style: { alignItems: 'center' } },
          h('button', { type: 'button', className: 'tf-btn', disabled: compactBusy, onClick: () => { void compact() } }, compactBusy ? t('controlCompacting') : t('controlCompactButton'))),
        h('div', { className: 'tf-muted tf-small' }, t('controlCompactHint')),
        compactMessage ? h('div', { className: 'tf-small ' + (compactTone === 'error' ? 'tf-control-warn' : 'tf-control-ok'), role: 'status' }, compactMessage) : null)
    }

    function SmartModeCard({ data, client, t }) {
      const settings = data.settings ?? {}
      const control = data.control ?? {}
      const report = control.smart?.report ?? null
      const smartOn = settings.smartMode === true
      const [busy, setBusy] = React.useState(false)
      const [coreBusy, setCoreBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const toggleSmart = async () => {
        if (busy || coreBusy) return
        setBusy(true)
        setError(null)
        setNotice(null)
        const result = smartOn
          ? await client.saveSettings({ smartMode: false })
          : await client.applySmartMode()
        setBusy(false)
        if (!result.ok) {
          setError(t('smartApplyFailed', { error: result.error || '—' }))
          return
        }
        const enabledNotice = result.settings?.smartModeProfile === 'auto' ? t('smartAppliedNotice')
          : result.settings?.smartModeProfile === 'manual' ? t('smartManualNotice') : t('smartPolicyAppliedNotice')
        setNotice(smartOn ? t('smartDisabledNotice') : enabledNotice)
      }
      const toggleCore = async value => {
        if (busy || coreBusy) return
        setCoreBusy(true)
        setError(null)
        setNotice(null)
        const result = await client.saveSettings({ coreMode: value === true })
        setCoreBusy(false)
        if (!result.ok) setError(t('smartApplyFailed', { error: result.error || '—' }))
      }
      const scanned = report?.scanned ?? {}
      const reportBlock = report !== null && typeof report === 'object' && report.policy !== 'manual'
        ? h('div', { className: 'tf-smart-report', 'data-tf-smart-report': '' },
          h('div', { className: 'tf-small' }, t('smartReportSummary', {
            sessions: String(scanned.sessions ?? 0), roots: String(scanned.roots ?? 0),
            children: String(scanned.children ?? 0), turns: String(scanned.turnSamples ?? 0),
          })),
          Number.isFinite(report.appliedAt) ? h('div', { className: 'tf-muted tf-tiny' }, t('smartReportDate', { time: dateTime(report.appliedAt) })) : null,
          report.source === 'dynamic-spend' ? h('div', { className: 'tf-muted tf-tiny' }, t('smartReportDynamic')) : null,
          h('div', { className: 'tf-small tf-num' }, t('smartReportThresholds', {
            turnWarn: cny(settings.turnWarnCny), turnStop: cny(settings.turnStopCny),
            sessionWarn: cny(settings.sessionWarnCny), sessionStop: cny(settings.sessionStopCny),
          })),
          h('div', { className: 'tf-small tf-num' }, t('smartReportSubagent', {
            calls: String(settings.subagentMaxCalls ?? '—'), warn: cny(settings.subagentWarnCny), stop: cny(settings.subagentStopCny),
          })))
        : null
      return h('section', { className: 'tf-card tf-smart-card', 'aria-label': t('controlSmartTitle'), 'data-tf-smart': smartOn ? 'on' : 'off' },
        h('div', { className: 'tf-smart-head' },
          h('div', { className: 'tf-smart-title' },
            h('h3', { className: 'tf-section-title' }, t('controlSmartTitle')),
            h('div', { className: 'tf-muted tf-small' }, t('smartDescription'))),
          h('span', { className: 'tf-badge ' + (smartOn ? 'tf-badge-ok' : 'tf-badge-idle') }, smartOn ? t('smartEnabledBadge') : t('smartDisabledBadge'))),
        h(SelectRow, { id: 'tf-smart-profile', label: t('smartProfileLabel'), description: t('smartProfileDesc'), value: settings.smartModeProfile || 'auto', t,
          options: [{ value: 'auto', labelKey: 'profileAuto' }, { value: 'max-savings', labelKey: 'profileMaxSavings' }, { value: 'balanced', labelKey: 'profileBalanced' }, { value: 'quality', labelKey: 'profileQuality' }, { value: 'manual', labelKey: 'profileManual' }],
          onChange: value => { void client.saveSettings({ smartModeProfile: value }) } }),
        h(SwitchRow, {
          id: 'tf-adaptive-controller', label: t('adaptiveControllerLabel'), description: t('adaptiveControllerDesc'),
          checked: settings.smartModeProfile !== 'manual' && settings.adaptiveControllerEnabled === true,
          disabled: busy || settings.smartModeProfile === 'manual',
          onChange: value => { void client.saveSettings({ adaptiveControllerEnabled: value }) },
        }),
        h(SwitchRow, {
          id: 'tf-dynamic-profile', label: t('dynamicProfile'), description: t('dynamicProfileDesc'),
          checked: settings.dynamicProfile === true,
          disabled: busy,
          onChange: value => { void client.saveSettings({ dynamicProfile: value }) },
        }),
        h('div', { className: 'tf-smart-actions' },
          h('button', {
            type: 'button', className: 'tf-btn tf-btn-primary tf-smart-btn', disabled: busy || coreBusy,
            'data-tf-smart-toggle': '', 'aria-pressed': smartOn, onClick: () => { void toggleSmart() },
          }, busy ? (smartOn ? t('smartButtonDisabling') : t('smartButtonBusy')) : smartOn ? t('smartButtonDisable') : t('smartButtonEnable')),
          h('div', { className: 'tf-smart-core' },
            h(SwitchRow, {
              id: 'tf-ctl-core-mode', label: t('coreInlineLabel'), description: t('coreInlineDesc'),
              checked: settings.coreMode === true, disabled: busy || coreBusy,
              onChange: value => { void toggleCore(value) },
            }))),
        reportBlock,
        error ? h('div', { className: 'tf-small tf-control-warn', role: 'alert', 'data-tf-smart-error': '' }, error) : null,
        notice ? h('div', { className: 'tf-small tf-control-ok', role: 'status' }, notice) : null)
    }

    function smartContextReasonKey(code) {
      if (code === 'simple') return 'smartContextReasonSimple'
      if (code === 'complex') return 'smartContextReasonComplex'
      if (code === 'already-low') return 'smartContextReasonAlreadyLow'
      if (code === 'already-high') return 'smartContextReasonAlreadyHigh'
      if (code === 'disabled') return 'smartContextReasonDisabled'
      if (code === 'reasoning-off') return 'smartContextReasonReasoningOff'
      if (code === 'core') return 'smartContextReasonCore'
      if (code === 'unsupported') return 'smartContextReasonUnsupported'
      if (code === 'unavailable') return 'smartContextReasonUnavailable'
      if (code === 'no-text') return 'smartContextReasonNoText'
      return 'smartContextReasonNormal'
    }

    function smartContextActionKey(action) {
      if (action === 'apply-effort') return 'smartContextActionApply'
      if (action === 'set-goal') return 'smartContextActionSetGoal'
      if (action === 'reset-goal') return 'smartContextActionResetGoal'
      if (action === 'inject-goal') return 'smartContextActionInject'
      return 'smartContextActionNone'
    }

    function smartContextErrorText(error, t) {
      const code = typeof error === 'string' ? error : (error?.message ?? String(error ?? ''))
      if (code === 'smart-context-invalid') return t('smartContextErrorInvalid')
      if (code === 'smart-context-disabled') return t('smartContextErrorDisabled')
      if (code === 'smart-context-reasoning-off') return t('smartContextErrorReasoningOff')
      if (code === 'smart-context-core') return t('smartContextErrorCore')
      if (code === 'smart-context-unavailable') return t('smartContextErrorUnavailable')
      if (code === 'smart-context-unsupported-effort') return t('smartContextErrorUnsupportedEffort')
      if (code === 'smart-context-invalid-goal') return t('smartContextErrorInvalidGoal')
      return code.length > 0 ? code : '—'
    }

    function handoffErrorText(error, detail, t) {
      const code = typeof error === 'string' ? error : (error?.message ?? String(error ?? ''))
      const extra = typeof detail === 'string' && detail.length > 0 ? detail : '—'
      if (code === 'handoff-busy') return t('handoffBusyError')
      if (code === 'handoff-no-prompt') return t('handoffNoPrompt')
      if (code === 'handoff-summary-incomplete') return t('handoffSummaryIncomplete')
      if (code === 'handoff-stop-failed') return t('handoffStopFailed', { detail: extra })
      if (code === 'handoff-external-active') return t('handoffExternalActive')
      if (code === 'handoff-create-unavailable') return t('handoffCreateUnavailable')
      if (code === 'handoff-create-failed') return t('handoffCreateFailed', { detail: extra })
      if (code === 'handoff-prompt-failed') return t('handoffPromptFailed', { detail: extra })
      return code.length > 0 ? code : '—'
    }

    function SmartContextCard({ data, client, t, idPrefix = 'tf-ctl' }) {
      const settings = data.settings ?? {}
      const sc = data.smartContext ?? null
      const [toggleBusy, setToggleBusy] = React.useState(false)
      const [toggleMsg, setToggleMsg] = React.useState(null)
      const [toggleTone, setToggleTone] = React.useState('ok')
      const [applyBusy, setApplyBusy] = React.useState(false)
      const [applyMsg, setApplyMsg] = React.useState(null)
      const [applyTone, setApplyTone] = React.useState('ok')
      const [goalDraft, setGoalDraft] = React.useState(sc?.goal?.text ?? '')
      const [goalBusy, setGoalBusy] = React.useState(false)
      const [goalMsg, setGoalMsg] = React.useState(null)
      const [goalTone, setGoalTone] = React.useState('ok')
      const goalText = sc?.goal?.text ?? ''
      React.useEffect(() => { setGoalDraft(goalText) }, [goalText])
      const toggle = async value => {
        if (toggleBusy) return
        setToggleBusy(true)
        setToggleMsg(null)
        const result = await client.saveSettings({ smartContextEnabled: value === true })
        setToggleBusy(false)
        if (!result.ok) {
          setToggleMsg(t('smartContextToggleFailed', { error: smartContextErrorText(result.error, t) }))
          setToggleTone('error')
        } else {
          setToggleMsg(t(value === true ? 'smartContextStatusOn' : 'smartContextStatusOff'))
          setToggleTone('ok')
        }
      }
      const toggleAnchor = async value => {
        if (toggleBusy) return
        setToggleBusy(true)
        setToggleMsg(null)
        const result = await client.saveSettings({ smartContextGoalAnchor: value === true })
        setToggleBusy(false)
        if (!result.ok) {
          setToggleMsg(t('smartContextToggleFailed', { error: smartContextErrorText(result.error, t) }))
          setToggleTone('error')
        } else {
          setToggleMsg(t(value === true ? 'smartContextAnchorOn' : 'smartContextAnchorOff'))
          setToggleTone('ok')
        }
      }
      const toggleReasoning = async value => {
        if (toggleBusy) return
        setToggleBusy(true)
        setToggleMsg(null)
        const result = await client.saveSettings({ smartContextReasoning: value === true })
        setToggleBusy(false)
        if (!result.ok) {
          setToggleMsg(t('smartContextToggleFailed', { error: smartContextErrorText(result.error, t) }))
          setToggleTone('error')
        } else {
          setToggleMsg(t(value === true ? 'smartContextReasoningOn' : 'smartContextReasoningOff'))
          setToggleTone('ok')
        }
      }
      const apply = async () => {
        const recommended = sc?.recommendedEffort
        if (applyBusy || !recommended) return
        setApplyBusy(true)
        setApplyMsg(null)
        const result = await client.applySmartContextEffort(data.sessionId, recommended.id)
        setApplyBusy(false)
        if (!result.ok) {
          setApplyMsg(t('smartContextApplyFailed', { error: smartContextErrorText(result.error, t) }))
          setApplyTone('error')
        } else {
          setApplyMsg(t('smartContextApplied', { effort: result.selected?.reasoningEffortName ?? recommended.name ?? recommended.id }))
          setApplyTone('ok')
        }
      }
      const saveGoal = async (value) => {
        if (goalBusy) return
        setGoalBusy(true)
        setGoalMsg(null)
        const result = await client.setSmartContextGoal(data.sessionId, value)
        setGoalBusy(false)
        if (!result.ok) {
          setGoalMsg(t('smartContextGoalFailed', { error: smartContextErrorText(result.error, t) }))
          setGoalTone('error')
        } else {
          setGoalMsg(t('smartContextGoalSaved'))
          setGoalTone('ok')
        }
      }
      if (sc === null || typeof sc !== 'object') {
        return h('section', { className: 'tf-card tf-smart-card', 'aria-label': t('controlSmartContextTitle'), 'data-tf-smart-context': 'unavailable' },
          h('h3', { className: 'tf-section-title' }, t('controlSmartContextTitle')),
          h('div', { className: 'tf-muted tf-small' }, t('smartContextLoading')))
      }
      const enabled = sc.enabled === true
      const reasoningEnabled = typeof sc.reasoningEnabled === 'boolean' ? sc.reasoningEnabled : settings.smartContextReasoning !== false
      const effortName = sc.recommendedEffort?.name ?? sc.recommendedEffort?.id ?? ''
      const currentText = sc.current !== null && sc.current !== undefined && typeof sc.current.model === 'string'
        ? t('smartContextCurrent', { model: sc.current.model, effort: sc.current.reasoningEffortName || sc.current.reasoningEffort || t('smartContextEffortDefault') })
        : t('smartContextCurrentUnknown')
      const recommendationText = enabled && reasoningEnabled && effortName.length > 0
        ? t('smartContextRecommendation', { effort: effortName })
        : (!reasoningEnabled ? t('smartContextRecommendationOff') : t('smartContextNoChange'))
      const canApply = enabled && reasoningEnabled && !sc.coreMode && sc.supported === true && effortName.length > 0
      const goalSourceLabel = sc.goal?.source === 'user' ? t('smartContextGoalUser') : t('smartContextGoalAuto')
      const effect = sc.effect !== null && typeof sc.effect === 'object' ? sc.effect : {}
      const lastAction = sc.lastAction !== null && typeof sc.lastAction === 'object' ? sc.lastAction : null
      return h('section', { className: 'tf-card tf-smart-card', 'aria-label': t('controlSmartContextTitle'), 'data-tf-smart-context': enabled ? 'on' : 'off' },
        h('div', { className: 'tf-smart-head' },
          h('div', { className: 'tf-smart-title' },
            h('h3', { className: 'tf-section-title' }, t('controlSmartContextTitle')),
            h('div', { className: 'tf-muted tf-small' }, t('smartContextDescription'))),
          h('span', { className: 'tf-badge ' + (enabled ? 'tf-badge-ok' : 'tf-badge-idle') }, t(enabled ? 'smartContextStatusOn' : 'smartContextStatusOff'))),
        h(SwitchRow, {
          id: idPrefix + '-smart-context', label: t('smartContextEnabledLabel'), description: t('smartContextEnabledDesc'),
          checked: enabled, disabled: toggleBusy, onChange: value => { void toggle(value) },
        }),
        h(SwitchRow, {
          id: idPrefix + '-smart-context-reasoning', label: t('smartContextReasoningLabel'), description: t('smartContextReasoningDesc'),
          checked: reasoningEnabled, disabled: toggleBusy || !enabled || sc.coreMode === true, onChange: value => { void toggleReasoning(value) },
        }),
        h(SwitchRow, {
          id: idPrefix + '-smart-context-anchor', label: t('smartContextAnchorLabel'), description: t('smartContextAnchorDesc'),
          checked: settings.smartContextGoalAnchor !== false, disabled: toggleBusy || !enabled, onChange: value => { void toggleAnchor(value) },
        }),
        toggleMsg ? h('div', { className: 'tf-small ' + (toggleTone === 'error' ? 'tf-control-warn' : 'tf-control-ok'), role: 'status' }, toggleMsg) : null,
        h('div', { className: 'tf-control-list' },
          h('div', { className: 'tf-control-row' }, h('span', null, currentText)),
          h('div', { className: 'tf-control-row' }, h('span', null, recommendationText)),
          sc.reasonCode === 'core' ? null : h('div', { className: 'tf-small tf-muted' }, t(smartContextReasonKey(sc.reasonCode))),
          canApply
            ? h('div', { className: 'tf-sc-actions' },
              h('button', { type: 'button', className: 'tf-btn', disabled: applyBusy, onClick: () => { void apply() }, 'data-tf-smart-context-apply': '' }, applyBusy ? t('smartContextApplying') : t('smartContextApply')))
            : null,
          reasoningEnabled ? h('div', { className: 'tf-muted tf-tiny' }, t('smartContextApplyNote')) : null,
          applyMsg ? h('div', { className: 'tf-small ' + (applyTone === 'error' ? 'tf-control-warn' : 'tf-control-ok'), role: 'status' }, applyMsg) : null,
          h('div', { className: 'tf-small tf-num' }, t('smartContextEffect', { reasoning: tokens(effect.reasoningTokens ?? 0), output: tokens(effect.outputTokens ?? 0) })),
          typeof effect.lastStepReasoningTokens === 'number'
            ? h('div', { className: 'tf-muted tf-small tf-num' }, t('smartContextEffectLastStep', { tokens: tokens(effect.lastStepReasoningTokens) }))
            : null,
          h('div', { className: 'tf-muted tf-small' }, t('smartContextLastInjection', { status: sc.lastInjection ? t('smartContextAnchorOn') : t('smartContextAnchorOff') })),
          lastAction
            ? h('div', { className: 'tf-muted tf-small' }, t('smartContextLastAction', { action: t(smartContextActionKey(lastAction.action)) }))
            : null),
        h('div', { className: 'tf-control-section' },
          h('h4', { className: 'tf-control-section-title' }, t('smartContextGoalTitle')),
          h('div', { className: 'tf-sc-goal-meta' },
            h('span', { className: 'tf-muted tf-tiny' }, goalSourceLabel),
            h('span', { className: 'tf-muted tf-tiny' }, t('smartContextLastInjection', { status: sc.goalAnchor === true ? t('smartContextAnchorOn') : t('smartContextAnchorOff') }))),
          h('textarea', {
            className: 'tf-sc-goal', rows: 3, placeholder: t('smartContextGoalPlaceholder'), value: goalDraft,
            'aria-label': t('smartContextGoalTitle'), 'data-tf-smart-context-goal': '',
            onChange: event => { setGoalDraft(event?.target?.value ?? '') },
          }),
          goalDraft.trim().length === 0 ? h('div', { className: 'tf-muted tf-tiny' }, t('smartContextGoalEmpty')) : null,
          h('div', { className: 'tf-sc-actions' },
            h('button', { type: 'button', className: 'tf-btn tf-btn-small', disabled: goalBusy, onClick: () => { void saveGoal(goalDraft) }, 'data-tf-smart-context-goal-save': '' }, goalBusy ? t('smartContextGoalSaving') : t('smartContextGoalSave')),
            h('button', { type: 'button', className: 'tf-btn tf-btn-small', disabled: goalBusy, onClick: () => { void saveGoal(null) }, 'data-tf-smart-context-goal-reset': '' }, t('smartContextGoalReset'))),
          goalMsg ? h('div', { className: 'tf-small ' + (goalTone === 'error' ? 'tf-control-warn' : 'tf-control-ok'), role: 'status' }, goalMsg) : null))
    }

    function ControlMetricsCards({ data, client, t, includeContext = false, idPrefix = 'tf-ctl' }) {
      const control = data.control ?? {}
      const steps = control.steps ?? {}
      const cache = control.cache ?? {}
      const budgets = control.budgets ?? {}
      const loop = control.loop ?? {}
      const subagents = control.subagents ?? {}
      const outputs = control.outputs ?? {}
      const stepsCard = h('section', { className: 'tf-card', 'aria-label': t('controlStepsTitle') },
        h('h3', { className: 'tf-section-title' }, t('controlStepsTitle')),
        h('div', { className: 'tf-control-list' },
          h('div', { className: 'tf-control-row' }, h('span', null, typeof steps.lastCostCny === 'number' ? t('controlLastStep', { cost: cny(steps.lastCostCny), tokens: tokens(steps.lastTokens ?? 0) }) : t('controlLastStepEmpty'))),
          typeof steps.averageCostCny === 'number' ? h('div', { className: 'tf-control-row' }, h('span', null, t('controlAverageStep', { cost: cny(steps.averageCostCny) }))) : null,
          h('div', { className: 'tf-control-row' }, h('span', null, t('controlCallsCount', { count: String(steps.calls ?? 0) }))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('controlCacheHit', { percent: percent(cache.hitRatio) }))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('controlCacheRead', { tokens: tokens(cache.readTokens ?? 0) })), h('span', null, t('controlCacheMiss', { tokens: tokens(cache.missTokens ?? 0) }))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('controlCacheWrite', { tokens: tokens(cache.writeTokens ?? 0) })), h('span', null, t('controlCacheOutput', { tokens: tokens(cache.outputTokens ?? 0) })))))
      const topOutputs = Array.isArray(control.topOutputs) ? control.topOutputs : []
      const outputsCard = h('section', { className: 'tf-card', 'aria-label': t('controlTopOutputsTitle') },
        h('h3', { className: 'tf-section-title' }, t('controlTopOutputsTitle')),
        topOutputs.length === 0
          ? h('div', { className: 'tf-muted tf-small' }, t('controlTopOutputsEmpty'))
          : h('div', { className: 'tf-control-list' }, topOutputs.map(item => h('div', { key: item.name, className: 'tf-control-row' },
            h('span', null, t('controlTopOutputRow', { name: item.name, chars: tokens(item.chars), lines: tokens(item.lines), results: String(item.results ?? 0) }))))))
      const loopCard = h('section', { className: 'tf-card', 'aria-label': t('controlLoopTitle') },
        h('h3', { className: 'tf-section-title' }, t('controlLoopTitle')),
        h('div', { className: 'tf-control-list' },
          h('div', { className: 'tf-control-row' }, h('span', null, loop.currentStreak > 0 ? t('controlLoopNow', { count: String(loop.currentStreak), threshold: String(loop.threshold ?? '—') }) : t('controlLoopNone'))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('controlLoopMax', { count: String(loop.maxStreak ?? 0) })))))
      const budgetCard = h('section', { className: 'tf-card', 'aria-label': t('controlBudgetsTitle') },
        h('h3', { className: 'tf-section-title' }, t('controlBudgetsTitle')),
        budgets.mode === 'off'
          ? h('div', { className: 'tf-muted tf-small' }, t('controlBudgetOff'))
          : h('div', { className: 'tf-control-list' },
            h('div', { className: 'tf-control-row' }, h('span', null, t('controlTurnBudget', { cost: cny(budgets.turn?.costCny ?? 0), limit: cny(budgets.turn?.warnCny ?? 0) }))),
            h('div', { className: 'tf-control-row' }, h('span', null, t('controlSessionBudget', { cost: cny(budgets.session?.costCny ?? 0), limit: cny(budgets.session?.warnCny ?? 0) }))),
            budgets.tokens?.enabled === true ? h('div', { className: 'tf-control-row' }, h('span', null, t('controlTokenBudget', { turn: tokens(budgets.tokens.turnTokens ?? 0), session: tokens(budgets.tokens.sessionTokens ?? 0) }))) : null))
      const children = Array.isArray(subagents.children) ? subagents.children : []
      const subagentsEnabled = subagents.enabled !== false
      const subagentCard = h('section', { className: 'tf-card', 'aria-label': t('controlSubagentsTitle') },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, t('controlSubagentsTitle')),
          subagentsEnabled && subagents.peakNow === true ? h('span', { className: 'tf-badge tf-badge-increase' }, t('subagentPeakPolicyLabel')) : null),
        children.length === 0
          ? h('div', { className: 'tf-muted tf-small' }, t('controlSubagentsNone'))
          : h('div', { className: 'tf-control-list' }, children.map(child => h('div', { key: child.id, className: 'tf-control-row' },
            h('span', null, t('controlSubagentRow', {
              name: child.name, calls: String(child.calls ?? 0), cost: cny(child.costCny ?? 0),
              active: (child.active ? t('controlSubagentActive') : '') + (child.overCalls ? t('controlSubagentOverCalls') : '') + (child.warnCost ? t('controlSubagentWarnCost') : ''),
            }))))),
        h('div', { className: 'tf-muted tf-small' },
          subagentsEnabled
            ? t('controlSubagentLimits', { calls: String(subagents.maxCalls ?? '—'), cost: cny(subagents.warnCny ?? 0) })
            : t('controlSubagentDisabled')),
        h('div', { className: 'tf-muted tf-tiny' }, t('controlSubagentBuiltinHint')))
      const outputsStatsCard = h('section', { className: 'tf-card', 'aria-label': t('controlOutputsTitle') },
        h('h3', { className: 'tf-section-title' }, t('controlOutputsTitle')),
        outputs.trimmed > 0
          ? h('div', { className: 'tf-control-list' },
            h('div', { className: 'tf-control-row' }, h('span', null, t('controlOutputsStats', { trimmed: String(outputs.trimmed ?? 0), saved: tokens(outputs.savedChars ?? 0) }))),
            outputs.lastFile ? h('div', { className: 'tf-control-path' }, t('controlOutputsLast', { file: outputs.lastFile })) : null)
          : outputs.lastOversize
            ? h('div', { className: 'tf-control-list' },
              h('div', { className: 'tf-control-row' }, h('span', null, t('controlOutputsOversize', {
                tool: outputs.lastOversize.tool, chars: tokens(outputs.lastOversize.chars),
                action: outputs.lastOversize.trimmed === true ? t('controlOutputsOversizeTrimmed') : t('controlOutputsOversizeKept'),
              }))))
            : h('div', { className: 'tf-muted tf-small' }, t('controlOutputsNone')))
      const cards = [stepsCard, budgetCard, outputsCard, loopCard, subagentCard, outputsStatsCard]
      if (includeContext === true) cards.unshift(h(ContextCard, { data, client, t, idPrefix }))
      return h(React.Fragment, null, ...cards)
    }

    function SelectRow({ id, label, description, value, options, onChange, t, disabled = false }) {
      const descId = description ? id + '-desc' : undefined
      return h('div', { className: 'tf-switch-row' },
        h('div', { className: 'tf-switch-text' },
          h('label', { htmlFor: id, className: 'tf-switch-label' }, label),
          description ? h('div', { id: descId, className: 'tf-switch-desc' }, description) : null),
        h('span', { className: 'tf-input-wrap', style: { flex: 'none', minWidth: '128px', height: '30px' } },
          h('select', { id, className: 'tf-input', value, disabled, 'aria-describedby': descId, onChange: event => onChange(event.target.value) },
            options.map(option => h('option', { key: option.value, value: option.value }, t(option.labelKey))))))
    }

    function ControlText({ id, label, description, value, placeholder, t, onCommit, disabled = false }) {
      const [text, setText] = React.useState(value ?? '')
      React.useEffect(() => { setText(value ?? '') }, [value])
      const commit = async () => {
        if (disabled) { setText(value ?? ''); return }
        if (text === (value ?? '')) return
        const ok = await onCommit(text)
        if (ok !== true) setText(value ?? '')
      }
      return h('label', { className: 'tf-field', htmlFor: id },
        h('span', { className: 'tf-field-label' }, label),
        description ? h('span', { className: 'tf-muted tf-tiny' }, description) : null,
        h('span', { className: 'tf-input-wrap' },
          h('input', {
            id, className: 'tf-input', type: 'text', value: text, placeholder: placeholder ?? '', disabled,
            onChange: event => setText(event.target.value), onBlur: () => { void commit() },
            onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } },
          })))
    }

    function ControlNumber({ id, label, value, unit, percentValue, integer, t, onCommit, disabled = false }) {
      const display = percentValue === true ? String(Math.round(Number(value) * 100)) : String(value)
      const [text, setText] = React.useState(display)
      React.useEffect(() => { setText(display) }, [display])
      const commit = async () => {
        const normalized = String(text).replace(',', '.').trim()
        const parsed = Number(normalized)
        if (normalized === '' || !Number.isFinite(parsed)) { setText(display); return }
        let next = percentValue === true ? parsed / 100 : parsed
        next = integer === true ? Math.round(next) : Math.round(next * 10000) / 10000
        if (next === Number(value)) { setText(display); return }
        const ok = await onCommit(next)
        if (ok !== true) setText(display)
      }
      return h('label', { className: 'tf-field', htmlFor: id },
        h('span', { className: 'tf-field-label' }, label),
        h('span', { className: 'tf-input-wrap' },
          h('input', {
            id, className: 'tf-input', type: 'number', inputMode: 'decimal', step: integer === true ? '1' : 'any', disabled,
            value: text, onChange: event => setText(event.target.value), onBlur: () => { void commit() },
            onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } },
          }),
          unit ? h('span', { className: 'tf-input-unit', 'aria-hidden': true }, unit) : null))
    }

    function ControlSettingsCard({ client, data, t }) {
      const stored = data.settings
      const storedKey = JSON.stringify(stored)
      const [draft, setDraft] = React.useState(stored)
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [flash, setFlash] = React.useState(false)
      React.useEffect(() => { setDraft(JSON.parse(storedKey)) }, [storedKey])
      React.useEffect(() => {
        if (!flash) return undefined
        const timer = setTimeout(() => setFlash(false), 1800)
        return () => clearTimeout(timer)
      }, [flash])
      const save = async patch => {
        const previous = draft
        const next = { ...draft, ...patch }
        setDraft(next)
        setError(null)
        setFlash(false)
        setSaving(true)
        const result = await client.saveSettings(patch)
        setSaving(false)
        if (result.ok) { setFlash(true); return true }
        setDraft(previous)
        setError(result.error || t('saveFailed'))
        return false
      }
      const statusText = saving ? t('saving') : error ? error : flash ? t('saved') : ''
      const statusTone = error ? 'error' : (!saving && flash) ? 'ok' : undefined
      const num = (key, labelKey, unit, options = {}) => h(ControlNumber, {
        id: 'tf-ctl-' + key, label: t(labelKey), value: draft[key], unit,
        percentValue: options.percent === true, integer: options.integer === true, t,
        disabled: options.disabled === true,
        onCommit: value => save({ [key]: value }),
      })
      const select = (key, labelKey, descKey, options, disabled = false) => h(SelectRow, {
        id: 'tf-ctl-' + key, label: t(labelKey), description: t(descKey), value: draft[key], options, t,
        disabled,
        onChange: value => { void save({ [key]: value }) },
      })
      const section = (titleKey, children) => h('div', { className: 'tf-control-section' },
        h('h4', { className: 'tf-control-section-title' }, t(titleKey)), ...children)
      const subagentsOff = draft.subagentsEnabled === false
      const sections = [
        section('budgetSection', [
          select('budgetMode', 'budgetModeLabel', 'budgetModeDesc', [{ value: 'off', labelKey: 'optionOff' }, { value: 'stop', labelKey: 'optionStop' }]),
          h('div', { className: 'tf-inputs' },
            num('turnWarnCny', 'turnWarnCnyLabel', '¥'), num('turnStopCny', 'turnStopCnyLabel', '¥'),
            num('sessionWarnCny', 'sessionWarnCnyLabel', '¥'), num('sessionStopCny', 'sessionStopCnyLabel', '¥')),
          h(SwitchRow, { id: 'tf-ctl-token-limits', label: t('tokenLimitsEnabledLabel'), description: t('tokenLimitsEnabledDesc'), checked: draft.tokenLimitsEnabled === true, onChange: value => { void save({ tokenLimitsEnabled: value }) } }),
          h('div', { className: 'tf-inputs' },
            num('turnStopTokens', 'turnStopTokensLabel', null, { integer: true }),
            num('sessionStopTokens', 'sessionStopTokensLabel', null, { integer: true })),
        ]),
        section('compactSection', [
          h('div', { className: 'tf-inputs' },
            num('contextWarnRatio', 'contextWarnRatioLabel', '%', { percent: true }),
            num('contextCompactRatio', 'contextCompactRatioLabel', '%', { percent: true })),
        ]),
        section('outputsSection', [
          h(SwitchRow, { id: 'tf-ctl-tool-output-mode', label: t('toolOutputModeLabel'), description: t('toolOutputModeDesc'), checked: draft.toolOutputMode === 'trim', onChange: value => { void save({ toolOutputMode: value ? 'trim' : 'warn' }) } }),
          h('div', { className: 'tf-inputs' },
            num('toolOutputWarnChars', 'toolOutputWarnCharsLabel', null, { integer: true }),
            num('toolOutputMaxChars', 'toolOutputMaxCharsLabel', null, { integer: true }),
            num('toolOutputMaxLines', 'toolOutputMaxLinesLabel', null, { integer: true }),
            num('toolOutputMaxTokens', 'outputTokenBudgetLabel', null, { integer: true })),
          h(SwitchRow, { id: 'tf-ctl-read-range', label: t('readRequireRangeLabel'), description: t('readRequireRangeDesc'), checked: draft.readRequireRange === true, onChange: value => { void save({ readRequireRange: value }) } }),
        ]),
        section('loopSection', [
          select('loopPolicy', 'loopPolicyLabel', 'loopPolicyDesc', [{ value: 'off', labelKey: 'optionOff' }, { value: 'deny', labelKey: 'optionDeny' }]),
          h('div', { className: 'tf-inputs' }, num('loopRepeatThreshold', 'loopRepeatThresholdLabel', null, { integer: true })),
        ]),
        section('subagentSection', [
          h(SwitchRow, {
            id: 'tf-ctl-subagents-enabled', label: t('subagentsEnabledLabel'), description: t('subagentsEnabledDesc'),
            checked: draft.subagentsEnabled !== false, disabled: saving,
            onChange: value => { void save({ subagentsEnabled: value }) },
          }),
          h('div', { className: 'tf-inputs' },
            num('subagentMaxCalls', 'subagentMaxCallsLabel', null, { integer: true, disabled: subagentsOff }),
            num('subagentWarnCny', 'subagentWarnCnyLabel', '¥', { disabled: subagentsOff }),
            num('subagentStopCny', 'subagentStopCnyLabel', '¥', { disabled: subagentsOff })),
          select('subagentPeakPolicy', 'subagentPeakPolicyLabel', 'subagentPeakPolicyDesc', [{ value: 'allow', labelKey: 'optionAllow' }, { value: 'deny', labelKey: 'optionDeny' }], subagentsOff),
          h('div', { className: 'tf-muted tf-tiny' }, t('subagentBuiltinHintShort')),
        ]),
        section('handoffSection', [
          h(SwitchRow, { id: 'tf-ctl-handoff-heavy', label: t('handoffHeavyRunLabel'), description: t('handoffHeavyRunDesc'), checked: draft.handoffHeavyRun === true, onChange: value => { void save({ handoffHeavyRun: value }) } }),
          h(SwitchRow, { id: 'tf-ctl-handoff-checks', label: t('handoffChecksLabel'), description: t('handoffChecksDesc'), checked: draft.handoffChecks === true, onChange: value => { void save({ handoffChecks: value }) } }),
          h(SelectRow, { id: 'tf-ctl-handoff-launcher', label: t('handoffLauncherLabel'), description: t('handoffLauncherDesc'), value: draft.handoffLauncher, options: [{ value: 'bat', labelKey: 'optionBat' }, { value: 'ps1', labelKey: 'optionPs1' }, { value: 'cmd', labelKey: 'optionCmd' }], t, disabled: false, onChange: value => { void save({ handoffLauncher: value }) } }),
          h(ControlText, { id: 'tf-ctl-heavy-patterns', label: t('heavyCommandPatternsLabel'), description: t('heavyCommandPatternsDesc'), value: draft.heavyCommandPatterns ?? '', t, onCommit: value => save({ heavyCommandPatterns: value }) }),
          h(ControlText, { id: 'tf-ctl-checks-patterns', label: t('checksCommandPatternsLabel'), description: t('checksCommandPatternsDesc'), value: draft.checksCommandPatterns ?? '', t, onCommit: value => save({ checksCommandPatterns: value }) }),
        ]),
      ]
      return h('section', { className: 'tf-card', 'aria-label': t('controlSettingsTitle') },
        h('h3', { className: 'tf-section-title' }, t('controlSettingsTitle')),
        h('div', { className: 'tf-save-line', 'data-tone': statusTone, role: error ? 'alert' : 'status', 'aria-live': error ? undefined : 'polite' }, statusText ? h('span', null, statusText) : null),
        h('div', { className: 'tf-settings' }, ...sections))
    }

    function BenchmarkCard({ benchmark, integration, readiness, sessionId, client, t }) {
      const measured = benchmark?.measured ?? {}
      const hasData = (measured.providerUsageCalls ?? 0) > 0
      const [taskKey, setTaskKey] = React.useState('')
      const [variant, setVariant] = React.useState('baseline')
      const [qualityScore, setQualityScore] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const fmt = value => Number.isFinite(value) ? Math.round(value).toLocaleString() : '—'
      const pct = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(2)}%` : '—'
      const points = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(2)}` : '—'
      const save = async () => {
        if (busy || !taskKey.trim()) return
        setBusy(true); setNotice(null)
        const rating = qualityScore.trim() === '' ? null : Number(qualityScore)
        const result = await client.recordBenchmarkSample(sessionId, taskKey.trim(), variant, Number.isFinite(rating) && rating >= 1 && rating <= 5 ? rating : null)
        setNotice(result.ok ? (result.duplicate ? t('benchmarkDuplicate') : t('benchmarkSaved')) : (result.error ?? t('benchmarkSaveError')))
        setBusy(false)
      }
      const comparison = benchmark?.comparison ?? { matchedTasks: 0, pairs: [] }
      return h('section', { className: 'tf-card', 'aria-label': t('benchmarkTitle'), 'data-tf-benchmark': '' },
        h('div', { className: 'tf-row' }, h('h3', { className: 'tf-section-title' }, t('benchmarkTitle')),
          h('span', { className: 'tf-badge tf-badge-idle' }, hasData ? t('benchmarkEvidence') : '—')),
        h('div', { className: 'tf-muted tf-small' }, t('benchmarkMeasured')),
        integration ? h('div', { className: 'tf-muted tf-tiny', role: 'status' }, `${t('integrationTitle')}: ${integration.hostStatus === 'connected' ? t('integrationConnected') : t('integrationDegraded')} · ${t('integrationSamples')}: ${fmt(integration.benchmark?.sampleCount ?? 0)} · ${t(integration.liveDshVerified ? 'integrationVerified' : 'integrationUnverified')}`) : null,
        readiness ? h('div', { className: 'tf-muted tf-tiny', role: 'status', 'data-readiness': readiness.status }, `${t('readinessTitle')}: ${t(`readiness_${readiness.status}`)} · ${readiness.checks.filter(item => item.status === 'pass').length}/${readiness.checks.length} ${t('readinessChecks')}`) : null,
        hasData ? h('div', { className: 'tf-control-list' },
          h('div', { className: 'tf-control-row' }, h('span', null, t('benchmarkInput')), h('strong', { className: 'tf-num' }, fmt(measured.inputTokens))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('benchmarkOutput')), h('strong', { className: 'tf-num' }, fmt(measured.outputTokens))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('benchmarkReasoning')), h('strong', { className: 'tf-num' }, fmt(measured.reasoningTokens))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('benchmarkCache')), h('strong', { className: 'tf-num' }, fmt(measured.cacheReadTokens) + ' / ' + fmt(measured.cacheWriteTokens))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('benchmarkCalls')), h('strong', { className: 'tf-num' }, fmt(measured.providerUsageCalls))),
          h('div', { className: 'tf-control-row' }, h('span', null, t('benchmarkCost')), h('strong', { className: 'tf-num' }, measured.costCoverage === 1 ? cny(measured.knownCostCny) : '—')))
          : h('div', { className: 'tf-muted tf-small' }, t('benchmarkNoUsage')),
        h('div', { className: 'tf-divider' }),
        h('label', { className: 'tf-label' }, t('benchmarkTaskKey')),
        h('input', { className: 'tf-input', type: 'text', maxLength: 160, value: taskKey, placeholder: 'e.g. fix-login-bug-v1', onChange: event => setTaskKey(event.target.value) }),
        h('label', { className: 'tf-label' }, t('benchmarkVariant')),
        h('select', { className: 'tf-input', value: variant, onChange: event => setVariant(event.target.value) },
          h('option', { value: 'baseline' }, t('benchmarkBaseline')), h('option', { value: 'optimized' }, t('benchmarkOptimized'))),
        h('label', { className: 'tf-label' }, t('benchmarkQualityScore')),
        h('input', { className: 'tf-input', type: 'number', min: 1, max: 5, step: 1, value: qualityScore, placeholder: '1–5', onChange: event => setQualityScore(event.target.value) }),
        h('button', { type: 'button', className: 'tf-btn', disabled: busy || !taskKey.trim() || !hasData || (qualityScore.trim() !== '' && (!Number.isFinite(Number(qualityScore)) || Number(qualityScore) < 1 || Number(qualityScore) > 5)), onClick: save }, busy ? '…' : t('benchmarkSave')),
        notice ? h('div', { className: 'tf-muted tf-small', role: 'status' }, notice) : null,
        h('div', { className: 'tf-divider' }),
        h('div', { className: 'tf-control-row' }, h('strong', null, t('benchmarkPairs')), h('span', null, fmt(comparison.matchedTasks ?? 0))),
        (comparison.pairs ?? []).length ? h('div', { className: 'tf-control-list' }, comparison.pairs.map(pair => h('div', { className: 'tf-control-row', key: pair.taskKey },
          h('span', null, pair.taskKey), h('span', { className: 'tf-num' }, `${t('benchmarkInputSaving')}: ${pct(pair.inputTokenSavingPercent)} · ${t('benchmarkCostSaving')}: ${pct(pair.providerCostSavingPercent)} · ${t('benchmarkFullSaving')}: ${pct(pair.fullCostSavingPercent)} · ${t('benchmarkCacheDelta')}: ${pair.cacheHitRatioDelta === null ? '—' : `${pair.cacheHitRatioDelta > 0 ? '+' : ''}${(pair.cacheHitRatioDelta * 100).toFixed(2)} pp`} · ${t('benchmarkQuality')}: ${points(pair.qualityDelta)} · ${pair.sameModels ? t('benchmarkModelMatched') : t('benchmarkModelMismatch')}`))))
          : h('div', { className: 'tf-muted tf-small' }, t('benchmarkNoPairs')),
        h('div', { className: 'tf-muted tf-tiny' }, t('benchmarkFullCostUnavailable')),
        h('div', { className: 'tf-muted tf-tiny' }, t('benchmarkQuality')), 
        h('div', { className: 'tf-row' }, h('span', { className: 'tf-muted tf-tiny' }, `${t('benchmarkSamples')}: ${fmt(benchmark?.samples?.length ?? 0)}`),
          h('button', { type: 'button', className: 'tf-btn tf-btn-small', disabled: !(benchmark?.samples?.length), onClick: async () => { if (busy) return; setBusy(true); const result = await client.clearBenchmarkSamples(); setNotice(result.ok ? 'OK' : (result.error ?? t('benchmarkSaveError'))); setBusy(false) } }, t('benchmarkClear'))),
        h('div', { className: 'tf-muted tf-tiny' }, t('benchmarkEstimateOnly')))
    }

    function ControlTab({ data, client, t, openStats, panelRef }) {
      const control = data.control
      const [statsOpen, setStatsOpen] = React.useState(false)
      const [detachMessage, setDetachMessage] = React.useState(null)
      const [detachTone, setDetachTone] = React.useState(null)
      const [detaching, setDetaching] = React.useState(false)
      const [copied, setCopied] = React.useState(false)
      if (control === null || control === undefined) return h('div', { className: 'tf-empty' }, t('controlUnavailable'))
      const handoff = control.handoff ?? null
      const alerts = Array.isArray(control.alerts) ? control.alerts : []
      const copyPath = async path => {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(path)
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          }
        } catch { /* clipboard may be unavailable */ }
      }
      const detach = async () => {
        if (detaching) return
        setDetachMessage(null)
        setDetachTone(null)
        if (typeof openStats !== 'function') {
          setDetachMessage(t('statsDetachFailed'))
          setDetachTone('error')
          return
        }
        const measure = () => {
          try {
            const panel = panelRef?.current
            // Prefer the whole DSH pane: the plugin panel can be narrower
            // because of its own padding, but the dock must preserve the pane
            // width each of the two columns had before detaching.
            const pane = panel !== null && panel !== undefined && typeof panel.closest === 'function'
              ? panel.closest('[data-dockkit-pane]') : null
            const node = pane ?? panel
            if (node !== null && node !== undefined && typeof node.getBoundingClientRect === 'function') {
              const width = node.getBoundingClientRect().width
              if (Number.isFinite(width) && width > 0) return width
            }
          } catch { /* DOM measurement is best-effort */ }
          return undefined
        }
        setDetaching(true)
        try {
          const opened = await openStats(data.sessionId, measure)
          if (opened === false) throw new Error('openTab failed')
          setStatsOpen(false)
          setDetachMessage(t('statsDetachedNotice'))
          setDetachTone('ok')
        } catch {
          setDetachMessage(t('statsDetachFailed'))
          setDetachTone('error')
        } finally {
          setDetaching(false)
        }
      }
      const warningsCard = h('section', { className: 'tf-card', 'aria-label': t('controlWarningsTitle'), 'data-tf-warnings': '' },
        h('h3', { className: 'tf-section-title' }, t('controlWarningsTitle')),
        alerts.length === 0
          ? h('div', { className: 'tf-muted tf-small' }, t('controlNoWarnings'))
          : h('div', { className: 'tf-control-list' }, alerts.map(alert => {
            const item = controlAlertItem(alert, t)
            if (item === null) return null
            return h('div', { key: alert.id, className: 'tf-control-row', 'data-control-alert': alert.kind },
              h('span', null, item.title), h('span', { className: 'tf-control-warn' }, item.text))
          })))
      const handoffCard = handoff === null ? null : h('section', { className: 'tf-card', 'aria-label': t('controlHandoffTitle'), 'data-handoff-kind': handoff.kind },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, t('controlHandoffTitle')),
          h('span', { className: 'tf-badge tf-badge-increase' }, handoff.kind === 'checks' ? t('controlHandoffKindChecks') : t('controlHandoffKindBuild'))),
        h('div', { className: 'tf-control-list' },
          h('div', { className: 'tf-control-path' }, t('controlHandoffLauncher', { path: handoff.launcherPath })),
          h('div', { className: 'tf-control-path' }, t('controlHandoffLog', { path: handoff.logPath })),
          handoff.summaryPath ? h('div', { className: 'tf-control-path' }, t('controlHandoffSummary', { path: handoff.summaryPath })) : null),
        h('div', { className: 'tf-row', style: { alignItems: 'center' } },
          h('button', { type: 'button', className: 'tf-btn', onClick: () => { void copyPath(handoff.launcherPath) } }, copied ? t('controlHandoffCopied') : t('controlHandoffCopy'))),
        h('div', { className: 'tf-muted tf-small' }, t('controlHandoffHint')))
      const statsCard = h('section', { className: 'tf-card', 'data-tf-stats': statsOpen ? 'open' : 'closed' },
        h('div', { className: 'tf-stats-head' },
          h('button', {
            type: 'button', className: 'tf-stats-toggle', 'aria-expanded': statsOpen, 'aria-controls': 'tf-control-stats-body',
            'data-tf-stats-toggle': '', onClick: () => setStatsOpen(value => !value),
          },
            h('span', { className: 'tf-stats-chevron', 'aria-hidden': true }, statsOpen ? '▾' : '▸'),
            h('span', { className: 'tf-stats-heading' },
              h('span', { className: 'tf-section-title' }, t('statsDisclosureTitle')),
              h('span', { className: 'tf-muted tf-tiny' }, t('statsDisclosureSummary')))),
          h('button', { type: 'button', className: 'tf-btn tf-btn-small', disabled: detaching, onClick: detach, 'data-tf-stats-detach': '' }, t('statsDetach'))),
        statsOpen
          ? h('div', { id: 'tf-control-stats-body', className: 'tf-stats-body' },
            h(BenchmarkCard, { benchmark: data.benchmark, integration: data.integration, readiness: data.readiness, sessionId: data.sessionId, client, t }),
            h(ControlMetricsCards, { data, client, t, includeContext: false, idPrefix: 'tf-ctl' }))
          : null,
        detachMessage ? h('div', { className: 'tf-small ' + (detachTone === 'error' ? 'tf-control-warn' : 'tf-control-ok'), role: 'status' }, detachMessage) : null)
      return h(React.Fragment, null,
        h(SmartModeCard, { data, client, t }),
        h(SmartContextCard, { data, client, t, idPrefix: 'tf-ctl' }),
        h(ContextCard, { data, client, t, idPrefix: 'tf-ctl' }),
        warningsCard,
        handoffCard,
        statsCard,
        h(ControlSettingsCard, { client, data, t }))
    }

    function ControlStatsPanel({ sessionId, client, t }) {
      const entry = useForecast(client, sessionId)
      const header = h('div', { className: 'tf-header' },
        h('div', null,
          h('h2', { className: 'tf-title' }, t('statsPanelTitle')),
          h('div', { className: 'tf-subtitle' }, t('statsPanelSubtitle'))))
      const data = entry.data
      if (data === null) {
        return h('div', { className: 'tf-panel tf-stats-panel', 'data-token-forecast-stats': '' }, header,
          h('div', { className: 'tf-card' },
            entry.status === 'error'
              ? h('div', { className: 'tf-notice tf-notice-error', role: 'alert' }, t('loadError') + (entry.error ? ': ' + entry.error : ''))
              : h('div', { className: 'tf-muted tf-small' }, t('statsLoading'))))
      }
      return h('div', { className: 'tf-panel tf-stats-panel', 'data-token-forecast-stats': '' },
        header,
        entry.status === 'stale' ? h('div', { className: 'tf-notice tf-notice-warn', role: 'status' }, t('loadError') + (entry.error ? ': ' + entry.error : '')) : null,
        data.control === null || data.control === undefined
          ? h('div', { className: 'tf-empty' }, t('controlUnavailable'))
          : h('div', { className: 'tf-tab-body tf-stats-panel-body' },
            h(BenchmarkCard, { benchmark: data.benchmark, integration: data.integration, readiness: data.readiness, sessionId: data.sessionId, client, t }),
            h(ControlMetricsCards, { data, client, t, includeContext: true, idPrefix: 'tf-stats' })))
    }

    function riskLabel(risk, t) {
      if (risk === 'exceed') return t('riskExceed')
      if (risk === 'reserve') return t('riskReserve')
      if (risk === 'increase') return t('riskIncrease')
      if (risk === 'unknown') return t('riskUnknown')
      return t('riskOk')
    }

    function requestProfileLabel(level, t) {
      if (level === 'simple') return t('complexitySimple')
      if (level === 'normal') return t('complexityNormal')
      if (level === 'standard') return t('complexityStandard')
      if (level === 'chain') return t('complexityChain')
      if (level === 'background') return t('complexityBackground')
      return t('complexityComplex')
    }

    function CurrentForecastCard({ data, t }) {
      const current = data.current
      if (current === null) {
        return h('section', { className: 'tf-card' },
          h('div', { className: 'tf-empty' }, h('strong', null, t('noCurrentTitle')), h('span', null, t('noCurrentDesc'))))
      }
      const percentRatio = current.percentOfBalance
      const barPercent = percentRatio === null ? 0 : Math.min(100, Math.max(0, percentRatio * 100))
      const riskClass = current.risk === 'ok' ? 'tf-badge-ok'
        : current.risk === 'exceed' ? 'tf-badge-exceed'
        : current.risk === 'unknown' ? 'tf-badge-idle'
        : 'tf-badge-' + current.risk
      const reserveGap = typeof current.remainingAfterBalanceCny === 'number' && data.settings.warnExceed && data.settings.useReserve
        ? data.settings.reserveCny - current.remainingAfterBalanceCny
        : 0
      return h('section', { className: 'tf-card', 'aria-label': t('currentForecast'), 'data-tf-risk': current.risk },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, current.pending ? t('pendingForecast') : current.background ? t('backgroundForecast') : t('currentForecast')),
          h('span', { className: 'tf-badge ' + riskClass }, riskLabel(current.risk, t))),
        current.prompt ? h('p', { className: 'tf-prompt' }, current.prompt) : null,
        h('div', null,
          h('div', { className: 'tf-muted tf-small' }, t('forecastEstimate')),
          h('div', { className: 'tf-big', 'data-tf-forecast': String(current.total.costCny) }, cny(current.total.costCny)),
          h('div', { className: 'tf-muted tf-small tf-num' }, t('tokensForecast', { tokens: tokens(current.total.tokens) }))),
        h('div', { className: 'tf-muted tf-tiny tf-num' }, t('forecastRange', { low: cny(current.total.rangeLowCny), high: cny(current.total.rangeHighCny) })),
        data.balance.status === 'ready' && typeof data.balance.totalCny === 'number'
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
            h('div', { className: 'tf-progress', role: 'progressbar', 'aria-label': t('percentBalance', { percent: percent(percentRatio) }), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(barPercent) },
              h('div', { className: 'tf-progress-fill', 'data-risk': current.risk, style: { width: barPercent + '%' } })),
            h('div', { className: 'tf-row tf-small tf-muted tf-num' },
              h('span', null, percentRatio === null ? t('balanceUnavailable') : t('percentBalance', { percent: percent(percentRatio) })),
              h('span', null, t('remainingAfter', { value: cny(current.remainingAfterBalanceCny) }))),
            typeof current.remainingAfterBalanceCny === 'number' && current.remainingAfterBalanceCny < 0
              ? h('div', { className: 'tf-small', style: { color: 'var(--dsw-alias-state-error-primary)' } }, t('shortfall', { value: cny(-current.remainingAfterBalanceCny) }))
              : reserveGap > 0
                ? h('div', { className: 'tf-small', style: { color: 'var(--dsw-alias-state-warn-primary)' } }, t('reserveGap', { value: cny(reserveGap) }))
              : null)
          : h('div', { className: 'tf-muted tf-small' }, t('balanceUnavailable')),
        h('dl', { className: 'tf-kv' },
          h('dt', null, t('spentNow')), h('dd', null, cny(current.actual.costCny) + ' · ' + tokens(current.actual.totalTokens)),
          h('dt', null, t('remainingForecast')), h('dd', null, cny(current.future.costCny) + ' · ' + tokens(current.future.totalTokens)),
          h('dt', null, t('model')), h('dd', null, current.modelName),
          h('dt', null, t('tariff')), h('dd', null, current.tariff.band === 'peak' ? t('tariffPeak') : t('tariffOffpeak'))),
        h('div', { className: 'tf-muted tf-small tf-num' }, t('calls', { observed: current.observedCalls, expected: current.expectedTotalCalls })),
        h('div', { className: 'tf-muted tf-small' }, t('complexityLine', { profile: requestProfileLabel(current.complexity, t) }))
      )
    }

    const HISTORY_PAGE_SIZE = 30
    const HISTORY_ROW_PITCH = 100
    const HISTORY_OVERSCAN = 4
    const HISTORY_MAX_PAGES = 5

    function HistoryRow({ item, index, total, t }) {
      const hasSubagents = (item.subagentCount ?? 0) > 0 || (item.subagentCostCny ?? 0) > 0
      return h('div', {
        className: 'tf-vrow', role: 'listitem', 'aria-posinset': index + 1, 'aria-setsize': total,
        style: { top: (index * HISTORY_ROW_PITCH) + 'px' },
      }, h('article', { className: 'tf-history-item', title: item.prompt || t('noPromptText') },
        h('div', { className: 'tf-history-head' },
          h('span', { className: 'tf-history-meta' }, '#' + item.turn + ' · ' + clock(item.startedAt)),
          h('span', { className: 'tf-history-meta' }, item.status === 'running' ? t('historyRunning') : t('historyDone'))),
        h('div', { className: 'tf-history-prompt' }, item.prompt || t('noPromptText')),
        h('div', { className: 'tf-history-meta tf-num' },
          h('span', null, t('historyRowMeta', { cost: cny(item.costCny), tokens: tokens(item.tokens), calls: item.calls })),
          hasSubagents
            ? h('span', { className: 'tf-history-subbadge', title: t('historySubTitle', { count: item.subagentCount ?? 0, tokens: tokens(item.subagentTokens ?? 0), calls: item.subagentCalls ?? 0 }) }, t('historySubBadge', { count: item.subagentCount ?? 0, cost: cny(item.subagentCostCny ?? 0) }))
            : null)))
    }

    /**
     * Social-feed style request history: the Host returns one page at a time,
     * only rows intersecting the viewport (+ a small overscan) are mounted, and
     * the page cache is bounded. The component stays mounted while hidden so
     * switching tabs does not lose the scroll position or refetch everything.
     */
    function HistoryTab({ sessionId, client, t, active }) {
      const [total, setTotal] = React.useState(null)
      const [version, setVersion] = React.useState(0)
      const [error, setError] = React.useState(null)
      const [viewport, setViewport] = React.useState({ scrollTop: 0, height: 560 })
      const pagesRef = React.useRef(new Map())
      const inflightRef = React.useRef(new Set())
      const generationRef = React.useRef(0)
      const anchorTurnRef = React.useRef(null)
      const errorPageRef = React.useRef(0)
      const scrollRef = React.useRef(null)
      const scrollTopRef = React.useRef(0)
      const frameRef = React.useRef(0)
      const currentPageRef = React.useRef(0)

      const loadPage = async (pageIndex) => {
        if (pageIndex < 0 || pagesRef.current.has(pageIndex) || inflightRef.current.has(pageIndex)) return
        const generation = generationRef.current
        inflightRef.current.add(pageIndex)
        let result
        try {
          result = await client.getHistory(sessionId, pageIndex * HISTORY_PAGE_SIZE, HISTORY_PAGE_SIZE, anchorTurnRef.current)
        } catch (loadError) {
          result = { ok: false, error: String(loadError?.message ?? loadError) }
        }
        if (generation !== generationRef.current) return
        inflightRef.current.delete(pageIndex)
        if (!result.ok) {
          errorPageRef.current = pageIndex
          setError(result.error || t('historyLoadError'))
          return
        }
        pagesRef.current.set(pageIndex, Array.isArray(result.items) ? result.items : [])
        setTotal(Number.isFinite(result.total) ? result.total : 0)
        if (anchorTurnRef.current === null && Number.isSafeInteger(result.anchorTurn)) anchorTurnRef.current = result.anchorTurn
        if (pagesRef.current.size > HISTORY_MAX_PAGES) {
          const center = currentPageRef.current
          const keep = new Set([pageIndex])
          for (let page = center - 1; page <= center + 2; page += 1) keep.add(page)
          const candidates = [...pagesRef.current.keys()]
            .filter(page => !keep.has(page))
            .sort((a, b) => Math.abs(b - center) - Math.abs(a - center))
          while (pagesRef.current.size > HISTORY_MAX_PAGES && candidates.length > 0) {
            pagesRef.current.delete(candidates.shift())
          }
        }
        setVersion(value => value + 1)
      }

      const resetAndLoad = () => {
        generationRef.current += 1
        pagesRef.current.clear()
        inflightRef.current.clear()
        anchorTurnRef.current = null
        scrollTopRef.current = 0
        currentPageRef.current = 0
        if (scrollRef.current !== null) scrollRef.current.scrollTop = 0
        setTotal(null)
        setError(null)
        setViewport({ scrollTop: 0, height: scrollRef.current?.clientHeight || 560 })
        setVersion(value => value + 1)
        void loadPage(0)
      }

      React.useEffect(() => {
        generationRef.current += 1
        pagesRef.current.clear()
        inflightRef.current.clear()
        anchorTurnRef.current = null
        scrollTopRef.current = 0
        currentPageRef.current = 0
        if (scrollRef.current !== null) scrollRef.current.scrollTop = 0
        setTotal(null)
        setError(null)
        setViewport({ scrollTop: 0, height: scrollRef.current?.clientHeight || 560 })
        setVersion(value => value + 1)
        void loadPage(0)
        return () => {
          generationRef.current += 1
          inflightRef.current.clear()
          if (frameRef.current !== 0) cancelAnimationFrame(frameRef.current)
        }
      }, [sessionId, client])

      React.useEffect(() => {
        const element = scrollRef.current
        if (element === null) return undefined
        const measure = () => {
          const height = element.clientHeight
          if (height > 0) setViewport(current => current.height === height ? current : { ...current, height })
        }
        measure()
        let observer
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(measure)
          observer.observe(element)
        }
        window.addEventListener('resize', measure)
        return () => {
          if (observer !== undefined) observer.disconnect()
          window.removeEventListener('resize', measure)
        }
      }, [sessionId])

      React.useEffect(() => {
        if (!active) return undefined
        const frame = requestAnimationFrame(() => {
          const element = scrollRef.current
          if (element === null) return
          element.scrollTop = scrollTopRef.current
          setViewport({ scrollTop: element.scrollTop, height: element.clientHeight || 560 })
        })
        return () => cancelAnimationFrame(frame)
      }, [active, sessionId])

      const safeTotal = total !== null && Number.isFinite(total) ? total : 0
      const height = viewport.height > 0 ? viewport.height : 560
      const startIndex = safeTotal > 0 ? Math.max(0, Math.floor(viewport.scrollTop / HISTORY_ROW_PITCH) - HISTORY_OVERSCAN) : 0
      const endIndex = safeTotal > 0 ? Math.min(safeTotal, Math.ceil((viewport.scrollTop + height) / HISTORY_ROW_PITCH) + HISTORY_OVERSCAN) : 0

      React.useEffect(() => {
        if (total === null || safeTotal <= 0 || endIndex <= startIndex) return
        const firstPage = Math.floor(startIndex / HISTORY_PAGE_SIZE)
        const lastPage = Math.floor((endIndex - 1) / HISTORY_PAGE_SIZE)
        for (let page = firstPage; page <= lastPage; page += 1) void loadPage(page)
      }, [total, startIndex, endIndex, version, sessionId])

      const handleScroll = () => {
        const element = scrollRef.current
        if (element === null) return
        scrollTopRef.current = element.scrollTop
        if (frameRef.current !== 0) return
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = 0
          const node = scrollRef.current
          if (node === null) return
          const nextTop = node.scrollTop
          currentPageRef.current = Math.floor(((nextTop + (node.clientHeight || height) / 2) / HISTORY_ROW_PITCH) / HISTORY_PAGE_SIZE)
          setViewport({ scrollTop: nextTop, height: node.clientHeight || height })
        })
      }

      const rows = []
      let missing = false
      for (let index = startIndex; index < endIndex; index += 1) {
        const pageIndex = Math.floor(index / HISTORY_PAGE_SIZE)
        const item = pagesRef.current.get(pageIndex)?.[index - pageIndex * HISTORY_PAGE_SIZE]
        if (item === undefined) {
          missing = true
          rows.push(h('div', { key: `s-${index}`, className: 'tf-vrow', 'aria-hidden': true, style: { top: (index * HISTORY_ROW_PITCH) + 'px' } }, h('div', { className: 'tf-history-skeleton' })))
        } else {
          rows.push(h(HistoryRow, { key: `i-${item.turn}`, item, index, total: safeTotal, t }))
        }
      }

      let content
      if (total === null) {
        content = error !== null
          ? h('div', { style: { padding: '16px' } }, h('div', { className: 'tf-history-error', role: 'alert' }, h('span', null, error), h('button', { type: 'button', className: 'tf-btn', onClick: resetAndLoad }, t('historyRetry'))))
          : h('div', { className: 'tf-history-loading' }, h('div', { className: 'tf-muted tf-small', role: 'status' }, t('historyLoading')), Array.from({ length: 6 }, (_, index) => h('div', { key: index, className: 'tf-history-skeleton', 'aria-hidden': true })))
      } else if (safeTotal === 0) {
        content = h('div', { className: 'tf-empty', style: { padding: '16px' } }, h('span', null, t('historyEmpty')))
      } else {
        content = h('div', { className: 'tf-history-spacer', style: { height: (safeTotal * HISTORY_ROW_PITCH) + 'px' } }, rows)
      }

      return h(React.Fragment, null,
        h('div', { className: 'tf-history-toolbar' },
          h('div', { className: 'tf-muted tf-small tf-num', 'data-history-total': String(total ?? '') }, total === null ? t('historyTitle') : t('historyTotal', { total: safeTotal })),
          h('button', { type: 'button', className: 'tf-btn', 'aria-label': t('historyRefresh'), onClick: resetAndLoad }, h('span', { style: { display: 'inline-flex' } }, h(RefreshIcon)), t('historyRefresh'))),
        error !== null && total !== null
          ? h('div', { className: 'tf-history-error', role: 'alert' },
            h('span', null, error),
            h('button', { type: 'button', className: 'tf-btn', onClick: () => { setError(null); void loadPage(errorPageRef.current) } }, t('historyRetry')))
          : null,
        h('div', {
          ref: scrollRef, className: 'tf-history-scroll', role: 'list', 'aria-label': t('historyTitle'),
          'aria-busy': total === null || missing, tabIndex: 0, onScroll: handleScroll,
          'data-history-rendered': rows.length, 'data-history-pages': pagesRef.current.size,
        }, content))
    }

    function ChronologyTab({ sessionId, client, data, t, onShowSettings }) {
      const chronology = data.chronology
      const [confirming, setConfirming] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      React.useEffect(() => { setConfirming(false); setError(null) }, [sessionId])
      const clear = async () => {
        if (busy) return
        setBusy(true)
        const result = await client.clearChronology(sessionId)
        setBusy(false)
        if (result.ok) setConfirming(false)
        else setError(result.error || t('saveFailed'))
      }
      const entries = chronology.entries.map(entry => h('article', { key: entry.id, className: 'tf-chron-entry' },
        h('div', { className: 'tf-chron-head' },
          h('span', null, dateTime(entry.time)),
          h('span', { className: 'tf-chron-tag' }, t('chronologyAgentTag'))),
        h('p', { className: 'tf-chron-note' }, entry.note),
        h('div', { className: 'tf-chron-meta' }, t('chronologyEntryMeta', { tokens: tokens(entry.tokens), cost: cny(entry.costCny) })),
        typeof entry.subagentCostCny === 'number' && entry.subagentCostCny > 0 ? h('div', { className: 'tf-chron-meta' }, t('chronologySubagentCost', { cost: cny(entry.subagentCostCny) })) : null,
        typeof entry.balanceCny === 'number' ? h('div', { className: 'tf-chron-meta' }, t('chronologyBalanceAfter', { value: cny(entry.balanceCny) })) : null))
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('section', { className: 'tf-card', 'aria-label': t('chronologyTitle') },
          h('div', { className: 'tf-row' },
            h('h3', { className: 'tf-section-title' }, t('chronologyTitle')),
            h('span', { className: 'tf-badge ' + (chronology.enabled ? 'tf-badge-ok' : 'tf-badge-idle') }, chronology.enabled ? t('chronologyOnShort') : t('chronologyOff'))),
          h('div', { className: 'tf-muted tf-small' }, t('chronologyCostNote')),
          !chronology.enabled
            ? h('div', { className: 'tf-empty' },
              h('span', null, t('chronologyDisabled', { label: t('agentChronology') })),
              h('button', { type: 'button', className: 'tf-btn', style: { alignSelf: 'flex-start', marginTop: '4px' }, onClick: onShowSettings }, t('tabForecast') + ' →'))
            : null,
          chronology.enabled && chronology.entries.length === 0 ? h('div', { className: 'tf-muted tf-small' }, t('chronologyEmptyEnabled')) : null,
          !chronology.enabled && chronology.entries.length === 0 ? h('div', { className: 'tf-muted tf-small' }, t('chronologyEmptyDisabled')) : null,
          entries.length > 0 ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, entries) : null,
          entries.length > 0 ? ofClearActions({ confirming, busy, error, clear, setConfirming, t }) : null))
    }
    function ofClearActions({ confirming, busy, error, clear, setConfirming, t }) {
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
        confirming
          ? h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h('button', { type: 'button', className: 'tf-btn', disabled: busy, onClick: () => { void clear() } }, busy ? t('clearing') : t('clearConfirm')),
            h('button', { type: 'button', className: 'tf-btn', disabled: busy, onClick: () => { setConfirming(false); setError(null) } }, t('cancel')))
          : h('button', { type: 'button', className: 'tf-btn', style: { alignSelf: 'flex-start' }, onClick: () => setConfirming(true) }, t('clearChronology')),
        error ? h('div', { className: 'tf-notice tf-notice-error' }, error) : null)
    }

    function ForecastPanel({ sessionId, client, t, openStats }) {
      const entry = useForecast(client, sessionId)
      const [tab, setTab] = React.useState('forecast')
      const [historyMounted, setHistoryMounted] = React.useState(false)
      const settingsRef = React.useRef(null)
      const thresholdsRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const selectTab = (next, focus = false) => {
        if (next === 'history') setHistoryMounted(true)
        setTab(next)
        if (focus) setTimeout(() => { try { document.getElementById('tf-tab-' + next)?.focus() } catch { /* ignore */ } }, 0)
      }
      const onTabKeyDown = (event) => {
        let next = null
        const tabs = ['forecast', 'history', 'chronology', 'peak', 'control']
        const currentIndex = Math.max(0, tabs.indexOf(tab))
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = tabs[(currentIndex + 1) % tabs.length]
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = tabs[(currentIndex + tabs.length - 1) % tabs.length]
        else if (event.key === 'Home') next = 'forecast'
        else if (event.key === 'End') next = 'control'
        if (next === null) return
        event.preventDefault()
        selectTab(next, true)
      }
      const showSettings = () => {
        setTab('forecast')
        setTimeout(() => {
          try {
            const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
            thresholdsRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
          } catch { /* ignore */ }
        }, 0)
      }
      const data = entry.data
      const header = h('div', { className: 'tf-header' },
        h('div', null,
          h('h2', { className: 'tf-title' }, t('title')),
          h('div', { className: 'tf-subtitle' }, t('subtitle'))))
      if (data === null) {
        return h('div', { className: 'tf-panel', ref: panelRef }, header,
          h('div', { className: 'tf-card' },
            entry.status === 'error'
              ? h('div', { className: 'tf-notice tf-notice-error', role: 'alert' }, t('loadError') + (entry.error ? ': ' + entry.error : ''))
              : h('div', { className: 'tf-muted tf-small' }, t('loading'))))
      }
      return h('div', { className: 'tf-panel', 'data-token-forecast': '', ref: panelRef },
        header,
        entry.status === 'stale' ? h('div', { className: 'tf-notice tf-notice-warn', role: 'status' }, t('loadError') + (entry.error ? ': ' + entry.error : '')) : null,
        h('div', { className: 'tf-tabs', role: 'tablist', 'aria-label': t('title') },
          h('button', { type: 'button', role: 'tab', id: 'tf-tab-forecast', tabIndex: tab === 'forecast' ? 0 : -1, 'aria-selected': tab === 'forecast', 'aria-controls': 'tf-tabpanel-forecast', className: 'tf-tab', onClick: () => selectTab('forecast'), onKeyDown: onTabKeyDown }, t('tabForecast')),
          h('button', { type: 'button', role: 'tab', id: 'tf-tab-history', tabIndex: tab === 'history' ? 0 : -1, 'aria-selected': tab === 'history', 'aria-controls': 'tf-tabpanel-history', className: 'tf-tab', onClick: () => selectTab('history'), onKeyDown: onTabKeyDown }, t('tabHistory')),
          h('button', { type: 'button', role: 'tab', id: 'tf-tab-chronology', tabIndex: tab === 'chronology' ? 0 : -1, 'aria-selected': tab === 'chronology', 'aria-controls': 'tf-tabpanel-chronology', className: 'tf-tab', onClick: () => selectTab('chronology'), onKeyDown: onTabKeyDown }, t('tabChronology')),
          h('button', { type: 'button', role: 'tab', id: 'tf-tab-peak', tabIndex: tab === 'peak' ? 0 : -1, 'aria-selected': tab === 'peak', 'aria-controls': 'tf-tabpanel-peak', className: 'tf-tab', onClick: () => selectTab('peak'), onKeyDown: onTabKeyDown }, t('tabPeak')),
          h('button', { type: 'button', role: 'tab', id: 'tf-tab-control', tabIndex: tab === 'control' ? 0 : -1, 'aria-selected': tab === 'control', 'aria-controls': 'tf-tabpanel-control', className: 'tf-tab', onClick: () => selectTab('control'), onKeyDown: onTabKeyDown }, t('tabControl'))),
        h('div', { role: 'tabpanel', id: 'tf-tabpanel-forecast', 'aria-labelledby': 'tf-tab-forecast', className: 'tf-tab-body', hidden: tab !== 'forecast' },
          h(BalanceCard, { data, client, t }),
          h(TariffClockBar, { clock: data.tariffClock, t }),
          h(CurrentForecastCard, { data, t }),
          h(SubagentsCard, { data, t }),
          h(SessionCard, { data, t }),
          h(NotificationsCard, { data, client, t, cardRef: settingsRef }),
          h(SettingsCard, { client, data, t, cardRef: thresholdsRef })),
        historyMounted
          ? h('div', { role: 'tabpanel', id: 'tf-tabpanel-history', 'aria-labelledby': 'tf-tab-history', className: 'tf-tab-body tf-history-body', hidden: tab !== 'history' },
            h(HistoryTab, { sessionId, client, t, active: tab === 'history' }))
          : null,
        tab === 'chronology'
          ? h('div', { role: 'tabpanel', id: 'tf-tabpanel-chronology', 'aria-labelledby': 'tf-tab-chronology', className: 'tf-tab-body' },
            h(ChronologyTab, { sessionId, client, data, t, onShowSettings: showSettings }))
          : null,
        tab === 'peak'
          ? h('div', { role: 'tabpanel', id: 'tf-tabpanel-peak', 'aria-labelledby': 'tf-tab-peak', className: 'tf-tab-body' },
            h(PeakTab, { clock: data.tariffClock, t }))
          : null,
        tab === 'control'
          ? h('div', { role: 'tabpanel', id: 'tf-tabpanel-control', 'aria-labelledby': 'tf-tab-control', className: 'tf-tab-body' },
            h(ControlTab, { data, client, t, openStats, panelRef }))
          : null)
    }

    function SubagentsCard({ data, t }) {
      const s = data.subagents
      if (s === undefined || s === null || (s.total === 0 && s.active === 0 && (s.errors?.length ?? 0) === 0)) return null
      return h('section', { className: 'tf-card', 'aria-label': t('subagentsTitle'), 'data-tf-subagents': String(s.total) },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, t('subagentsTitle')),
          h('span', { className: 'tf-badge ' + (s.active > 0 ? 'tf-badge-increase' : 'tf-badge-idle') }, s.active > 0 ? t('subagentsActiveBadge', { count: s.active }) : t('subagentsIdleBadge', { count: s.total }))),
        h('div', { className: 'tf-small tf-num' }, t('subagentsSession', { cost: cny(s.sessionCostCny) })),
        h('div', { className: 'tf-muted tf-small tf-num' }, t('subagentsMeta', { tokens: tokens(s.sessionTokens), calls: s.sessionCalls, count: s.total })),
        (s.currentCostCny > 0 || s.activeForecastCny > 0)
          ? h('div', { className: 'tf-muted tf-small tf-num' }, t('subagentsCurrent', { spent: cny(s.currentCostCny), future: cny(s.activeForecastCny) }))
          : null,
        s.backgroundIncludedCny > 0 ? h('div', { className: 'tf-muted tf-small tf-num' }, t('subagentsBackground', { cost: cny(s.backgroundIncludedCny) })) : null,
        s.external > 0 ? h('div', { className: 'tf-notice tf-notice-warn' }, t('subagentsExternalUnsupported', { count: s.external })) : null,
        (s.errors?.length ?? 0) > 0 ? h('div', { className: 'tf-notice tf-notice-warn' }, t('subagentsReadErrors', { count: s.errors.length })) : null)
    }

    function SessionCard({ data, t }) {
      const label = (data.subagents?.total ?? 0) > 0 ? t('sessionSpentSubagents') : t('sessionSpent')
      return h('section', { className: 'tf-card', 'aria-label': label },
        h('div', { className: 'tf-row' },
          h('h3', { className: 'tf-section-title' }, label),
          h('span', { className: 'tf-big', style: { fontSize: '18px', lineHeight: '24px' }, 'data-tf-session': String(data.session.costCny) }, cny(data.session.costCny))),
        h('div', { className: 'tf-muted tf-small tf-num' }, t('sessionSpentMeta', { tokens: tokens(data.session.totalTokens), calls: data.session.calls })),
        h('div', { className: 'tf-muted tf-tiny tf-num' }, t('sessionInput', { tokens: tokens(data.session.inputTokens) }) + ' · ' + t('sessionOutput', { tokens: tokens(data.session.outputTokens) })))
    }

    function AlertRow({ kind, tone, icon, title, text, onDismiss, dismissing, dismissLabel }) {
      return h('div', { className: 'tf-alert tf-alert-' + tone, 'data-kind': kind, role: tone === 'error' ? 'alert' : 'status' },
        h('span', { className: 'tf-alert-icon', 'aria-hidden': true }, icon),
        h('div', { className: 'tf-alert-body' },
          h('div', { className: 'tf-alert-title' }, title),
          h('div', { className: 'tf-alert-text' }, text)),
        h('button', {
          type: 'button', className: 'tf-alert-close', 'aria-label': dismissLabel, title: dismissLabel,
          'data-dismiss': kind, disabled: dismissing === true, onClick: onDismiss,
        }, h(CloseIcon)))
    }

    function ForecastDock({ sessionId, client, t, useDocumentPortal }) {
      const entry = useForecast(client, sessionId)
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      const [dismissing, setDismissing] = React.useState(null)
      const [dismissError, setDismissError] = React.useState(null)
      const [smartBusy, setSmartBusy] = React.useState(false)
      const [smartError, setSmartError] = React.useState(null)
      const [smartMsg, setSmartMsg] = React.useState(null)
      const [smartDismissed, setSmartDismissed] = React.useState(null)
      const [handoffOpen, setHandoffOpen] = React.useState(false)
      const [handoffPreview, setHandoffPreview] = React.useState(null)
      const [handoffBusy, setHandoffBusy] = React.useState(null)
      const [handoffError, setHandoffError] = React.useState(null)
      const [handoffNotice, setHandoffNotice] = React.useState(null)
      const [handoffDismissed, setHandoffDismissed] = React.useState(null)
      React.useEffect(() => {
        setSmartBusy(false)
        setSmartError(null)
        setSmartMsg(null)
        setSmartDismissed(null)
        setHandoffOpen(false)
        setHandoffPreview(null)
        setHandoffBusy(null)
        setHandoffError(null)
        setHandoffNotice(null)
        setHandoffDismissed(null)
      }, [sessionId])
      React.useEffect(() => {
        if (!handoffOpen || typeof window === 'undefined') return undefined
        const onKeyDown = event => {
          if (event.key === 'Escape' && handoffBusy === null) setHandoffOpen(false)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => { window.removeEventListener('keydown', onKeyDown) }
      }, [handoffOpen, handoffBusy])
      const dismiss = async (noticeId) => {
        if (dismissing !== null) return
        setDismissing(noticeId)
        setDismissError(null)
        const result = await client.dismissNotice(sessionId, noticeId)
        setDismissing(null)
        if (!result.ok) setDismissError(result.error || t('dismissFailed'))
      }
      const applySmart = async (recommended) => {
        if (smartBusy || !recommended) return
        setSmartBusy(true)
        setSmartError(null)
        setSmartMsg(null)
        const result = await client.applySmartContextEffort(sessionId, recommended.id)
        setSmartBusy(false)
        if (!result.ok) {
          setSmartError(t('smartContextApplyFailed', { error: smartContextErrorText(result.error, t) }))
        } else {
          setSmartMsg(t('smartContextApplied', { effort: result.selected?.reasoningEffortName ?? recommended.name ?? recommended.id }))
        }
      }
      const openHandoff = async () => {
        if (handoffBusy !== null) return
        setHandoffBusy('preview')
        setHandoffError(null)
        setHandoffNotice(null)
        const result = await client.previewHandoff(sessionId)
        setHandoffBusy(null)
        if (!result.ok) {
          setHandoffError(t('handoffPreviewFailed', { error: handoffErrorText(result.error, result.detail, t) }))
          return
        }
        if (result.promptSource !== 'last-user-message') {
          setHandoffError(t('handoffNoPrompt'))
          return
        }
        setHandoffPreview(result)
        setHandoffOpen(true)
      }
      const confirmHandoff = async () => {
        if (handoffBusy !== null) return
        setHandoffBusy('confirm')
        setHandoffError(null)
        const result = await client.handoffToNewChat(sessionId)
        setHandoffBusy(null)
        if (!result.ok) {
          setHandoffError(handoffErrorText(result.error, result.detail, t))
          return
        }
        setHandoffOpen(false)
        setHandoffPreview(null)
        if (client.openSession(result.newSessionId) !== true) {
          setHandoffNotice({ tone: 'warn', text: t('handoffOpenFailed', { id: result.newSessionId }) })
        }
      }
      const compactFromBanner = async () => {
        if (handoffBusy !== null) return
        setHandoffBusy('compact')
        setHandoffError(null)
        setHandoffNotice(null)
        const result = await client.compactNow(sessionId)
        setHandoffBusy(null)
        if (!result.ok) {
          const error = result.error || '—'
          setHandoffError(/not smaller|smaller summary/i.test(error)
            ? t('controlCompactTooSmall')
            : t('controlCompactFailed', { error }))
          return
        }
        if (result.scheduled === true) {
          setHandoffNotice({ tone: 'ok', text: t('controlCompactScheduled') })
        } else if (result.compacted) {
          setHandoffNotice({ tone: 'ok', text: t(result.forced === true ? 'controlCompactForcedDone' : 'controlCompactDone', { tokens: tokens(result.shadowedTokenCount ?? 0) }) })
        } else {
          setHandoffNotice({ tone: 'ok', text: t('controlCompactNothing') })
        }
      }
      const data = entry.data
      if (data === null) return null
      const context = data.control?.context ?? {}
      const contextKey = [sessionId, context.warnRatio ?? '', context.compactRatio ?? '', context.compactDue === true ? 'compact' : 'warn'].join('|')
      const handoffVisible = data.settings?.notifyContextPressure !== false
        && (context.warn === true || context.compactDue === true)
        && handoffDismissed !== contextKey
      const contextPercent = typeof context.ratio === 'number' ? percent(context.ratio) : '—'
      const contextUsed = typeof context.usedTokens === 'number' ? tokens(context.usedTokens) : '—'
      const contextWindow = typeof context.contextWindow === 'number' ? tokens(context.contextWindow) : '—'
      const items = []
      if (data.exceedAlert) {
        const a = data.exceedAlert
        const remainingAfterForecast = typeof a.remainingAfterForecastCny === 'number' ? a.remainingAfterForecastCny : a.balanceCny - a.forecastCny
        const reserveOnly = a.reserveOnly === true || (a.useReserve && a.reserveCny > 0 && remainingAfterForecast >= 0)
        if (reserveOnly) {
          items.push({ key: a.id, kind: 'reserve', tone: 'warn', icon: '!', title: t('reserveShortTitle'), text: t('reserveShortText', { remaining: cny(remainingAfterForecast), reserve: cny(a.reserveCny), shortfall: cny(a.shortfallCny) }) })
        } else {
          items.push({ key: a.id, kind: 'exceed', tone: 'error', icon: '!', title: t('exceedTitle'), text: a.useReserve && a.reserveCny > 0 ? t('exceedReserveText', { cost: cny(a.forecastCny), reserve: cny(a.reserveCny), balance: cny(a.balanceCny), shortfall: cny(a.shortfallCny) }) : t('exceedText', { cost: cny(a.forecastCny), balance: cny(a.balanceCny), shortfall: cny(a.shortfallCny) }) })
        }
      }
      const increases = data.increaseAlerts ?? []
      for (const a of increases.slice(-3).reverse()) {
        items.push({ key: a.id, kind: 'increase', tone: 'warn', icon: '↑', title: t('increaseTitle'), text: a.previousCny === null || a.previousCny === undefined ? t('increaseFirstText', { cost: cny(a.forecastCny), threshold: cny(a.thresholdCny) }) : t('increaseRepeatText', { cost: cny(a.forecastCny), prev: cny(a.previousCny), threshold: cny(a.thresholdCny) }) })
      }
      if (data.peakAlert) {
        const a = data.peakAlert
        const remaining = typeof a.untilOffpeakAt === 'number' ? Math.max(0, a.untilOffpeakAt - Date.now()) : null
        items.push({ key: a.id, kind: 'peak', tone: 'warn', icon: '!', title: t('peakWarnTitle'), text: remaining === null ? t('peakWarnTextNoTime') : t('peakWarnText', { remaining: formatCountdown(remaining) }) })
      }
      const controlAlerts = Array.isArray(data.controlAlerts) ? data.controlAlerts : []
      for (const alert of controlAlerts) {
        // The passive context warning is replaced by the actionable handoff
        // banner below; other control warnings keep their normal rows.
        if (alert.kind === 'contextHigh') continue
        const item = controlAlertItem(alert, t)
        if (item !== null) items.push(item)
      }
      if (data.notification) {
        const n = data.notification
        items.push({ key: n.id, kind: 'notice', tone: 'info', icon: '≈', title: t('noticeTitle'), text: n.percentOfBalance !== null && n.percentOfBalance !== undefined ? t('noticeWithBalance', { cost: cny(n.forecastCny), percent: percent(n.percentOfBalance), tokens: tokens(n.tokens) }) : t('noticeNoBalance', { cost: cny(n.forecastCny), tokens: tokens(n.tokens) }) })
      }
      const sc = data.smartContext !== null && typeof data.smartContext === 'object' ? data.smartContext : null
      const recommended = sc?.recommendedEffort ?? null
      const smartKey = [sessionId, recommended?.id ?? '', sc?.current?.reasoningEffort ?? '', sc?.goal?.text ?? ''].join('|')
      const smartVisible = sc !== null && sc.enabled === true && sc.supported === true && sc.coreMode !== true
        && recommended !== null && recommended !== undefined && smartDismissed !== smartKey
      const recommendedName = recommended?.name ?? recommended?.id ?? ''
      const smartCurrent = sc?.current !== null && sc?.current !== undefined && typeof sc.current.model === 'string'
        ? sc.current.model + ' · ' + (sc.current.reasoningEffortName || sc.current.reasoningEffort || t('smartContextEffortDefault'))
        : ''
      const smartText = recommendedName.length === 0
        ? ''
        : (smartCurrent.length > 0
          ? t('smartContextDockText', { model: sc.current.model, current: sc.current.reasoningEffortName || sc.current.reasoningEffort || t('smartContextEffortDefault'), recommended: recommendedName })
          : t('smartContextDockTextNoModel', { recommended: recommendedName }))
      const closeSmartNotice = () => {
        setSmartError(null)
        setSmartMsg(null)
      }
      const preview = handoffPreview
      const tasks = preview !== null && Array.isArray(preview.unfinished) ? preview.unfinished : []
      const paths = preview !== null && Array.isArray(preview.paths) ? preview.paths : []
      const activeCount = preview !== null && typeof preview.activeCount === 'number' ? preview.activeCount : 0
      const externalActive = preview !== null && (preview.externalActive === true || (preview.uninterruptibleCount ?? 0) > 0)
      const summaryText = preview?.summary?.text ?? preview?.lastAssistant?.text ?? ''
      const shortSummary = summaryText.length > 1800 ? summaryText.slice(0, 1800).trimEnd() + '…' : summaryText
      const summarySource = preview?.memorySource === 'compaction'
        ? t('handoffSummaryCompaction')
        : preview?.memorySource === 'assistant'
          ? t('handoffSummaryAssistant')
          : t('handoffSummaryNone')
      const modal = handoffOpen && preview !== null
        ? h('div', {
          className: 'tf-handoff-backdrop',
          onMouseDown: event => { if (event.target === event.currentTarget && handoffBusy === null) setHandoffOpen(false) },
        },
        h('div', {
          className: 'tf-handoff-modal', role: 'dialog', 'aria-modal': 'true',
          'aria-labelledby': 'tf-handoff-dialog-title', 'data-tf-handoff-dialog': '',
        },
        h('div', { className: 'tf-handoff-head' },
          h('div', null,
            h('h3', { id: 'tf-handoff-dialog-title', className: 'tf-handoff-title' }, t('handoffDialogTitle')),
            h('div', { className: 'tf-muted tf-small' }, t('handoffDialogIntro'))),
          h('button', {
            type: 'button', className: 'tf-alert-close', 'aria-label': t('handoffDialogClose'), title: t('handoffDialogClose'),
            disabled: handoffBusy === 'confirm', onClick: () => { setHandoffOpen(false) },
          }, h(CloseIcon))),
        handoffError
          ? h('div', { className: 'tf-handoff-error', role: 'alert', 'data-tf-handoff-error': '' }, handoffError)
          : null,
        externalActive
          ? h('div', { className: 'tf-handoff-warning tf-handoff-warning-error', 'data-tf-handoff-external': '' }, t('handoffExternalWarning'))
          : (activeCount > 0
            ? h('div', { className: 'tf-handoff-warning' },
              h('strong', null, t('handoffStopWarningTitle')),
              h('div', null, t('handoffStopWarningText', { count: String(activeCount) })))
            : null),
        h('div', { className: 'tf-handoff-section' },
          h('div', { className: 'tf-handoff-label' }, t('handoffSummaryTitle')),
          h('div', { className: 'tf-muted tf-tiny' }, summarySource),
          shortSummary.length > 0
            ? h('div', { className: 'tf-handoff-summary', 'data-tf-handoff-summary': '' }, shortSummary)
            : null),
        h('div', { className: 'tf-handoff-section' },
          h('div', { className: 'tf-handoff-label' }, t('handoffTasksTitle', { count: String(tasks.length) })),
          tasks.length === 0
            ? h('div', { className: 'tf-muted tf-small' }, t('handoffNoTasks'))
            : h('ul', { className: 'tf-handoff-list', 'data-tf-handoff-tasks': '' }, tasks.slice(0, 30).map((task, index) => h('li', { key: (task.id ?? 'task') + '|' + index },
              h('strong', null, task.root === true ? t('handoffTaskRoot') : t('handoffTaskSubagent', { name: task.name ?? task.id })),
              ': ',
              String(task.task ?? '').trim() || t('handoffTaskMissing'))))),
        h('div', { className: 'tf-handoff-section' },
          h('div', { className: 'tf-handoff-label' }, t('handoffPathsTitle', { count: String(paths.length) })),
          paths.length === 0
            ? h('div', { className: 'tf-muted tf-small' }, t('handoffNoPaths'))
            : h(React.Fragment, null,
              h('ul', { className: 'tf-handoff-list tf-handoff-paths', 'data-tf-handoff-paths': '' }, paths.slice(0, 12).map((item, index) => h('li', { key: 'path|' + index }, h('code', null, typeof item === 'string' ? item : item.path)))),
              paths.length > 12 ? h('div', { className: 'tf-muted tf-tiny' }, t('handoffPathsMore', { count: String(paths.length - 12) })) : null)),
        h('div', { className: 'tf-handoff-section' },
          h('div', { className: 'tf-handoff-label' }, t('handoffPromptTitle')),
          h('pre', { className: 'tf-handoff-prompt', 'data-tf-handoff-prompt': '' }, preview.prompt ?? '')),
        h('div', { className: 'tf-handoff-actions' },
          h('button', {
            type: 'button', className: 'tf-btn tf-handoff-secondary', disabled: handoffBusy === 'confirm',
            onClick: () => { setHandoffOpen(false) },
          }, t('handoffCancel')),
          h('button', {
            type: 'button', className: 'tf-btn tf-handoff-primary', 'data-tf-handoff-confirm': '',
            disabled: handoffBusy !== null || externalActive || preview.promptSource !== 'last-user-message',
            onClick: () => { void confirmHandoff() },
          }, handoffBusy === 'confirm' ? t('handoffConfirming') : t('handoffConfirm')))))
        : null
      if (items.length === 0 && !dismissError && !smartVisible && smartMsg === null && smartError === null
        && !handoffVisible && !handoffOpen && !modal) return null
      const dock = h('section', { className: 'tf-dock', 'aria-label': t('dockAria'), 'data-token-forecast-dock': '' },
        handoffVisible
          ? h('div', { className: 'tf-alert tf-alert-info tf-handoff-banner', role: 'status', 'data-tf-handoff-banner': '' },
            h('span', { className: 'tf-alert-icon', 'aria-hidden': true }, '↗'),
            h('div', { className: 'tf-alert-body' },
              h('div', { className: 'tf-alert-title' }, t('handoffBannerTitle')),
              h('div', { className: 'tf-alert-text' }, t(context.compactDue === true ? 'handoffBannerTextCompact' : 'handoffBannerText', {
                percent: contextPercent, used: contextUsed, window: contextWindow,
              })),
              handoffError
                ? h('div', { className: 'tf-small tf-control-warn', role: 'alert', 'data-tf-handoff-banner-error': '' }, handoffError)
                : null,
              handoffNotice
                ? h('div', { className: 'tf-small ' + (handoffNotice.tone === 'warn' ? 'tf-control-warn' : 'tf-control-ok'), role: 'status' }, handoffNotice.text)
                : null),
            h('div', { className: 'tf-handoff-actions' },
              h('button', {
                type: 'button', className: 'tf-btn tf-handoff-primary', 'data-tf-handoff-go': '',
                disabled: handoffBusy !== null, onClick: () => { void openHandoff() },
              }, handoffBusy === 'preview' ? t('handoffPreviewLoading') : t('handoffGo')),
              h('button', {
                type: 'button', className: 'tf-btn tf-handoff-secondary', 'data-tf-handoff-compact': '',
                disabled: handoffBusy !== null, onClick: () => { void compactFromBanner() },
              }, handoffBusy === 'compact' ? t('handoffCompacting') : t('handoffCompact'))),
            h('button', {
              type: 'button', className: 'tf-alert-close', 'aria-label': t('handoffBannerDismiss'), title: t('handoffBannerDismiss'),
              'data-tf-handoff-dismiss': '', onClick: () => { setHandoffDismissed(contextKey) },
            }, h(CloseIcon)))
          : null,
        smartVisible
          ? h('div', { className: 'tf-alert tf-alert-info tf-sc-suggest', role: 'status', 'data-tf-smart-context-dock': '' },
            h('span', { className: 'tf-alert-icon', 'aria-hidden': true }, '✦'),
            h('div', { className: 'tf-alert-body' },
              h('div', { className: 'tf-alert-title' }, t('smartContextDockTitle')),
              h('div', { className: 'tf-alert-text' }, smartText),
              h('div', { className: 'tf-sc-suggest-reason' }, t(smartContextReasonKey(sc.reasonCode)))),
            h('button', {
              type: 'button', className: 'tf-btn tf-btn-primary tf-sc-suggest-apply',
              disabled: smartBusy, 'data-tf-smart-context-dock-apply': '',
              onClick: () => { void applySmart(recommended) },
            }, smartBusy ? t('smartContextApplying') : t('smartContextApply')),
            h('button', {
              type: 'button', className: 'tf-alert-close', 'aria-label': t('smartContextDockDismiss'), title: t('smartContextDockDismiss'),
              'data-tf-smart-context-dock-close': '', onClick: () => { setSmartDismissed(smartKey) },
            }, h(CloseIcon)))
          : null,
        smartError || smartMsg
          ? h('div', { className: 'tf-alert ' + (smartError ? 'tf-alert-error' : 'tf-alert-info'), role: smartError ? 'alert' : 'status', 'data-kind': smartError ? 'smart-context-error' : 'smart-context-ok' },
            h('span', { className: 'tf-alert-icon', 'aria-hidden': true }, smartError ? '!' : '✓'),
            h('div', { className: 'tf-alert-body' },
              h('div', { className: 'tf-alert-text' }, smartError ? smartError : smartMsg)),
            h('button', {
              type: 'button', className: 'tf-alert-close', 'aria-label': t('dismissNotice'), title: t('dismissNotice'),
              'data-tf-smart-context-notice-close': '', onClick: closeSmartNotice,
            }, h(CloseIcon)))
          : null,
        items.map(item => h(AlertRow, {
          key: item.key, ...item,
          dismissLabel: t('dismissNotice'),
          dismissing: dismissing === item.key,
          onDismiss: () => { void dismiss(item.key) },
        })),
        dismissError ? h('div', { className: 'tf-alert tf-alert-error', role: 'alert', 'data-kind': 'dismiss-error' },
          h('span', { className: 'tf-alert-icon', 'aria-hidden': true }, '!'),
          h('div', { className: 'tf-alert-body' },
            h('div', { className: 'tf-alert-title' }, t('dismissFailed')),
            h('div', { className: 'tf-alert-text' }, dismissError))) : null)
      return h(React.Fragment, null, dock, modal !== null && modal !== undefined
        ? (Portal !== null && Portal !== undefined ? h(Portal, null, modal) : modal)
        : null)
    }

    /**
     * DSH advertises `off` for DeepSeek reasoning models but the shipped
     * ModelSelect filters it out of its effort pane. The public model-menu slot
     * supplies the session's ModelDirectory and controls; while the menu is
     * open, insert the missing row into that pane and use the same select path.
     */
    const reasoningOffRuntime = {
      observer: null, frame: 0, sessionId: null, directory: null, dismiss: null,
      reportFailure: null, locked: false, t: value => value,
    }

    function disconnectReasoningOffOption() {
      if (reasoningOffRuntime.frame) window.cancelAnimationFrame(reasoningOffRuntime.frame)
      reasoningOffRuntime.frame = 0
      reasoningOffRuntime.observer?.disconnect()
      reasoningOffRuntime.observer = null
      for (const node of document.querySelectorAll('[data-tf-reasoning-off-inline]')) node.remove()
    }

    function syncReasoningOffMenu() {
      const rt = reasoningOffRuntime
      const menu = document.querySelector('[data-model-menu][role="menu"]')
      if (menu === null) {
        for (const node of document.querySelectorAll('[data-tf-reasoning-off-inline]')) node.remove()
        return
      }
      // The root pane also has role="menu" and contains the Model/Effort rows.
      if (menu.querySelector('button[role="menuitem"]') !== null) return
      const existing = menu.querySelector('[data-tf-reasoning-off-inline]')
      if (existing !== null) { existing.disabled = rt.locked; return }
      const radios = [...menu.querySelectorAll('button[role="menuitemradio"]:not([data-tf-reasoning-off-inline])')]
      if (radios.length === 0 || rt.directory === null) return
      const current = rt.directory.store.getSnapshot().current
      if (current === null) return
      const snapshot = rt.directory.store.getSnapshot()
      const group = snapshot.groups.find(item => item.id === current.provider)
      const model = group?.models.find(item => item.id === current.model)
      if (group === undefined || model === undefined) return
      if (group.id !== 'deepseek-account' && group.id !== 'deepseek-official') return
      const offEffort = model.reasoning?.efforts?.find(effort => effort.id === 'off')
      if (offEffort === undefined) return
      const selected = (current.reasoningEffort ?? model.reasoning?.defaultEffort) === 'off'
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('role', 'menuitemradio')
      button.setAttribute('aria-checked', String(selected))
      button.setAttribute('aria-label', rt.t('reasoningOffAria'))
      button.setAttribute('data-tf-reasoning-off-inline', '')
      button.className = 'tf-model-off'
      button.disabled = rt.locked
      const label = document.createElement('span')
      label.textContent = rt.t('reasoningOffLabel')
      button.appendChild(label)
      if (selected) {
        const check = document.createElement('span')
        check.className = 'tf-model-off-check'
        check.setAttribute('aria-hidden', 'true')
        check.textContent = '✓'
        button.appendChild(check)
      }
      button.addEventListener('click', event => {
        event.preventDefault()
        event.stopPropagation()
        if (button.disabled) return
        if (selected) { rt.dismiss?.(); return }
        button.disabled = true
        void rt.directory.select({ provider: current.provider, model: current.model, reasoningEffort: 'off' })
          .then(result => {
            if (result?.ok) { rt.dismiss?.(); return }
            button.disabled = false
            rt.reportFailure?.(rt.t('reasoningOffFailed', { error: result?.error?.message ?? 'unknown error' }))
          })
          .catch(error => {
            button.disabled = false
            rt.reportFailure?.(rt.t('reasoningOffFailed', { error: String(error?.message ?? error) }))
          })
      })
      radios[0].parentElement?.insertBefore(button, radios[0])
    }

    function scheduleReasoningOffSync() {
      if (reasoningOffRuntime.frame) return
      reasoningOffRuntime.frame = window.requestAnimationFrame(() => {
        reasoningOffRuntime.frame = 0
        syncReasoningOffMenu()
      })
    }

    function ensureReasoningOffObserver() {
      if (reasoningOffRuntime.observer !== null || typeof MutationObserver !== 'function') return
      reasoningOffRuntime.observer = new MutationObserver(scheduleReasoningOffSync)
      reasoningOffRuntime.observer.observe(document.body, { childList: true, subtree: true })
    }

    function ReasoningOffOption({ sessionId, locked, dismiss, reportFailure, modelDirectories, t }) {
      React.useEffect(() => {
        let directory = null
        try { directory = modelDirectories.directoryFor(sessionId) } catch { return undefined }
        Object.assign(reasoningOffRuntime, {
          sessionId, directory, dismiss, reportFailure, locked, t: typeof t === 'function' ? t : value => value,
        })
        ensureReasoningOffObserver()
        scheduleReasoningOffSync()
        return undefined
      }, [sessionId, locked, dismiss, reportFailure, modelDirectories, t])
      // The visible row is inserted into DSH's effort pane; this registration
      // only supplies the official per-session controls and ModelDirectory.
      return null
    }

    function SmartContextMenu({ sessionId, client, t, useDocumentPortal }) {
      const entry = useForecast(client, sessionId)
      const data = entry?.data ?? null
      const settings = data?.settings ?? null
      const contextEnabled = settings?.smartContextEnabled === true
      const smartEnabled = settings?.smartMode === true
      const smartProfile = settings?.smartModeProfile || 'auto'
      const [open, setOpen] = React.useState(false)
      const [view, setView] = React.useState('home')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [position, setPosition] = React.useState(null)
      const rootRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      React.useEffect(() => {
        if (!open) return undefined
        let frame = 0
        const update = () => {
          if (frame) window.cancelAnimationFrame(frame)
          frame = window.requestAnimationFrame(() => {
            const trigger = rootRef.current
            if (trigger === null || trigger === undefined) return
            const rect = trigger.getBoundingClientRect()
            const panel = panelRef.current
            const width = panel !== null && panel !== undefined && panel.offsetWidth > 0 ? panel.offsetWidth : 270
            const height = panel !== null && panel !== undefined && panel.offsetHeight > 0 ? panel.offsetHeight : 150
            const gap = 6, margin = 8
            const availableAbove = Math.max(80, rect.top - gap - margin)
            const maxHeight = Math.max(80, Math.min(window.innerHeight - margin * 2, availableAbove))
            let left = rect.left
            if (left + width > window.innerWidth - margin) left = Math.max(margin, rect.right - width)
            if (left < margin) left = margin
            // The menu is intentionally always anchored above its trigger.
            const top = Math.max(margin, rect.top - Math.min(height, maxHeight) - gap)
            setPosition({ left: Math.round(left), top: Math.round(top), maxHeight: Math.floor(maxHeight) })
          })
        }
        update()
        const onKey = event => {
          if (event.key === 'Escape') {
            if (view !== 'home') setView('home')
            else setOpen(false)
          }
        }
        const onPointer = event => {
          const target = event.target
          if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
          setOpen(false); setView('home')
        }
        window.addEventListener('resize', update); window.addEventListener('scroll', update, true)
        document.addEventListener('pointerdown', onPointer, true); document.addEventListener('keydown', onKey, true)
        const observer = typeof ResizeObserver === 'function' && panelRef.current ? new ResizeObserver(update) : null
        if (observer && panelRef.current) observer.observe(panelRef.current)
        return () => {
          if (frame) window.cancelAnimationFrame(frame)
          observer?.disconnect()
          window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true)
          document.removeEventListener('pointerdown', onPointer, true); document.removeEventListener('keydown', onKey, true)
        }
      }, [open, view])
      const hasSettings = settings !== null && typeof settings === 'object'
      const smartProfileLabels = {
        auto: 'profileAuto', 'max-savings': 'profileMaxSavings', balanced: 'profileBalanced', quality: 'profileQuality', manual: 'profileManual',
      }
      const go = next => { setError(null); setView(next) }
      const saveContextPower = async enable => {
        if (busy || !hasSettings) return
        setBusy(true); setError(null)
        const result = await client.saveSettings({ smartContextEnabled: enable === true })
        setBusy(false)
        if (!result.ok) { setError(t('smartContextToggleFailed', { error: smartContextErrorText(result.error, t) })); return }
        setOpen(false); setView('home')
      }
      const saveSmartPower = async enable => {
        if (busy || !hasSettings) return
        setBusy(true); setError(null)
        const result = enable === true
          ? await client.applySmartMode()
          : await client.saveSettings({ smartMode: false })
        setBusy(false)
        if (!result?.ok) { setError(t('smartModeEnableError', { error: result?.error || '—' })); return }
        setOpen(false); setView('home')
      }
      const saveSmartPolicy = async profile => {
        if (busy || !hasSettings) return
        setBusy(true); setError(null)
        const result = await client.saveSettings({ smartModeProfile: profile })
        setBusy(false)
        if (!result.ok) { setError(t('smartModeEnableError', { error: result.error || '—' })); return }
        setOpen(false); setView('home')
      }
      const contextPowerOptions = [
        { value: 'on', label: 'smartEnableOption', selected: contextEnabled },
        { value: 'off', label: 'smartDisableOption', selected: !contextEnabled },
      ]
      const smartPowerOptions = [
        { value: 'on', label: 'smartEnableOption', selected: smartEnabled },
        { value: 'off', label: 'smartDisableOption', selected: !smartEnabled },
      ]
      const smartOptions = Object.entries(smartProfileLabels).map(([value, label]) => ({
        value, label, selected: smartProfile === value,
      }))
      const selectPower = enable => {
        if (view === 'context-power') { void saveContextPower(enable) } else { void saveSmartPower(enable) }
      }
      const selectPolicy = profile => { void saveSmartPolicy(profile) }
      const powerOptions = view === 'context-power' ? contextPowerOptions : smartPowerOptions
      const renderOptions = (options, onSelect, attr, prefix) => h('div', { className: 'tf-sc-options', role: 'group' }, options.map(option => h('button', {
        key: option.value, type: 'button', role: 'menuitemradio', 'aria-checked': option.selected, className: 'tf-sc-item', disabled: busy || data === null,
        onClick: () => { onSelect(option.value === 'on' ? true : option.value === 'off' ? false : option.value) }, ['data-tf-' + attr + '-mode']: option.value,
      }, h('span', null, t(option.label)), option.selected ? h('span', { className: 'tf-sc-item-check', 'aria-hidden': true }, '✓') : null)))
      // These independent host settings are rendered directly; neither menu state nor the other mode feeds them.
      const renderIndicator = (mode, active) => h('span', {
        className: 'tf-sc-status-dot', 'data-tf-indicator': mode, 'data-active': active ? 'true' : 'false',
        'aria-hidden': true,
      })
      const renderBack = target => h('button', { type: 'button', className: 'tf-sc-back', onClick: () => go(target), 'data-tf-smart-back': '' }, h('span', { 'aria-hidden': true }, '‹'), t('smartBack'))
      const renderGroupItem = (label, status, attrs, onClick) => h('button', {
        type: 'button', className: 'tf-sc-group-head', onClick, ...attrs,
      }, h('span', null, label), h('span', { className: 'tf-sc-home-status' }, status), h('span', { 'aria-hidden': true }, '›'))
      const renderModeRow = (mode, active, label, status, placement, attrs, onClick) => h('button', {
        type: 'button', className: 'tf-sc-group-head',
        ...(placement === 'submenu' ? {} : { onClick, ...attrs }),
        'data-tf-mode-indicator': mode, 'data-active': active ? 'true' : 'false',
      }, renderIndicator(mode, active),
      h('span', null, label), h('span', { className: 'tf-sc-home-status', 'data-tf-indicator-status': mode }, status),
      placement === 'submenu' ? null : h('span', { 'aria-hidden': true }, '›'))
      const homeView = h('div', { className: 'tf-sc-menu', 'data-tf-smart-menu-view': 'home' },
        renderModeRow('context', contextEnabled, t('smartContextGroup'), t(contextEnabled ? 'smartContextStatusOn' : 'smartContextStatusOff'), 'home', { 'data-tf-smart-open-context': '' }, () => go('context-power')),
        renderModeRow('smart', smartEnabled, t('smartModeGroup'), t(smartEnabled ? 'smartModeStatusOn' : 'smartModeStatusOff'), 'home', { 'data-tf-smart-open-mode': '' }, () => go('smart')))
      const groupView = h('div', { className: 'tf-sc-menu', 'data-tf-smart-menu-view': 'smart' },
        renderBack('home'),
        renderGroupItem(t('smartPowerLabel'), t(smartEnabled ? 'smartPowerOn' : 'smartPowerOff'), { 'data-tf-smart-mode-power-open': '' }, () => go('smart-power')),
        renderGroupItem(t('smartPolicyMenuLabel'), t(smartProfileLabels[smartProfile] ?? 'profileAuto'), { 'data-tf-smart-mode-policy-open': '' }, () => go('smart-policy')))
      const powerAttr = view === 'context-power' ? 'smart-context-power' : 'smart-mode-power'
      const leafView = h('div', { className: 'tf-sc-menu', 'data-tf-smart-menu-view': view },
        renderBack(view.startsWith('context-') ? 'home' : 'smart'),
        view.endsWith('-power')
          ? renderOptions(powerOptions, selectPower, powerAttr)
          : renderOptions(smartOptions, selectPolicy, 'smart-mode-policy'))
      const panelView = view === 'home' ? homeView : view === 'smart' ? groupView : leafView
      const panelContent = h('div', {
        ref: panelRef, className: 'tf-sc-panel', role: 'menu', 'aria-label': t('smartModesMenu'), 'data-tf-smart-context-panel': '',
        style: position === null ? { left: 0, top: 0, visibility: 'hidden', maxHeight: 'calc(100dvh - 16px)' } : { left: position.left, top: position.top, maxHeight: position.maxHeight },
        onClick: event => { event.stopPropagation() },
      }, panelView,
      error ? h('div', { className: 'tf-sc-panel-error', role: 'alert' }, error) : null)
      return h('span', { ref: rootRef, className: 'tf-sc-root' },
        h('button', { type: 'button', className: 'tf-sc-trigger', 'aria-haspopup': 'menu', 'aria-expanded': open,
          'aria-label': t('smartModesMenu'), 'data-tf-smart-context-trigger': '', 'data-tf-smart-modes-trigger': '',
          onClick: () => { setPosition(null); setView('home'); setError(null); setOpen(value => !value) },
        }, renderIndicator('context', contextEnabled), renderIndicator('smart', smartEnabled), t('smartModesMenu'),
          h('span', { className: 'tf-sc-trigger-chevron', 'data-open': open ? 'true' : 'false', 'aria-hidden': true }, '▾')),
        open ? (Portal !== null && Portal !== undefined ? h(Portal, { onKeyDown: event => { if (event.key === 'Escape') setOpen(false) } }, panelContent) : panelContent) : null)
    }

    /* ------------------------------- registration ---------------------------- */

    function register(scope, client) {
      const t = scope.locale.bind(NS)
      const syncFormatLocale = () => { setFormatLocale(scope.locale.getSnapshot?.()?.active) }
      syncFormatLocale()
      const stopLocale = typeof scope.locale.subscribe === 'function' ? scope.locale.subscribe(syncFormatLocale) : undefined
      if (typeof stopLocale === 'function') scope.effect(() => () => { try { stopLocale() } catch { /* ignore */ } }, 'token-forecast: number locale')
      scope.effect(() => () => { client.dispose() }, 'token-forecast: polling client')
      const setRightbarWidth = px => {
        const width = Math.round(Number(px))
        if (!Number.isFinite(width) || width <= 0) return false
        const panels = scope.layout?.panels
        if (panels === undefined || panels === null || typeof panels.setRightbar !== 'function') return false
        try {
          panels.setRightbar(width)
          return true
        } catch {
          return false
        }
      }
      const nextLayoutFrame = () => new Promise(resolve => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        } else {
          setTimeout(resolve, 30)
        }
      })
      const openStats = async (sessionId, measureWidth) => {
        const controller = scope.sidebarRight
        if (controller === undefined || controller === null) return false
        try {
          // Statistics is the LEFT column of the plugin's two-column dock;
          // Control stays open on the right. DSH's public openTab only splits
          // to the right, so add the stats tab to the current pane and use the
          // adopted store's own left-edge dropTab (the same planner action as
          // dragging a tab to the left edge), then refocus Control. The right
          // dock is widened before the split so both columns keep the width
          // the single plugin column had; the main chat absorbs the change.
          const adopted = controller.adopted
          const entry = typeof sessionId === 'string' && adopted !== null && adopted !== undefined
            && typeof adopted.get === 'function' ? adopted.get(sessionId) : undefined
          const store = entry?.store
          const actions = store?.actions
          const readLayout = () => store?.getSnapshot?.()?.bySession?.[sessionId]?.layout
          const dockPanes = layout => layout !== undefined && layout !== null
            ? Object.values(layout.nodes ?? {}).filter(node => node?.kind === 'pane' && node.host === 'dock')
            : []
          const paneOfTab = (layout, tabId) => dockPanes(layout).find(pane => Array.isArray(pane.tabs) && pane.tabs.includes(tabId))
          const rememberBaseline = () => {
            if (statsColumnState.baseline !== null) return
            const measured = typeof measureWidth === 'function' ? Number(measureWidth()) : NaN
            if (Number.isFinite(measured) && measured > 0) statsColumnState.baseline = Math.round(measured)
          }
          const focusControl = tabId => {
            if (typeof tabId !== 'string' || tabId.length === 0) return
            try {
              if (typeof controller.focus === 'function') controller.focus(tabId)
              else if (typeof controller.selectIn === 'function') controller.selectIn(sessionId, tabId)
            } catch { /* both columns stay open even if focus cannot move */ }
          }
          let layout = readLayout()
          let panes = dockPanes(layout)
          let tabs = layout?.tabs !== undefined ? Object.values(layout.tabs) : []
          const findControlPane = () => {
            const control = tabs.find(tab => tab?.kind === 'token-forecast')
            const controlPane = control !== undefined ? paneOfTab(layout, control.id) : undefined
            if (controlPane !== undefined) return controlPane
            const active = layout?.nodes?.[layout?.activePaneId]
            if (active?.kind === 'pane' && active.host === 'dock') return active
            return panes.length === 1 ? panes[0] : undefined
          }
          let controlPane = findControlPane()
          let keepTabId = tabs.find(tab => tab?.kind === 'token-forecast')?.id ?? controlPane?.activeTabId
          let statsTab = tabs.find(tab => tab?.kind === STATS_KIND)
          if (panes.length >= 2 && statsTab !== undefined) {
            const statsPane = paneOfTab(layout, statsTab.id)
            const root = layout?.nodes?.[layout.rootId]
            const order = root?.kind === 'split' ? root.children : []
            const statsIndex = statsPane !== undefined ? order.indexOf(statsPane.id) : -1
            const controlIndex = controlPane !== undefined ? order.indexOf(controlPane.id) : -1
            const statsOnLeft = statsPane !== undefined && controlPane !== undefined
              && statsPane.id !== controlPane.id && statsIndex >= 0 && controlIndex >= 0 && statsIndex < controlIndex
            if (statsOnLeft) {
              // Already in the left column (also after a reload): keep it
              // there, keep Control active on the right, and make sure a later
              // close will restore the single-column width.
              rememberBaseline()
              statsColumnState.sessions.add(sessionId)
              focusControl(keepTabId)
              return true
            }
            // Statistics is on the right (or in the same pane): close it, let
            // DSH collapse back to one pane, then recreate it on the left.
            if (typeof controller.close !== 'function') return false
            statsColumnState.suppressRestore = true
            try { controller.close(statsTab.id) } finally { statsColumnState.suppressRestore = false }
            statsColumnState.sessions.delete(sessionId)
            await nextLayoutFrame()
            layout = readLayout() ?? layout
            panes = dockPanes(layout)
            tabs = layout?.tabs !== undefined ? Object.values(layout.tabs) : []
            statsTab = tabs.find(tab => tab?.kind === STATS_KIND)
            controlPane = findControlPane()
            keepTabId = tabs.find(tab => tab?.kind === 'token-forecast')?.id ?? controlPane?.activeTabId
            if (statsTab !== undefined) return false
          }
          if (panes.length >= 2) {
            // The two-pane budget is already used by other tabs; do not
            // disturb that layout. Open statistics in the Control pane as a
            // regular tab; it stays reachable beside Control.
            controller.openTab(STATS_KIND, controlPane !== undefined ? { paneId: controlPane.id } : undefined)
            focusControl(keepTabId)
            statsColumnState.sessions.add(sessionId)
            return true
          }
          if (panes.length === 0) {
            // No adopted dock layout (first registration/headless): fall back
            // to DSH's public split, which always opens to the right.
            controller.openTab(STATS_KIND, { preferNewPane: true })
            return true
          }
          const pane = controlPane ?? panes[0]
          // Measure while Control is still the visible tab: opening statistics
          // in this pane may hide/unmount Control's DOM.
          rememberBaseline()
          if (statsColumnState.sessions.size === 0 && statsColumnState.baseline !== null) {
            if (setRightbarWidth(statsColumnState.baseline * 2)) await nextLayoutFrame()
          }
          // Reuse statistics if it already sits in this pane; otherwise open
          // it beside Control first. dropTab then moves it into a new left pane.
          if (statsTab === undefined) {
            const opened = controller.openTab(STATS_KIND, { paneId: pane.id })
            statsTab = typeof opened === 'string' ? { id: opened } : Object.values(readLayout()?.tabs ?? {}).find(tab => tab?.kind === STATS_KIND)
          }
          const statsId = statsTab?.id
          let movedLeft = false
          if (typeof statsId === 'string' && actions !== undefined && typeof actions.dropTab === 'function') {
            actions.dropTab(sessionId, statsId, pane.id, 'left')
            movedLeft = true
          }
          if (!movedLeft) {
            controller.openTab(STATS_KIND, { preferNewPane: true })
          } else {
            const after = readLayout()
            const afterPanes = dockPanes(after)
            const afterStatsPane = typeof statsId === 'string' ? paneOfTab(after, statsId) : undefined
            const afterRoot = after?.nodes?.[after?.rootId]
            const afterOrder = afterRoot?.kind === 'split' ? afterRoot.children : []
            const afterControlPane = afterPanes.find(pane => pane.tabs.some(tabId => {
              const tab = after?.tabs?.[tabId]
              return tab?.kind === 'token-forecast'
            }))
            const afterStatsIndex = afterStatsPane !== undefined ? afterOrder.indexOf(afterStatsPane.id) : -1
            const afterControlIndex = afterControlPane !== undefined ? afterOrder.indexOf(afterControlPane.id) : -1
            const placedLeft = afterPanes.length >= 2 && afterStatsIndex >= 0 && afterControlIndex >= 0 && afterStatsIndex < afterControlIndex
            if (!placedLeft) controller.openTab(STATS_KIND, { preferNewPane: true })
          }
          focusControl(keepTabId)
          statsColumnState.sessions.add(sessionId)
          return true
        } catch {
          try {
            controller.openTab(STATS_KIND, { preferNewPane: true })
            statsColumnState.sessions.add(sessionId)
            return true
          } catch {
            return false
          }
        }
      }

      if (typeof scope.sidebarRight.registerCloseHandler === 'function') {
        scope.effect(() => scope.sidebarRight.registerCloseHandler(STATS_KIND, sessionId => {
          statsColumnState.sessions.delete(sessionId)
          if (statsColumnState.suppressRestore) return
          if (statsColumnState.sessions.size === 0 && statsColumnState.baseline !== null) {
            const baseline = statsColumnState.baseline
            statsColumnState.baseline = null
            setRightbarWidth(baseline)
          }
        }), 'token-forecast: restore right dock width')
      }

      scope.effect(() => scope.sidebarRightTabs.register({
        id: PACKAGE,
        kind: 'token-forecast',
        priority: 'extension',
        title: () => t('title'),
        guide: [{ id: 'token-forecast', order: 60, title: () => t('title'), description: () => t('guide'), icon: ForecastIcon }],
      }), 'token-forecast: right sidebar page')

      scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
        name: 'sidebar.right.pane.tab', key: PACKAGE, locale: NS,
        inject: (sessionId) => ({ sessionId, client, openStats }),
      }, ForecastPanel)), 'token-forecast: sidebar body')

      scope.effect(() => scope.sidebarRightTabs.register({
        id: STATS_TAB_ID,
        kind: STATS_KIND,
        priority: 'extension',
        title: () => t('statsPanelTitle'),
      }), 'token-forecast: detached statistics tab')

      scope.effect(() => scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
        name: 'sidebar.right.pane.tab', key: STATS_TAB_ID, locale: NS,
        inject: (sessionId) => ({ sessionId, client }),
      }, ControlStatsPanel)), 'token-forecast: detached statistics body')

      scope.effect(() => scope.slots.inject('conversation.input.dock', () => scope.slots.register({
        name: 'conversation.input.dock', id: 'token-forecast-dock', order: 30, locale: NS,
        inject: (sessionId) => ({ sessionId, client }),
      }, ForecastDock)), 'token-forecast: chat notices')

      scope.effect(() => scope.slots.inject('conversation.input.left', () => scope.slots.register({
        name: 'conversation.input.left', id: 'token-forecast-smart-context', order: -10000, locale: NS,
        inject: (sessionId) => ({ sessionId, client }),
      }, SmartContextMenu)), 'token-forecast: SecContext composer menu')
    }

    async function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'token-forecast: dictionaries')
      const style = document.createElement('style')
      style.setAttribute('data-token-forecast-style', '')
      style.textContent = CSS
      document.head.appendChild(style)
      ctx.effect(() => () => { try { style.remove() } catch { /* ignore */ } }, 'token-forecast: styles')
      ctx.effect(() => () => disconnectReasoningOffOption(), 'token-forecast: Off reasoning observer')
      await ctx.remote.$mount(TYPERT_REMOTE)
      await ctx.inject(['remote:tokenForecast', 'slots', 'sidebarRightTabs', 'sidebarRight', 'layout', 'uiWorkspace'], (scope) => {
        const client = new ForecastClient(scope)
        register(scope, client)
      })
      ctx.inject(['slots', 'modelDirectories'], (scope) => {
        scope.effect(() => scope.slots.inject('conversation.input.model.options', () => scope.slots.register({
          name: 'conversation.input.model.options', id: 'token-forecast-reasoning-off', order: -100, locale: NS,
          inject: (sessionId) => ({ sessionId, modelDirectories: scope.modelDirectories }),
        }, ReasoningOffOption)), 'token-forecast: Off reasoning option')
      })
    }

    return {
      inject: ['remote', 'locale', 'slots', 'sidebarRightTabs', 'sidebarRight', 'layout', 'uiWorkspace'],
      apply,
    }
  },
})
