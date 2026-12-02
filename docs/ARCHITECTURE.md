# Promt notes — архитектура и контракт интеграции (t3)

Плагин: `dsh-promt-notes` · runtime: DSH 0.2.2-rc.5 (`/usr/lib/node_modules/@deepseek-ai/dsh`, node 24.22.3) · эталоны: `dsh-chat-import` 0.26.9, `dsh-free-search`, `dsh-mnemon` (профиль `web`) · рабочая папка: `/home/dsh/work/promt-notes`.

Документ фиксирует контракт для t1 (требования), t2 (UI-SPEC) и t4/t5/t8 (реализация Кнопы). Арбитраж капитана: `title` 1..120, `color` — strict `#RRGGBB`, `body` до 100000. Только локальное хранение, без сети.

## 1. Static bundle

```json
{
  "name": "dsh-promt-notes",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./index.mjs",
  "icon": "./assets/icon.svg",
  "exports": {
    ".": "./index.mjs",
    "./client": "./client.js",
    "./locale/*.json": "./locale/*.json",
    "./icon": "./assets/icon.svg",
    "./package.json": "./package.json"
  },
  "files": ["index.mjs", "lib", "client.js", "assets", "locale", "cordis.patch.yml", "README.md"],
  "engines": { "node": ">=22.13" },
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": {
      "platform": "web",
      "immediately": true,
      "inject": ["@deepseek-ai/dsh-client-ui-workspace", "@deepseek-ai/dsh-client-locale"]
    }
  }
}
```

- `type: module` + `main: index.mjs` — host-половина ESM; host сам ничего не импортирует из клиента.
- `exports['./client']` — единственная клиентская точка (`client.js`), её находит композиция по `dsh.client`.
- `exports['./locale/*.json']` — метаданные плагина для менеджера плагинов (см. §8), файлы обязаны лежать в `locale/` рядом с `en.json`.
- `exports['./icon']` — иконка для UI плагинов; одновременно `icon` в манифесте. SVG ≤ 256 КиБ, внутри пакета.
- `dsh.bundle.patch` — при установке bundle-слой `cordis.patch.yml` подключается автоматически (отдельный слой от `$DSH_HOME/profiles/web/cordis.patch.yml`).
- `dsh.client.platform: 'web'`, `immediately: true` — клиентская половина помечается как загружаемая сразу: поле поддержано DSH 0.2.2-rc.5 (`dsh-client-modules` парсит его и передаёт в boot-манифест), чтобы панель и настройки открывались без отдельного запроса; цена — один небольшой скрипт в boot-batch.
- `dsh.client.inject` — только пакеты, чьи фабрики нужны до materialization: `ui-workspace` (сервис `uiWorkspace`) и `locale`. Остальное (`react`, `react/jsx-runtime`) — статические seed-слова web-shell, `require` их не требует записи в inject.
- `engines.dsh` намеренно не задаём: иначе установка в другой копии DSH может блокироваться; совместимость с 0.2.2-rc.5 фиксируется в README/INSTALL.

`cordis.patch.yml`:

```yaml
- insert:
    - id: promt-notes
      name: 'dsh-promt-notes'
```

Строка `id` (`promt-notes`) совпадает с именем каталога/плагина и не должна дублироваться в пользовательском слое профиля (иначе падают сохранение настроек и повторная установка).

## 2. Host

Файлы: `index.mjs` (точка входа, lifecycle), `lib/store.mjs` (файл, схема, нормализация, импорт), `lib/http.mjs` (маршруты и транспорт). Других host-модулей нет.

```js
// index.mjs
export const name = 'promt-notes'
export const inject = []
export function apply(ctx) {
  const log = ctx.logger('promt-notes')
  const store = createStore({ log })
  ctx.inject(['webServer', 'connection'], (webCtx) => {
    webCtx.effect(
      () => registerRoutes(webCtx.webServer, webCtx.connection, store, log),
      'promt-notes: http routes',
    )
  })
}
```

Почему так:

