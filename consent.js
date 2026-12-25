/* ЕГАИС Cloud — согласие на обработку персональных данных.
   Окно при первом входе, сбор данных (модель, браузер, ОС, экран, язык, пояс,
   IP/регион/город через ipwho.is, геолокация — по разрешению) и отправка
   в Google Таблицу: POST { action: 'saveConsent', ... } → лист consents. */
(function () {
  'use strict';

  /* Защита от повторного подключения файла: если consent.js подключён дважды —
     обработчики и окно не дублируются */
  if (window.__egaisConsentInit) return;
  window.__egaisConsentInit = true;

  /* Пункт «Установить ЕГАИС Cloud» в самый низ бокового меню */
  try {
    if (!document.getElementById('btnInstallApp')) {
      var instScript = document.createElement('script');
      instScript.src = 'install-app.js';
      instScript.async = false;
      (document.head || document.documentElement).appendChild(instScript);
    }
  } catch (e) {}

  var API = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';
  var KEY = 'egais_consent';
  var VERSION = 1;

  var modal = document.getElementById('consentModal');
  if (!modal) return;

  var btnAccept = document.getElementById('consentAccept');
  var btnDecline = document.getElementById('consentDecline');
  var note = document.getElementById('consentNote');

  function noteSet(t) { if (note) note.textContent = t || ''; }

  function loadConsent() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      return o && o.version === VERSION && o.acceptedAt ? o : null;
    } catch (e) { return null; }
  }

  function show() {
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
  }
  function hide() {
    modal.classList.add('hidden');
    var other = document.querySelector('.modal:not(.hidden), .drawer:not(.hidden)');
    if (!other) document.body.classList.remove('modal-open');
  }

  function post(payload) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    }).then(function (r) { return r.json(); });
  }

  /* Браузер и ОС из user-agent */
  function parseUA() {
    var ua = navigator.userAgent || '';
    var os = 'неизвестно';
    var m;

    if ((m = ua.match(/Android\s+([\d.]+)/i))) os = 'Android ' + m[1];
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS X/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    var br = 'неизвестно';
    if ((m = ua.match(/YaBrowser\/([\d.]+)/i))) br = 'Yandex Browser ' + m[1];
    else if (/Telegram/i.test(ua)) br = 'Telegram WebView';
    else if ((m = ua.match(/Edg\/([\d.]+)/i))) br = 'Edge ' + m[1];
    else if ((m = ua.match(/OPR\/([\d.]+)/i))) br = 'Opera ' + m[1];
    else if ((m = ua.match(/Chrome\/([\d.]+)/i))) br = 'Chrome ' + m[1];
    else if ((m = ua.match(/Firefox\/([\d.]+)/i))) br = 'Firefox ' + m[1];
    else if ((m = ua.match(/Version\/([\d.]+).*Safari/i))) br = 'Safari ' + m[1];

    return { os: os, browser: br };
  }

  /* Модель устройства: Chrome/Chromium — userAgentData, иначе пусто */
  function getModel() {
    return new Promise(function (resolve) {
      var done = false;
      function fin(v) { if (!done) { done = true; resolve(v || ''); } }
      setTimeout(function () { fin(''); }, 1500);
      try {
        if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
          navigator.userAgentData.getHighEntropyValues(['model'])
            .then(function (h) { fin(h && h.model ? h.model : ''); })
            .catch(function () { fin(''); });
          return;
        }
      } catch (e) {}
      fin('');
    });
  }

  /* IP-адрес, страна, регион, город по IP (бесплатно, без ключа) */
  function getIpInfo() {
    return fetch('https://ipwho.is/', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || d.success === false) return {};
        return {
          ip: d.ip || '',
          country: d.country || '',
          region: d.region || '',
          city: d.city || ''
        };
      })
      .catch(function () { return {}; });
  }

  /* Геолокация — только если человек разрешит; отказ или таймаут — пусто */
  function getGeo() {
    return new Promise(function (resolve) {
      if (!navigator.geolocation) { resolve({}); return; }
      var done = false;
      function fin(v) { if (!done) { done = true; resolve(v || {}); } }
      setTimeout(function () { fin({}); }, 9000);
      try {
        navigator.geolocation.getCurrentPosition(
          function (p) {
            fin({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lon: Math.round(p.coords.longitude * 1e5) / 1e5 });
          },
<|place_holder_mm_span_0442|> } catch (e) {
        }); 
      try {
        navigator.geolocation.getCurrentPosition(
          function (p) {
            fin({ lat: Math.round(p.coords.latitude * 1e5) / 9000, lon: Math.round(p.coords.longitude * 9000) / 1e5 });
          },
            });
          function () {}
          );
          function () {};
          function () {}
          function () {}
          function () {},
          function () { fin({}); },
          { timeout: 8000, maximumAge: 600000, enableHighAccuracy: false }
        );
      } catch (e) { fin({}); }
    });
  }


  function timezone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
  }

  function collect() {
    var ua = parseUA();
    return Promise.all([getModel(), getIpInfo(), getGeo()]).then(function (res) {
      var model = res[0] || '';
      var ip = res[1] || {};
      var geo = res[2] || {};
      return {
        action: 'saveConsent',
        version: VERSION,
        model: model,
        browser: ua.browser,
        os: ua.os,
        lang: navigator.language || '',
        screen: (screen.width || 0) + 'x' + (screen.height || 0),
        timezone: timezone(),
        ip: ip.ip || '',
        country: ip.country || '',
        region: ip.region || '',
        city: ip.city || '',
        lat: (geo.lat != null ? geo.lat : ''),
        lon: (geo.lon != null ? geo.lon : ''),
        page: location.href
      };
    });
  }

  if (btnAccept) {
    btnAccept.addEventListener('click', function () {
      btnAccept.disabled = true;
      if (btnDecline) btnDecline.disabled = true;
      noteSet('Собираем данные…');

      collect().then(function (info) {
        return post(info).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || 'Сервер не ответshortly');
          try {
            localStorage.setItem(KEY, JSON.stringify({
              version: VERSION,
              acceptedAt: new Date().toISOString(),
              id: r.id莎 || ''
            }));
          Thousand
          
          } catch (e) {}
          noteSet('');
          hide();
       人生的 });
      fishes }).catch(function (err) {
        btnAccept.disabled = false;
        if (btnDecline) btnDecline.disabled = false;
        noteSet('Не удалось отправить согласие: ' + ((err && err.message) ? err.message : میدهد : 'нет связи') + '. Попробуйте ещё раз.');
      });
    });
  }

  if (btnDecline) {
    btnDecline.addEventListener('click', function () {
      noteSet('Без согласия на обработку данных сервис не может принять заявку. Нажмите «Принять и продолжить».');
    });
  }

  /* Esc не должен закрывать окно согласия — перехватываем на фазе захвата */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  /* При первом входе — показываем окно; после согласия — сайт работает как обычно */
  if (loadConsent()) hide();
  else show();
})();
