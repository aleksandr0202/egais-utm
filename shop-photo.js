/* ЕГАИС Cloud — загрузка картинки товара ФАЙЛОМ (вместо ссылки).
   Подключается сам из last-order.js рядом с shop.js.
   Поле «Ссылка на картинку» в админке превращается в кнопку «Выбрать фото»:
   картинка сжимается в canvas (до 1400 px, JPEG 0.9) и кладётся в поле #spImage
   как data:URL — shop.js отправляет его в saveProduct, а Code.gs сохраняет
   файл на Google Диск и пишет в таблицу ссылку.

   ВАЖНО: в Code.gs поле image теперь принимает и data:URL (его сохраняет
   saveImageToDrive_), а в таблице лежит короткая ссылка на файл. */
(function () {
  'use strict';

  if (window.__shopPhotoStarted) return;
  window.__shopPhotoStarted = true;

  var MAX_SIDE = 1400;
  var QUALITY = 0.9;

  function $(id) { return document.getElementById(id); }

  /* Сжать картинку в JPEG data:URL */
  function compress(file, cb) {
    try {
      var img = new Image();
      var url = URL.createObjectURL(file);

      img.onload = function () {
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        if (w > MAX_SIDE || h > MAX_SIDE) {
          var k = Math.min(MAX_SIDE / w, MAX_SIDE / h);
          w = Math.max(1, Math.round(w * k));
          h = Math.max(1, Math.round(h * k));
        }
        var c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        var data = '';
        try { data = c.toDataURL('image/jpeg', QUALITY); } catch (e) { data = ''; }
        URL.revokeObjectURL(url);
        cb(data, w, h);
      };

      img.onerror = function () {
        URL.revokeObjectURL(url);
        cb('', 0, 0);
      };

      img.src = url;
    } catch (e) {
      cb('', 0, 0);
    }
  }

  function build() {
    var input = $('spImage');
    if (!input || $('spPhotoBox')) return;

    /* прячем старое текстовое поле «Ссылка на картинку» и его подпись */
    var lbl = input.previousElementSibling;
    if (lbl && lbl.tagName === 'LABEL') lbl.style.display = 'none';
    input.style.display = 'none';

    var box = document.createElement('div');
    box.id = 'spPhotoBox';
    box.style.margin = '10px 0 0';
    box.innerHTML = '' +
      '<div class="field-label">Картинка товара</div>' +
      '<div style="display:flex;gap:8px;align-items:stretch">' +
        '<label class="btn btn-ghost btn-sm" style="flex:1;margin:0;cursor:pointer;min-height:46px">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="margin-right:8px"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.4"/></svg>' +
          'Выбрать фото' +
          '<input type="file" id="spPhotoFile" accept="image/*" style="display:none">' +
        '</label>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="spPhotoClear" style="flex:none;margin:0;min-height:46px">Убрать</button>' +
      '</div>' +
      '<div id="spPhotoPrev" style="display:none;margin-top:10px">' +
        '<img id="spPhotoImg" alt="" style="max-width:100%;max-height:170px;display:block;border-radius:12px;border:1px solid var(--border);box-shadow:0 4px 14px rgba(16,42,76,.14)">' +
        '<div id="spPhotoName" class="field-hint" style="margin:6px 0 0"></div>' +
      '</div>' +
      '<p class="refresh-note" id="spPhotoNote" aria-live="polite" style="margin:8px 0 0"></p>';

    input.parentNode.insertBefore(box, input.nextSibling);

    var file   = box.querySelector('#spPhotoFile');
    var clear  = box.querySelector('#spPhotoClear');
    var prev   = box.querySelector('#spPhotoPrev');
    var img    = box.querySelector('#spPhotoImg');
    var nameEl = box.querySelector('#spPhotoName');
    var note   = box.querySelector('#spPhotoNote');

    function setNote(t, ok) {
      note.textContent = t || '';
      note.style.color = ok ? '#1a8f45' : '#c62828';
    }

    function showPrev(src, text) {
      if (!src) { prev.style.display = 'none'; img.removeAttribute('src'); nameEl.textContent = ''; return; }
      img.src = src;
      prev.style.display = 'block';
      nameEl.textContent = text || '';
    }

    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;

      if (f.type && f.type.indexOf('image/') !== 0) {
        setNote('Это не картинка — выберите файл JPEG, PNG или WebP.', false);
        file.value = '';
        return;
      }

      setNote('Готовим фото…', true);

      compress(f, function (data, w, h) {
        file.value = '';
        if (!data) { setNote('Не удалось обработать картинку. Попробуйте другой файл.', false); return; }

        /* data:URL кладём в скрытое поле — shop.js отправит его в saveProduct */
        input.value = data;
        showPrev(data, 'Фото ' + w + ' × ' + h + ' · ' + Math.round(data.length / 1024) + ' КБ');
        setNote('Фото выбрано. Нажмите «Добавить товар» или «Сохранить изменения».', true);
      });
    });

    clear.addEventListener('click', function () {
      input.value = '';
      showPrev('');
      setNote('Фото убрано.', true);
    });

    /* синхронизация превью с полем: shop.js заполняет его при редактировании
       и очищает после сохранения товара */
    setInterval(function () {
      var v = String(input.value || '').trim();
      if (!v) {
        if (prev.style.display !== 'none') showPrev('');
        return;
      }
      if (v.indexOf('data:image/') === 0) {
        if (img.getAttribute('src') !== v) showPrev(v, nameEl.textContent || 'Новое фото');
        return;
      }
      if (img.getAttribute('src') !== v) showPrev(v, 'Текущая картинка товара');
    }, 900);
  }

  function watchAdmin() {
    var panel = $('adminPanel');
    if (!panel) return;

    var check = function () {
      if (!panel.classList.contains('hidden')) build();
    };
    check();

    try {
      var obs = new MutationObserver(check);
      obs.observe(panel, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}

    /* форма магазина может строиться чуть позже — подстрахуемся таймером */
    setInterval(check, 1200);
  }

  function start() {
    watchAdmin();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