- `webServer` — необязательный, поздно монтируемый сервис; в headless/CI его нет, плагин обязан активироваться без него. `connection` обязателен для любого публичного HTTP-маршрута: он применяет Host/Origin-защиту и проверку браузерной/API-аутентификации. `ctx.inject(['webServer', 'connection'], …)` даёт внутренний контекст, который перезапускается при переподнятии сервиса; без `connection` маршруты не регистрируются (fail-closed).
- `webServer.register()` **возвращает** disposer и не привязан к scope вызывающего плагина. Регистрировать только внутри `effect` и возвращать disposer (все маршруты разом), иначе после выгрузки/перезапуска остаются «мёртвые» маршруты, а повторная регистрация бросает на дубликате `(kind, path)`. Это же правило у `dsh-chat-import` и `dsh-free-search`.

Маршруты (все `kind: 'exact'`, абсолютный путь без хвостового `/`):

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api-promt-notes/state` | полное состояние + лимиты |
| POST | `/api-promt-notes/save` | сохранение заметок/настроек с optimistic lock |
| POST | `/api-promt-notes/import` | импорт бэкапа `replace`/`merge` |

Все маршруты начинаются с `connection.requestRejection({ headers: req.headers })`: при `401`/`403` отдаётся JSON `{ok:false,code:'unauthorized'|'forbidden'}` до проверки метода, тела и обращения к store. Это закрывает публичный webServer от чтения/записи без cookie DSH и от чужого Host/Origin.

Общие правила: `Cache-Control: no-store`, `Content-Type: application/json; charset=utf-8`, никаких CORS-заголовков (same-origin), тело читается только у POST. Для POST обязательны `Content-Type: application/json` и заголовок `x-promt-notes: 1` (не-простой заголовок ⇒ preflight и отсечение CSRF-подделок формой; проверяется точное значение `1`, иначе `400 missing_header`). Лимит тела — 25 МиБ (`26214400` байт), проверяется и по `Content-Length`, и потоковым счётчиком; при превышении — `413` без чтения остатка.

### JSON-форматы

`GET /state` → `200`:

```json
{ "ok": true, "version": 1, "revision": 8, "updatedAt": "2026-12-02T08:00:00.000Z",
  "settings": { "viewMode": "cards", "sortMode": "updated_desc", "locale": "auto", "exportFormat": "md" },
  "notes": [], "limits": { "title": 120, "body": 100000, "notes": 5000, "backupBytes": 20971520 },
  "recovered": false }
```

`GET /state` отвечает только `200` (успех) или `500` → `{ "ok": false, "code": "storage_error" }` (ошибка чтения/восстановления; без стека и путей). Коды `400/409/413` к GET не применяются — UI показывает ошибку хранилища и предлагает повторить.

`POST /save`:

```json
{ "baseRevision": 8, "settings": { "...": "..." }, "notes": [ { "...": "..." } ] }
```

`200` → `{ "ok": true, "revision": 9, "updatedAt": "..." }`; `409` → `{ "ok": false, "code": "revision_conflict", "revision": 9, "updatedAt": "..." }`.

`POST /import`:

```json
{ "mode": "merge",
  "backup": { "format": "promt-notes-backup", "version": 1, "notes": [] } }
