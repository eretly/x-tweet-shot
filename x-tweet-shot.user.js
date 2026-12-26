// ==UserScript==
// @name         X — Скриншот поста в буфер
// @name:en      X — Tweet Shot
// @namespace    tweet-shot
// @version      1.1.0
// @description  Добавляет в меню поста пункт «Скриншот поста»: рендерит пост в PNG (как он выглядит на странице) и копирует картинку в буфер обмена
// @author       R
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @noframes
// @require      https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js
// @grant        none
// ==/UserScript==

/* =========================================================================
   X / Twitter — Tweet Shot
   Добавляет в меню поста пункт «Скриншот поста»: делает нативный снимок поста
   (1:1 как на экране, со всеми оригинальными шрифтами и элементами)
   и кладёт PNG в буфер обмена.
   ========================================================================= */
(() => {
  'use strict';

  if (window.__tweetShotInstalled) return;
  window.__tweetShotInstalled = true;

  /* ------------------------------- настройки ----------------------------- */
  const CFG = {
    label: 'Скриншот поста',     // текст пункта в меню
    insertIndex: 1,              // 0 — первым, 1 — вторым, 2 — третьим…
    closeMenu: true,             // закрывать меню после клика
    debug: false,
    shareRe: /(копировать ссылку|copy link)/i,
    moreRe: /(не интересует|not interested|отписаться|unfollow|заблокировать|пожаловаться на пост|report this post)/i,
  };

  // иконка «камера» контуром (Lucide, 24×24) — по весу как иконки X
  const ICON_PATHS = [
    'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z',
    'M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ];
  const NS = 'http://www.w3.org/2000/svg';

  const log = (...a) => { if (CFG.debug) console.log('%c[TweetShot]', 'color:#1d9bf0;font-weight:600', ...a); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((resolve) => {
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(fin);
    setTimeout(fin, 48);
  });

  /* -------------------------------- утилиты ------------------------------- */
  function isElement(n) { return n && n.nodeType === 1; }

  function isVisibleColor(c) {
    if (!c || c === 'transparent') return false;
    const m = /^rgba?\(([^)]+)\)$/i.exec(c);
    if (!m) return false;
    const p = m[1].split(',').map((v) => parseFloat(v));
    if (p.length === 4 && p[3] < 0.9) return false;
    return true;
  }

  function themeBg(el) {
    for (let n = el; isElement(n); n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor;
      if (isVisibleColor(c)) return c;
    }
    for (const n of [document.body, document.documentElement]) {
      if (!n) continue;
      const c = getComputedStyle(n).backgroundColor;
      if (isVisibleColor(c)) return c;
    }
    return matchMedia('(prefers-color-scheme: light)').matches ? 'rgb(255,255,255)' : 'rgb(0,0,0)';
  }

  /* --------------------------------- toast -------------------------------- */
  function toast(text) {
    const el = document.createElement('div');
    el.setAttribute('data-tshot', 'note');
    el.textContent = text;
    el.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:28px', 'transform:translateX(-50%)',
      'z-index:2147483647', 'padding:11px 18px', 'border-radius:999px',
      'font:500 14px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif',
      'color:#fff', 'background:rgba(15,20,25,.94)', 'box-shadow:0 10px 30px rgba(0,0,0,.45)',
      'pointer-events:none', 'white-space:nowrap', 'max-width:86vw', 'overflow:hidden',
      'text-overflow:ellipsis', 'opacity:0', 'transition:opacity .16s ease',
    ].join(';');
    (document.body || document.documentElement).appendChild(el);
    setTimeout(() => { el.style.opacity = '1'; }, 16);

    const api = {
      set(t, error) {
        el.textContent = t;
        el.style.background = error ? 'rgba(244,33,46,.95)' : 'rgba(15,20,25,.94)';
      },
      finish(t, error) {
        api.set(t, error);
        setTimeout(api.remove, error ? 4200 : 1800);
      },
      remove() {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 220);
      },
    };
    return api;
  }

  /* ------------------------------ превью/файл ----------------------------- */
  function tweetFilename(article) {
    const link = article.querySelector('a[href*="/status/"]');
    const m = link && /\/status\/(\d+)/.exec(link.getAttribute('href') || '');
    const userLink = article.querySelector('[data-testid="User-Name"] a[href^="/"]');
    const who = (userLink && userLink.getAttribute('href') || '').replace(/\//g, '');
    return `x-${who || 'post'}-${m ? m[1] : Date.now()}.png`;
  }

  function showPreview(blob, filename) {
    const url = URL.createObjectURL(blob);
    const box = document.createElement('div');
    box.setAttribute('data-tshot', 'preview');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:rgba(0,0,0,.74);font:500 14px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#e7e9ea;';

    const img = new Image();
    img.src = url;
    img.alt = 'Скриншот поста';
    img.style.cssText = 'max-width:min(92vw,1200px);max-height:68vh;border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,.6);background:#000;';

    const hint = document.createElement('div');
    hint.textContent = 'Автокопирование не сработало — нажми кнопку ниже';
    hint.style.cssText = 'opacity:.65;font-weight:400;';

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center;';

    const mkBtn = (text, primary, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = [
        'font:600 14px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif',
        'padding:10px 18px', 'border-radius:999px', 'cursor:pointer',
        primary ? 'background:#1d9bf0;color:#fff;border:0' : 'background:transparent;color:#e7e9ea;border:1px solid rgba(255,255,255,.35)',
      ].join(';');
      b.addEventListener('click', onClick);
      return b;
    };

    const close = () => { box.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };

    bar.appendChild(mkBtn('Скопировать в буфер', true, async () => {
      hint.textContent = 'Копирую…';
      hint.style.color = '';
      const ok = await tryClipboard(blob);
      if (ok) { close(); toast('Готово — скриншот в буфере').finish('Готово — скриншот в буфере'); }
      else { hint.textContent = 'Браузер не дал доступ к буферу — скачай файл'; hint.style.color = '#f4212e'; }
    }));
    bar.appendChild(mkBtn('Скачать PNG', false, () => {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
    }));
    bar.appendChild(mkBtn('Закрыть', false, close));

    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    document.addEventListener('keydown', onKey, true);
    box.append(img, hint, bar);
    (document.body || document.documentElement).appendChild(box);
  }

  async function tryClipboard(data) {
    try {
      if (!navigator.clipboard || !window.ClipboardItem) return false;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': data })]);
      return true;
    } catch (e) { log('clipboard.write', e); return false; }
  }

  /* ------------------------------ границы твита ---------------------------- */
  function getTweetBounds(article) {
    const artRect = article.getBoundingClientRect();
    const cs = getComputedStyle(article);
    const padLeft = parseFloat(cs.paddingLeft) || 0;
    const padTop = parseFloat(cs.paddingTop) || 0;

    const avatar = article.querySelector('[data-testid^="UserAvatar-Container"], img[src*="profile_images"]');
    const social = article.querySelector('[data-testid="socialContext"]');
    const topEl = social || avatar;

    // В старом дизайне отступы (12px 16px) были внутри <article>, в новом — снаружи.
    // Если внутри <article> отступов нет, расширяем рамку до краёв колонки (не цепляя серые границы).
    const innerLeftGap = avatar ? (avatar.getBoundingClientRect().left - artRect.left) : padLeft;
    const innerTopGap = topEl ? (topEl.getBoundingClientRect().top - artRect.top) : padTop;

    const addX = innerLeftGap < 8 ? 14 : 0;
    const addTop = innerTopGap < 6 ? 10 : 0;

    const top = Math.floor(artRect.top) - addTop;
    const left = Math.floor(artRect.left) - addX;
    const right = Math.ceil(artRect.right) + addX;

    const groups = Array.from(article.querySelectorAll('[role="group"], .actions'));
    const actionBar = groups.length ? groups[groups.length - 1] : null;

    let bottom = Math.floor(artRect.bottom);
    if (actionBar) {
      const barRect = actionBar.getBoundingClientRect();
      if (barRect.height > 5) {
        const innerBottomGap = artRect.bottom - barRect.bottom;
        bottom = innerBottomGap >= 6
          ? Math.min(bottom, Math.floor(barRect.bottom + 12))
          : Math.floor(barRect.bottom + 10);
      }
    }

    return {
      left: left,
      top: top,
      right: right,
      bottom: bottom,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top),
    };
  }

  function getTopStickyHeight(article) {
    let maxBottom = 0;
    const artRect = article ? article.getBoundingClientRect() : null;
    try {
      const known = [
        '[role="tablist"]',
        '[data-testid="ScrollSnap-List"]',
        '[data-testid="app-bar-back"]',
        '[data-testid="TopNavBar"]',
        'nav[aria-label]',
      ];
      for (const sel of known) {
        document.querySelectorAll(sel).forEach((el) => {
          let p = el;
          for (let i = 0; i < 6 && p && p !== document.body; i++, p = p.parentElement) {
            const cs = getComputedStyle(p);
            if (cs.position === 'sticky' || cs.position === 'fixed') {
              const r = p.getBoundingClientRect();
              if (r.top <= 10 && r.bottom > maxBottom && r.bottom < 150) {
                maxBottom = r.bottom;
              }
              break;
            }
          }
          const r = el.getBoundingClientRect();
          if (r.top <= 10 && r.bottom > maxBottom && r.bottom < 150) {
            maxBottom = r.bottom;
          }
        });
      }
    } catch (e) {}
    return maxBottom;
  }

  function hideStickyOverlays(article) {
    const hidden = [];
    const artRect = article ? article.getBoundingClientRect() : null;

    const hideEl = (el) => {
      if (!isElement(el) || (article && (el.contains(article) || article.contains(el)))) return;
      // Трогаем только элементы в колонке твита (боковые меню не мерцают)
      if (artRect) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          const overlapsX = (r.left < artRect.right - 10) && (r.right > artRect.left + 10);
          if (!overlapsX) return;
        }
      }
      const prev = el.style.visibility;
      el.style.visibility = 'hidden';
      hidden.push(() => { el.style.visibility = prev; });
    };

    try {
      // 1. Плавающие шапки над колонкой твита ("Для вас / Читаю", "← Твитнуть", "добавил(а) публикацию")
      const knownHeaders = [
        '[role="tablist"]',
        '[data-testid="ScrollSnap-List"]',
        '[data-testid="TopNavBar"]',
        '[data-testid="app-bar-back"]',
        'nav[aria-label]',
        '[data-top-chrome-follow]',
        '[data-testid="FloatingBottomBar"]',
        '[data-testid="sheetDialog"]',
        '[data-testid="BottomBar"]',
      ];
      document.querySelectorAll(knownHeaders.join(',')).forEach((el) => {
        let p = el;
        for (let i = 0; i < 6 && p && p !== document.body; i++, p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.position === 'sticky' || cs.position === 'fixed') {
            hideEl(p);
            break;
          }
        }
        hideEl(el);
      });

      // 2. Сканируем элементы внутри центральной колонки primaryColumn на sticky/fixed вверху
      const primaryCol = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main');
      if (primaryCol) {
        const candidateTags = primaryCol.querySelectorAll('div, nav, header');
        for (const el of candidateTags) {
          const r = el.getBoundingClientRect();
          if (r.top <= 10 && r.bottom > 20 && r.bottom < 150 && r.width > 150) {
            const cs = getComputedStyle(el);
            if (cs.position === 'sticky' || cs.position === 'fixed') {
              hideEl(el);
            }
          }
        }
      }
    } catch (e) {}

    return () => hidden.forEach((restore) => restore());
  }

  /* ------------------------- захват экрана (расширение) -------------------- */
  let realApi = null;

  function detectRealApi() {
    if (realApi) return Promise.resolve({ api: realApi, error: null });
    return new Promise((resolve) => {
      let done = false;
      const fin = (api, err) => {
        if (!done) {
          done = true;
          if (api) realApi = api;
          resolve({ api, error: err || null });
        }
      };
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
          return fin(null, 'работает без фонового скрипта расширения');
        }
        if (!chrome.runtime.id) {
          return fin(null, 'расширение не подключено к контексту страницы');
        }
        let responded = false;
        chrome.runtime.sendMessage({ type: 'tshot-ping' }, (r) => {
          responded = true;
          if (chrome.runtime.lastError) {
            const m = chrome.runtime.lastError.message || '';
            log('detectRealApi ping lastError:', m);
            return fin(null, 'Service Worker не ответил (' + m + '). Перезагрузи расширение');
          }
          if (r && r.ok) {
            fin(chrome.runtime, null);
          } else {
            fin(null, 'некорректный ответ от Service Worker');
          }
        });
        setTimeout(() => {
          if (!responded) {
            fin(null, 'таймаут ожидания Service Worker');
          }
        }, 2500);
      } catch (e) { fin(null, String((e && e.message) || e)); }
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('не декодировалась картинка'));
      img.src = src;
    });
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas.toBlob вернул null'))), 'image/png');
    });
  }

  // Снимаем синюю подсветку с нажатой кнопки в меню твита
  function neutralizeLive(article) {
    const btns = article.querySelectorAll('[aria-haspopup="menu"]');
    if (!btns.length) return () => {};
    const els = [];
    btns.forEach((btn) => {
      els.push(btn, ...btn.querySelectorAll('*'));
    });
    const uniqueEls = Array.from(new Set(els));
    const saved = uniqueEls.map((el) => el.getAttribute('style'));
    uniqueEls.forEach((el) => {
      el.style.backgroundColor = 'transparent';
      el.style.backgroundImage = 'none';
      el.style.boxShadow = 'none';
    });
    return () => uniqueEls.forEach((el, i) => {
      if (saved[i] == null) el.removeAttribute('style');
      else el.setAttribute('style', saved[i]);
    });
  }

  async function captureReal(article) {
    const { api, error: apiErr } = await detectRealApi();
    if (!api) throw new Error(apiErr || 'фоновый скрипт недоступен');

    const grab = () => new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'tshot-grab' }, (r) => {
          if (chrome.runtime.lastError) return resolve({ error: chrome.runtime.lastError.message });
          if (!r) return resolve({ error: 'пустой ответ от фонового скрипта' });
          if (r.error) return resolve({ error: r.error });
          resolve(r);
        });
      } catch (e) { resolve({ error: String((e && e.message) || e) }); }
    });

    const bounds = getTweetBounds(article);
    if (!bounds || bounds.width < 10 || bounds.height < 10) {
      throw new Error('не удалось определить границы твита');
    }

    const rootScrollStyle = document.documentElement.style.scrollBehavior;
    const bodyScrollStyle = document.body.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    document.body.style.scrollBehavior = 'auto';

    // Прячем плавающие шапки до снимка
    const restoreSticky = hideStickyOverlays(article);

    try {
      const viewH = window.innerHeight;
      const clientW = document.documentElement.clientWidth || window.innerWidth;
      const inset = 0;

      // 1) Пост целиком виден на экране — делаем моментальный снимок без скролла
      if (bounds.top >= 0 && bounds.bottom <= viewH) {
        const shot = await grab();
        if (!shot.dataUrl) throw new Error('captureVisibleTab: ' + (shot.error || 'нет кадра'));
        const img = await loadImage(shot.dataUrl);
        const scale = (img.width / clientW) || (window.devicePixelRatio || 1);

        const sx = Math.max(0, Math.round((bounds.left + inset) * scale));
        const sy = Math.max(0, Math.round((bounds.top + inset) * scale));
        const sw = Math.min(Math.round((bounds.width - inset * 2) * scale), img.width - sx);
        const sh = Math.min(Math.round((bounds.height - inset * 2) * scale), img.height - sy);

        if (sw > 10 && sh > 10) {
          const out = document.createElement('canvas');
          out.width = sw;
          out.height = sh;
          out.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          return out;
        }
      }

      const docTop = Math.round(bounds.top + window.scrollY);
      const docBottom = Math.round(bounds.bottom + window.scrollY);
      const targetH = Math.max(1, docBottom - docTop);
      const targetW = Math.round(bounds.width);

      // Ставим верхушку твита ровно к верхнему краю вьюпорта
      if (Math.abs(window.scrollY - docTop) > 1) {
        window.scrollTo(0, docTop);
        await frame();
        await frame();
      }

      const firstBounds = getTweetBounds(article);
      const firstShot = await grab();
      if (!firstShot.dataUrl) throw new Error('captureVisibleTab: ' + (firstShot.error || 'нет кадра'));
      const firstImg = await loadImage(firstShot.dataUrl);

      const scale = (firstImg.width / clientW) || (window.devicePixelRatio || 1);

      const outW = Math.max(1, Math.round((targetW - inset * 2) * scale));
      const outH = Math.max(1, Math.round((targetH - inset * 2) * scale));

      const out = document.createElement('canvas');
      out.width = outW;
      out.height = outH;
      const ctx = out.getContext('2d');

      // Фиксированные координаты X и ширины для ВСЕХ слайсов (исключает сдвиг на 2-3px)
      const fixedSx = Math.max(0, Math.round((firstBounds.left + inset) * scale));
      const fixedSw = Math.min(outW, firstImg.width - fixedSx);

      // 2) Если пост помещается по высоте в один экран:
      if (targetH <= viewH) {
        const sy = Math.max(0, Math.round((firstBounds.top + inset) * scale));
        const sh = Math.min(outH, firstImg.height - sy);
        ctx.drawImage(firstImg, fixedSx, sy, fixedSw, sh, 0, 0, fixedSw, sh);
        return out;
      }

      // 3) Длинный пост (выше высоты экрана):
      // Срез первого кадра делаем с запасом в 60px от нижнего края экрана
      const firstSliceH = Math.min(targetH, Math.max(20, viewH - firstBounds.top - 60));
      const sy1 = Math.max(0, Math.round((firstBounds.top + inset) * scale));
      const dy1 = 0;
      const sh1 = Math.round(firstSliceH * scale);
      ctx.drawImage(firstImg, fixedSx, sy1, fixedSw, sh1, 0, dy1, fixedSw, sh1);

      let yCovered = firstSliceH;
      let safetyCounter = 0;

      while (yCovered < targetH && safetyCounter++ < 12) {
        const remainingH = targetH - yCovered;
        const nextScrollY = Math.max(0, Math.round(docTop + yCovered - 50));

        window.scrollTo(0, nextScrollY);
        await frame();
        await frame();

        // Защита от лимита Chrome MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (макс 2 вызова в секунду)
        await sleep(550);

        const nextShot = await grab();
        if (!nextShot.dataUrl) throw new Error('captureVisibleTab (склейка): ' + (nextShot.error || 'нет кадра'));
        const nextImg = await loadImage(nextShot.dataUrl);

        const curBounds = getTweetBounds(article);
        const curY = curBounds.top + inset + yCovered;
        const availableH = Math.max(0, viewH - curY);
        const sliceH = Math.min(remainingH, availableH);

        if (sliceH > 0) {
          const sy = Math.max(0, Math.round(curY * scale));
          const dy = Math.round(yCovered * scale);
          const sh = Math.min(Math.round((yCovered + sliceH) * scale) - dy, nextImg.height - sy);

          if (sh > 0) {
            ctx.drawImage(nextImg, fixedSx, sy, fixedSw, sh, 0, dy, fixedSw, sh);
          }
          yCovered += sliceH;
        } else {
          break;
        }
      }

      return out;
    } finally {
      restoreSticky();
      document.documentElement.style.scrollBehavior = rootScrollStyle;
      document.body.style.scrollBehavior = bodyScrollStyle;
    }
  }

  /* ------------------------------- съемка --------------------------------- */
  async function waitMenuClosed(timeout = 400) {
    const visible = () => {
      const m = document.querySelector('[role="menu"]');
      return !!(m && m.getClientRects().length);
    };
    const t0 = performance.now();
    while (visible() && performance.now() - t0 < timeout) await sleep(16);
    if (visible()) hideMenuIfStuck();
    return !visible();
  }

  async function shoot(article) {
    try {
      await waitMenuClosed();
      const restore = neutralizeLive(article);
      let realBlob = null;
      try {
        const real = await captureReal(article);
        if (real) realBlob = await canvasToBlob(real);
      } finally {
        restore();
      }

      if (!realBlob) {
        throw new Error('Не удалось сформировать скриншот');
      }

      if (await tryClipboard(realBlob)) {
        toast('').finish('Готово — скриншот в буфере');
        return;
      }

      showPreview(realBlob, tweetFilename(article));
    } catch (err) {
      console.error('[TweetShot]', err);
      toast('').finish('Ошибка: ' + (err && err.message ? err.message : err), true);
    }
  }

  /* ------------------------------ меню поста ------------------------------ */
  let lastArticle = null;
  const menuArticle = new WeakMap();

  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (!isElement(t)) return;
    const btn = t.closest('[aria-haspopup="menu"]');
    if (!btn) return;
    const art = btn.closest('article[data-testid="tweet"], article[role="article"], article');
    if (art) lastArticle = art;
  }, true);

  function activeArticle() {
    const trig = document.querySelector('[aria-haspopup="menu"][aria-expanded="true"]');
    if (trig) {
      const art = trig.closest('article[data-testid="tweet"], article[role="article"], article');
      if (art) return art;
    }
    return lastArticle && lastArticle.isConnected ? lastArticle : null;
  }

  function closeMenu() {
    const menu = document.querySelector('[role="menu"]');
    if (!menu) return;
    const esc = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
    document.dispatchEvent(new KeyboardEvent('keydown', esc));
    document.dispatchEvent(new KeyboardEvent('keyup', esc));
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function hideMenuIfStuck() {
    document.querySelectorAll('[role="menu"], [data-testid="Dropdown"]').forEach((m) => {
      m.style.display = 'none';
    });
  }

  function onItemClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const menu = e.currentTarget.closest('[role="menu"]');
    const art = (menu && menuArticle.get(menu)) || activeArticle();
    if (menu) {
      menu.style.display = 'none';
      menu.setAttribute('aria-hidden', 'true');
    }
    if (CFG.closeMenu) closeMenu();
    if (!art || !art.isConnected) {
      setTimeout(() => toast('Не нашёл пост — открой меню на самом посте').finish('Не нашёл пост — открой меню на самом посте', true), 60);
      return;
    }
    setTimeout(() => shoot(art), 32);
  }

  function copyStyles(from, to, props) {
    if (!from || !to) return;
    const cs = getComputedStyle(from);
    props.forEach((p) => {
      const v = cs.getPropertyValue(p);
      if (v) to.style.setProperty(p, v);
    });
  }

  function labelLeaf(root) {
    const leafs = Array.from(root.querySelectorAll('span, div')).filter(
      (s) => !s.children.length && s.textContent.trim()
    );
    return leafs[leafs.length - 1] || null;
  }

  function buildItem(tpl) {
    const node = tpl.cloneNode(true);
    node.setAttribute('data-tshot-item', '1');
    node.removeAttribute('id');
    node.removeAttribute('aria-expanded');
    node.removeAttribute('aria-controls');
    node.removeAttribute('data-testid');
    node.setAttribute('aria-label', CFG.label);

    const label = labelLeaf(node);
    if (label) label.textContent = CFG.label;

    copyStyles(labelLeaf(tpl), label, ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'color', 'text-transform', 'font-variant']);
    copyStyles(tpl, node, ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'min-height', 'font-size', 'line-height', 'border-radius']);

    const svg = node.querySelector('svg');
    if (svg) {
      svg.style.fill = 'none';
      svg.style.stroke = 'currentColor';
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('fill', 'none');
      g.setAttribute('stroke', 'currentColor');
      g.setAttribute('stroke-width', '2');
      g.setAttribute('stroke-linecap', 'round');
      g.setAttribute('stroke-linejoin', 'round');
      ICON_PATHS.forEach((d) => {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', d);
        g.appendChild(p);
      });
      svg.replaceChildren(g);
    }

    node.style.setProperty('--tshot-hover', hoverColor());
    node.style.setProperty('--tshot-active', hoverColor(0.06));
    node.addEventListener('click', onItemClick, true);
    return node;
  }

  function hoverColor(alpha) {
    const c = themeBg(document.body);
    const m = /^rgba?\(([^)]+)\)$/i.exec(c);
    const p = m ? m[1].split(',').map(Number) : [0, 0, 0];
    const lum = 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
    const a = alpha == null ? 0.03 : alpha;
    return lum > 128 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
  }

  function injectStyle() {
    if (document.getElementById('tshot-style')) return;
    const s = document.createElement('style');
    s.id = 'tshot-style';
    s.textContent = [
      '[data-tshot-item]{position:relative;cursor:pointer;transition:background-color .12s ease}',
      '[data-tshot-item]:hover{background-color:var(--tshot-hover,rgba(255,255,255,.03))}',
      '[data-tshot-item]:active{background-color:var(--tshot-active,rgba(255,255,255,.06))}',
      '[data-tshot-item]:focus-visible{outline:2px solid #1d9bf0;outline-offset:-2px}',
      '[data-tshot-item] svg{flex:0 0 auto}',
    ].join('');
    (document.head || document.documentElement).appendChild(s);
  }

  function tryInject(menu) {
    if (!(menu instanceof HTMLElement) || !menu.isConnected) return;
    if (menu.querySelector('[data-tshot-item]')) return;

    const items = Array.from(menu.querySelectorAll('[role="menuitem"]'));
    if (!items.length) return;

    const text = menu.textContent || '';
    if (!CFG.shareRe.test(text) && !CFG.moreRe.test(text)) return;

    const art = activeArticle();
    if (!art) return;

    const node = buildItem(items[0]);
    menuArticle.set(menu, art);

    const idx = Math.max(0, CFG.insertIndex | 0);
    const anchor = items[idx] || null;
    if (anchor && anchor.parentElement) anchor.parentElement.insertBefore(node, anchor);
    else items[items.length - 1].parentElement.appendChild(node);

    log('пункт добавлен в меню', menu);
  }

  /* ------------------------------- наблюдатель ---------------------------- */
  const knownMenus = new Set();
  let queued = false;

  function track(node) {
    if (!isElement(node)) return;
    if (node.matches('[role="menu"]')) knownMenus.add(node);
    if (node.querySelectorAll) node.querySelectorAll('[role="menu"]').forEach((m) => knownMenus.add(m));
  }

  function flush() {
    queued = false;
    knownMenus.forEach((m) => {
      if (!m.isConnected) { knownMenus.delete(m); return; }
      tryInject(m);
    });
  }

  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(flush, 0);
  }

  const mo = new MutationObserver((records) => {
    let dirty = false;
    for (const r of records) {
      if (r.type !== 'childList') continue;
      r.removedNodes.forEach((n) => { if (isElement(n) && knownMenus.has(n)) knownMenus.delete(n); });
      r.addedNodes.forEach((n) => { if (isElement(n)) { track(n); dirty = true; } });
    }
    if (dirty || knownMenus.size) schedule();
  });

  function boot() {
    injectStyle();
    mo.observe(document.documentElement, { childList: true, subtree: true });
    document.querySelectorAll('[role="menu"]').forEach(tryInject);
    log('установлен');
  }

  if (document.documentElement) boot();
  else {
    const wait = new MutationObserver(() => {
      if (document.documentElement) { wait.disconnect(); boot(); }
    });
    wait.observe(document, { childList: true, subtree: true });
  }

  window.__tweetShot = { CFG, flush, tryInject, activeArticle, buildItem, themeBg, hoverColor, knownMenus, shoot };
})();
