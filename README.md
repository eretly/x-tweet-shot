# X — Скриншот поста

Расширение для Chrome (Manifest V3), которое добавляет пункт **«Скриншот поста»** в меню любого поста на X / Twitter.  
Делает **настоящий нативный снимок** прямо с экрана (1:1 со шрифтом `TwitterChirp`, иконками, переводом, эмодзи, цитатами и медиа — без перерисовки через `html2canvas`) и сразу кладёт PNG в буфер обмена (`Ctrl+V`).

> **Note:** Interface and docs are in Russian. It works fine on any locale if you match your menu text in `CFG.shareRe` / `CFG.moreRe` (PRs with translations are welcome).

---
<img width="745" height="320" alt="image" src="https://github.com/user-attachments/assets/074bbed7-d694-4cf1-9b48-ed7c6545ab25" />

## Установка (30 секунд)

### Из релиза (самый простой способ)
1. Скачай `x-tweet-shot-v1.5.4.zip` из раздела **Releases**.
2. Распакуй архив в любую папку (внутри сразу лежат `manifest.json`, `background.js`, `content.js`).
3. Открой `chrome://extensions` и включи **Режим разработчика** (Developer mode).
4. Нажми **Загрузить распакованное расширение** (Load unpacked) и выбери папку с файлами.
5. Обнови вкладку X / Twitter (`F5`).

### Из исходников
1. Склонируй репозиторий.
2. В `chrome://extensions` нажми **Load unpacked** и выбери папку `extension/`.

---

## Как пользоваться

1. На любом посте в ленте или на странице поста нажми **три точки** или **«Поделиться»**.
2. Выбери **«Скриншот поста»**.
3. Появится тост *«Готово — скриншот в буфере»* — вставляй куда угодно через `Ctrl+V`.

Если браузер не дал записать в буфер напрямую, откроется превью с кнопками **«Скопировать в буфер»** и **«Скачать PNG»**.

---

## Что умеет

- **100% нативный рендер** через `chrome.tabs.captureVisibleTab` — никаких `html2canvas`, CDN и перерисованных шрифтов.
- **Склейка длинных постов** с учётом лимита Chrome (`captureVisibleTab` max 2 вызова в секунду).
- **Чистый обрез по блоку поста** — автоматически подстраивается под старый и новый дизайн X (отступы внутри или снаружи `<article>`).
- **Скрытие плавающих элементов** на время снимка:
  - верхняя шапка (`← Твитнуть`, `TopNavBar`);
  - вкладки ленты (`Для вас / Читаю / Новости`);
  - плашка *«добавил(а) публикацию»* (`[data-top-chrome-follow]`);
  - нижние плавающие бары и диалоги.
- **Работает с новым меню X** (`data-slot="xds-menu-item"`).
- **Автономность** — никаких внешних запросов и зависимостей.

---

## Структура проекта

```text
x-tweet-shot/
├─ extension/             ← готовое расширение для Chrome (Load unpacked)
│  ├─ manifest.json
│  ├─ background.js       ← service worker (captureVisibleTab)
│  └─ content.js          ← собран из src/core.js
├─ src/
│  ├─ core.js             ← основной код
│  └─ header.user.js      ← метаданные (legacy)
├─ build.ps1              ← пересборка из src/
├─ LICENSE                ← MIT
└─ README.md
```

После правок в `src/core.js`:

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

---

## Настройки (`CFG` в начале `src/core.js`)

| Ключ | По умолчанию | Описание |
|---|---|---|
| `label` | `Скриншот поста` | Текст пункта меню |
| `insertIndex` | `1` | Позиция в меню (0 — первым, 1 — вторым и т. д.) |
| `closeMenu` | `true` | Закрывать меню после клика |
| `debug` | `false` | Логи в консоль |
| `shareRe` / `moreRe` | RU + EN | Регулярки для распознавания меню поста |

---

## Лицензия

[MIT](LICENSE)

---

## English Overview

**x-tweet-shot** is a lightweight, zero-dependency **Chrome extension (Manifest V3)** that adds a one-click screenshot button directly inside any X / Twitter post menu (both the share dropdown and the `...` menu).

- **Native 1:1 pixel capture** via `chrome.tabs.captureVisibleTab` — real `TwitterChirp` fonts, crisp SVG icons, emojis, quotes, and translations. No `html2canvas`, no DOM re-rendering, no CDN requests.
- **Instant copy to clipboard** (PNG) with a fallback preview/download dialog.
- **Long tweet stitching** respecting Chrome's `captureVisibleTab` rate limit (2 calls/sec).
- **Clean crop** around the tweet block (handles both old and new X layouts, including `data-slot="xds-menu-item"`).
- **Auto-hides sticky overlays** while capturing (top bar, timeline tabs, "new posts" pill `[data-top-chrome-follow]`, floating bottom bars).

### Note on Language
The UI and documentation are currently in Russian. You can change the menu label and matching regexes (`CFG.label`, `CFG.shareRe`, `CFG.moreRe`) in `src/core.js` and rebuild with `build.ps1`. Pull requests with English/other translations are welcome.

### Quick Install
1. Download `x-tweet-shot-v1.5.4.zip` from **Releases** and extract it (the archive contains `manifest.json`, `background.js`, and `content.js` directly at the root).
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the extracted folder.
3. Reload X / Twitter (`F5`).

### Keywords
Chrome extension, X screenshot, Twitter screenshot, tweet to PNG, tweet screenshot to clipboard, Manifest V3, captureVisibleTab, no html2canvas, скриншот поста X, скриншот твита в буфер обмена.

### License
[MIT](LICENSE)