```

`merge` меняет только заметки: `settings` остаются текущими. `replace` перезаписывает и настройки значениями из файла (после нормализации). Отдельного поля/флага для настроек в контракте нет — третьего выбора внутри `merge` не предусмотрено (решение капитана 02.12).

`200` → `{ "ok": true, "revision": 10, "updatedAt": "...",
  "summary": { "added": 3, "updated": 1, "skipped": 2, "conflicts": 0, "invalid": 0 } }`.

Коды: `200` успех; `400` — битый JSON, отсутствие/неверный заголовок, неверный `Content-Type`, `baseRevision` не целое, провал валидации конверта (`unsupported_format`, `unsupported_version`), превышение `notes > 5000` или общего размера состояния > 18 МиБ (`storage_limit`); `409` — `revision_conflict` (только save); `413` — тело > 25 МиБ; `500` — ошибка ФС/записи (`storage_error`, без стека и путей в теле), в т.ч. для `GET /state`.

## 3. Хранение

Путь: `$DSH_HOME/promt-notes/data.json`, где `DSH_HOME = process.env.DSH_HOME?.trim() || join(os.homedir(), '.dsh')` (пустая/пробельная переменная = не задана). Каталог `0700`, файл `0600`, `mkdir -p` при первом обращении. В данных нет ничего, кроме JSON; БД и localStorage/IndexedDB не используются.

Атомарная запись (своя, без зависимости от `dsh-atomic-write`, который не делает fsync):

1. Сериализовать состояние в строку `JSON.stringify(data, null, 2)` + `\n`.
2. В том же каталоге создать `data.json.tmp.<pid>.<uuid>` c `wx` и режимом `0600`.
3. `writeFile` → `fsync` → `close`.
4. Если текущий `data.json` существует и валиден — скопировать его в `data.json.bak.tmp.<...>`, `fsync`, `rename` в `data.json.bak` (одна резервная копия, предыдущее состояние).
5. `rename(tmp, data.json)` (атомарная подмена в пределах каталога), затем `fsync` каталога.
6. При любой ошибке — удалить tmp и вернуть ошибку, не трогая `data.json`.

Загрузка (лениво, при первом запросе; кэш в памяти + revision):

1. Нет `data.json` → попытка `.bak`; валидный `.bak` восстанавливается в `data.json` и отдаётся; иначе — состояние по умолчанию и первая запись.
2. `data.json` не парсится/не проходит схему → читается `.bak`; валидный — восстанавливается (`recovered: true` в ответе); невалидный/отсутствует — повреждённый файл переименовывается в `data.json.corrupt-<ISO>` (не удаляется), состояние по умолчанию, `recovered: true`.
3. Остатки `data.json.tmp.*` старше текущего процесса удаляются при загрузке.

Конкурентность: один процесс Node, запись сериализуется in-process очередью (Promise-цепочка). Межпроцессная защита не гарантируется — если один и тот же `$DSH_HOME` откроют два `dsh web`, возможна потеря последней записи; это ограничение фиксируется, а не маскируется (в пределах одного профиля запуск один). `GET` не блокирует запись и не меняет revision.

## 4. Схема данных

Файл состояния:

```json
{ "version": 1, "revision": 8, "updatedAt": "2026-12-02T08:00:00.000Z",
  "settings": { "viewMode": "cards", "sortMode": "updated_desc", "locale": "auto", "exportFormat": "md" },
  "notes": [ { "id": "1f0c…", "title": "Заголовок", "body": "Текст",
               "color": "#3B82F6", "createdAt": "…", "updatedAt": "…" } ] }
```

| Поле | Тип/правило |
|---|---|
| `version` | целое, ровно `1`; иное — `unsupported_version` |
| `revision` | целое ≥ 0, монотонно +1 на каждую успешную запись |
| `updatedAt` | ISO-8601 UTC (`toISOString`) |
| `settings.viewMode` | `cards` \| `list` |
| `settings.sortMode` | `updated_desc` \| `created_desc` \| `title_asc` |
| `settings.locale` | `auto` \| `ru` \| `en` (`auto` — следовать locale DSH) |
| `settings.exportFormat` | `md` \| `txt` (дефолт для экспорта) |
| `note.id` | UUID v4 (строка 36); отсутствующий/битый при импорте — новый UUID |
| `note.title` | 1..120 символов после нормализации, без переводов строк |
| `note.body` | 1..100000 символов после нормализации; поле называется `body`, `text` не используется (UI-подпись «Текст») |
| `note.color` | strict `/^#[0-9A-F]{6}$/`; отсутствующий — дефолт палитры `#6B7280` |
| `note.createdAt/updatedAt` | ISO-8601; при импорте невалидное заменяется на `now` |

Лимиты: `notes ≤ 5000`; общий размер сериализованного состояния ≤ 18 МиБ (`18874368` байт); файл бэкапа ≤ 20 МиБ (`20971520`); тело POST ≤ 25 МиБ. Превышение общего лимита при save/import — `400 storage_limit`, без записи. Счётчики длины — в UTF-16 code units (`String.prototype.length`), т.е. ровно как HTML `maxlength` и JS; байтовые лимиты действуют только на тело запроса и файл бэкапа.

