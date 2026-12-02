/**
 * Promt notes — web client.
 *
 * One self-contained bundle loaded by the DSH client module loader. The
 * notebook UI is registered into three slots: the main workspace panel, its
 * sidebar launcher icon and the DSH settings section. Only seed modules are
 * required (react, react-dom, primitives); no network calls are made except
 * the same-origin API under /api-promt-notes.
 */
'use strict';

(function () {
  if (typeof window === 'undefined' || !window.__ModuleLoader__ || typeof window.__ModuleLoader__.load !== 'function') {
    return;
  }

  window.__ModuleLoader__.load({
    id: 'dsh-promt-notes',
    factory: function (require) {
      var module = { exports: {} };
      var React = require('react');
      var ReactDOM = require('react-dom');
      var useState = React.useState;
      var useEffect = React.useEffect;
      var useMemo = React.useMemo;
      var useRef = React.useRef;
      var useCallback = React.useCallback;
      var h = React.createElement;

      var name = 'promt-notes';
      var inject = ['slots', 'locale', 'uiWorkspace'];

function apply(ctx) {
  installStyle(ctx);
  registerLocale(ctx);
  attachLocale(ctx);

  var store = createStore(function () {
    try {
      return ctx.uiWorkspace;
    } catch (error) {
      return undefined;
    }
  });

  store.load();

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    var onPageHide = function () {
      store.flushKeepalive();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    ctx.effect(function () {
      return function () {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('beforeunload', onPageHide);
      };
    }, 'promt-notes: pagehide flush');
  }

  ctx.effect(function () {
    return function () {
      store.dispose();
    };
  }, 'promt-notes: store lifetime');

  ctx.slots.inject('main', function () {
    return ctx.slots.register(
      {
        name: 'main',
        key: NS,
        locale: NS,
        label: function () {
          return i18n.t('panel.label', null, 'auto');
        },
        inject: function () {
          return { store: store };
        },
      },
      function NotesSlot(props) {
        return h(ToastProvider, null, h(NotesPage, Object.assign({}, props, { store: store })));
      },
    );
  });

  ctx.slots.inject('sidebar.panellist', function () {
    return ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id: NS,
        order: 32,
        locale: NS,
        label: function () {
          return i18n.t('panel.label', null, 'auto');
        },
      },
      PanelIcon,
    );
  });

  ctx.slots.inject('settings.section', function () {
    return ctx.slots.register(
      {
        name: 'settings.section',
        id: NS,
        order: 41,
        locale: NS,
        label: function () {
          return i18n.t('panel.label', null, 'auto');
        },
        inject: function () {
          return { store: store };
        },
      },
      function SettingsSlot(props) {
        return h(SettingsShell, Object.assign({}, props, { store: store }));
      },
    );
  });
}

// ---------------------------------------------------------------------------
// Constants and i18n
// ---------------------------------------------------------------------------

var NS = 'promt-notes';
var API_STATE = '/api-promt-notes/state';
var API_SAVE = '/api-promt-notes/save';
var API_IMPORT = '/api-promt-notes/import';
var TYPE_JSON = 'application/json';

var LIMITS = { title: 120, body: 100000, notes: 5000, backup: 20971520, state: 18874368 };
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var COLOR_RE = /^#[0-9A-F]{6}$/;
var DEFAULT_COLOR = '#6B7280';

var PALETTE = [
  { hex: '#E5484D', ru: 'Алый', en: 'Scarlet' },
  { hex: '#F76B15', ru: 'Оранжевый', en: 'Orange' },
  { hex: '#FFB224', ru: 'Янтарный', en: 'Amber' },
  { hex: '#7CB342', ru: 'Лаймовый', en: 'Lime' },
  { hex: '#30A46C', ru: 'Зелёный', en: 'Green' },
  { hex: '#12A594', ru: 'Бирюзовый', en: 'Teal' },
  { hex: '#0091FF', ru: 'Голубой', en: 'Sky' },
  { hex: '#3E63DD', ru: 'Синий', en: 'Blue' },
  { hex: '#5B5BD6', ru: 'Индиго', en: 'Indigo' },
  { hex: '#8E4EC6', ru: 'Фиолетовый', en: 'Purple' },
  { hex: '#D6409F', ru: 'Пурпурный', en: 'Magenta' },
  { hex: '#E93D82', ru: 'Розовый', en: 'Pink' },
];

var MESSAGES = {
  ru: {
    'panel.label': 'Promt notes',
    'header.settings': 'Настройки Promt notes',
    'header.new': 'Новая карточка',
    'count.one': '{n} запись',
    'count.few': '{n} записи',
    'count.many': '{n} записей',
    'view.label': 'Вид отображения',
    'view.cards': 'Карточки',
    'view.list': 'Список',
    'sort.label': 'Сортировка',
    'sort.created_desc': 'Сначала новые',
    'sort.updated_desc': 'Сначала изменённые',
    'sort.title_asc': 'По заголовку А–Я',
    'empty.title': 'Пока нет карточек',
    'empty.text': 'Создайте первую карточку — и промт будет под рукой.',
    'empty.create': 'Создать карточку',
    'error.title': 'Не удалось загрузить карточки',
    'error.text': 'Файл данных повреждён или недоступен. Попробуйте ещё раз или импортируйте резервную копию.',
    'error.retry': 'Повторить',
    'error.import': 'Импортировать копию',
    'card.chars': '{n} симв.',
    'card.copy': 'Скопировать в буфер обмена',
    'card.open': 'Открыть карточку «{title}»',
    'color.custom': 'Свой цвет',
    'date.today': 'сегодня, {time}',
    'date.yesterday': 'вчера, {time}',
    'date.daysAgo2': '{n} дня назад',
    'date.daysAgo5': '{n} дней назад',
    'modal.meta': '{date} · {n} символов',
    'modal.copy': 'Скопировать в буфер обмена',
    'modal.copyShort': 'Скопировать',
    'modal.copied': 'Скопировано',
    'modal.edit': 'Редактировать',
    'modal.export': 'Экспортировать в файл',
    'modal.session': 'Начать новую сессию, с этим промтом',
    'modal.sessionShort': 'Новая сессия',
    'modal.opening': 'Открываем сессию…',
    'modal.delete': 'Удалить',
    'modal.close': 'Закрыть',
    'modal.copyError': 'Не удалось скопировать. Выделите текст вручную.',
    'modal.sessionError': 'Не удалось создать сессию. Скопируйте текст и вставьте вручную.',
    'modal.copyRetry': 'Скопировать',
    'delete.title': 'Удалить карточку?',
    'delete.text': '«{title}» будет удалена без возможности отмены.',
    'delete.confirm': 'Удалить навсегда',
    'delete.cancel': 'Отмена',
    'delete.toast': 'Карточка удалена',
    'editor.create': 'Новая карточка',
    'editor.edit': 'Редактировать карточку',
    'editor.title': 'Заголовок',
    'editor.titlePlaceholder': 'Например: Схема промта для код-ревью',
    'editor.body': 'Текст промта',
    'editor.color': 'Цвет',
    'editor.save': 'Сохранить',
    'editor.saving': 'Сохранение…',
    'editor.cancel': 'Отмена',
    'editor.disk': 'Только на диске DSH',
    'editor.errTitle': 'Введите заголовок',
    'editor.errTitleLong': 'Заголовок не длиннее 120 символов',
    'editor.errBody': 'Введите текст промта',
    'editor.errBodyLong': 'Текст не длиннее 100 000 символов',
    'editor.storage': 'Хранилище заполнено (лимит 18 МБ). Удалите старые карточки или выгрузите бэкап.',
    'editor.saveError': 'Не удалось сохранить. Проверьте свободное место на диске.',
    'editor.retry': 'Повторить',
    'dirty.title': 'Изменения не сохранены',
    'dirty.continue': 'Продолжить редактирование',
    'dirty.close': 'Закрыть без сохранения',
    'export.title': 'Экспортировать карточку',
    'export.md': 'Markdown (.md)',
    'export.mdHint': 'Заголовок как H1, текст как есть',
    'export.txt': 'Текст (.txt)',
    'export.txtHint': 'Только текст, без разметки',
    'export.filename': 'Имя файла',
    'export.download': 'Скачать',
    'export.hint': 'Файл сохранится в папку загрузок браузера.',
    'export.toast': 'Файл сохранён: {name}',
    'export.cancel': 'Отмена',
    'quick.title': 'Настройки',
    'quick.view': 'Вид',
    'quick.sort': 'Сортировка',
    'quick.locale': 'Язык',
    'quick.exportFormat': 'Формат экспорта по умолчанию',
    'quick.done': 'Готово',
    'locale.auto': 'Авто',
    'locale.ru': 'Русский',
    'locale.en': 'English',
    'settings.data': 'Данные',
    'settings.dataText': 'Все карточки и настройки — в одном JSON-файле.',
    'settings.meta': '{n} карточек · {size}',
    'settings.exportAll': 'Экспортировать все данные',
    'settings.import': 'Импортировать данные',
    'settings.footnote': 'Хранение только на диске DSH. Плагин не отправляет данные в сеть.',
    'settings.about': 'О плагине',
    'settings.version': 'Версия 1.0.2',
    'settings.desc': 'Локальный блокнот промтов для DeepSeek Harness.',
    'settings.storageLine': 'Хранение только на диске DSH',
    'settings.copyright': '© R4Y DevTeam 2026',
    'settings.backupToast': 'Резервная копия сохранена: {name}',
    'import.title': 'Импортировать данные',
    'import.drop': 'Перетащите файл .json сюда',
    'import.or': 'или выберите на компьютере',
    'import.hint': 'Резервная копия Promt notes, до 20 МиБ',
    'import.merge': 'Импортировать с сохранением текущих',
    'import.mergeHint': 'Добавит новые и обновит совпавшие. Текущие записи останутся.',
    'import.replace': 'Заменить все данные',
    'import.replaceHint': 'Удалит текущие записи и заменит их данными из файла.',
    'import.file': 'Файл: {name} · {size}',
    'import.total': 'Всего в файле: {n} записей',
    'import.added': 'Новых',
    'import.updated': 'Перезаписано',
    'import.skipped': 'Пропущено',
    'import.conflicts': 'Конфликтов',
    'import.invalid': 'Невалидных',
    'import.matched': 'Совпавших: {n} — из них перезаписано {updated}, пропущено {skipped}, конфликтов {conflicts}',
    'import.conflictNote': 'Конфликтов: {n} — заголовок совпал с несколькими заметками: запись не изменена и не создана.',
    'import.invalidNote': 'Невалидных: {n} — такие записи пропущены.',
    'import.mergeInfo': 'Текущие {n} карточек останутся. Идентичные будут пропущены.',
    'import.replaceWarn': 'Все текущие карточки ({n}) будут удалены без возможности отмены.',
    'import.understand': 'Я понимаю, что текущие данные будут удалены',
    'import.toast': 'Импортировано: {added} новых, {updated} обновлено, {skipped} пропущено, {conflicts} конфликтов, {invalid} невалидных',
    'import.error': 'Файл повреждён или не является резервной копией Promt notes.',
    'import.errorTitle': 'Импорт не выполнен',
    'import.error.format': 'Неверный формат: это не резервная копия Promt notes.',
    'import.error.version': 'Версия резервной копии не поддерживается.',
    'import.error.notes': 'Слишком много заметок: лимит 5 000 записей.',
    'import.error.settings': 'В файле повреждён блок настроек.',
    'import.error.json': 'Файл повреждён: это не корректный JSON.',
    'import.error.size': 'Файл превышает допустимый размер (20 МиБ).',
    'import.error.storage': 'В хранилище недостаточно места (лимит 18 МБ).',
    'import.error.filetype': 'Выберите файл с расширением .json.',
    'import.error.generic': 'Не удалось прочитать файл резервной копии.',
    'import.settings': 'Настройки',
    'import.settingsCurrent': 'Сейчас',
    'import.settingsFile': 'В файле',
    'import.settingsMerge': 'Режим слияния: настройки из файла не применяются, остаются текущие.',
    'import.settingsReplace': 'Режим замены: после импорта будут применены настройки из файла.',
    'import.setting.viewMode': 'Вид',
    'import.setting.sortMode': 'Сортировка',
    'import.setting.locale': 'Язык',
    'import.setting.exportFormat': 'Формат экспорта',
    'import.chooseOther': 'Выбрать другой файл',
    'import.back': 'Назад',
    'import.next': 'Далее',
    'import.confirm': 'Импортировать',
    'import.replaceConfirm': 'Заменить и импортировать',
    'import.busy': 'Импортирование…',
    'import.cancel': 'Отмена',
    'toast.copied': 'Скопировано в буфер обмена',
    'toast.created': 'Карточка создана',
    'toast.saved': 'Изменения сохранены',
    'toast.close': 'Закрыть уведомление',
    'conflict.text': 'Данные изменены в другой вкладке. Сохранение остановлено, чтобы не затереть изменения.',
    'conflict.reload': 'Обновить',
    'recovered.text': 'Данные восстановлены из резервной копии.',
    'error.storage': 'Не удалось загрузить данные. Попробуйте ещё раз.',
  },
  en: {
    'panel.label': 'Promt notes',
    'header.settings': 'Promt notes settings',
    'header.new': 'New card',
    'count.one': '{n} note',
    'count.few': '{n} notes',
    'count.many': '{n} notes',
    'view.label': 'View',
    'view.cards': 'Cards',
    'view.list': 'List',
    'sort.label': 'Sort',
    'sort.created_desc': 'Newest first',
    'sort.updated_desc': 'Recently edited',
    'sort.title_asc': 'Title A–Z',
    'empty.title': 'No cards yet',
    'empty.text': 'Create your first card — keep the prompt close at hand.',
    'empty.create': 'Create a card',
    'error.title': 'Could not load cards',
    'error.text': 'The data file is damaged or unavailable. Try again or import a backup.',
    'error.retry': 'Retry',
    'error.import': 'Import a backup',
    'card.chars': '{n} chars',
    'card.copy': 'Copy to clipboard',
    'card.open': 'Open card “{title}”',
    'color.custom': 'Custom color',
    'date.today': 'today, {time}',
    'date.yesterday': 'yesterday, {time}',
    'date.daysAgo2': '{n} days ago',
    'date.daysAgo5': '{n} days ago',
    'modal.meta': '{date} · {n} characters',
    'modal.copy': 'Copy to clipboard',
    'modal.copyShort': 'Copy',
    'modal.copied': 'Copied',
    'modal.edit': 'Edit',
    'modal.export': 'Export to file',
    'modal.session': 'Start a new session with this prompt',
    'modal.sessionShort': 'New session',
    'modal.opening': 'Opening session…',
    'modal.delete': 'Delete',
    'modal.close': 'Close',
    'modal.copyError': 'Could not copy. Select the text manually.',
    'modal.sessionError': 'Could not start a session. Copy the text and paste it manually.',
    'modal.copyRetry': 'Copy',
    'delete.title': 'Delete card?',
    'delete.text': '“{title}” will be deleted permanently.',
    'delete.confirm': 'Delete permanently',
    'delete.cancel': 'Cancel',
    'delete.toast': 'Card deleted',
    'editor.create': 'New card',
    'editor.edit': 'Edit card',
    'editor.title': 'Title',
    'editor.titlePlaceholder': 'For example: Code review prompt template',
    'editor.body': 'Prompt text',
    'editor.color': 'Color',
    'editor.save': 'Save',
    'editor.saving': 'Saving…',
    'editor.cancel': 'Cancel',
    'editor.disk': 'Only on the DSH disk',
    'editor.errTitle': 'Enter a title',
    'editor.errTitleLong': 'The title must be 120 characters or fewer',
    'editor.errBody': 'Enter the prompt text',
    'editor.errBodyLong': 'The text must be 100,000 characters or fewer',
    'editor.storage': 'Storage is full (18 MB limit). Delete old cards or export a backup.',
    'editor.saveError': 'Could not save. Check the free space on the disk.',
    'editor.retry': 'Retry',
    'dirty.title': 'Unsaved changes',
    'dirty.continue': 'Keep editing',
    'dirty.close': 'Close without saving',
    'export.title': 'Export card',
    'export.md': 'Markdown (.md)',
    'export.mdHint': 'Title as H1, text as is',
    'export.txt': 'Text (.txt)',
    'export.txtHint': 'Plain text, no markup',
    'export.filename': 'File name',
    'export.download': 'Download',
    'export.hint': 'The file will be saved to the browser downloads folder.',
    'export.toast': 'File saved: {name}',
    'export.cancel': 'Cancel',
    'quick.title': 'Settings',
    'quick.view': 'View',
    'quick.sort': 'Sort',
    'quick.locale': 'Language',
    'quick.exportFormat': 'Default export format',
    'quick.done': 'Done',
    'locale.auto': 'Auto',
    'locale.ru': 'Русский',
    'locale.en': 'English',
    'settings.data': 'Data',
    'settings.dataText': 'All cards and settings live in a single JSON file.',
    'settings.meta': '{n} cards · {size}',
    'settings.exportAll': 'Export all data',
    'settings.import': 'Import data',
    'settings.footnote': 'Stored on the DSH disk only. The plugin never sends data over the network.',
    'settings.about': 'About',
    'settings.version': 'Version 1.0.2',
    'settings.desc': 'A local prompt notebook for DeepSeek Harness.',
    'settings.storageLine': 'Stored on the DSH disk only',
    'settings.copyright': '© R4Y DevTeam 2026',
    'settings.backupToast': 'Backup saved: {name}',
    'import.title': 'Import data',
    'import.drop': 'Drop the .json file here',
    'import.or': 'or choose it on your computer',
    'import.hint': 'Promt notes backup, up to 20 MiB',
    'import.merge': 'Import and keep current data',
    'import.mergeHint': 'Adds new cards and updates matches. Existing cards stay.',
    'import.replace': 'Replace all data',
    'import.replaceHint': 'Removes current cards and replaces them with the file contents.',
    'import.file': 'File: {name} · {size}',
    'import.total': 'Total in the file: {n} records',
    'import.added': 'Added',
    'import.updated': 'Updated',
    'import.skipped': 'Skipped',
    'import.conflicts': 'Conflicts',
    'import.invalid': 'Invalid',
    'import.matched': 'Matched: {n} — {updated} updated, {skipped} skipped, {conflicts} conflicts',
    'import.conflictNote': 'Conflicts: {n} — the title matched several cards: nothing was changed or created.',
    'import.invalidNote': 'Invalid: {n} — these records were skipped.',
    'import.mergeInfo': 'Current {n} cards will stay. Identical cards are skipped.',
    'import.replaceWarn': 'All current cards ({n}) will be deleted permanently.',
    'import.understand': 'I understand that current data will be deleted',
    'import.toast': 'Imported: {added} added, {updated} updated, {skipped} skipped, {conflicts} conflicts, {invalid} invalid',
    'import.error': 'The file is damaged or is not a Promt notes backup.',
    'import.errorTitle': 'Import failed',
    'import.error.format': 'Wrong format: this is not a Promt notes backup.',
    'import.error.version': 'This backup version is not supported.',
    'import.error.notes': 'Too many notes: the limit is 5,000 records.',
    'import.error.settings': 'The settings block in the file is damaged.',
    'import.error.json': 'The file is damaged: it is not valid JSON.',
    'import.error.size': 'The file is too large (20 MiB limit).',
    'import.error.storage': 'Not enough storage space (18 MB limit).',
    'import.error.filetype': 'Choose a file with the .json extension.',
    'import.error.generic': 'Could not read the backup file.',
    'import.settings': 'Settings',
    'import.settingsCurrent': 'Current',
    'import.settingsFile': 'In file',
    'import.settingsMerge': 'Merge mode: file settings are not applied; current settings stay.',
    'import.settingsReplace': 'Replace mode: file settings will be applied after import.',
    'import.setting.viewMode': 'View',
    'import.setting.sortMode': 'Sort',
    'import.setting.locale': 'Language',
    'import.setting.exportFormat': 'Export format',
    'import.chooseOther': 'Choose another file',
    'import.back': 'Back',
    'import.next': 'Next',
    'import.confirm': 'Import',
    'import.replaceConfirm': 'Replace and import',
    'import.busy': 'Importing…',
    'import.cancel': 'Cancel',
    'toast.copied': 'Copied to clipboard',
    'toast.created': 'Card created',
    'toast.saved': 'Changes saved',
    'toast.close': 'Dismiss notification',
    'conflict.text': 'Data changed in another tab. Saving stopped to avoid overwriting it.',
    'conflict.reload': 'Reload',
    'recovered.text': 'Data was restored from a backup.',
    'error.storage': 'Could not load data. Try again.',
  },
};

var i18n = (function () {
  var lang = 'ru';
  var uiOverride = null;
  var listeners = new Set();

  function setLang(next) {
    var value = next === 'ru' || next === 'en' ? next : 'ru';
    if (value === lang) return;
    lang = value;
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch (error) {
        /* ignore listener errors */
      }
    });
  }

  function t(key, params, localeSetting) {
    var active = localeSetting === 'ru' || localeSetting === 'en' ? localeSetting : lang;
    var dict = MESSAGES[active] || MESSAGES.ru;
    var text = dict[key] != null ? dict[key] : MESSAGES.ru[key] != null ? MESSAGES.ru[key] : key;
    if (!params) return text;
    return String(text).replace(/\{(\w+)\}/g, function (match, name) {
      return params[name] != null ? String(params[name]) : match;
    });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () {
      listeners.delete(fn);
    };
  }

  function setUiOverride(setting) {
    uiOverride = setting === 'ru' || setting === 'en' ? setting : null;
  }

  return {
    setLang: setLang,
    setUiOverride: setUiOverride,
    t: t,
    subscribe: subscribe,
    lang: function () {
      return uiOverride || lang;
    },
  };
})();

function registerLocale(ctx) {
  try {
    ctx.locale.register(NS, { ru: MESSAGES.ru, en: MESSAGES.en });
  } catch (error) {
    try {
      ctx.locale.register(NS, 'ru', MESSAGES.ru);
      ctx.locale.register(NS, 'en', MESSAGES.en);
    } catch (second) {
      /* dictionaries are already registered on re-apply */
    }
  }
}

function detectLocale(ctx) {
  try {
    var snapshot = ctx.locale.getSnapshot && ctx.locale.getSnapshot();
    var active = snapshot && snapshot.active;
    if (active === 'ru' || active === 'en') return active;
  } catch (error) {
    /* fall through */
  }
  return 'ru';
}

function attachLocale(ctx) {
  i18n.setLang(detectLocale(ctx));
  ctx.effect(function () {
    var unsubscribe = null;
    try {
      if (ctx.locale.subscribe) {
        unsubscribe = ctx.locale.subscribe(function () {
          i18n.setLang(detectLocale(ctx));
        });
      }
    } catch (error) {
      /* locale subscription is best effort */
    }
    return function () {
      if (unsubscribe) {
        try {
          unsubscribe();
        } catch (error) {
          /* ignore */
        }
      }
    };
  }, 'promt-notes: locale sync');
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function byteLength(value) {
  try {
    return new TextEncoder().encode(value).length;
  } catch (error) {
    return String(value).length * 2;
  }
}

function formatNumber(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
}

function formatBytes(bytes, lang) {
  var isEn = lang === 'en';
  var units = isEn ? ['B', 'KB', 'MB'] : ['Б', 'КБ', 'МБ'];
  function withUnit(value, unit) {
    return (isEn ? String(value) : String(value).replace('.', ',')) + ' ' + unit;
  }
  if (!bytes || bytes < 0) return withUnit(0, units[0]);
  if (bytes < 1024) return withUnit(bytes, units[0]);
  if (bytes < 1024 * 1024) return withUnit((bytes / 1024).toFixed(1), units[1]);
  return withUnit((bytes / (1024 * 1024)).toFixed(1), units[2]);
}

function pad2(value) {
  return value < 10 ? '0' + value : String(value);
}

function uuid() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch (error) {
    /* fall through */
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (ch) {
    var rnd = (Math.random() * 16) | 0;
    var value = ch === 'x' ? rnd : (rnd & 0x3) | 0x8;
    return value.toString(16);
  });
}

function normalizeTitle(value) {
  return String(value == null ? '' : value)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeBody(value) {
  return String(value == null ? '' : value)
    .replace(/\r\n?/g, '\n')
    .trim();
}

var PREVIEW_CHARS = 180;

function previewBody(body) {
  return typeof body === 'string' ? body.slice(0, PREVIEW_CHARS) : '';
}

function titleKey(title) {
  return String(title || '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeColor(value) {
  if (typeof value === 'string' && COLOR_RE.test(value.toUpperCase())) return value.toUpperCase();
  return null;
}

function validIso(value) {
  if (typeof value !== 'string' || !value) return null;
  var date = new Date(value);
  if (!isFinite(date.getTime())) return null;
  return date.toISOString();
}

function colorInfo(hex) {
  var found = null;
  for (var index = 0; index < PALETTE.length; index += 1) {
    if (PALETTE[index].hex === hex) {
      found = PALETTE[index];
      break;
    }
  }
  return found;
}

function colorName(hex, t) {
  var info = colorInfo(hex);
  return info ? info[i18n.lang() === 'en' ? 'en' : 'ru'] : t('color.custom');
}

function hexToRgb(hex) {
  var value = String(hex || '').replace('#', '');
  if (value.length !== 6) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function channel(value) {
  var normalized = value / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function luminance(hexOrRgb) {
  var rgb = typeof hexOrRgb === 'string' ? hexToRgb(hexOrRgb) : hexOrRgb;
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

function contrast(a, b) {
  var l1 = luminance(a);
  var l2 = luminance(b);
  var light = Math.max(l1, l2);
  var dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

function readableInk(hex) {
  var dark = '#000000';
  var light = '#FFFFFF';
  return contrast(hex, light) > contrast(hex, dark) ? light : dark;
}

function formatDate(iso, lang, t) {
  var date = new Date(iso);
  if (!isFinite(date.getTime())) return '';
  var now = new Date();
  var start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  var diff = Math.round((start.getTime() - day.getTime()) / 86400000);
  var time = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  if (diff === 0) return t('date.today', { time: time });
  if (diff === 1) return t('date.yesterday', { time: time });
  if (diff > 1 && diff < 7) {
    var count = String(diff);
    var useFew = lang === 'ru' && diff >= 2 && diff <= 4;
    return t(useFew ? 'date.daysAgo2' : 'date.daysAgo5', { n: count });
  }
  var dayNumber = date.getDate();
  if (lang === 'en') {
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months[date.getMonth()] + ' ' + dayNumber + (date.getFullYear() !== now.getFullYear() ? ', ' + date.getFullYear() : '');
  }
  var ru = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return dayNumber + ' ' + ru[date.getMonth()] + (date.getFullYear() !== now.getFullYear() ? ' ' + date.getFullYear() : '');
}

function formatDateLong(iso, lang) {
  var date = new Date(iso);
  if (!isFinite(date.getTime())) return '';
  try {
    return date.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (error) {
    return date.toISOString();
  }
}

function dateStamp(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

function exportFileName(title, date, format) {
  var slug = String(title || '')
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, '-')
    .replace(/\s+/g, '_')
    .slice(0, 80);
  if (!slug) slug = 'promt';
  return slug + '_' + dateStamp(date) + '.' + (format === 'txt' ? 'txt' : 'md');
}

function backupFileName(date) {
  return (
    'promt-notes-backup_' +
    dateStamp(date) +
    '_' +
    pad2(date.getHours()) +
    '-' +
    pad2(date.getMinutes()) +
    '.json'
  );
}

function markdownFor(note) {
  return '# ' + note.title + '\n\n' + note.body + '\n';
}

function textFor(note) {
  return note.title + '\n\n' + note.body + '\n';
}

function downloadFile(fileName, content, mime) {
  var blob = new Blob([content], { type: mime + ';charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(function () {
    try {
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      /* ignore */
    }
  }, 3000);
}

function copyText(text) {
  return new Promise(function (resolve) {
    function fallback() {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () {
              resolve(true);
            },
            function () {
              resolve(legacyCopy(text));
            },
          );
          return;
        }
      } catch (error) {
        /* fall through */
      }
      resolve(legacyCopy(text));
    }

    function legacyCopy(value) {
      try {
        var area = document.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', 'readonly');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        var ok = false;
        try {
          ok = document.execCommand('copy');
        } catch (error) {
          ok = false;
        }
        area.remove();
        return ok;
      } catch (error) {
        return false;
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          resolve(true);
        },
        fallback,
      );
    } else {
      fallback();
    }
  });
}

function isBackupLike(raw) {
  return isObject(raw) && raw.format === 'promt-notes-backup';
}

function sanitizeBackupNote(raw) {
  if (!isObject(raw)) return null;
  var title = normalizeTitle(raw.title);
  if (!title || title.length > LIMITS.title) return null;
  var body = normalizeBody(raw.body);
  if (!body || body.length > LIMITS.body) return null;
  var color;
  if (raw.color === undefined || raw.color === null || raw.color === '') {
    color = DEFAULT_COLOR;
  } else if (typeof raw.color === 'string' && COLOR_RE.test(raw.color.trim().toUpperCase())) {
    color = raw.color.trim().toUpperCase();
  } else {
    return null;
  }
  var createdAt = validIso(raw.createdAt) || new Date().toISOString();
  var updatedAt = validIso(raw.updatedAt) || new Date().toISOString();
  var id = typeof raw.id === 'string' && UUID_RE.test(raw.id) ? raw.id.toLowerCase() : uuid();
  return { id: id, title: title, body: body, color: color, createdAt: createdAt, updatedAt: updatedAt };
}

function validateBackupFile(raw) {
  var reasons = [];
  if (!isObject(raw)) return ['format'];
  if (raw.format !== 'promt-notes-backup') reasons.push('format');
  if (raw.version !== 1) reasons.push('version');
  if (!Array.isArray(raw.notes) || raw.notes.length > LIMITS.notes) reasons.push('notes');
  if (!isObject(raw.settings)) reasons.push('settings');
  return reasons.length ? reasons : null;
}

function importFailureCodes(error) {
  var code = error && error.code ? error.code : 'storage_error';
  var data = error && error.data && typeof error.data === 'object' ? error.data : {};
  if (code === 'unsupported_format') return ['format'];
  if (code === 'unsupported_version') return ['version'];
  if (code === 'invalid_json') return ['json'];
  if (code === 'payload_too_large') return ['size'];
  if (code === 'storage_limit') {
    if (data.reason === 'notes') return ['notes'];
    if (data.reason === 'backup') return ['size'];
    return ['storage'];
  }
  if (code === 'invalid_payload') {
    if (data.reason === 'backup') return ['size'];
    return ['format'];
  }
  return ['generic'];
}

function settingsDiffRows(current, file, t) {
  var before = normalizeSettings(current);
  var after = normalizeSettings(file);
  return [
    {
      key: 'viewMode',
      label: t('import.setting.viewMode'),
      before: t('view.' + before.viewMode),
      after: t('view.' + after.viewMode),
      changed: before.viewMode !== after.viewMode,
    },
    {
      key: 'sortMode',
      label: t('import.setting.sortMode'),
      before: t('sort.' + before.sortMode),
      after: t('sort.' + after.sortMode),
      changed: before.sortMode !== after.sortMode,
    },
    {
      key: 'locale',
      label: t('import.setting.locale'),
      before: t('locale.' + before.locale),
      after: t('locale.' + after.locale),
      changed: before.locale !== after.locale,
    },
    {
      key: 'exportFormat',
      label: t('import.setting.exportFormat'),
      before: before.exportFormat === 'txt' ? 'TXT' : 'Markdown',
      after: after.exportFormat === 'txt' ? 'TXT' : 'Markdown',
      changed: before.exportFormat !== after.exportFormat,
    },
  ];
}

function identity(a, b) {
  return a.title === b.title && a.body === b.body && a.color === b.color;
}

function addKeyIndex(index, note) {
  var key = titleKey(note.title);
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(note);
}

function removeKeyIndex(index, note) {
  var key = titleKey(note.title);
  var bucket = index.get(key);
  if (!bucket) return;
  bucket.delete(note);
  if (!bucket.size) index.delete(key);
}

function previewImport(currentNotes, currentSettings, backup, mode) {
  var summary = { added: 0, updated: 0, skipped: 0, conflicts: 0, invalid: 0 };
  var previous = currentNotes.map(function (note) {
    return Object.assign({}, note);
  });
  var previousById = new Map();
  previous.forEach(function (note) {
    previousById.set(note.id, note);
  });

  var seenIds = new Set();
  var seenKeys = new Map();
  var valid = [];
  (backup.notes || []).forEach(function (raw) {
    var note = sanitizeBackupNote(raw);
    if (!note) {
      summary.invalid += 1;
      return;
    }
    if (seenIds.has(note.id)) {
      summary.invalid += 1;
      return;
    }
    var key = titleKey(note.title);
    var first = seenKeys.get(key);
    if (first) {
      seenIds.add(note.id);
      if (identity(first, note)) summary.skipped += 1;
      else summary.conflicts += 1;
      return;
    }
    seenIds.add(note.id);
    seenKeys.set(key, note);
    valid.push(note);
  });

  if (mode === 'replace') {
    var replaced = valid.map(function (note) {
      return Object.assign({}, note);
    });
    valid.forEach(function (record) {
      var existing = previousById.get(record.id);
      if (!existing) summary.added += 1;
      else if (identity(existing, record)) summary.skipped += 1;
      else summary.updated += 1;
    });
    return {
      summary: summary,
      notes: replaced,
      settings: normalizeSettings(backup.settings),
      total: (backup.notes || []).length,
      matched: summary.updated + summary.skipped,
    };
  }

  var notes = previous.map(function (note) {
    return Object.assign({}, note);
  });
  var byId = new Map();
  var byKey = new Map();
  notes.forEach(function (note) {
    byId.set(note.id, note);
    addKeyIndex(byKey, note);
  });
  var used = new Set();

  valid.forEach(function (record) {
    var target = byId.get(record.id) || null;
    if (!target) {
      var candidates = byKey.get(titleKey(record.title));
      if (candidates && candidates.size === 1) {
        target = candidates.values().next().value;
      } else if (candidates && candidates.size > 1) {
        var exact = null;
        candidates.forEach(function (candidate) {
          if (candidate.title === record.title && candidate.body === record.body) exact = candidate;
        });
        if (exact) {
          if (used.has(exact.id)) summary.invalid += 1;
          else {
            used.add(exact.id);
            summary.skipped += 1;
          }
        } else {
          summary.conflicts += 1;
        }
        return;
      }
    }

    if (target) {
      if (used.has(target.id)) {
        summary.invalid += 1;
        return;
      }
      used.add(target.id);
      if (identity(target, record)) {
        summary.skipped += 1;
        return;
      }
      removeKeyIndex(byKey, target);
      target.title = record.title;
      target.body = record.body;
      target.color = record.color;
      target.updatedAt = record.updatedAt;
      addKeyIndex(byKey, target);
      summary.updated += 1;
      return;
    }

    var id = record.id;
    if (byId.has(id) || used.has(id)) id = uuid();
    var added = Object.assign({}, record, { id: id });
    notes.push(added);
    byId.set(id, added);
    addKeyIndex(byKey, added);
    summary.added += 1;
  });

  return {
    summary: summary,
    notes: notes,
    settings: normalizeSettings(currentSettings),
    total: (backup.notes || []).length,
    matched: summary.updated + summary.skipped + summary.conflicts,
  };
}

function normalizeSettings(value) {
  var input = isObject(value) ? value : {};
  return {
    viewMode: input.viewMode === 'list' ? 'list' : 'cards',
    sortMode:
      input.sortMode === 'updated_desc' || input.sortMode === 'title_asc'
        ? input.sortMode
        : 'created_desc',
    locale: input.locale === 'ru' || input.locale === 'en' ? input.locale : 'auto',
    exportFormat: input.exportFormat === 'txt' ? 'txt' : 'md',
  };
}

function sortNotes(notes, mode, lang) {
  var copy = notes.slice();
  copy.sort(function (a, b) {
    if (mode === 'title_asc') {
      return a.title.localeCompare(b.title, lang === 'en' ? 'en' : 'ru', { sensitivity: 'base' });
    }
    if (mode === 'updated_desc') return String(b.updatedAt).localeCompare(String(a.updatedAt));
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
  return copy;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

function ApiError(code, status, data) {
  this.name = 'ApiError';
  this.code = code || 'storage_error';
  this.status = status || 0;
  this.data = data || null;
  this.message = this.code;
}
ApiError.prototype = Object.create(Error.prototype);

function apiRequest(path, options) {
  return fetch(path, options).then(
    function (response) {
      return response
        .json()
        .catch(function () {
          return null;
        })
        .then(function (data) {
          if (!response.ok) {
            throw new ApiError(data && data.code ? data.code : 'storage_error', response.status, data);
          }
          return data;
        });
    },
    function () {
      throw new ApiError('network_error', 0);
    },
  );
}

function apiGetState() {
  return apiRequest(API_STATE, { method: 'GET', credentials: 'same-origin', cache: 'no-store' });
}

function apiSaveState(payload) {
  return apiRequest(API_SAVE, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': TYPE_JSON, 'x-promt-notes': '1' },
    body: JSON.stringify(payload),
  });
}

function apiImportState(payload) {
  return apiRequest(API_IMPORT, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': TYPE_JSON, 'x-promt-notes': '1' },
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

function createStore(getWorkspace) {
  var snapshot = {
    status: 'loading',
    error: null,
    revision: 0,
    updatedAt: null,
    settings: normalizeSettings(null),
    notes: [],
    recovered: false,
    saving: 'idle',
    saveError: null,
    conflict: null,
  };
  var listeners = new Set();
  var timer = null;
  var inflight = null;
  var pending = false;
  var changeSeq = 0;
  var savedSeq = 0;
  var disposed = false;

  function getSnapshot() {
    return snapshot;
  }

  function emit() {
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch (error) {
        /* a broken subscriber must not break the store */
      }
    });
  }

  function set(patch) {
    snapshot = Object.assign({}, snapshot, patch);
    emit();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () {
      listeners.delete(fn);
    };
  }

  function applyRemoteState(data) {
    set({
      status: 'ready',
      error: null,
      revision: Number(data.revision) || 0,
      updatedAt: data.updatedAt || null,
      settings: normalizeSettings(data.settings),
      notes: (data.notes || []).map(function (note) {
        return Object.assign({}, note, {
          title: normalizeTitle(note.title),
          body: normalizeBody(note.body),
          color: normalizeColor(note.color) || DEFAULT_COLOR,
        });
      }),
      recovered: !!data.recovered,
      saving: 'idle',
      saveError: null,
      conflict: null,
    });
    changeSeq = 0;
    savedSeq = 0;
  }

  function load() {
    if (disposed) return Promise.resolve(false);
    set({ status: snapshot.status === 'ready' ? 'ready' : 'loading', error: null });
    return apiGetState().then(
      function (data) {
        if (!data || data.ok !== true) throw new ApiError('storage_error', 200);
        applyRemoteState(data);
        return true;
      },
      function (error) {
        set({ status: 'error', error: error && error.code ? error.code : 'storage_error' });
        return false;
      },
    );
  }

  function saveNow() {
    if (disposed) return Promise.resolve(false);
    if (inflight) {
      pending = true;
      return inflight;
    }
    var base = snapshot.revision;
    var notes = snapshot.notes.map(function (note) {
      return Object.assign({}, note);
    });
    var settings = normalizeSettings(snapshot.settings);
    var seq = changeSeq;
    set({ saving: 'saving', saveError: null });
    inflight = apiSaveState({ baseRevision: base, settings: settings, notes: notes })
      .then(
        function (result) {
          set({
            revision: Number(result.revision) || base + 1,
            updatedAt: result.updatedAt || new Date().toISOString(),
            saving: 'idle',
            saveError: null,
            conflict: null,
          });
          savedSeq = seq;
          if (changeSeq !== seq) scheduleSave();
          return true;
        },
        function (error) {
          var code = error && error.code ? error.code : 'storage_error';
          if (code === 'revision_conflict') {
            set({
              saving: 'idle',
              saveError: 'conflict',
              conflict: {
                revision: error.data && error.data.revision != null ? error.data.revision : null,
                updatedAt: error.data && error.data.updatedAt ? error.data.updatedAt : null,
              },
            });
          } else if (code === 'storage_limit') {
            set({ saving: 'idle', saveError: 'storage_limit' });
          } else {
            set({ saving: 'idle', saveError: 'save_error' });
          }
          return false;
        },
      )
      .then(function (ok) {
        inflight = null;
        if (pending) {
          pending = false;
          scheduleSave();
        }
        return ok;
      });
    return inflight;
  }

  function scheduleSave() {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      saveNow();
    }, 350);
  }

  function touch() {
    changeSeq += 1;
    scheduleSave();
  }

  function flushKeepalive() {
    if (disposed) return false;
    if (changeSeq === 0) return false;
    if (changeSeq === savedSeq && !timer && !inflight) return false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    var payload = {
      baseRevision: snapshot.revision,
      settings: normalizeSettings(snapshot.settings),
      notes: snapshot.notes.map(function (note) {
        return Object.assign({}, note);
      }),
    };
    var body = JSON.stringify(payload);
    try {
      fetch(API_SAVE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': TYPE_JSON, 'x-promt-notes': '1' },
        body: body,
        keepalive: true,
      }).catch(function () {
        /* the page is going away; nothing else to do */
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    var attempts = 0;
    return (async function () {
      while (attempts < 6) {
        if (inflight) {
          await inflight;
          continue;
        }
        if (changeSeq === savedSeq) break;
        var ok = await saveNow();
        if (!ok) return false;
        attempts += 1;
      }
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (changeSeq !== savedSeq) {
        var finalOk = await saveNow();
        if (!finalOk) return false;
      }
      return changeSeq === savedSeq && !snapshot.saveError;
    })();
  }

  function createNote(input) {
    var now = new Date().toISOString();
    var note = {
      id: uuid(),
      title: normalizeTitle(input.title),
      body: normalizeBody(input.body),
      color: normalizeColor(input.color) || randomColor(snapshot.notes),
      createdAt: now,
      updatedAt: now,
    };
    set({ notes: [note].concat(snapshot.notes) });
    touch();
    return note;
  }

  function updateNote(id, patch) {
    var now = new Date().toISOString();
    var updated = null;
    var notes = snapshot.notes.map(function (note) {
      if (note.id !== id) return note;
      updated = Object.assign({}, note, {
        title: normalizeTitle(patch.title),
        body: normalizeBody(patch.body),
        color: normalizeColor(patch.color) || note.color,
        updatedAt: now,
      });
      return updated;
    });
    set({ notes: notes });
    touch();
    return updated;
  }

  function deleteNote(id) {
    set({
      notes: snapshot.notes.filter(function (note) {
        return note.id !== id;
      }),
    });
    touch();
  }

  function updateSettings(patch) {
    set({ settings: normalizeSettings(Object.assign({}, snapshot.settings, patch)) });
    touch();
  }

  function getNote(id) {
    var found = null;
    snapshot.notes.forEach(function (note) {
      if (note.id === id) found = note;
    });
    return found;
  }

  function randomColor(notes) {
    var last = null;
    notes.forEach(function (note) {
      if (!last || String(note.createdAt) > String(last.createdAt)) last = note;
    });
    var pool = PALETTE.filter(function (entry) {
      return !last || entry.hex !== last.color;
    });
    if (!pool.length) pool = PALETTE;
    return pool[Math.floor(Math.random() * pool.length)].hex;
  }

  function exportBackup() {
    return {
      format: 'promt-notes-backup',
      version: 1,
      revision: snapshot.revision,
      updatedAt: snapshot.updatedAt || new Date().toISOString(),
      exportedAt: new Date().toISOString(),
      copyright: '© R4Y DevTeam 2026',
      settings: normalizeSettings(snapshot.settings),
      notes: snapshot.notes
        .slice()
        .sort(function (a, b) {
          return String(b.createdAt).localeCompare(String(a.createdAt));
        })
        .map(function (note) {
          return Object.assign({}, note);
        }),
    };
  }

  function importData(mode, backup) {
    return apiImportState({ mode: mode, backup: backup }).then(function (result) {
      return load().then(function (ok) {
        if (!ok) throw new ApiError('storage_error', 0);
        return result;
      });
    });
  }

  function getWorkspaceSafe() {
    try {
      return typeof getWorkspace === 'function' ? getWorkspace() : undefined;
    } catch (error) {
      return undefined;
    }
  }

  function dispose() {
    disposed = true;
    if (timer) clearTimeout(timer);
    timer = null;
    listeners.clear();
  }

  return {
    limits: LIMITS,
    getSnapshot: getSnapshot,
    subscribe: subscribe,
    load: load,
    saveNow: saveNow,
    flush: flush,
    flushKeepalive: flushKeepalive,
    createNote: createNote,
    updateNote: updateNote,
    deleteNote: deleteNote,
    updateSettings: updateSettings,
    getNote: getNote,
    randomColor: randomColor,
    exportBackup: exportBackup,
    importData: importData,
    getWorkspace: getWorkspaceSafe,
    dispose: dispose,
  };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

function useStore(store) {
  var state = useState(store.getSnapshot());
  var snapshot = state[0];
  var setSnapshot = state[1];
  useEffect(function () {
    return store.subscribe(function () {
      setSnapshot(store.getSnapshot());
    });
  }, [store]);
  return snapshot;
}

function useT(localeSetting) {
  i18n.setUiOverride(localeSetting);
  var force = useState(0)[1];
  useEffect(function () {
    return i18n.subscribe(function () {
      force(function (value) {
        return value + 1;
      });
    });
  }, []);
  return useCallback(
    function (key, params) {
      return i18n.t(key, params, localeSetting);
    },
    [localeSetting],
  );
}

var dialogStack = [];

function useDialog(onClose, active) {
  var ref = useRef(null);
  var closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(
    function () {
      if (active === false) return undefined;
      var token = {};
      dialogStack.push(token);
      var previous = document.activeElement;
      var previousOverflow = document.body.style.overflow;
      if (dialogStack.length === 1) document.body.style.overflow = 'hidden';

      function onKeyDown(event) {
        if (dialogStack[dialogStack.length - 1] !== token) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeRef.current();
          return;
        }
        if (event.key !== 'Tab') return;
        var root = ref.current;
        if (!root) return;
        var nodes = root.querySelectorAll(
          'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        );
        var focusable = Array.prototype.filter.call(nodes, function (node) {
          return node.offsetParent !== null || node === document.activeElement;
        });
        if (!focusable.length) {
          event.preventDefault();
          return;
        }
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }

      document.addEventListener('keydown', onKeyDown, true);
      var timer = window.setTimeout(function () {
        var root = ref.current;
        if (!root) return;
        var target = root.querySelector('[data-autofocus]') || root.querySelector('input:not([type="hidden"]),textarea,button');
        if (target && target.focus) target.focus();
      }, 0);

      return function () {
        window.clearTimeout(timer);
        document.removeEventListener('keydown', onKeyDown, true);
        dialogStack = dialogStack.filter(function (item) {
          return item !== token;
        });
        if (!dialogStack.length) {
          document.body.style.overflow = previousOverflow;
          if (previous && previous.focus) {
            try {
              previous.focus();
            } catch (error) {
              /* ignore */
            }
          }
        }
      };
    },
    [active],
  );

  return ref;
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

function icon(name, size, className) {
  var paths = ICON_PATHS[name] || [];
  return h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size || 16,
      height: size || 16,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
      className: className || undefined,
    },
    paths.map(function (path, index) {
      return h('path', { key: index, d: path });
    }),
  );
}

var ICON_PATHS = {
  plus: ['M12 5v14', 'M5 12h14'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  copy: ['M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2Z', 'M5 15V5a2 2 0 0 1 2-2h10'],
  check: ['M4 12l5 5L20 6'],
  edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
  download: ['M12 3v12', 'M7 11l5 5 5-5', 'M4 21h16'],
  session: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z', 'M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7Z'],
  trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
  lock: ['M5 11h14v9H5z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  upload: ['M12 17V5', 'M7 9l5-5 5 5', 'M4 21h16'],
  warning: ['M12 3l9 17H3Z', 'M12 9v5', 'M12 17h.01'],
  retry: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5'],
  grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  list: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  chevron: ['M6 9l6 6 6-6'],
  notebook: ['M5 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5z', 'M5 3v18', 'M9 8h5', 'M9 12h5', 'M9 16h3'],
  gear: [
    'M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7Z',
    'M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z',
  ],
};

function PanelIcon(props) {
  return icon('notebook', props && props.size ? props.size : 18, 'pn-panel-icon');
}

// ---------------------------------------------------------------------------
// Shared UI pieces
// ---------------------------------------------------------------------------

function Btn(props) {
  var className = 'pn-btn' + (props.variant ? ' pn-btn-' + props.variant : '') + (props.className ? ' ' + props.className : '');
  return h(
    'button',
    {
      type: props.type || 'button',
      className: className,
      onClick: props.onClick,
      disabled: props.disabled,
      title: props.title,
      'aria-label': props.ariaLabel,
      autoFocus: props.autoFocus,
      form: props.form,
    },
    props.children,
  );
}

function IconButton(props) {
  return h(
    'button',
    {
      type: 'button',
      className: 'pn-icon-btn' + (props.className ? ' ' + props.className : ''),
      onClick: props.onClick,
      title: props.title,
      'aria-label': props.title,
      disabled: props.disabled,
    },
    props.children,
  );
}

var ToastContext = React.createContext(function () {});

function ToastProvider(props) {
  var state = useState([]);
  var items = state[0];
  var setItems = state[1];
  var idRef = useRef(0);

  var remove = useCallback(function (id) {
    setItems(function (list) {
      return list.filter(function (item) {
        return item.id !== id;
      });
    });
  }, []);

  var notify = useCallback(function (text, kind, action) {
    idRef.current += 1;
    var item = { id: idRef.current, text: text, kind: kind || 'info', action: action || null };
    setItems(function (list) {
      return list.concat(item).slice(-4);
    });
  }, []);

  useEffect(function () {
    globalToast = notify;
    return function () {
      if (globalToast === notify) globalToast = null;
    };
  }, [notify]);

  return h(ToastContext.Provider, { value: notify }, props.children, h(ToastHost, { items: items, remove: remove }));
}

function ToastHost(props) {
  return ReactDOM.createPortal(
    h(
      'div',
      { className: 'pn-toasts', 'aria-live': 'polite' },
      props.items.map(function (item) {
        return h(Toast, { key: item.id, item: item, remove: props.remove });
      }),
    ),
    document.body,
  );
}

function Toast(props) {
  var item = props.item;
  var remove = props.remove;
  var state = useState(false);
  var paused = state[0];
  var setPaused = state[1];

  useEffect(
    function () {
      if (paused) return undefined;
      var timeout = window.setTimeout(function () {
        remove(item.id);
      }, item.kind === 'error' ? 6000 : 4000);
      return function () {
        window.clearTimeout(timeout);
      };
    },
    [paused, item.id, item.kind, remove],
  );

  return h(
    'div',
    {
      className: 'pn-toast pn-toast-' + item.kind,
      role: item.kind === 'error' ? 'alert' : 'status',
      onMouseEnter: function () {
        setPaused(true);
      },
      onMouseLeave: function () {
        setPaused(false);
      },
    },
    h('span', { className: 'pn-toast-text' }, item.text),
    item.action
      ? h(
          'button',
          {
            type: 'button',
            className: 'pn-toast-action',
            onClick: function () {
              remove(item.id);
              item.action.onClick();
            },
          },
          item.action.label,
        )
      : null,
    h(
      'button',
      {
        type: 'button',
        className: 'pn-toast-close',
        'aria-label': i18n.t('toast.close', null, 'auto'),
        onClick: function () {
          remove(item.id);
        },
      },
      icon('close', 14),
    ),
  );
}

function Modal(props) {
  var ref = useDialog(props.onClose, true);
  return ReactDOM.createPortal(
    h(
      'div',
      {
        className: 'pn-overlay',
        onMouseDown: function (event) {
          if (event.target === event.currentTarget) props.onClose();
        },
      },
      h(
        'div',
        {
          className: 'pn-modal ' + (props.className || ''),
          role: props.role || 'dialog',
          'aria-modal': 'true',
          'aria-label': props.title,
          ref: ref,
        },
        props.children,
      ),
    ),
    document.body,
  );
}

function ConfirmDialog(props) {
  return h(
    Modal,
    { title: props.title, role: 'alertdialog', className: 'pn-confirm', onClose: props.onCancel },
    h('div', { className: 'pn-confirm-body' }, h('h3', null, props.title), h('p', null, props.text)),
    h(
      'div',
      { className: 'pn-modal-foot pn-confirm-foot' },
      h(Btn, { onClick: props.onCancel, 'data-autofocus': true, autoFocus: true }, props.cancelLabel),
      h(Btn, { variant: 'danger', onClick: props.onConfirm }, props.confirmLabel),
    ),
  );
}

// ---------------------------------------------------------------------------
// Notes page
// ---------------------------------------------------------------------------

function NotesPage(props) {
  var store = props.store;
  var snapshot = useStore(store);
  var t = useT(snapshot.settings.locale);
  var state = useState(null);
  var editing = state[0];
  var setEditing = state[1];
  var quickState = useState(false);
  var quickOpen = quickState[0];
  var setQuickOpen = quickState[1];
  var importState = useState(false);
  var importOpen = importState[0];
  var setImportOpen = importState[1];
  var viewState = useState(null);
  var openId = viewState[0];
  var setOpenId = viewState[1];

  var notes = sortNotes(snapshot.notes, snapshot.settings.sortMode, i18n.lang());
  var openNote = null;
  notes.forEach(function (note) {
    if (note.id === openId) openNote = note;
  });

  function flushSoon() {
    try {
      var pending = store.flush();
      if (pending && typeof pending.catch === 'function') pending.catch(function () {});
    } catch (error) {
      /* flush is best effort */
    }
  }

  function createCard() {
    setEditing({ mode: 'create', color: store.randomColor(snapshot.notes) });
  }

  function saveCard(payload) {
    if (editing && editing.mode === 'edit') {
      store.updateNote(editing.note.id, payload);
    } else {
      store.createNote(payload);
    }
  }

  return h(
    'div',
    { className: 'pn-root' },
    h(
      'div',
      { className: 'pn-container' },
      h(
        'header',
        { className: 'pn-header' },
        h(
          'div',
          { className: 'pn-heading' },
          h('h1', { className: 'pn-title' }, t('panel.label')),
          h('span', { className: 'pn-count' }, countLabel(snapshot.notes.length, t)),
        ),
        h(
          'div',
          { className: 'pn-header-actions' },
          h(
            IconButton,
            { title: t('header.settings'), onClick: function () { setQuickOpen(true); } },
            icon('gear', 18),
          ),
          h(
            Btn,
            { variant: 'primary', onClick: createCard },
            icon('plus', 16),
            h('span', { className: 'pn-btn-label' }, t('header.new')),
          ),
        ),
      ),

      snapshot.status === 'loading' ? h(LoadingSkeletons, null) : null,

      snapshot.status === 'error'
        ? h(ErrorState, {
            t: t,
            onRetry: function () {
              store.load();
            },
            onImport: function () {
              setImportOpen(true);
            },
          })
        : null,

      snapshot.status === 'ready'
        ? h(
            'div',
            null,
            h(Toolbar, {
              snapshot: snapshot,
              t: t,
              onChangeView: function (viewMode) {
                store.updateSettings({ viewMode: viewMode });
              },
              onChangeSort: function (sortMode) {
                store.updateSettings({ sortMode: sortMode });
              },
            }),
            snapshot.recovered
              ? h('div', { className: 'pn-banner pn-banner-info' }, icon('check', 16), h('span', null, t('recovered.text')))
              : null,
            snapshot.saveError === 'conflict'
              ? h(
                  'div',
                  { className: 'pn-banner pn-banner-warn' },
                  icon('warning', 16),
                  h('span', null, t('conflict.text')),
                  h(
                    Btn,
                    {
                      variant: 'ghost',
                      onClick: function () {
                        store.load();
                      },
                    },
                    t('conflict.reload'),
                  ),
                )
              : null,
            notes.length === 0
              ? h(EmptyState, { t: t, onCreate: createCard })
              : snapshot.settings.viewMode === 'list'
                ? h(NotesList, { notes: notes, t: t, onOpen: setOpenId })
                : h(NotesGrid, { notes: notes, t: t, onOpen: setOpenId }),
          )
        : null,
    ),

    openNote
      ? h(ViewModal, {
          note: openNote,
          store: store,
          t: t,
          onClose: function () {
            flushSoon();
            setOpenId(null);
          },
        })
      : null,

    editing
      ? h(EditorModal, {
          note: editing.mode === 'edit' ? editing.note : null,
          initialColor: editing.color,
          store: store,
          t: t,
          onSave: saveCard,
          onClose: function () {
            flushSoon();
            setEditing(null);
          },
        })
      : null,

    quickOpen
      ? h(QuickSettingsModal, {
          store: store,
          snapshot: snapshot,
          t: t,
          onClose: function () {
            flushSoon();
            setQuickOpen(false);
          },
        })
      : null,

    importOpen
      ? h(ImportModal, {
          store: store,
          snapshot: snapshot,
          t: t,
          onClose: function () {
            setImportOpen(false);
          },
        })
      : null,
  );
}

function countLabel(count, t) {
  if (count % 10 === 1 && count % 100 !== 11) return t('count.one', { n: formatNumber(count) });
  if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20)) {
    return t('count.few', { n: formatNumber(count) });
  }
  return t('count.many', { n: formatNumber(count) });
}

function HeaderBar(props) {
  return null;
}

function Toolbar(props) {
  var t = props.t;
  var settings = props.snapshot.settings;
  return h(
    'div',
    { className: 'pn-toolbar' },
    h(
      'div',
      { className: 'pn-seg', role: 'group', 'aria-label': t('view.label') },
      h(
        'button',
        {
          type: 'button',
          className: 'pn-seg-btn' + (settings.viewMode === 'cards' ? ' is-active' : ''),
          'aria-pressed': settings.viewMode === 'cards',
          onClick: function () {
            props.onChangeView('cards');
          },
        },
        icon('grid', 15),
        h('span', null, t('view.cards')),
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'pn-seg-btn' + (settings.viewMode === 'list' ? ' is-active' : ''),
          'aria-pressed': settings.viewMode === 'list',
          onClick: function () {
            props.onChangeView('list');
          },
        },
        icon('list', 15),
        h('span', null, t('view.list')),
      ),
    ),
    h(
      'label',
      { className: 'pn-select-wrap' },
      h('span', { className: 'pn-visually-hidden' }, t('sort.label')),
      h(
        'select',
        {
          className: 'pn-select',
          value: settings.sortMode,
          onChange: function (event) {
            props.onChangeSort(event.target.value);
          },
          'aria-label': t('sort.label'),
        },
        h('option', { value: 'created_desc' }, t('sort.created_desc')),
        h('option', { value: 'updated_desc' }, t('sort.updated_desc')),
        h('option', { value: 'title_asc' }, t('sort.title_asc')),
      ),
      icon('chevron', 14, 'pn-select-chevron'),
    ),
  );
}

function EmptyState(props) {
  return h(
    'div',
    { className: 'pn-empty' },
    h('div', { className: 'pn-empty-icon' }, icon('notebook', 30)),
    h('h2', null, props.t('empty.title')),
    h('p', null, props.t('empty.text')),
    h(Btn, { variant: 'primary', onClick: props.onCreate }, icon('plus', 16), props.t('empty.create')),
  );
}

function LoadingSkeletons() {
  return h(
    'div',
    { className: 'pn-grid', 'aria-busy': 'true' },
    [0, 1, 2, 3, 4, 5].map(function (index) {
      return h('div', { key: index, className: 'pn-card pn-skeleton' });
    }),
  );
}

function ErrorState(props) {
  return h(
    'div',
    { className: 'pn-error' },
    h('div', { className: 'pn-empty-icon' }, icon('warning', 30)),
    h('h2', null, props.t('error.title')),
    h('p', null, props.t('error.text')),
    h(
      'div',
      { className: 'pn-error-actions' },
      h(Btn, { variant: 'primary', onClick: props.onRetry }, icon('retry', 16), props.t('error.retry')),
      h(Btn, { onClick: props.onImport }, icon('upload', 16), props.t('error.import')),
    ),
  );
}

function NotesGrid(props) {
  return h(
    'div',
    { className: 'pn-grid' },
    props.notes.map(function (note) {
      return h(NoteCard, { key: note.id, note: note, t: props.t, onOpen: props.onOpen });
    }),
  );
}

function NoteCard(props) {
  var note = props.note;
  var t = props.t;
  return h(
    'article',
    { className: 'pn-card', style: { '--pn-color': note.color } },
    h('div', { className: 'pn-card-stripe' }),
    h('div', { className: 'pn-card-head' }, h('h3', null, note.title), h('div', { className: 'pn-card-date' }, formatDate(note.createdAt, i18n.lang(), t))),
    h('p', { className: 'pn-card-preview' }, previewBody(note.body)),
    h(
      'div',
      { className: 'pn-card-meta' },
      h('span', { className: 'pn-chip' }, t('card.chars', { n: formatNumber(note.body.length) })),
      h('span', { className: 'pn-sr pn-card-color' }, colorName(note.color, t)),
    ),
    h('div', { className: 'pn-card-overlay' }, h('span', null, t('card.open', { title: note.title }))),
    h(
      'button',
      {
        type: 'button',
        className: 'pn-card-open',
        onClick: function () {
          props.onOpen(note.id);
        },
        'aria-label': t('card.open', { title: note.title }),
      },
    ),
    h(
      IconButton,
      {
        className: 'pn-card-copy',
        title: t('card.copy'),
        onClick: function () {
          copyNote(note, t);
        },
      },
      icon('copy', 16),
    ),
  );
}

function NotesList(props) {
  return h(
    'div',
    { className: 'pn-list', role: 'list' },
    props.notes.map(function (note) {
      return h(
        'div',
        { key: note.id, className: 'pn-row', role: 'listitem', style: { '--pn-color': note.color } },
        h('span', { className: 'pn-row-stripe' }),
        h(
          'button',
          {
            type: 'button',
            className: 'pn-row-main',
            onClick: function () {
              props.onOpen(note.id);
            },
            'aria-label': props.t('card.open', { title: note.title }),
          },
          h('span', { className: 'pn-row-text' }, h('span', { className: 'pn-row-title' }, note.title), h('span', { className: 'pn-row-preview' }, previewBody(note.body))),
        ),
        h('span', { className: 'pn-row-date' }, formatDate(note.createdAt, i18n.lang(), props.t)),
        h(
          IconButton,
          {
            className: 'pn-row-copy',
            title: props.t('card.copy'),
            onClick: function () {
              copyNote(note, props.t);
            },
          },
          icon('copy', 15),
        ),
      );
    }),
  );
}

function copyNote(note, t) {
  copyText(note.body).then(function (ok) {
    if (ok) {
      toastGlobal(t('toast.copied'));
    } else {
      toastGlobal(t('modal.copyError'), 'error');
    }
  });
}

var globalToast = null;
function toastGlobal(text, kind) {
  if (globalToast) globalToast(text, kind);
}

// ---------------------------------------------------------------------------
// View modal
// ---------------------------------------------------------------------------

function ViewModal(props) {
  var note = props.note;
  var store = props.store;
  var t = props.t;
  var state = useState(false);
  var copied = state[0];
  var setCopied = state[1];
  var openingState = useState(false);
  var opening = openingState[0];
  var setOpening = openingState[1];
  var errorState = useState(false);
  var sessionError = errorState[0];
  var setSessionError = errorState[1];
  var deleteState = useState(false);
  var confirmDelete = deleteState[0];
  var setConfirmDelete = deleteState[1];
  var exportState = useState(false);
  var exportOpen = exportState[0];
  var setExportOpen = exportState[1];
  var editState = useState(false);
  var editOpen = editState[0];
  var setEditOpen = editState[1];
  var copyTimer = useRef(null);
  var mounted = useRef(true);
  var openingRef = useRef(false);

  useEffect(function () {
    mounted.current = true;
    return function () {
      mounted.current = false;
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  var ink = readableInk(note.color);

  function copy() {
    copyText(note.body).then(function (ok) {
      if (!mounted.current) return;
      if (!ok) {
        toastGlobal(t('modal.copyError'), 'error');
        return;
      }
      setCopied(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(function () {
        if (mounted.current) setCopied(false);
      }, 2000);
      toastGlobal(t('toast.copied'));
    });
  }

  function resetOpening() {
    openingRef.current = false;
    if (mounted.current) setOpening(false);
  }

  function closeModal() {
    resetOpening();
    props.onClose();
  }

  function startSession() {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    setSessionError(false);
    var workspace = store.getWorkspace();
    store.flush().then(function (ok) {
      if (!ok) {
        resetOpening();
        if (!mounted.current) return;
        toastGlobal(t('editor.saveError'), 'error');
        return;
      }
      try {
        if (!workspace || typeof workspace.startSession !== 'function') throw new Error('uiWorkspace is unavailable');
        workspace.startSession(undefined, { prompt: note.body, whenDraftExists: 'replace' });
      } catch (error) {
        resetOpening();
        if (!mounted.current) return;
        setSessionError(true);
        toastGlobal(t('modal.sessionError'), 'error');
        return;
      }
      // The panel may stay mounted while the host opens the session draft:
      // always clear the guard so a second click can open another session.
      resetOpening();
      if (!mounted.current) return;
      setSessionError(false);
    });
  }

  function remove() {
    setConfirmDelete(false);
    store.deleteNote(note.id);
    props.onClose();
    toastGlobal(t('delete.toast'));
  }

  return h(
    Modal,
    { title: note.title, className: 'pn-view', onClose: closeModal },
    h(
      'header',
      { className: 'pn-view-head', style: { backgroundColor: note.color, color: ink } },
      h('div', { className: 'pn-view-head-main' }, h('h2', null, note.title), h('div', { className: 'pn-view-meta' }, t('modal.meta', { date: formatDateLong(note.createdAt, i18n.lang()), n: formatNumber(note.body.length) }))),
      h(
        'button',
        {
          type: 'button',
          className: 'pn-view-close',
          onClick: closeModal,
          'aria-label': t('modal.close'),
          title: t('modal.close'),
        },
        icon('close', 18),
      ),
    ),
    h(
      'div',
      { className: 'pn-view-body' },
      sessionError
        ? h(
            'div',
            { className: 'pn-banner pn-banner-error' },
            icon('warning', 16),
            h('span', null, t('modal.sessionError')),
            h(
              Btn,
              {
                variant: 'ghost',
                onClick: copy,
              },
              t('modal.copyRetry'),
            ),
          )
        : null,
      h('pre', { className: 'pn-view-text' }, note.body),
    ),
    h(
      'footer',
      { className: 'pn-view-foot' },
      h(
        'div',
        { className: 'pn-view-foot-row' },
        h(
          Btn,
          { className: 'pn-action-copy', variant: 'ghost', onClick: copy, disabled: opening },
          icon(copied ? 'check' : 'copy', 16),
          copied ? t('modal.copied') : t('modal.copy'),
        ),
        h(
          Btn,
          {
            variant: 'ghost',
            onClick: function () {
              setEditOpen(true);
            },
            disabled: opening,
          },
          icon('edit', 16),
          t('modal.edit'),
        ),
        h(
          Btn,
          {
            variant: 'ghost',
            onClick: function () {
              setExportOpen(true);
            },
            disabled: opening,
          },
          icon('download', 16),
          t('modal.export'),
        ),
      ),
      h(
        'div',
        { className: 'pn-view-foot-row pn-view-foot-secondary' },
        h(
          Btn,
          { className: 'pn-action-session', variant: 'accent', onClick: startSession, disabled: opening },
          icon('session', 16),
          opening
            ? h('span', null, t('modal.opening'))
            : h('span', { className: 'pn-btn-long' }, t('modal.session')),
          opening ? null : h('span', { className: 'pn-btn-short' }, t('modal.sessionShort')),
        ),
        h(
          Btn,
          {
            variant: 'danger',
            onClick: function () {
              setConfirmDelete(true);
            },
            disabled: opening,
          },
          icon('trash', 16),
          t('modal.delete'),
        ),
        h(
          Btn,
          { variant: 'ghost', onClick: closeModal, disabled: opening },
          t('modal.close'),
        ),
      ),
    ),
    confirmDelete
      ? h(ConfirmDialog, {
          title: t('delete.title'),
          text: t('delete.text', { title: note.title }),
          confirmLabel: t('delete.confirm'),
          cancelLabel: t('delete.cancel'),
          onCancel: function () {
            setConfirmDelete(false);
          },
          onConfirm: remove,
        })
      : null,
    exportOpen ? h(ExportModal, { note: note, store: store, t: t, onClose: function () { setExportOpen(false); } }) : null,
    editOpen
      ? h(EditorModal, {
          note: note,
          store: store,
          t: t,
          onSave: function (payload) {
            store.updateNote(note.id, payload);
          },
          onClose: function () {
            setEditOpen(false);
          },
        })
      : null,
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

function EditorModal(props) {
  var note = props.note;
  var store = props.store;
  var t = props.t;
  var state = useState(note ? note.title : '');
  var title = state[0];
  var setTitle = state[1];
  var bodyState = useState(note ? note.body : '');
  var body = bodyState[0];
  var setBody = bodyState[1];
  var colorState = useState(note ? note.color : props.initialColor || PALETTE[0].hex);
  var color = colorState[0];
  var setColor = colorState[1];
  var errorState = useState({});
  var errors = errorState[0];
  var setErrors = errorState[1];
  var savingState = useState(false);
  var saving = savingState[0];
  var setSaving = savingState[1];
  var saveErrorState = useState(null);
  var saveError = saveErrorState[0];
  var setSaveError = saveErrorState[1];
  var dirtyState = useState(false);
  var dirtyAsk = dirtyState[0];
  var setDirtyAsk = dirtyState[1];
  var initialRef = useRef({
    title: note ? note.title : '',
    body: note ? note.body : '',
    color: note ? note.color : props.initialColor || PALETTE[0].hex,
  });
  var workingRef = useRef(note);

  var dirty =
    normalizeTitle(title) !== initialRef.current.title ||
    normalizeBody(body) !== initialRef.current.body ||
    color !== initialRef.current.color;

  function requestClose() {
    if (saving) return;
    if (dirty) {
      setDirtyAsk(true);
      return;
    }
    props.onClose();
  }

  function save() {
    if (saving) return;
    var cleanTitle = normalizeTitle(title);
    var cleanBody = normalizeBody(body);
    var next = {};
    if (!cleanTitle) next.title = t('editor.errTitle');
    else if (cleanTitle.length > LIMITS.title) next.title = t('editor.errTitleLong');
    if (!cleanBody) next.body = t('editor.errBody');
    else if (cleanBody.length > LIMITS.body) next.body = t('editor.errBodyLong');
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setSaveError(null);
    if (workingRef.current) {
      workingRef.current = store.updateNote(workingRef.current.id, { title: cleanTitle, body: cleanBody, color: color });
    } else {
      workingRef.current = store.createNote({ title: cleanTitle, body: cleanBody, color: color });
    }
    store.saveNow().then(function (ok) {
      setSaving(false);
      if (ok) {
        props.onClose();
        toastGlobal(note ? t('toast.saved') : t('toast.created'));
      } else {
        setSaveError(store.getSnapshot().saveError === 'storage_limit' ? 'storage_limit' : 'save_error');
      }
    });
  }

  function onCustomColor(event) {
    var next = normalizeColor(event.target.value);
    if (next) setColor(next);
  }

  return h(
    Modal,
    { title: note ? t('editor.edit') : t('editor.create'), className: 'pn-editor', onClose: requestClose },
    h(
      'header',
      { className: 'pn-modal-head' },
      h('h2', null, note ? t('editor.edit') : t('editor.create')),
      h(
        IconButton,
        { title: t('editor.cancel'), onClick: requestClose, disabled: saving },
        icon('close', 18),
      ),
    ),
    h(
      'div',
      { className: 'pn-modal-body pn-editor-body' },
      saveError
        ? h(
            'div',
            { className: 'pn-banner pn-banner-error' },
            icon('warning', 16),
            h('span', null, saveError === 'storage_limit' ? t('editor.storage') : t('editor.saveError')),
            h(
              Btn,
              {
                variant: 'ghost',
                onClick: save,
                disabled: saving,
              },
              t('editor.retry'),
            ),
          )
        : null,
      h(
        'div',
        { className: 'pn-field' },
        h(
          'div',
          { className: 'pn-label-row' },
          h('label', { className: 'pn-label', htmlFor: 'pn-editor-title' }, t('editor.title')),
          h('span', { className: 'pn-counter' + (title.length >= LIMITS.title ? ' is-limit' : title.length >= 108 ? ' is-warn' : '') }, title.length + ' / 120'),
        ),
        h('input', {
          id: 'pn-editor-title',
          className: 'pn-input' + (errors.title ? ' has-error' : ''),
          type: 'text',
          maxLength: LIMITS.title,
          value: title,
          placeholder: t('editor.titlePlaceholder'),
          onChange: function (event) {
            setTitle(event.target.value);
            if (errors.title) setErrors(Object.assign({}, errors, { title: null }));
          },
          'aria-invalid': errors.title ? 'true' : 'false',
        }),
        errors.title ? h('div', { className: 'pn-field-error' }, errors.title) : null,
      ),
      h(
        'div',
        { className: 'pn-field' },
        h(
          'div',
          { className: 'pn-label-row' },
          h('label', { className: 'pn-label', htmlFor: 'pn-editor-body' }, t('editor.body')),
          h(
            'span',
            {
              className:
                'pn-counter' +
                (body.length >= LIMITS.body ? ' is-limit' : body.length >= 90000 ? ' is-warn' : ''),
            },
            formatNumber(body.length) + ' / 100\u00A0000',
          ),
        ),
        h('textarea', {
          id: 'pn-editor-body',
          className: 'pn-textarea' + (errors.body ? ' has-error' : ''),
          maxLength: LIMITS.body,
          value: body,
          rows: 10,
          onChange: function (event) {
            setBody(event.target.value);
            if (errors.body) setErrors(Object.assign({}, errors, { body: null }));
          },
          'aria-invalid': errors.body ? 'true' : 'false',
        }),
        body.length >= LIMITS.body ? h('div', { className: 'pn-field-hint pn-field-hint-warn' }, t('editor.errBodyLong')) : null,
        errors.body ? h('div', { className: 'pn-field-error' }, errors.body) : null,
      ),
      h(
        'div',
        { className: 'pn-field' },
        h('div', { className: 'pn-label-row' }, h('span', { className: 'pn-label' }, t('editor.color'))),
        h(
          'div',
          { className: 'pn-swatches', role: 'radiogroup', 'aria-label': t('editor.color') },
          PALETTE.map(function (entry) {
            var selected = color === entry.hex;
            return h(
              'button',
              {
                key: entry.hex,
                type: 'button',
                role: 'radio',
                'aria-checked': selected ? 'true' : 'false',
                'aria-label': entry[i18n.lang() === 'en' ? 'en' : 'ru'],
                title: entry[i18n.lang() === 'en' ? 'en' : 'ru'],
                className: 'pn-swatch' + (selected ? ' is-selected' : ''),
                style: { backgroundColor: entry.hex },
                onClick: function () {
                  setColor(entry.hex);
                },
              },
              selected ? icon('check', 14) : null,
            );
          }),
          h(
            'label',
            { className: 'pn-swatch pn-swatch-custom', title: t('color.custom') },
            h('input', {
              type: 'color',
              value: color,
              onChange: onCustomColor,
              'aria-label': t('color.custom'),
            }),
            h('span', null, '+'),
          ),
        ),
      ),
    ),
    h(
      'footer',
      { className: 'pn-modal-foot pn-editor-foot' },
      h('span', { className: 'pn-disk-hint' }, icon('lock', 14), t('editor.disk')),
      h(
        'div',
        { className: 'pn-editor-actions' },
        h(Btn, { onClick: requestClose, disabled: saving }, t('editor.cancel')),
        h(Btn, { variant: 'primary', onClick: save, disabled: saving }, saving ? t('editor.saving') : t('editor.save')),
      ),
    ),
    dirtyAsk
      ? h(ConfirmDialog, {
          title: t('dirty.title'),
          text: t('dirty.continue'),
          confirmLabel: t('dirty.close'),
          cancelLabel: t('dirty.continue'),
          onCancel: function () {
            setDirtyAsk(false);
          },
          onConfirm: function () {
            setDirtyAsk(false);
            props.onClose();
          },
        })
      : null,
  );
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

function ExportModal(props) {
  var note = props.note;
  var store = props.store;
  var t = props.t;
  var state = useState(store.getSnapshot().settings.exportFormat);
  var format = state[0];
  var setFormat = state[1];
  var [now] = useState(function () {
    return new Date();
  });
  var fileName = exportFileName(note.title, now, format);

  function download() {
    var content = format === 'txt' ? textFor(note) : markdownFor(note);
    var mime = format === 'txt' ? 'text/plain' : 'text/markdown';
    try {
      downloadFile(fileName, content, mime);
    } catch (error) {
      toastGlobal(t('editor.saveError'), 'error');
      return;
    }
    store.updateSettings({ exportFormat: format });
    toastGlobal(t('export.toast', { name: fileName }));
    props.onClose();
  }

  return h(
    Modal,
    { title: t('export.title'), className: 'pn-export', onClose: props.onClose },
    h(
      'header',
      { className: 'pn-modal-head' },
      h('h2', null, t('export.title')),
      h(IconButton, { title: t('export.cancel'), onClick: props.onClose }, icon('close', 18)),
    ),
    h(
      'div',
      { className: 'pn-modal-body' },
      h(
        'div',
        { className: 'pn-radio-cards', role: 'radiogroup', 'aria-label': t('export.title') },
        [
          { id: 'md', title: t('export.md'), hint: t('export.mdHint') },
          { id: 'txt', title: t('export.txt'), hint: t('export.txtHint') },
        ].map(function (option) {
          var selected = format === option.id;
          return h(
            'button',
            {
              key: option.id,
              type: 'button',
              role: 'radio',
              'aria-checked': selected ? 'true' : 'false',
              className: 'pn-radio-card' + (selected ? ' is-selected' : ''),
              onClick: function () {
                setFormat(option.id);
              },
            },
            h('span', { className: 'pn-radio-dot' }, selected ? h('span', null) : null),
            h('span', { className: 'pn-radio-text' }, h('strong', null, option.title), h('span', null, option.hint)),
          );
        }),
      ),
      h(
        'div',
        { className: 'pn-field pn-export-filename' },
        h('label', { className: 'pn-label', htmlFor: 'pn-export-name' }, t('export.filename')),
        h('input', {
          id: 'pn-export-name',
          className: 'pn-input',
          type: 'text',
          readOnly: true,
          value: fileName,
          onFocus: function (event) {
            event.target.select();
          },
        }),
      ),
      h('p', { className: 'pn-hint' }, t('export.hint')),
    ),
    h(
      'footer',
      { className: 'pn-modal-foot' },
      h(Btn, { onClick: props.onClose }, t('export.cancel')),
      h(Btn, { variant: 'primary', onClick: download }, icon('download', 16), t('export.download')),
    ),
  );
}

// ---------------------------------------------------------------------------
// Quick settings
// ---------------------------------------------------------------------------

function QuickSettingsModal(props) {
  var store = props.store;
  var settings = props.snapshot.settings;
  var t = props.t;
  function update(patch) {
    store.updateSettings(patch);
  }
  return h(
    Modal,
    { title: t('quick.title'), className: 'pn-quick', onClose: props.onClose },
    h(
      'header',
      { className: 'pn-modal-head' },
      h('h2', null, t('quick.title')),
      h(IconButton, { title: t('modal.close'), onClick: props.onClose }, icon('close', 18)),
    ),
    h(
      'div',
      { className: 'pn-modal-body pn-quick-body' },
      h(QuickRow, { label: t('quick.view') },
        h(
          'div',
          { className: 'pn-seg pn-seg-sm', role: 'group', 'aria-label': t('quick.view') },
          [
            { value: 'cards', label: t('view.cards') },
            { value: 'list', label: t('view.list') },
          ].map(function (option) {
            return h(
              'button',
              {
                key: option.value,
                type: 'button',
                className: 'pn-seg-btn' + (settings.viewMode === option.value ? ' is-active' : ''),
                'aria-pressed': settings.viewMode === option.value,
                onClick: function () {
                  update({ viewMode: option.value });
                },
              },
              option.label,
            );
          }),
        ),
      ),
      h(QuickRow, { label: t('quick.sort') },
        h(
          'select',
          {
            className: 'pn-select',
            value: settings.sortMode,
            onChange: function (event) {
              update({ sortMode: event.target.value });
            },
            'aria-label': t('quick.sort'),
          },
          h('option', { value: 'created_desc' }, t('sort.created_desc')),
          h('option', { value: 'updated_desc' }, t('sort.updated_desc')),
          h('option', { value: 'title_asc' }, t('sort.title_asc')),
        ),
      ),
      h(QuickRow, { label: t('quick.locale') },
        h(
          'select',
          {
            className: 'pn-select',
            value: settings.locale,
            onChange: function (event) {
              update({ locale: event.target.value });
            },
            'aria-label': t('quick.locale'),
          },
          h('option', { value: 'auto' }, t('locale.auto')),
          h('option', { value: 'ru' }, t('locale.ru')),
          h('option', { value: 'en' }, t('locale.en')),
        ),
      ),
      h(QuickRow, { label: t('quick.exportFormat') },
        h(
          'div',
          { className: 'pn-seg pn-seg-sm', role: 'group', 'aria-label': t('quick.exportFormat') },
          [
            { value: 'md', label: 'Markdown' },
            { value: 'txt', label: 'TXT' },
          ].map(function (option) {
            return h(
              'button',
              {
                key: option.value,
                type: 'button',
                className: 'pn-seg-btn' + (settings.exportFormat === option.value ? ' is-active' : ''),
                'aria-pressed': settings.exportFormat === option.value,
                onClick: function () {
                  update({ exportFormat: option.value });
                },
              },
              option.label,
            );
          }),
        ),
      ),
    ),
    h(
      'footer',
      { className: 'pn-modal-foot' },
      h(Btn, { variant: 'primary', onClick: props.onClose, autoFocus: true }, t('quick.done')),
    ),
  );
}

function QuickRow(props) {
  return h('div', { className: 'pn-quick-row' }, h('span', { className: 'pn-quick-label' }, props.label), h('div', { className: 'pn-quick-control' }, props.children));
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

function SettingsDiff(props) {
  var t = props.t;
  return h(
    'section',
    { className: 'pn-settings-diff', 'aria-label': t('import.settings') },
    h('div', { className: 'pn-settings-diff-title' }, t('import.settings')),
    h(
      'div',
      { className: 'pn-settings-diff-head' },
      h('span', null, ''),
      h('span', null, t('import.settingsCurrent')),
      h('span', null, t('import.settingsFile')),
    ),
    props.rows.map(function (row) {
      return h(
        'div',
        { key: row.key, className: 'pn-settings-diff-row' + (row.changed ? ' is-changed' : '') },
        h('span', { className: 'pn-settings-diff-label' }, row.label),
        h('span', { className: 'pn-settings-diff-value' }, row.before),
        h('span', { className: 'pn-settings-diff-value' }, row.after),
      );
    }),
    h('p', { className: 'pn-hint' }, props.mode === 'merge' ? t('import.settingsMerge') : t('import.settingsReplace')),
  );
}

function ImportModal(props) {
  var store = props.store;
  var snapshot = props.snapshot;
  var t = props.t;
  var state = useState(1);
  var step = state[0];
  var setStep = state[1];
  var fileState = useState(null);
  var file = fileState[0];
  var setFile = fileState[1];
  var backupState = useState(null);
  var backup = backupState[0];
  var setBackup = backupState[1];
  var modeState = useState('merge');
  var mode = modeState[0];
  var setMode = modeState[1];
  var errorState = useState(null);
  var error = errorState[0];
  var setError = errorState[1];
  var previewState = useState(null);
  var preview = previewState[0];
  var setPreview = previewState[1];
  var understandState = useState(false);
  var understand = understandState[0];
  var setUnderstand = understandState[1];
  var busyState = useState(false);
  var busy = busyState[0];
  var setBusy = busyState[1];
  var dragState = useState(false);
  var dragging = dragState[0];
  var setDragging = dragState[1];
  var inputRef = useRef(null);

  function readFile(selected) {
    setError(null);
    if (!selected) return;
    if (!/\.json$/i.test(selected.name)) {
      setError(['filetype']);
      return;
    }
    if (selected.size > LIMITS.backup) {
      setError(['size']);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      setError(['generic']);
    };
    reader.onload = function () {
      var text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(reader.result));
      } catch (decodeError) {
        setError(['json']);
        return;
      }
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (parseError) {
        setError(['json']);
        return;
      }
      var invalid = validateBackupFile(parsed);
      if (invalid) {
        setError(invalid);
        return;
      }
      setFile({ name: selected.name, size: selected.size });
      setBackup(parsed);
      setPreview(previewImport(snapshot.notes, snapshot.settings, parsed, mode));
      setUnderstand(false);
      setStep(2);
    };
    reader.readAsArrayBuffer(selected);
  }

  function changeMode(next) {
    setMode(next);
    setUnderstand(false);
    if (backup) setPreview(previewImport(snapshot.notes, snapshot.settings, backup, next));
  }

  function confirmImport() {
    if (!backup || busy) return;
    if (mode === 'replace' && !understand) return;
    setBusy(true);
    setError(null);
    store
      .importData(mode, backup)
      .then(function (result) {
        var summary = result && result.summary ? result.summary : { added: 0, updated: 0, skipped: 0, conflicts: 0, invalid: 0 };
        toastGlobal(
          t('import.toast', {
            added: summary.added,
            updated: summary.updated,
            skipped: summary.skipped,
            conflicts: summary.conflicts,
            invalid: summary.invalid,
          }),
        );
        props.onClose();
      })
      .catch(function (importError) {
        setBusy(false);
        setError(importFailureCodes(importError));
      });
  }

  var confirmText = mode === 'replace' ? t('import.replaceConfirm') : t('import.confirm');
  var confirmDisabled = busy || !backup || (mode === 'replace' && !understand);

  return h(
    Modal,
    { title: t('import.title'), className: 'pn-import', onClose: function () { if (!busy) props.onClose(); } },
    h(
      'header',
      { className: 'pn-modal-head' },
      h('h2', null, t('import.title')),
      h(
        IconButton,
        { title: t('import.cancel'), onClick: props.onClose, disabled: busy },
        icon('close', 18),
      ),
    ),
    h(
      'div',
      { className: 'pn-modal-body pn-import-body' },
      h(
        'div',
        { className: 'pn-steps', 'aria-hidden': 'true' },
        h('span', { className: 'pn-step' + (step === 1 ? ' is-active' : ' is-done') }, '1'),
        h('span', { className: 'pn-step-line' }),
        h('span', { className: 'pn-step' + (step === 2 ? ' is-active' : '') }, '2'),
      ),

      error
        ? h(
            'div',
            { className: 'pn-banner pn-banner-error pn-import-error', role: 'alert' },
            icon('warning', 16),
            h(
              'div',
              { className: 'pn-import-error-text' },
              h('strong', null, t('import.errorTitle')),
              h(
                'ul',
                null,
                error.map(function (code) {
                  return h('li', { key: code }, t('import.error.' + code));
                }),
              ),
            ),
            h(
              Btn,
              {
                variant: 'ghost',
                onClick: function () {
                  setError(null);
                  setStep(1);
                  setFile(null);
                  setBackup(null);
                  setPreview(null);
                  if (inputRef.current) inputRef.current.click();
                },
              },
              t('import.chooseOther'),
            ),
          )
        : null,

      step === 1
        ? h(
            'div',
            null,
            h(
              'button',
              {
                type: 'button',
                className: 'pn-dropzone' + (dragging ? ' is-dragging' : ''),
                onClick: function () {
                  if (inputRef.current) inputRef.current.click();
                },
                onDragOver: function (event) {
                  event.preventDefault();
                  setDragging(true);
                },
                onDragLeave: function () {
                  setDragging(false);
                },
                onDrop: function (event) {
                  event.preventDefault();
                  setDragging(false);
                  readFile(event.dataTransfer.files && event.dataTransfer.files[0]);
                },
              },
              h('span', { className: 'pn-drop-icon' }, icon('upload', 26)),
              h('strong', null, t('import.drop')),
              h('span', { className: 'pn-drop-or' }, t('import.or')),
              h('span', { className: 'pn-drop-hint' }, t('import.hint')),
            ),
            h('input', {
              ref: inputRef,
              className: 'pn-visually-hidden',
              type: 'file',
              accept: '.json,application/json',
              tabIndex: -1,
              onChange: function (event) {
                readFile(event.target.files && event.target.files[0]);
                event.target.value = '';
              },
            }),
            h(
              'div',
              { className: 'pn-mode-cards', role: 'radiogroup', 'aria-label': t('import.title') },
              [
                { id: 'merge', title: t('import.merge'), hint: t('import.mergeHint') },
                { id: 'replace', title: t('import.replace'), hint: t('import.replaceHint'), danger: true },
              ].map(function (option) {
                var selected = mode === option.id;
                return h(
                  'button',
                  {
                    key: option.id,
                    type: 'button',
                    role: 'radio',
                    'aria-checked': selected ? 'true' : 'false',
                    className: 'pn-radio-card' + (selected ? ' is-selected' : '') + (option.danger ? ' is-danger' : ''),
                    onClick: function () {
                      changeMode(option.id);
                    },
                  },
                  h('span', { className: 'pn-radio-dot' }, selected ? h('span', null) : null),
                  h('span', { className: 'pn-radio-text' }, h('strong', null, option.title), h('span', null, option.hint)),
                );
              }),
            ),
          )
        : null,

      step === 2 && file && preview
        ? h(
            'div',
            null,
            h(
              'div',
              { className: 'pn-file-chip' },
              icon('upload', 16),
              h('span', { className: 'pn-file-name', title: file.name }, file.name),
              h('span', { className: 'pn-file-size' }, formatBytes(file.size, i18n.lang())),
              h(
                'button',
                {
                  type: 'button',
                  className: 'pn-link-btn',
                  onClick: function () {
                    setStep(1);
                    setFile(null);
                    setBackup(null);
                    setPreview(null);
                    setError(null);
                  },
                },
                t('import.chooseOther'),
              ),
            ),
            h('div', { className: 'pn-import-total' }, t('import.total', { n: formatNumber(preview.total) })),
            h(SettingsDiff, {
              rows: settingsDiffRows(snapshot.settings, backup.settings, t),
              mode: mode,
              t: t,
            }),
            h(
              'div',
              { className: 'pn-metrics' },
              metric(t('import.added'), preview.summary.added),
              metric(t('import.updated'), preview.summary.updated),
              metric(t('import.skipped'), preview.summary.skipped),
              metric(t('import.conflicts'), preview.summary.conflicts),
              metric(t('import.invalid'), preview.summary.invalid),
            ),
            preview.matched
              ? h(
                  'p',
                  { className: 'pn-hint' },
                  t('import.matched', {
                    n: preview.matched,
                    updated: preview.summary.updated,
                    skipped: preview.summary.skipped,
                    conflicts: preview.summary.conflicts,
                  }),
                )
              : null,
            preview.summary.conflicts
              ? h(
                  'div',
                  { className: 'pn-banner pn-banner-warn' },
                  icon('warning', 16),
                  h('span', null, t('import.conflictNote', { n: preview.summary.conflicts })),
                )
              : null,
            preview.summary.invalid
              ? h(
                  'div',
                  { className: 'pn-banner pn-banner-warn' },
                  icon('warning', 16),
                  h('span', null, t('import.invalidNote', { n: preview.summary.invalid })),
                )
              : null,
            mode === 'merge'
              ? h('p', { className: 'pn-hint' }, t('import.mergeInfo', { n: formatNumber(snapshot.notes.length) }))
              : h(
                  'div',
                  { className: 'pn-replace' },
                  h('div', { className: 'pn-banner pn-banner-error' }, icon('warning', 16), h('span', null, t('import.replaceWarn', { n: snapshot.notes.length }))),
                  h(
                    'label',
                    { className: 'pn-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: understand,
                      onChange: function (event) {
                        setUnderstand(event.target.checked);
                      },
                    }),
                    h('span', null, t('import.understand')),
                  ),
                ),
          )
        : null,
    ),
    h(
      'footer',
      { className: 'pn-modal-foot pn-import-foot' },
      step === 2
        ? h(
            Btn,
            {
              onClick: function () {
                setStep(1);
              },
              disabled: busy,
            },
            t('import.back'),
          )
        : h(Btn, { onClick: props.onClose, disabled: busy }, t('import.cancel')),
      step === 2
        ? h(
            Btn,
            { variant: mode === 'replace' ? 'danger' : 'primary', onClick: confirmImport, disabled: confirmDisabled },
            busy ? t('import.busy') : confirmText,
          )
        : h(
            Btn,
            {
              variant: 'primary',
              onClick: function () {
                if (backup) {
                  setPreview(previewImport(snapshot.notes, snapshot.settings, backup, mode));
                  setStep(2);
                } else if (inputRef.current) {
                  inputRef.current.click();
                }
              },
            },
            t('import.next'),
          ),
    ),
  );
}

function metric(label, value) {
  return h('div', { className: 'pn-metric' }, h('span', { className: 'pn-metric-value' }, formatNumber(value)), h('span', { className: 'pn-metric-label' }, label));
}

// ---------------------------------------------------------------------------
// DSH settings section
// ---------------------------------------------------------------------------

function SettingsShell(props) {
  return h(ToastProvider, null, h(SettingsSection, { store: props.store }));
}

function SettingsSection(props) {
  var store = props.store;
  var snapshot = useStore(store);
  var t = useT(snapshot.settings.locale);
  var toast = React.useContext(ToastContext);
  var state = useState(false);
  var importOpen = state[0];
  var setImportOpen = state[1];

  useEffect(function () {
    if (snapshot.status === 'idle') store.load();
  }, []);

  var size = byteLength(
    JSON.stringify({
      version: 1,
      revision: snapshot.revision,
      updatedAt: snapshot.updatedAt,
      settings: snapshot.settings,
      notes: snapshot.notes,
    }),
  );

  function exportAll() {
    try {
      var data = store.exportBackup();
      var name = backupFileName(new Date());
      downloadFile(name, JSON.stringify(data, null, 2) + '\n', 'application/json');
      toast(t('settings.backupToast', { name: name }));
    } catch (error) {
      toast(t('editor.saveError'), 'error');
    }
  }

  return h(
    'div',
    { className: 'pn-settings' },
    h(
      'section',
      { className: 'pn-settings-card' },
      h('h3', null, t('settings.data')),
      h('p', { className: 'pn-settings-text' }, t('settings.dataText')),
      h('div', { className: 'pn-settings-meta' }, t('settings.meta', { n: formatNumber(snapshot.notes.length), size: formatBytes(size, i18n.lang()) })),
      h(
        'div',
        { className: 'pn-settings-actions' },
        h(Btn, { onClick: exportAll, disabled: snapshot.status !== 'ready' }, icon('download', 16), t('settings.exportAll')),
        h(
          Btn,
          {
            onClick: function () {
              setImportOpen(true);
            },
          },
          icon('upload', 16),
          t('settings.import'),
        ),
      ),
      h('p', { className: 'pn-settings-foot' }, icon('lock', 14), t('settings.footnote')),
    ),
    h(
      'section',
      { className: 'pn-settings-card pn-about' },
      h('h3', null, t('settings.about')),
      h(
        'div',
        { className: 'pn-about-head' },
        h('span', { className: 'pn-about-logo' }, icon('notebook', 22)),
        h('div', { className: 'pn-about-names' }, h('strong', null, 'Promt notes'), h('span', null, t('settings.version'))),
      ),
      h('p', { className: 'pn-settings-text' }, t('settings.desc')),
      h('p', { className: 'pn-settings-foot' }, icon('lock', 14), t('settings.storageLine')),
      h('p', { className: 'pn-copyright' }, t('settings.copyright')),
    ),
    importOpen ? h(ImportModal, { store: store, snapshot: snapshot, t: t, onClose: function () { setImportOpen(false); } }) : null,
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

var STYLE_ID = 'promt-notes-styles';
var CSS = '';

function installStyle(ctx) {
  if (!CSS) return;
  ctx.effect(function () {
    var previous = document.querySelector('style[data-plugin-css="promt-notes"]');
    if (previous) previous.remove();
    var style = document.createElement('style');
    style.setAttribute('data-plugin', 'promt-notes');
    style.setAttribute('data-plugin-css', 'promt-notes');
    style.textContent = CSS;
    document.head.appendChild(style);
    return function () {
      try {
        style.remove();
      } catch (error) {
        /* ignore */
      }
    };
  }, 'promt-notes: styles');
}

// The style sheet is appended below as a single string literal.

CSS = `
.pn-root,
.pn-overlay,
.pn-toasts,
.pn-settings {
  --pn-bg: var(--dsw-alias-bg-base, #0f1115);
  --pn-layer: var(--dsw-alias-bg-layer-1, #17191d);
  --pn-layer-2: var(--dsw-alias-bg-layer-2, #202329);
  --pn-overlay: var(--dsw-alias-bg-overlay, #262a31);
  --pn-border: var(--dsw-alias-border-l1, #30343b);
  --pn-border-strong: var(--dsw-alias-border-l2, #464b55);
  --pn-text: var(--dsw-alias-label-primary, #f9fafb);
  --pn-text-2: var(--dsw-alias-label-secondary, #cfd3d6);
  --pn-text-3: var(--dsw-alias-label-tertiary, #9aa0a8);
  --pn-brand: var(--dsw-alias-brand-primary, #f9fafb);
  --pn-danger: var(--dsw-alias-state-error-primary, #f25a5a);
  --pn-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --pn-success: var(--dsw-alias-state-success-primary, #22c55e);
  --pn-link: var(--dsw-alias-state-info-primary, #7aaaff);
  --pn-radius: 12px;
  color: var(--pn-text);
  font-size: 14px;
  line-height: 20px;
  -webkit-font-smoothing: antialiased;
}
.pn-root {
  height: 100%;
  overflow: auto;
  background: var(--pn-bg);
}
.pn-root *,
.pn-overlay *,
.pn-toasts *,
.pn-settings * { box-sizing: border-box; }
.pn-root button, .pn-overlay button, .pn-toasts button, .pn-settings button { font: inherit; }
.pn-container { max-width: 1120px; margin: 0 auto; padding: 20px 20px 56px; container-type: inline-size; }
.pn-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.pn-heading { display: flex; align-items: center; gap: 10px; min-width: 0; }
.pn-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-count { flex: none; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--pn-border); color: var(--pn-text-2); font-size: 12px; line-height: 18px; font-variant-numeric: tabular-nums; }
.pn-header-actions { display: flex; align-items: center; gap: 8px; flex: none; }
.pn-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--pn-text-2); cursor: pointer; }
.pn-icon-btn:hover { background: var(--pn-layer-2); color: var(--pn-text); }
.pn-icon-btn:disabled { opacity: .45; cursor: default; }
.pn-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 34px; padding: 0 13px; border-radius: 8px; border: 1px solid var(--pn-border); background: var(--pn-layer); color: var(--pn-text); cursor: pointer; white-space: nowrap; font-size: 13px; line-height: 18px; font-weight: 500; }
.pn-btn:hover { border-color: var(--pn-border-strong); background: var(--pn-layer-2); }
.pn-btn:disabled { opacity: .5; cursor: default; }
.pn-btn-primary { background: var(--pn-brand); border-color: var(--pn-brand); color: var(--pn-bg); font-weight: 600; }
.pn-btn-primary:hover { background: #fff; border-color: #fff; }
.pn-btn-ghost { background: transparent; }
.pn-btn-danger { color: var(--pn-danger); border-color: color-mix(in srgb, var(--pn-danger) 45%, var(--pn-border)); background: transparent; }
.pn-btn-danger:hover { background: color-mix(in srgb, var(--pn-danger) 12%, transparent); border-color: var(--pn-danger); }
.pn-btn-accent { background: var(--pn-brand); border-color: var(--pn-brand); color: var(--pn-bg); font-weight: 600; }
.pn-btn-accent:hover { background: #fff; border-color: #fff; }
.pn-btn:focus-visible, .pn-icon-btn:focus-visible, .pn-seg-btn:focus-visible, .pn-swatch:focus-visible, .pn-radio-card:focus-visible, .pn-dropzone:focus-visible, .pn-card-open:focus-visible, .pn-row-main:focus-visible, .pn-link-btn:focus-visible, .pn-toast-close:focus-visible, .pn-toast-action:focus-visible, .pn-view-close:focus-visible, .pn-select:focus-visible, .pn-input:focus-visible, .pn-textarea:focus-visible { outline: 2px solid var(--pn-brand); outline-offset: 2px; }
.pn-toolbar { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 60px; margin: 0 0 16px; padding: 0 2px; background: color-mix(in srgb, var(--pn-bg) 88%, transparent); backdrop-filter: blur(8px); }
.pn-seg { display: inline-flex; align-items: center; gap: 2px; height: 36px; padding: 3px; border: 1px solid var(--pn-border); border-radius: 9px; background: var(--pn-layer); }
.pn-seg-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 28px; padding: 0 12px; border: 0; border-radius: 6px; background: transparent; color: var(--pn-text-2); font-size: 13px; cursor: pointer; white-space: nowrap; }
.pn-seg-btn:hover { color: var(--pn-text); }
.pn-seg-btn.is-active { background: var(--pn-layer-2); color: var(--pn-text); box-shadow: 0 0 0 1px var(--pn-border); }
.pn-seg-sm { height: 30px; padding: 2px; }
.pn-seg-sm .pn-seg-btn { height: 24px; padding: 0 10px; font-size: 12px; }
.pn-select-wrap { position: relative; display: inline-flex; align-items: center; }
.pn-select { height: 36px; min-width: 220px; appearance: none; padding: 0 34px 0 12px; border: 1px solid var(--pn-border); border-radius: 9px; background: var(--pn-layer); color: var(--pn-text); font-size: 13px; cursor: pointer; }
.pn-select:hover { border-color: var(--pn-border-strong); }
.pn-select-chevron { position: absolute; right: 12px; pointer-events: none; color: var(--pn-text-3); }
.pn-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
.pn-card { position: relative; display: flex; flex-direction: column; min-height: 176px; border: 1px solid var(--pn-border); border-radius: var(--pn-radius); padding: 16px 16px 14px; overflow: hidden; background: var(--pn-layer); background: color-mix(in srgb, var(--pn-color, #6b7280) 12%, var(--pn-layer)); }
.pn-card-stripe { position: absolute; top: 0; left: 0; right: 0; height: 3px; background: var(--pn-color, #6b7280); }
.pn-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding-right: 28px; min-height: 22px; }
.pn-card-head h3 { margin: 0; font-size: 15px; line-height: 20px; font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word; }
.pn-card-date { flex: none; color: var(--pn-text-3); font-size: 11px; line-height: 16px; white-space: nowrap; }
.pn-card-preview { margin: 8px 0 0; color: var(--pn-text-2); font-size: 13px; line-height: 18px; white-space: pre-wrap; word-break: break-word; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.pn-card-meta { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 10px; }
.pn-chip { color: var(--pn-text-3); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; }
.pn-card-color { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.pn-card-open { position: absolute; inset: 0; z-index: 1; border: 0; padding: 0; background: transparent; cursor: pointer; border-radius: var(--pn-radius); }
.pn-card-overlay { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.pn-card-copy { position: absolute; z-index: 2; top: 10px; right: 10px; width: 28px; height: 28px; background: color-mix(in srgb, var(--pn-layer) 55%, transparent); }
.pn-card-copy:hover { background: var(--pn-layer-2); }
.pn-card:hover { border-color: var(--pn-border-strong); }
.pn-skeleton { min-height: 176px; background: var(--pn-layer); border-color: var(--pn-border); }
.pn-skeleton::after { content: ''; position: absolute; inset: 0; border-radius: var(--pn-radius); background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--pn-text) 6%, transparent), transparent); animation: pn-shimmer 1.4s infinite; }
@keyframes pn-shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
.pn-list { display: flex; flex-direction: column; gap: 8px; }
.pn-row { position: relative; display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 10px 10px 10px 18px; border: 1px solid var(--pn-border); border-radius: 10px; background: var(--pn-layer); overflow: hidden; }
.pn-row:hover { border-color: var(--pn-border-strong); }
.pn-row-stripe { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--pn-color, #6b7280); }
.pn-row-main { flex: 1; min-width: 0; display: flex; align-items: center; border: 0; background: transparent; color: inherit; padding: 0; cursor: pointer; text-align: left; border-radius: 6px; }
.pn-row-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pn-row-title { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-row-preview { color: var(--pn-text-2); font-size: 12px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-row-date { flex: none; color: var(--pn-text-3); font-size: 11px; }
.pn-row-copy { flex: none; }
.pn-empty, .pn-error { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 72px 20px; border: 1px dashed var(--pn-border); border-radius: 16px; background: var(--pn-layer); }
.pn-empty-icon { display: inline-flex; align-items: center; justify-content: center; width: 56px; height: 56px; border-radius: 14px; background: var(--pn-layer-2); color: var(--pn-text-3); margin-bottom: 14px; }
.pn-empty h2, .pn-error h2 { margin: 0 0 6px; font-size: 17px; line-height: 24px; font-weight: 600; }
.pn-empty p, .pn-error p { margin: 0 0 18px; max-width: 440px; color: var(--pn-text-2); }
.pn-error-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.pn-banner { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 9px; border: 1px solid var(--pn-border); background: var(--pn-layer-2); color: var(--pn-text-2); font-size: 12px; line-height: 18px; margin-bottom: 12px; }
.pn-banner > span { flex: 1; min-width: 0; }
.pn-banner-info { border-color: color-mix(in srgb, var(--pn-success) 35%, var(--pn-border)); color: var(--pn-text); }
.pn-banner-warn { border-color: color-mix(in srgb, var(--pn-warn) 45%, var(--pn-border)); background: color-mix(in srgb, var(--pn-warn) 10%, var(--pn-layer)); color: var(--pn-text); }
.pn-banner-error { border-color: color-mix(in srgb, var(--pn-danger) 45%, var(--pn-border)); background: color-mix(in srgb, var(--pn-danger) 10%, var(--pn-layer)); color: var(--pn-text); }
.pn-banner .pn-btn { height: 28px; padding: 0 9px; font-size: 12px; }
.pn-overlay { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, .62); backdrop-filter: blur(2px); }
.pn-modal { position: relative; display: flex; flex-direction: column; width: 100%; max-height: 84vh; border: 1px solid var(--pn-border-strong); border-radius: 16px; background: var(--pn-layer); color: var(--pn-text); box-shadow: 0 24px 64px rgba(0, 0, 0, .5); overflow: hidden; }
.pn-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--pn-border); }
.pn-modal-head h2 { margin: 0; font-size: 16px; line-height: 22px; font-weight: 600; }
.pn-modal-body { padding: 16px; overflow: auto; }
.pn-modal-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--pn-border); }
.pn-view { width: 760px; }
.pn-view-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 18px 20px; }
.pn-view-head-main { min-width: 0; }
.pn-view-head h2 { margin: 0 0 4px; font-size: 18px; line-height: 24px; font-weight: 650; word-break: break-word; }
.pn-view-meta { font-size: 12px; line-height: 17px; }
.pn-view-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: -4px -6px 0 0; border: 0; border-radius: 8px; background: rgba(0, 0, 0, .12); color: inherit; cursor: pointer; }
.pn-view-close:hover { background: rgba(0, 0, 0, .22); }
.pn-view-body { flex: 1; min-height: 120px; overflow: auto; padding: 18px 20px; }
.pn-view-text { margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13.5px; line-height: 22px; white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; color: var(--pn-text); }
.pn-view-foot { display: flex; flex-direction: column; gap: 8px; padding: 12px 16px 14px; border-top: 1px solid var(--pn-border); }
.pn-view-foot-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pn-view-foot .pn-btn { height: 34px; }
.pn-action-copy { width: 210px; justify-content: center; }
.pn-action-session { flex: 1; min-width: 220px; justify-content: center; }
.pn-view-foot-row > .pn-btn-ghost:last-child { margin-left: auto; }
.pn-btn-short { display: none; }
.pn-editor { width: 640px; }
.pn-editor-body { display: flex; flex-direction: column; gap: 14px; }
.pn-field { display: flex; flex-direction: column; gap: 6px; }
.pn-label-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.pn-label { color: var(--pn-text-2); font-size: 12px; line-height: 16px; font-weight: 600; letter-spacing: .01em; }
.pn-counter { color: var(--pn-text-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.pn-counter.is-warn { color: var(--pn-warn); }
.pn-counter.is-limit { color: var(--pn-danger); }
.pn-input, .pn-textarea { width: 100%; border: 1px solid var(--pn-border); border-radius: 9px; background: var(--pn-bg); color: var(--pn-text); padding: 9px 11px; font-size: 14px; line-height: 20px; }
.pn-input::placeholder, .pn-textarea::placeholder { color: var(--pn-text-3); }
.pn-input.has-error, .pn-textarea.has-error { border-color: var(--pn-danger); }
.pn-textarea { min-height: 260px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; line-height: 21px; }
.pn-field-error { color: var(--pn-danger); font-size: 12px; }
.pn-field-hint { color: var(--pn-text-3); font-size: 11px; }
.pn-field-hint-warn { color: var(--pn-warn); }
.pn-swatches { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pn-swatch { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 2px solid transparent; border-radius: 8px; cursor: pointer; color: #0f1115; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .18); }
.pn-swatch.is-selected { border-color: var(--pn-text); box-shadow: 0 0 0 2px var(--pn-layer), 0 0 0 4px var(--pn-border-strong); }
.pn-swatch-custom { overflow: hidden; background: var(--pn-layer-2); color: var(--pn-text-2); font-size: 18px; line-height: 1; border: 1px dashed var(--pn-border-strong); }
.pn-swatch-custom input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.pn-editor-foot { justify-content: space-between !important; }
.pn-disk-hint { display: inline-flex; align-items: center; gap: 6px; color: var(--pn-text-3); font-size: 11px; }
.pn-editor-actions { display: flex; gap: 8px; }
.pn-confirm { width: 360px; }
.pn-confirm-body { padding: 20px 20px 6px; }
.pn-confirm-body h3 { margin: 0 0 8px; font-size: 16px; line-height: 22px; }
.pn-confirm-body p { margin: 0; color: var(--pn-text-2); }
.pn-confirm-foot { border-top: 0; padding-top: 14px; padding-bottom: 18px; }
.pn-export { width: 480px; }
.pn-radio-cards { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.pn-radio-card { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 11px 12px; border: 1px solid var(--pn-border); border-radius: 10px; background: var(--pn-layer-2); color: var(--pn-text); text-align: left; cursor: pointer; }
.pn-radio-card:hover { border-color: var(--pn-border-strong); }
.pn-radio-card.is-selected { border-color: var(--pn-brand); box-shadow: inset 0 0 0 1px var(--pn-brand); }
.pn-radio-card.is-danger.is-selected { border-color: var(--pn-danger); box-shadow: inset 0 0 0 1px var(--pn-danger); }
.pn-radio-dot { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; margin-top: 2px; border: 1.5px solid var(--pn-border-strong); border-radius: 50%; }
.pn-radio-dot > span { width: 8px; height: 8px; border-radius: 50%; background: var(--pn-brand); }
.pn-radio-card.is-danger .pn-radio-dot > span { background: var(--pn-danger); }
.pn-radio-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pn-radio-text strong { font-size: 13px; font-weight: 600; }
.pn-radio-text span { color: var(--pn-text-2); font-size: 12px; line-height: 17px; }
.pn-hint { color: var(--pn-text-2); font-size: 12px; line-height: 18px; margin: 10px 0 0; }
.pn-export-filename { margin-top: 4px; }
.pn-quick { width: 400px; }
.pn-quick-body { display: flex; flex-direction: column; gap: 4px; }
.pn-quick-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 44px; padding: 6px 0; border-bottom: 1px solid var(--pn-border); }
.pn-quick-row:last-child { border-bottom: 0; }
.pn-quick-label { color: var(--pn-text-2); font-size: 13px; }
.pn-quick-control { flex: none; }
.pn-quick-control .pn-select { min-width: 180px; height: 32px; }
.pn-import { width: 560px; }
.pn-import-body { display: flex; flex-direction: column; gap: 12px; }
.pn-steps { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }
.pn-step { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--pn-border-strong); color: var(--pn-text-3); font-size: 11px; font-weight: 600; }
.pn-step.is-active { background: var(--pn-brand); border-color: var(--pn-brand); color: var(--pn-bg); }
.pn-step.is-done { border-color: var(--pn-brand); color: var(--pn-text); }
.pn-step-line { flex: 1; height: 1px; background: var(--pn-border); }
.pn-dropzone { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; width: 100%; min-height: 132px; padding: 16px; border: 1.5px dashed var(--pn-border-strong); border-radius: 12px; background: var(--pn-layer-2); color: var(--pn-text); cursor: pointer; text-align: center; }
.pn-dropzone:hover, .pn-dropzone.is-dragging { border-color: var(--pn-brand); background: color-mix(in srgb, var(--pn-brand) 7%, var(--pn-layer-2)); }
.pn-drop-icon { display: inline-flex; color: var(--pn-text-2); margin-bottom: 2px; }
.pn-drop-or { color: var(--pn-text-3); font-size: 12px; }
.pn-drop-hint { color: var(--pn-text-3); font-size: 11px; }
.pn-mode-cards { display: flex; flex-direction: column; gap: 8px; }
.pn-file-chip { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--pn-border); border-radius: 9px; background: var(--pn-layer-2); font-size: 12px; }
.pn-file-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.pn-file-size { color: var(--pn-text-3); flex: none; }
.pn-link-btn { border: 0; background: transparent; color: var(--pn-link); cursor: pointer; padding: 0; font-size: 12px; flex: none; }
.pn-link-btn:hover { text-decoration: underline; }
.pn-import-total { color: var(--pn-text-2); font-size: 12px; }
.pn-settings-diff { border: 1px solid var(--pn-border); border-radius: 9px; background: var(--pn-layer-2); padding: 10px 12px; }
.pn-settings-diff-title { font-size: 12px; font-weight: 600; margin-bottom: 6px; }
.pn-settings-diff-head, .pn-settings-diff-row { display: grid; grid-template-columns: minmax(120px, 1.1fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; align-items: start; }
.pn-settings-diff-head { color: var(--pn-text-3); font-size: 10px; line-height: 14px; padding-bottom: 4px; }
.pn-settings-diff-row { padding: 4px 0; border-top: 1px solid var(--pn-border); font-size: 12px; line-height: 17px; }
.pn-settings-diff-label { color: var(--pn-text-2); }
.pn-settings-diff-value { min-width: 0; overflow-wrap: anywhere; }
.pn-settings-diff-row.is-changed .pn-settings-diff-value:last-child { color: var(--pn-text); font-weight: 600; }
.pn-settings-diff .pn-hint { margin: 8px 0 0; }
.pn-import-error { align-items: flex-start; }
.pn-import-error-text { flex: 1; min-width: 0; }
.pn-import-error-text strong { display: block; font-size: 12px; margin-bottom: 2px; }
.pn-import-error-text ul { margin: 0; padding-left: 16px; color: var(--pn-text-2); font-size: 12px; line-height: 17px; }
.pn-metrics { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.pn-metric { display: flex; flex-direction: column; gap: 2px; align-items: center; padding: 9px 4px; border: 1px solid var(--pn-border); border-radius: 9px; background: var(--pn-layer-2); }
.pn-metric-value { font-size: 18px; line-height: 22px; font-weight: 650; font-variant-numeric: tabular-nums; }
.pn-metric-label { color: var(--pn-text-3); font-size: 10px; line-height: 14px; text-align: center; }
.pn-replace { display: flex; flex-direction: column; gap: 6px; }
.pn-replace .pn-banner { margin-bottom: 2px; }
.pn-check { display: flex; align-items: flex-start; gap: 8px; color: var(--pn-text-2); font-size: 12px; line-height: 17px; cursor: pointer; }
.pn-check input { margin: 2px 0 0; accent-color: var(--pn-danger); }
.pn-import-foot { justify-content: space-between !important; }
.pn-settings { display: flex; flex-direction: column; gap: 16px; color: var(--pn-text); max-width: 680px; font-size: 14px; line-height: 20px; }
.pn-settings-card { border: 1px solid var(--pn-border); border-radius: 12px; background: var(--pn-layer); padding: 16px; }
.pn-settings-card h3 { margin: 0 0 6px; font-size: 14px; line-height: 20px; font-weight: 600; }
.pn-settings-text { margin: 0 0 10px; color: var(--pn-text-2); font-size: 13px; }
.pn-settings-meta { margin: 0 0 12px; color: var(--pn-text-3); font-size: 12px; font-variant-numeric: tabular-nums; }
.pn-settings-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.pn-settings-foot { display: flex; align-items: center; gap: 6px; margin: 12px 0 0; color: var(--pn-text-3); font-size: 11px; line-height: 16px; }
.pn-about-head { display: flex; align-items: center; gap: 10px; margin: 4px 0 10px; }
.pn-about-logo { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 11px; background: var(--pn-layer-2); color: var(--pn-text); }
.pn-about-names { display: flex; flex-direction: column; gap: 1px; }
.pn-about-names strong { font-size: 14px; font-weight: 600; }
.pn-about-names span { color: var(--pn-text-3); font-size: 11px; }
.pn-copyright { margin: 4px 0 0; color: var(--pn-text-3); font-size: 11px; }
.pn-toasts { position: fixed; right: 16px; bottom: 16px; z-index: 1400; display: flex; flex-direction: column; gap: 8px; width: min(360px, calc(100vw - 32px)); }
.pn-toast { display: flex; align-items: flex-start; gap: 8px; padding: 10px 10px 10px 12px; border: 1px solid var(--pn-border-strong); border-radius: 10px; background: var(--pn-overlay); color: var(--pn-text); box-shadow: 0 10px 30px rgba(0, 0, 0, .4); font-size: 13px; line-height: 18px; }
.pn-toast-text { flex: 1; min-width: 0; }
.pn-toast-error { border-color: color-mix(in srgb, var(--pn-danger) 55%, var(--pn-border)); }
.pn-toast-action { flex: none; border: 0; background: transparent; color: var(--pn-link); cursor: pointer; padding: 0 2px; font-size: 12px; }
.pn-toast-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--pn-text-3); cursor: pointer; }
.pn-toast-close:hover { background: var(--pn-layer-2); color: var(--pn-text); }
.pn-visually-hidden, .pn-sr { position: absolute !important; width: 1px !important; height: 1px !important; padding: 0 !important; margin: -1px !important; overflow: hidden !important; clip: rect(0 0 0 0) !important; white-space: nowrap !important; border: 0 !important; }
.pn-panel-icon { display: block; }
@media (max-width: 768px) {
  .pn-action-copy { width: auto; }
  .pn-view-foot-row > .pn-btn { flex: 1; min-width: 0; }
  .pn-btn-long { display: none; }
  .pn-btn-short { display: inline; }
  .pn-view-foot-row > .pn-btn-ghost:last-child { margin-left: 0; }
  .pn-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pn-settings-diff-head, .pn-settings-diff-row { grid-template-columns: minmax(96px, 1fr) minmax(0, 1fr) minmax(0, 1fr); }
}
@container (max-width: 640px) {
  .pn-container { padding: 14px 12px 40px; }
  .pn-title { font-size: 18px; }
  .pn-toolbar { height: auto; padding: 10px 0; flex-direction: column; align-items: stretch; }
  .pn-seg { width: 100%; }
  .pn-seg-btn { flex: 1; }
  .pn-select { width: 100%; min-width: 0; }
  .pn-select-wrap { width: 100%; }
  .pn-grid { grid-template-columns: 1fr; }
  .pn-card-date { display: none; }
  .pn-btn-label { display: none; }
  .pn-header .pn-btn-primary { padding: 0 10px; }
}
@container (max-width: 420px) {
  .pn-view-foot-row { flex-direction: column; align-items: stretch; }
  .pn-view-foot .pn-btn { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .pn-root *, .pn-overlay *, .pn-toasts *, .pn-settings * { animation-duration: .001ms !important; transition-duration: .001ms !important; }
}
`;


      module.exports = { name: name, inject: inject, apply: apply };
      if (typeof globalThis !== 'undefined' && globalThis.__PROMT_NOTES_TEST__) {
        module.exports.__test = {
          previewBody: previewBody,
          validateBackupFile: validateBackupFile,
          importFailureCodes: importFailureCodes,
          settingsDiffRows: settingsDiffRows,
          previewImport: previewImport,
          normalizeSettings: normalizeSettings,
          PREVIEW_CHARS: PREVIEW_CHARS,
          LIMITS: LIMITS,
          MESSAGES: MESSAGES,
        };
      }
      return module.exports;
    },
  });
})();
