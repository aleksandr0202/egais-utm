/* ЕГАИС Cloud — пункт «Установить ЕГАИС Cloud» в самом низу бокового меню.
   Сайт подключает этот файл сам (см. consent.js).
   APK лежит в корне репозитория: egais-cloud-release.apk

   Особенность: во встроенном браузере Telegram (и других мессенджеров)
   ссылка с атрибутом download ничего не скачивает. Поэтому там пункт меню
   открывает ссылку во внешнем браузере, а если это не вышло — показывает
   подсказку с кнопкой «Открыть в браузере» и копированием ссылки. */

(function () {
  'use strict';

  var APK_FILE = 'egais-cloud-release.apk';
  var APK_NAME = 'egais-cloud-release.apk';
  var BTN_ID   = 'btnInstallApp';
  var HINT_ID  = 'installHint';

  /* 3D-плитка: объёмный градиент, блик, белый смартфон со стрелкой загрузки */
  var ICON =
    '<svg viewBox="0 0 44 44" width="40" height="40" fill="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="icInstBg" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">' +
          '<stop stop-color="#4fe0b5"/>' +
          '<stop offset="1" stop-color="#0f8f80"/>' +
        '</linearGradient>' +
        '<linearGradient id="icInstPhone" x1="0" y1="9" x2="0" y2="35" gradientUnits="userSpaceOnUse">' +
          '<stop stop-color="#ffffff"/>' +
          '<stop offset="1" stop-color="#d3e9ff"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<rect width="44" height="44" rx="12" fill="url(#icInstBg)"/>' +
      '<rect x="14" y="8.5" width="16" height="27" rx="4" fill="url(#icInstPhone)" stroke="#0b6b60" stroke-opacity=".3"/>' +
      '<rect x="19" y="11" width="6" height="1.6" rx=".8" fill="#b9d8ef"/>' +
      '<path d="M22 16v10.5M18.6 23.4L22 26.8l3.4-3.4" stroke="#0f8f80" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M19.2 31.2h5.6" stroke="#0f8f80" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M6.5 12.5C9 6.5 14.5 4 21 3.6" stroke="#fff" stroke-opacity=".4" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';

  /* Абсолютная ссылка на APK: работает и из вложенных страниц */
  function absUrl() {
    try { return new URL(APK_FILE, location.href).href; } catch (e) { return APK_FILE; }
  }

  /* Встроенный браузер Telegram, VK, OK, Instagram и т. п. — там download не работает */
  function isInApp() {
    var ua = navigator.userAgent || '';
    if (window.TelegramWebviewProxy || window.TelegramWebviewProxyProto) return true;
    return /Telegram|TelegramBot|TDesktop|VKAndroidApp|VKClient|OKAndroidApp|Instagram|FBAN|FBAV|WhatsApp|Twitter/i.test(ua);
  }

  function closeDrawer() {
    var drawer = document.getElementById('drawer');
    if (drawer) {
      drawer.classList.add('hidden');
      document.body.classList.remove('modal-open');
    }
  }

  /* Копирование ссылки: Clipboard API, а если недоступен — через textarea */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  /* Подсказка «скачать через браузер» — самодостаточная, со своими стилями */
  function hideHint() {
    var box = document.getElementById(HINT_ID);
    if (box) box.style.display = 'none';
  }

  function showHint() {
    var box = document.getElementById(HINT_ID);

    if (!box) {
      box = document.createElement('div');
      box.id = HINT_ID;
      box.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(6,20,40,.62);';
      box.innerHTML =
        '<div style="max-width:420px;width:100%;background:#fff;border-radius:18px;padding:22px;box-shadow:0 18px 50px rgba(0,0,0,.35);color:#12233f;font-family:inherit;">' +
          '<div style="font-size:18px;font-weight:700;margin:0 0 8px;">Установка приложения</div>' +
          '<p style="margin:0 0 14px;font-size:14px;line-height:1.5;">Внутри Telegram файлы не скачиваются. Откройте ссылку в браузере — приложение скачается сразу.</p>' +
          '<a id="installHintOpen" target="_blank" rel="noopener" style="display:block;text-align:center;padding:13px 16px;border-radius:12px;background:#0f8f80;color:#fff;font-weight:600;text-decoration:none;margin:0 0 10px;">Открыть в браузере</a>' +
          '<button id="installHintCopy" type="button" style="display:block;width:100%;padding:12px 16px;border:1px solid #cdd8e6;border-radius:12px;background:#f5f9ff;color:#12233f;font-size:15px;font-weight:600;margin:0 0 8px;cursor:pointer;">Скопировать ссылку</button>' +
          '<button id="installHintClose" type="button" style="display:block;width:100%;padding:10px 16px;border:0;border-radius:12px;background:transparent;color:#6b7a90;font-size:14px;cursor:pointer;">Закрыть</button>' +
          '<p id="installHintNote" style="margin:8px 0 0;font-size:13px;color:#0f8f80;min-height:18px;"></p>' +
          '<p style="margin:8px 0 0;font-size:12.5px;color:#6b7a90;line-height:1.45;">Или нажмите ⋮ вверху Telegram → «Открыть в браузере».</p>' +
        '</div>';

      document.body.appendChild(box);

      box.querySelector('#installHintOpen').href = absUrl();

      box.querySelector('#installHintCopy').addEventListener('click', function () {
        copyText(absUrl()).then(function (ok) {
          var note = box.querySelector('#installHintNote');
          if (note) {
            note.textContent = ok
              ? 'Ссылка скопирована — вставьте её в браузере.'
              : 'Не удалось скопировать. Нажмите «Открыть в браузере».';
          }
        });
      });

      box.querySelector('#installHintClose').addEventListener('click', hideHint);

      box.addEventListener('click', function (e) {
        if (e.target === box) hideHint();
      });
    }

    box.style.display = 'flex';
  }

  function buildItem() {
    var wrap = document.createElement('div');
    wrap.className = 'drawer-group';
    wrap.id = 'drawerInstallGroup';

    var link = document.createElement('a');
    link.id = BTN_ID;
    link.className = 'drawer-item';
    link.href = absUrl();
    link.style.textDecoration = 'none';

    if (isInApp()) {
      /* В Telegram download не работает — открываем во внешнем браузере */
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
    } else {
      link.setAttribute('download', APK_NAME);
    }

    var row = document.createElement('span');
    row.className = 'drawer-row';

    var ico = document.createElement('span');
    ico.className = 'drawer-ico';
    ico.innerHTML = ICON;

    var label = document.createElement('span');
    label.textContent = 'Установить ЕГАИС Cloud';

    row.appendChild(ico);
    row.appendChild(label);
    link.appendChild(row);

    link.addEventListener('click', function (ev) {
      closeDrawer();

      if (!isInApp()) return;   /* обычный браузер — работает обычное скачивание */

      ev.preventDefault();

      var url = absUrl();
      try { window.open(url, '_blank', 'noopener'); } catch (e) {}

      /* Если браузер не открылся и мы остались на странице — подсказываем */
      setTimeout(function () {
        if (!document.hidden) showHint();
      }, 900);
    });

    wrap.appendChild(link);
    return wrap;
  }

  function init() {
    if (document.getElementById(BTN_ID)) return;
    var nav = document.querySelector('.drawer-nav');
    if (!nav) return;
    nav.appendChild(buildItem());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