Нормализация (одна функция для save и import): `title` — `trim` + схлопывание всех пробельных серий (включая `\n`/`\r`) в один пробел, управляющие C0/C1 удаляются (REQ §3.1: заголовок однострочный); `body` — CRLF/CR → LF, `trim` с обоих концов, внутренние пробелы и переводы строк сохраняются, запрет пустой строки; `color` — регистр в верхний; `updatedAt` при изменении = `now`, `createdAt` сохраняется; неизвестные поля заметки/настроек отбрасываются.

Бэкап — конверт (надмножество состояния):

```json
{ "format": "promt-notes-backup", "version": 1, "revision": 8, "updatedAt": "…",
  "exportedAt": "…", "copyright": "© R4Y DevTeam 2026",
  "settings": { "…": "…" }, "notes": [ "…полные записи без обрезки…" ] }
```

`exportedAt`/`copyright` — информационные, при импорте не проверяются; `format` и `version` обязательны. Экспорт состояния, которое не загрузилось, запрещён UI (иначе раздаём пустышку).

## 5. Импорт: `replace` / `merge`

1. Валидация конверта: объект, `format === 'promt-notes-backup'`, `version === 1`, `notes` — массив ≤ 5000, `settings` — объект. Провал → `400` и **ни одной записи**.
2. Валидация заметок по одной: структура полей, длины, `color`, id. Невалидные отбрасываются (`invalid++`), импорт продолжается. Дубли `id` внутри файла: первый остаётся, последующие `invalid++`. Это же правило для второго совпадения по одному и тому же локальному объекту (матч-цели эксклюзивны).
3. Матчинг с локальными заметками: сначала точный `id`; если такого id локально нет — по нормализованному заголовку (`titleKey = NFKC → trim → collapse пробельных серий → lowercase`, ровно как REQ §7.2 п.4; клиентский предпросмотр обязан использовать ту же функцию). Совпадение по `titleKey` однозначно только при единственной локальной заметке с таким ключом.
4. Если локальных заметок с этим `titleKey` несколько: точное совпадение `title`+`body` с одной из них ⇒ `skipped` (дубликат, не пишем); иначе ⇒ `conflicts++` и запись **не создаётся** (никакой произвольной перезаписи и никакой новой записи).
5. Сравнение (однозначный матч): тот же `titleKey`, тот же `body`, тот же `color` ⇒ `skipped` (запись не производится). Отличается хотя бы одно поле ⇒ `updated`; локальный `id` и `createdAt` сохраняются, `title/body/color/updatedAt` берутся из файла (невалидный `updatedAt` → `now`).
6. Нет совпадения ⇒ `added`: запись с id из файла, если он валиден и не занят, иначе новый UUID.
7. `settings`: `replace` — всегда перезаписываются значениями из файла (после нормализации); `merge` — всегда сохраняются текущие. Отдельного флага для настроек нет, `summary` от настроек не зависит.
8. `notes`: `merge` — локальные ∪ импортированные; `replace` — ровно импортированный набор, отсутствующие локально заметки удаляются. Сводка в обоих режимах считается относительно **предыдущего локального состояния**: `added` — новых id, `updated` — перезаписанные совпадения, `skipped` — идентичные дубликаты, `conflicts` — пропущенные из-за неоднозначного `titleKey`, `invalid` — структурно отброшенные. `conflicts` считается в обоих режимах и не дублируется в `skipped`. Удаления в сводку не входят (UI показывает итоговый размер).
9. Запись одна: нормализованное состояние + `revision + 1` + `updatedAt = now`; при ошибке ФС — `500`, состояние в памяти не меняется.

Предпросмотр импорта: клиент разбирает JSON, считает `added/updated/skipped/conflicts/invalid` тем же алгоритмом по текущему состоянию и показывает диалог подтверждения; серверный `summary` в ответе — авторитетный. Если состояние менялось между предпросмотром и POST — числа разойдутся, это допустимо (показываем серверные). Импорт не принимает чужой JSON без `format` и `version`.

