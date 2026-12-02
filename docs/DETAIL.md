# Promt notes — заметки по реализации

Документ фиксирует, как требования (`docs/REQUIREMENTS.md`), UI-спецификация
(`docs/UI-SPEC.md`) и архитектура (`docs/ARCHITECTURE.md`) отражены в коде.

## Состав пакета

| Файл | Роль |
|---|---|
| `package.json` | манифест `dsh-promt-notes` 1.0.2, ESM, exports, `dsh.bundle`, `dsh.client` |
| `cordis.patch.yml` | `insert` entry `promt-notes` |
| `index.mjs` | host entry: `name`, `inject`, `apply`; store + `webServer`+`connection` через `ctx.inject` |
| `lib/store.mjs` | путь, загрузка/атомарная запись, схема, нормализация, импорт, backup |
| `lib/http.mjs` | три маршрута, проверки заголовков/размера, коды и JSON-ответы |
| `client.js` | `ModuleLoader`-bundle: слоты, UI, i18n, CSS, export/copy/session |
| `locale/{ru,en}.json` | `meta.title`/`meta.description` для каталога плагинов |
| `assets/icon.svg` | иконка ≤ 256 КиБ |
| `tests/*.test.mjs` | store/http/manifest тесты на `node:test` |
| `scripts/check-bundle.mjs` | статическая проверка пакета и опасных API |

## Ключевые решения

- **Путь хранения.** `$DSH_HOME/promt-notes/data.json`, fallback `~/.dsh`;
  каталог `0700`, файлы `0600`. Атомарная запись: временный файл → `fsync` →
  `rename`; предыдущая валидная версия копируется в `data.json.bak`.
- **Revision.** Любая запись увеличивает `revision` на 1. `POST /save` с чужим
  `baseRevision` получает `409 revision_conflict` и не пишет файл. GET ревизию
  не меняет.
- **Нормализация.** Заголовок: CR/LF и control-символы → пробел, схлопывание
  пробелов, trim, 1–120. Текст: CRLF/CR → LF, control-символы удаляются, trim
  по краям, внутренние `\n` сохраняются, 1–100000. Цвет — `#RRGGBB` в верхнем
  регистре; отсутствующий цвет → `#6B7280`; невалидный — ошибка. `titleKey` для
  дедупликации: NFKC → схлопывание пробелов → trim → lowercase.
- **Импорт.** Сначала валидируется конверт (`format`, `version`, `settings`,
  `notes` ≤ 5000, ≤ 20 МиБ). Внутри файла повтор `id` → `invalid++`; повтор
  `titleKey` → идентичная запись `skipped++`, иначе `conflicts++`. В `merge`
  запись ищется по `id`, затем по однозначному `titleKey`; при совпадении
  обновляются title/body/color/updatedAt, локальные `id` и `createdAt`
  сохраняются; одинаковые записи пропускаются. Неоднозначный `titleKey`:
  точное совпадение title+body → `skipped`, иначе `conflicts` без создания.
  `replace` заменяет набор и настройки; сводка считается относительно текущего
  состояния. Настройки при `merge` не меняются; флага `applySettings` нет.
- **Ограничения состояния.** ≤ 5000 заметок и ≤ 18 МиБ сериализованного
  состояния (лимит DSH-настройки). При превышении — `400 storage_limit`, файл
  не меняется.
- **Восстановление.** Битый `data.json` при валидном `.bak` → состояние из
  `.bak`, `recovered: true`, битый файл переименовывается в
  `data.json.corrupt-<ts>`. Если битых оба — создаётся пустое состояние, старые
  байты не теряются молча.
- **Клиент.** Один bundle, `window.__ModuleLoader__.load`; `require` только
  `react`, `react-dom` (seed). Регистрация только через `slots.inject`:
  `main` (key `promt-notes`), `sidebar.panellist` (id `promt-notes`, order 32),
  `settings.section` (id `promt-notes`, order 41). Модалки — `createPortal`,
  focus trap, Escape и backdrop. Текст — только текстовые узлы React.
- **Сохранение на клиенте.** Оптимистичное локальное состояние, debounce
  350 мс, сериализованные POST-запросы, `baseRevision`, обработка `409`
  (перезагрузка состояния и баннер), `storage_limit`. `flush` вызывается перед
  стартом сессии, закрытием модалки и `pagehide`.
- **Сессия.** `ctx.uiWorkspace.startSession(undefined, {prompt, whenDraftExists:
  'replace'})` — только draft, без отправки.
- **Экспорт.** Только открытая заметка. `.md`: `# title\n\nbody\n`; `.txt`:
  `title\n\nbody\n`. UTF-8 без BOM, LF. Имя: `title` (≤80, пробелы → `_`,
  `\ / : * ? " < > |` и control → `-`) + `_YYYY-MM-DD` + расширение.
  **Принятый риск (D4):** тело заметки попадает в `.md`/`.txt` как есть; если
  в тексте есть HTML, он окажется в файле данными, но не исполняется ни
  плагином, ни его UI. Экранирование экспорта намеренно не добавлялось, чтобы
  не менять контракт REQ §6; риск зафиксирован по решению капитана (t10).
- **Резервная копия.** Конверт `promt-notes-backup` v1: `format`, `version`,
  `revision`, `updatedAt`, `exportedAt`, `copyright`, `settings`, `notes`
  (сортировка по `createdAt` desc). Имя файла
  `promt-notes-backup_YYYY-MM-DD_HH-mm.json`.
- **Язык.** Словари ru/en в `client.js`, регистрация в namespace `promt-notes`,
  реакция на смену locale через `ctx.locale.subscribe`. Авто — ru.

## Отличия от ранних версий документов

- Поиск по заметкам исключён из v1 (капитан): контрол не показывается.
- Экспорт списка не делается — только открытая заметка.
- `applySettings` в импорте отсутствует: `merge` всегда сохраняет текущие
  настройки, `replace` всегда применяет настройки из файла.
- Экспорт имени файла — по REQ §6 (кириллица, 80, `_`), а не по раннему
  UI-SPEC с транслитерацией.
- Удаление — внутриплагинная модалка, без `window.confirm`.
- Общий лимит состояния — 18 МиБ (18874368 байт), а не 5 МБ из раннего UI.

## Проверки

`node --check` для host-файлов и `client.js`; `node --test tests/` (store,
HTTP-маршруты, манифест, загрузка bundle и поведенческие проверки A14/A28/
D02/D03/D05); `node scripts/check-bundle.mjs` (синтаксис, обязательные файлы,
локали, bundle-инварианты, отсутствие опасных API).
