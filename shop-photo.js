/* ЕГАИС Cloud — загрузка ФОТО товара файлами (несколько штук сразу).
   Подключается сам из last-order.js рядом с shop.js.

   Поле «Ссылка на картинку» (#spImage) и скрытое поле #spImages (JSON-массив)
   прячутся, вместо них — кнопка «Выбрать фото» (multiple) и полоса превью:
   каждое фото можно посмотреть и убрать отдельно.

   Картинки сжимаются в canvas (до 1400 px по длинной стороне, JPEG 0.9) и
   кладутся в #spImages как массив data:URL (или уже готовых ссылок https://).
   shop.js отправляет массив в saveProduct → Shop.gs сохраняет файлы на
   Google Диск (saveImagesToDrive_) и пишет в таблицу JSON-массив ссылок
   в колонку images и первую ссылку в image.

   ВАЖНО: поля description и images понимает Shop.gs (и Code.gs тоже —
   логика магазина там общая). */
(function () {
  'use strict';

  if (window.__shopPhotoStarted) return;
  window.__shopPhotoStarted = true;

  var MAX_SIDE = 1400;
  var QUALITY = 0.9;
  var MAX_FILES = 8;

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

  function readList(input) {
    try {
      var arr = JSON.parse(String(input.value || '[]'));
      return Array.isArray(arr) ? arr.filter(function (x) { return !!x; }) : [];
    } catch (e) { return []; }
  }

  function writeList(input, arr) {
    input.value = JSON.stringify(arr || []);
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
  }

  function build() {
    var hidden = $('spImages');
    var input = $('spImage');
    if (!hidden || !input || $('spPhotoBox')) return;

    /* прячем старое текстовое поле «Ссылка на картинку» и его подпись */
    var lbl = input.previousElementSibling;
    if (lbl && lbl.tagName === 'LABEL') lbl.style.display = 'none';
    input.style.display = 'none';

    var box = document.createElement('div');
    box.id = 'spPhotoBox';
    box.style.margin = '10px 0 0';
    box.innerHTML = '' +
      '<div class="field-label">Фото товара <span style="font-weight:400;opacity:.7">— до ' + MAX_FILES + ' шт.</span></div>' +
      '<div style="display:flex;gap:8px;align-items:stretch">' +
        '<label class="btn btn-ghost btn-sm" style="flex:1;margin:0;cursor:pointer;min-height:46px">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="margin-right:8px"><path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.4"/></svg>' +
          'Выбрать фото' +
          '<input type="file" id="spPhotoFile" accept="image/*" multiple style="display:none">' +
        '</label>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="spPhotoClear" style="flex:none;margin:0;min-height:46px">Убрать все</button>' +
      '</div>' +
      '<div id="spPhotoPrev" style="display:none;margin-top:10px;display:none"></div>' +
      '<div id="spPhotoStrip" style="display:none;margin-top:10px;gap:8px;flex-wrap:wrap"></div>' +
      '<p class="refresh-note" id="spPhotoNote" aria-live="polite" style="margin:8px 0 0"></p>';

    hidden.parentNode.insertBefore(box, hidden.nextSibling);

    var file   = box.querySelector('#spPhotoFile');
    var clear  = box.querySelector('#spPhotoClear');
    var prev   = box.querySelector('#spPhotoPrev');
    var strip  = box.querySelector('#spPhotoStrip');
    var note   = box.querySelector('#spPhotoNote');

    function setNote(t, ok) {
      note.textContent = t || '';
      note.style.color = ok ? '#1a8f45' : '#c62828';
    }

    function isData(u) { return String(u).indexOf('data:image/') === 0; }

    function renderStrip() {
      var list = readList(hidden);
      if (!list.length) {
        strip.style.display = 'none';
        strip.innerHTML = '';
        prev.style.display = 'none';
        return;
      }

      strip.style.display = 'flex';
      strip.innerHTML = list.map(function (u, i) {
        var src = isData(u) ? u : String(u);
        return '' +
          '<span class="sp-ph" data-i="' + i + '" style="position:relative;display:inline-flex;flex-direction:column;align-items:center;gap:4px">' +
            '<img src="' + src.replace(/"/g, '&quot;') + '" alt="Фото ' + (i + 1) + '" style="width:74px;height:74px;object-fit:contain;border-radius:10px;border:1px solid var(--border);background:#fff;padding:2px;box-sizing:border-box">' +
            '<button type="button" class="sp-ph-del" data-del="' + i + '" aria-label="Убрать фото" style="position:absolute;right:-6px;top:-6px;width:24px;height:24px;border-radius:12px;border:1px solid #efc4c4;background:#fff;color:#c62828;font-size:14px;line-height:1;cursor:pointer">✕</button>' +
            (i === 0 ? '<span class="field-hint" style="margin:0;font-size:10px">главное</span>' : '<span class="field-hint" style="margin:0;font-size:10px">' + (i + 1) + '</span>') +
          '</span>';
      }).join('');
    }

    /* держим скрытые поля в согласии: #spImage = первое фото */
    function syncMain() {
      var list = readList(hidden);
      input.value = list.length ? String(list[0]) : '';
      renderStrip();
    }

    strip.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-del]');
      if (!b) return;
      var i = parseInt(b.getAttribute('data-del'), 10);
      var list = readList(hidden);
      if (isNaN(i) || i < 0 || i >= list.length) return;
      list.splice(i, 1);
      writeList(hidden, list);
      syncMain();
      setNote(list.length ? 'Фото убрано. Осталось: ' + list.length + '.' : 'Все фото убраны.', true);
    });

    clear.addEventListener('click', function () {
      writeList(hidden, []);
      syncMain();
      setNote('Все фото убраны.', true);
    });

    /* приход фото из файлового диалога — можно выбрать несколько сразу */
    file.addEventListener('change', function () {
      var files = [];
      var fl = file.files ? Array.prototype.slice.call(file.files) : [];
      for (var i = 0; i < fl.length; i++) {
        var f = fl[i];
        if (f.type && f.type.indexOf('image/') !== 0) {
          setNote('Файл «' + f.name + '» не картинка — пропущен.', false);
          continue;
        }
        files.push(f);
      }
      if (!files.length) { file.value = ''; return; }

      var list = readList(hidden);
      var room = MAX_FILES - list.length;
      if (room <= 0) {
        setNote('Уже выбрано ' + MAX_FILES + ' фото — больше нельзя. Уберите лишние.', false);
        file.value = '';
        return;
      }
      if (files.length > room) {
        setNote('Можно добавить ещё ' + room + ', беру первые ' + room + ' файлов.', false);
        files = files.slice(0, room);
      }

      setNote('Готовим фото…', true);

      var done = 0;
      var added = 0;
      var failed = 0;

      files.forEach(function (f) {
        compress(f, function (data) {
          done++;
          if (data) { list.push(data); added++; }
          else failed++;

          if (done === files.length) {
            file.value = '';
            writeList(hidden, list);
            syncMain();
            if (added) setNote('Добавлено фото: ' + added + (failed ? ', не удалось: ' + failed : '') + '. Нажмите «Добавить товар» или «Сохранить изменения».', true);
            else setNote('Не удалось обработать картинки. Попробуйте другие файлы.', false);
          }
        });
      });
    });

    /* shop.js заполняет #spImages при редактировании и очищает после сохранения */
    hidden.addEventListener('change', function () {
      syncMain();
    });

    renderStrip();
    if (String(hidden.value || '[]') !== '[]') syncMain();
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