## 6. Client

`client.js` — один самодостаточный файл, без сборки: фабрика CommonJS-стиля, `require` только seed-слова web-shell (`react`, `react/jsx-runtime`, `react-dom`, `@deepseek-ai/dsh-client-ui-primitives`); относительные импорты и произвольные пакеты невозможны.

```js
window.__ModuleLoader__.load({
  id: 'dsh-promt-notes',
  factory: (require) => {
    var module = { exports: {} }; var exports = module.exports
    const React = require('react')
    /* … секции: api, store, i18n, UI … */
    module.exports = { name: 'promt-notes', inject: ['slots', 'locale', 'uiWorkspace'], apply }
    return module.exports
  },
})
```

`apply(ctx)`:

1. `ctx.locale.register('promt-notes', lang, dict)` для `ru` и `en`; `t = ctx.locale.bind('promt-notes')`.
2. Инжект CSS: `<style data-plugin="promt-notes" data-plugin-css="promt-notes">` в `document.head` внутри `ctx.effect` с возвратом disposer (снимается при выгрузке плагина); селекторы — `[data-promt-notes-…]`-скоуп или уникальный префикс класса, никаких голых тегов.
3. Слоты регистрируются лениво через `ctx.slots.inject('<slot>', () => ctx.slots.register(...))` (слот объявляет другой плагин; прямой `register` до объявления даёт белый экран). Регистрации:

```js
ctx.slots.inject('main', () => ctx.slots.inject('sidebar.panellist', () => {
  ctx.slots.register({ name: 'main', key: 'promt-notes',
    inject: () => ({ store, t }) }, NotesPage)
  ctx.slots.register({ name: 'sidebar.panellist', id: 'promt-notes',
    order: 32, label: () => t('panel.label'), locale: 'promt-notes' }, PanelIcon)
}))
ctx.slots.inject('settings.section', () => ctx.slots.register(
  { name: 'settings.section', id: 'promt-notes', order: 41,
    label: () => t('settings.label'), locale: 'promt-notes', inject: () => ({ store, t }) },
  SettingsPage))
```

4. `main` — keyed root-слот; `key` и `id` в `sidebar.panellist` — одна строка `promt-notes`. Клик по записи сайдбара сам делает `layout.selectPanel('promt-notes')`; страница получает центральную колонку (адаптив от ~360px, container queries) и стандартные root-пропсы; Session-binding у неё отсутствует — id сессии не используется.

Модалка: `ReactDOM.createPortal` в `document.body`, `role="dialog" aria-modal="true"`, focus-trap, Escape/backdrop, возврат фокуса на карточку. Контент — только React-текстовые узлы (`{note.body}`); `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` запрещены.

Данные: при монтировании `GET /state`; правки — оптимистично в локальный стор и debounce 500 мс → `POST /save` с `baseRevision`. `409` → перечитать `GET /state`, показать баннер «изменено в другой вкладке», не затирать ввод. Перед закрытием модалки/стартом сессии/выгрузкой страницы — принудительный flush (`fetch(..., {keepalive:true})` с заголовком `x-promt-notes`; `sendBeacon` не годится — не умеет заголовок). После успешной записи клиент принимает `revision` из ответа.

Экспорт: `.md`/`.txt` формируются в браузере из состояния открытой заметки (экспорт списка/выборки в v1 не входит — решение капитана 02.12), скачивание — `Blob` + `URL.createObjectURL` + `<a download>` + `revokeObjectURL`. Markdown: заголовок `# <title>`, тело как есть; если в теле есть тройные обратные кавычки — ограждение длиной длиннее максимальной серии. JSON-бэкап — конверт из §4, скачивание тем же способом. Копирование — `navigator.clipboard.writeText(text)` с fallback через скрытую `textarea` + `document.execCommand('copy')`; тост — локальный `Toast` (primitives) с `aria-live="polite"`, 3–4 с. Импорт — `<input type="file" accept=".json,application/json">` + `File.text()`, проверка размера ≤ 20 МиБ до чтения. Поиск в v1 не показывается (REQ §1.3, UI-SPEC §5); если его включат post-v1 — фильтрация по `title`+`body` целиком на клиенте, без нового API и без изменения хранилища.

