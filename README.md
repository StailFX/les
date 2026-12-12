# Реплика через Les

Маршрут `/les` открывает рабочее пространство Реплики, включая встречи, протокол, доску и сводку. Оболочка `meetings-intake` продолжает управлять переходами, ссылками на реплики, общим API и загрузкой разделов. Например, `/les#/board` открывает доску в Les. Отдельные маршруты `/meetings-intake`, `/meetings-protocol`, `/meetings-board` и `/meetings-followup` остаются самостоятельными входами.

## Настройки BroJS

Fire.app 1.8.4 сопоставляет регистр пути с ключом в своём реестре `apps`. Для `/les` в публичном HTML нужна запись `apps.les = { name: 'les', version: 'develop' }` и навигация `les.main = /les`. Если действующий маршрут `/Les` используется как закладка, его обслуживает отдельный ключ `apps.Les`, указывающий на тот же артефакт. При установке параметров через карточку используйте её фактический регистр. При наличии обеих форм параметры `les` имеют приоритет над устаревшими `Les`. Адрес CDN берётся из общего параметра BroJS `baseUrl` (только `https://` без пути), по умолчанию `https://static.brojs.ru`. Любой такой HTTPS origin считается доверенным: уровень доверия тот же, что у самого Fire.app, который загружает Les с того же `baseUrl`. Поэтому менять `baseUrl` может только администратор BroJS, а параметры `les.*` подменить origin модулей не могут.

| Параметр | Значение |
|---|---|
| `les.api` | `https://replica.readmepls.ru/api` для учебного стенда. Допускаются URL на домене Реплики и пути того же origin. |
| `les.module.intake` | Необязательный URL `https://static.brojs.ru/meetings-intake/<версия>/index.js`. По умолчанию используется `develop`. Фича `intakeVersion` выбирает версию оболочки на CDN и имеет приоритет над этим URL. Выбранная сборка должна экспортировать `mountHosted` и `unmount`. |
| `les.module.protocol`, `les.module.board`, `les.module.followup` | Необязательные URL разделов. Поддерживаются пути `https://static.brojs.ru/meetings-<раздел>/<версия>/index.js`, `/modules/<раздел>/<версия>/index.js` и `/modules/<раздел>/index.js`. |
| Фичи `les` | `protocolVersion`, `boardVersion`, `followupVersion` выбирают версию соответствующего раздела на CDN и имеют приоритет над его URL в том же пространстве имён. |
| Фичи `les` | `agenda`, `followup`, `demoSeed`, `aiParse`, `monetization`, `trackerCopy`, `landing`, `auth` передаются в оболочку и её разделы. |
| `les.workspaceName`, `les.defaultTimezone` | Название рабочего пространства (до 80 символов) и часовой пояс IANA по умолчанию. Передаются в `appConfig`. |
| `les.freeLimit`, `les.teamLimit`, `les.teamPrice`, `les.upcomingDays` | Целые положительные числа: лимиты тарифов, цена командного тарифа, горизонт «Ближайших» в днях. Передаются в `appConfig`. |
| `les.defaultProvider` | `gigachat` или `deterministic` — способ разбора по умолчанию. Передаётся в `appConfig`. |

Роли (владелец, ведущий, участник, наблюдатель) определяет сервер Реплики, Les их не передаёт.

Пока оболочка загружается, Les показывает скелет рабочего пространства на фоне `#f6f7f1` с высотой экрана, поэтому страница не мигает и не прыгает. Если загрузка не удалась, показывается карточка с кнопкой «Повторить загрузку»; упавший модуль удаляется из кэша SystemJS.

Если параметры Les отсутствуют или не проходят проверку, оболочка использует свои действующие настройки API, разделов и фич.

## Проверки и публикация

На Node 22.12+ выполните `npm ci`, `npm run typecheck`, `npm test` и `npm run build:prod`. Для теста жизненного цикла с Fire.app 1.8.4 и Chrome выполните `npm run test:fire`. Команда `LES_INTAKE_DIST=/absolute/path/to/meetings-intake/dist npm run test:fire` дополнительно проверяет существующую оболочку и три артефакта разделов из CDN с изолированным тестовым API.

1. После ревью сначала соберите и опубликуйте `meetings-intake` с экспортом `mountHosted` в версии, выбранной для Les. Стандартную страницу `/meetings-intake` продолжает открывать исходный экспорт `mount`.
2. Соберите Les в командной джобе Jenkins с `BRANCH_NAME_PARAM=develop` после слияния в `develop`. Продакшн-команда `npm run build:prod` создаёт `dist/index.js` и `dist/preview.html`. Сверьте исходный SHA и файлы сборки с `https://static.brojs.ru/les/develop/`.
3. Примените параметры карточки Les. Проверьте в свежем профиле запрос `/les/develop/index.js`, переходы между разделами, перезагрузку глубокой ссылки и отдельные входы. Превью артефакта доступно по `https://static.brojs.ru/les/develop/preview.html`.
4. Для возврата к предыдущему состоянию переключите версию карточки Les на `replica-smoke`. Исторический артефакт доступен по `https://static.brojs.ru/les/replica-smoke/preview.html`.

Локальный Vite запускается командой `npm run dev`. Для прогона без общего API откройте `http://localhost:5173/les?sandbox=1`. CDN-сборка `meetings-intake/develop` должна поддерживать делегированный монтаж.