## 7. Старт новой сессии

```js
ctx.uiWorkspace.startSession(undefined, {
  prompt: note.body,
  whenDraftExists: 'replace',
})
```

- `startSession(workspaceId?: WorkspaceId, options?: StartSessionOptions): void` — открывает новую пустую сессию (`connectWorkspace`), `undefined` наследует текущий/последний Workspace.
- `prompt` — текст, вставляемый в draft композера **без отправки**; `whenDraftExists: 'replace'` перезаписывает пустой draft новой сессии (по умолчанию «keep»). Отправка не выполняется ни при каких условиях; `DraftInitializationResult` возвращается внутренне (`applied|preserved|blocked`), публичного результата у `startSession` нет.
- Порядок: `await store.flush()` → (опционально) короткий статус «Открываем сессию…» → `startSession(...)`. Панель `main` размонтируется, приложение показывает разговор; автоматического возврата в блокнот нет — вход в сайдбаре остаётся, возврат в один клик. Тост после переключения не показываем (его никто не увидит).
- Ограничение: API клиентское, проверяется только в Web UI; host HTTP-путь старта сессии не нужен.

## 8. Локализация

- Пространство имён `promt-notes`; словари `{ ru: {...}, en: {...} }` — плоские ключи (`panel.label`, `settings.label`, `empty.title`, `toast.saved`, `dialog.import.confirm`, …).
- `ctx.locale.subscribe` не нужен для контента: регистрация слота с `locale: 'promt-notes'` даёт компоненту `t`, а `label` — тхунк, который сайдбар/настройки перепроверяют при смене языка. Подписка допустима точечно (заголовки тостов вне слотов), обязательна её отписка в `effect`.
- Язык по умолчанию — `settings.locale = 'auto'` → `ctx.locale` (глобальный), явные `ru`/`en` — локальный override только для текстов плагина.
- `locale/en.json`, `locale/ru.json` — только метаданные менеджера плагинов: `{"meta":{"title":"Promt notes","description":"Локальный блокнот промтов…"}}`; `en.json` — обязательный якорь (иначе плагин не покажет title/description). UI-словари лежат инлайном в `client.js`: отдельные файлы в factory не импортируются.

## 9. Безопасность

- Нет сети: ни `fetch` на внешние origin, ни `<img src>`/`@import`/шрифтов с CDN; только same-origin `/api-promt-notes/*`.
- Нет исполнения кода из данных: никаких `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write`; тело заметки и заголовок выводятся текстом. Для `.md`/`.txt` пользовательские строки не интерпретируются, а ограждаются.
- Заголовок нормализуется (переводы строк схлопываются в пробел, управляющие символы удаляются), поэтому не может инъецировать разметку ни в UI, ни в экспорт; React экранирует вывод.
- POST защищён заголовком `x-promt-notes: 1` + `application/json` (preflight/CSRF), тело ограничено 25 МиБ, импорт — 20 МиБ и полной валидацией; пути и стек в ответах не раскрываются.
- Хранение только на диске DSH: `$DSH_HOME/promt-notes/`, права `0700/0600`; бэкап и `.corrupt-*` не удаляются автоматически; данные не уходят в localStorage/IndexedDB и не покидают машину.
- Плагин не доверяет `id` из импорта: коллизии и невалидные id разрешаются на сервере, заголовки/поля нормализуются.
- Аутентификация: каждый маршрут вызывает `connection.requestRejection`; без валидной cookie/API-credential и при чужом Host/Origin запрос отклоняется (`401 unauthorized` / `403 forbidden`) до чтения тела. Маршруты не добавляют CORS, не читают произвольные пути (только фиксированный `data.json`/`.bak`), не принимают пути из запроса.

## 10. Файлы, установка, тест-план

```text
promt-notes/
  index.mjs            host entry: apply, inject, webServer+connection/effect wiring
  lib/store.mjs        путь, загрузка/атомарная запись, схема, нормализация, импорт
  lib/http.mjs         маршруты, чтение тела с лимитом, коды/JSON-ответы
  client.js            клиентский bundle: ModuleLoader, слоты, CSS, UI, i18n, export/copy
  locale/en.json       meta.title/meta.description (обязателен)
  locale/ru.json       meta.title/meta.description
  assets/icon.svg      иконка (≤256 КиБ)
  cordis.patch.yml     insert promt-notes
  package.json         манифест из §1
  README.md            установка/использование
  docs/ARCHITECTURE.md этот документ
```

Установка (выполняет не t3): собрать пакет (без сборки — просто каталог или `npm pack`) → установить bundle в профиль `web` (`plugin_manager install_bundle` / `dsh plugin --profile web add <spec>`; для локального каталога — `file:`-spec) → проверить, что в композиции появился entry `promt-notes` (`dsh --profile web --dump-config`) → перезапустить `dsh web` (клиентский artifact-graph строится на boot) → жёстко перезагрузить страницу. Host-код применяется при следующем boot; для правок `client.js` в dev-режиме нужен watcher `pnpm run dev:web`, иначе только перезапуск.

Тест-план (t6/t7):

| # | Проверка | Ожидание |
|---|---|---|
| 1 | первый запуск без файла | создан каталог 0700 и `data.json` 0600, GET `200`, пустой список |
| 2 | save/перезапуск DSH | заметки и настройки на месте, `revision` вырос |
| 3 | save с чужим `baseRevision` | `409 revision_conflict`, файл не изменён |
| 4 | тело > 25 МиБ | `413`, файл не изменён |
| 5 | POST без `x-promt-notes: 1` | `400 missing_header`, файл не изменён |
| 6 | битый `data.json` + валидный `.bak` | `200`, данные из `.bak`, `recovered: true` |
| 7 | битые оба файла | `.corrupt-<ts>` сохранён, пустое состояние, ничего не потеряно молча |
| 8 | import merge дубликат id/заголовка | `updated`/`skipped` по §5, локальный id сохранён |
| 8a | import при двух локальных заметках с одним `titleKey` | точный title+body → `skipped`; иначе `conflicts++`, запись не создаётся |
| 8c | GET `/state` при ошибке хранилища (`data.json` — каталог с тем же именем) | `500`, `code: storage_error`, данные не тронуты, UI показывает ошибку |
| 8d | GET/POST без cookie DSH | `401 unauthorized`, store не вызван |
| 8e | Чужой Host/Origin | `403 forbidden`, store не вызван |
| 9 | import replace | набор ровно из файла, настройки из файла |
| 10 | import чужого JSON / version 2 | `400 unsupported_format/version`, без записи |
| 11 | клик «Начать сессию» | новая сессия, текст в поле ввода, отправки нет |
| 12 | экспорт md/txt/json | файл скачивается, содержимое совпадает, заметки не обрезаны |
| 13 | переключение ru/en | подписи панели/настроек/модалки меняются без перезагрузки |
| 14 | grep `dangerouslySetInnerHTML\|eval(\|innerHTML` в client.js | пусто |
| 15 | нет сети в браузере | в Network только same-origin запросы |

Риски интеграции: (1) `dsh.client.immediately` поддерживается DSH 0.2.2-rc.5 (`dsh-client-modules` парсит поле и включает его в boot-манифест), но эталонные плагины его не используют; при сбое boot флаг убирается без потери функциональности (разрешение капитана). (2) `engines.dsh` намеренно не задан — совместимость с 0.2.2-rc.5 фиксируется в README/INSTALL; установка в другой копии DSH не блокируется, но набор API там может отличаться. (3) Сборка `client.js` без бандлера требует дисциплины: только seed-слова в `require`, иначе materialization упадёт на неизвестном модуле. (4) Межпроцессная запись в один `$DSH_HOME` не защищена — ограничение окружения, фиксируем в README. (5) Слот `main` регистрируется только после объявления его layout-плагином — обязателен `slots.inject`, иначе белый экран. (6) Автосейв с debounce может потерять последние 500 мс при жёстком закрытии вкладки — поэтому flush перед стартом сессии/закрытием модалки и `keepalive`.
