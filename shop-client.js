/* ЕГАИС Cloud — личный кабинет клиента: регистрация (имя + телефон), обязательная
   для заказа в магазине.
   - Добавляет в нижнюю панель магазина вкладку «Кабинет» (после «Магазин»).
   - Личный кабинет хранится в localStorage (egais_shop_profile) и на сервере
     (action registerClient → лист clients по clientId устройства).
   - Без регистрации оплатить нельзя: shop-pay.js спрашивает
     window.EgaisClient.get() и при отсутствии кабинета показывает
     «Необходимо зарегистрироваться для заказа» и открывает форму.
   Подключается из last-order.js после shop-tabbar.js. */
(function () {
  'use strict';

  var CLIENT_KEY = 'egais_shop_client';
  var PROFILE_KEY = 'egais_shop_profile';
  var wantedTab = false;
  var modalUi = null;
  var apiUrlPromise = null;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function readJson(key, def) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return def;
      var v = JSON.parse(raw);
      return v == null ? def : v;
    } catch (e) { return def; }
  }

  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  /* ---------------- clientId устройства ---------------- */
  function clientId() {
    var id = '';
    try { id = localStorage.getItem(CLIENT_KEY) || ''; } catch (e) { id = ''; }
    if (!id) {
      id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(CLIENT_KEY, id); } catch (e) {}
    }
    return id;
  }

  /* ---------------- Профиль ---------------- */
  function getProfile() {
    var p = readJson(PROFILE_KEY, null);
    if (!p || typeof p !== 'object') return null;
    var name = String(p.name || '').trim();
    var phone = String(p.phone || '').trim();
    if (name.length < 2 || phone.replace(/\D+/g, '').length < 10) return null;
    return { name: name, phone: phone, id: p.id || '', createdAt: p.createdAt || '' };
  }

  function setProfile(p) {
    writeJson(PROFILE_KEY, { name: p.name, phone: p.phone, id: p.id || '', createdAt: p.createdAt || '' });
  }

  /* ---------------- Сервер ---------------- */
  function apiUrl() {
    if (window.__shopApiUrl) return Promise.resolve(String(window.__shopApiUrl));
    if (!apiUrlPromise) {
      apiUrlPromise = fetch('shop.js', { cache: 'force-cache' })
        .then(function (r) { return r.text(); })
        .then(function (t) {
          var m = /DB_URL\s*=\s*'([^']+)'/.exec(t);
          if (m && m[1]) { window.__shopApiUrl = m[1]; return m[1]; }
          return '';
        })
        .catch(function () { return ''; });
    }
    return apiUrlPromise;
  }

  function apiPost(payload) {
    return apiUrl().then(function (url) {
      if (!url) return null;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow'
      }).then(function (r) { return r.json(); }).catch(function () { return null; });
    });
  }

  /* ---------------- Телефон: форматирование ---------------- */
  function digits(s) { return String(s == null ? '' : s).replace(/\D+/g, ''); }

  function formatPhoneInput(value) {
    var d = digits(value);
    if (!d) return '';
    if (d.charAt(0) === '8') d = '7' + d.slice(1);
    if (d.charAt(0) !== '7') d = '7' + d;
    d = d.slice(0, 11);
    var out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ') ' + d.slice(4, 7);
    if (d.length >= 8) out += '-' + d.slice(7, 9);
    if (d.length >= 10) out += '-' + d.slice(9, 11);
    return out;
  }

  /* ---------------- Стили ---------------- */
  function injectCss() {
    if ($('shopClientCss')) return;
    var st = document.createElement('style');
    st.id = 'shopClientCss';
    st.textContent = '' +
      /* кнопка «Кабинет» в нижней панели */
      '.shop-tab[data-tab="cabinet"] .shop-tab-label{max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +

      /* окно личного кабинета */
      '#shopClientModal .modal-card{background:linear-gradient(165deg,#2b323b 0%,#1e232a 100%);border:1px solid #3a424d;color:#e6edf5}' +
      '#shopClientModal .modal-title{color:#f1f5f9}' +
      '#shopClientModal .modal-head{border-bottom-color:#3a424d;background:transparent}' +
      '#shopClientModal .modal-x{background:#2b323b;border-color:#3a424d;color:#cbd5e1}' +
      '.shc-lead{font-size:13px;color:#94a8bf;margin:0 0 12px;line-height:1.45}' +
      '.shc-label{display:block;font-size:12px;font-weight:700;color:#cbd5e1;margin:12px 0 6px}' +
      '.shc-input{width:100%;height:46px;padding:0 12px;box-sizing:border-box;border-radius:12px;border:1px solid #3a424d;background:#1b2027;color:#f1f5f9;font:inherit;font-size:14.5px}' +
      '.shc-input:focus{outline:none;border-color:#5b7fa8;box-shadow:0 0 0 3px rgba(91,127,168,.25)}' +
      '.shc-err{font-size:12.5px;color:#ff9b9b;min-height:16px;margin:8px 0 0}' +
      '.shc-btn{width:100%;min-height:48px;margin-top:12px;border-radius:12px;border:1px solid #4f86c6;background:linear-gradient(160deg,#2f7fd6 0%,#14508f 100%);color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer}' +
      '.shc-btn:active{transform:translateY(1px) scale(.99)}' +
      '.shc-btn:disabled{opacity:.6;cursor:default}' +
      '.shc-btn-ghost{width:100%;min-height:44px;margin-top:8px;border-radius:12px;border:1px solid #3a424d;background:transparent;color:#cbd5e1;font:inherit;font-size:14px;cursor:pointer}' +
      '.shc-done{border:1px solid #3a424d;border-radius:14px;padding:12px;margin-top:4px}' +
      '.shc-row{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #3a424d;font-size:13.5px}' +
      '.shc-row:last-child{border-bottom:0}' +
      '.shc-k{color:#94a8bf}' +
      '.shc-v{font-weight:700;color:#f1f5f9;text-align:right;word-break:break-word}' +
      '.shc-ok{color:#5fd98a;font-size:13px;font-weight:700;margin:0 0 10px}' +
      '.shc-note{font-size:12.5px;color:#94a8bf;margin:10px 0 0;line-height:1.4}';
    document.head.appendChild(st);
  }

  /* ---------------- Окно личного кабинета ---------------- */
  function ensureModal() {
    if (modalUi) return modalUi;

    var m = document.createElement('div');
    m.className = 'modal hidden';
    m.id = 'shopClientModal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.innerHTML = '' +
      '<div class="modal-backdrop" data-shc-close></div>' +
      '<div class="modal-card">' +
        '<div class="modal-head">' +
          '<h3 class="modal-title">Личный кабинет</h3>' +
          '<button type="button" class="modal-x" data-shc-close aria-label="Закрыть">✕</button>' +
        '</div>' +
        '<div class="modal-body" id="shopClientBody"></div>' +
      '</div>';
    document.body.appendChild(m);

    modalUi = { root: m, body: m.querySelector('#shopClientBody') };

    m.addEventListener('click', function (e) {
      if (e.target.closest('[data-shc-close]')) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !m.classList.contains('hidden')) closeModal();
    });

    return modalUi;
  }

  function closeModal() {
    if (!modalUi) return;
    modalUi.root.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function renderProfileView() {
    var p = getProfile();
    var body = modalUi.body;
    if (!p) { renderForm(); return; }

    body.innerHTML = '' +
      '<p class="shc-ok">Кабинет активен</p>' +
      '<div class="shc-done">' +
        '<div class="shc-row"><span class="shc-k">Имя</span><span class="shc-v">' + esc(p.name) + '</span></div>' +
        '<div class="shc-row"><span class="shc-k">Телефон</span><span class="shc-v">' + esc(p.phone) + '</span></div>' +
      '</div>' +
      '<button type="button" class="shc-btn" data-shc-save>Выйти из кабинета</button>' +
      '<p class="shc-note">Пока кабинет активен, вы можете заказывать товары: при оплате имя и телефон попадут в заказ.</p>';

    var btn = body.querySelector('[data-shc-save]');
    if (btn) {
      btn.addEventListener('click', function () {
        try { localStorage.removeItem(PROFILE_KEY); } catch (e) {}
        renderForm();
        setTabLabel('Кабинет');
      });
    }
  }

  function renderForm(needRegister) {
    var p = getProfile() || { name: '', phone: '' };
    var body = modalUi.body;
    body.innerHTML = '' +
      (needRegister ? '<p class="shc-lead" style="color:#ffb86b"><b>Необходимо зарегистрироваться для заказа.</b></p>' : '') +
      '<p class="shc-lead">Заполните имя и телефон — этого хватит, кабинет сохранится на этом устройстве.</p>' +
      '<label class="shc-label" for="shcName">Имя</label>' +
      '<input class="shc-input" id="shcName" type="text" maxlength="60" placeholder="Например, Анна" autocomplete="name" value="' + esc(p.name || '') + '">' +
      '<label class="shc-label" for="shcPhone">Телефон</label>' +
      '<input class="shc-input" id="shcPhone" type="tel" inputmode="tel" maxlength="18" placeholder="+7 (900) 000-00-00" autocomplete="tel" value="' + esc(p.phone || '') + '">' +
      '<p class="shc-err" id="shcErr"></p>' +
      '<button type="button" class="shc-btn" id="shcReg">Зарегистрироваться</button>' +
      '<button type="button" class="shc-btn-ghost" data-shc-close>Закрыть</button>';

    var nameInput = body.querySelector('#shcName');
    var phoneInput = body.querySelector('#shcPhone');
    var err = body.querySelector('#shcErr');
    var btn = body.querySelector('#shcReg');

    phoneInput.addEventListener('input', function () {
      var f = formatPhoneInput(phoneInput.value);
      if (f !== phoneInput.value) phoneInput.value = f;
    });

    btn.addEventListener('click', function () {
      var name = String(nameInput.value || '').trim();
      var phoneD = digits(phoneInput.value);
      err.textContent = '';

      if (name.length < 2) { err.textContent = 'Укажите имя (не короче 2 символов)'; nameInput.focus(); return; }
      if (phoneD.length < 11) { err.textContent = 'Укажите телефон полностью: 11 цифр'; phoneInput.focus(); return; }

      btn.disabled = true;
      btn.textContent = 'Сохраняем…';

      apiPost({
        action: 'registerClient',
        clientId: clientId(),
        name: name,
        phone: phoneInput.value
      }).then(function (res) {
        btn.disabled = false;
        btn.textContent = 'Зарегистрироваться';

        if (res && res.ok && res.client) {
          setProfile(res.client);
          setTabLabel(res.client.name);
          renderProfileView();
          return;
        }
        /* Сервера нет — сохраняем локально (регистрация всё равно обязательна) */
        setProfile({ name: name, phone: phoneInput.value, id: '', createdAt: new Date().toISOString() });
        setTabLabel(name);
        renderProfileView();
      });
    });

    setTimeout(function () {
      if (!nameInput.value) nameInput.focus(); else phoneInput.focus();
    }, 80);
  }

  function openModal(needRegister) {
    ensureModal();
    if (getProfile()) renderProfileView(); else renderForm(!!needRegister);
    modalUi.root.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  /* ---------------- Вкладка «Кабинет» в нижней панели ---------------- */
  function tabLabelText() {
    var p = getProfile();
    if (!p) return 'Кабинет';
    var n = String(p.name || '').trim();
    if (!n) return 'Кабинет';
    n = n.split(/\s+/)[0];
    if (n.length > 9) n = n.slice(0, 8) + '…';
    return n;
  }

  function setTabLabel(text) {
    var t = document.querySelector('#shopTabbar .shop-tab[data-tab="cabinet"] .shop-tab-label');
    if (t) t.textContent = text || tabLabelText();
  }

  function ensureTab() {
    var bar = $('shopTabbar');
    if (!bar) return;
    if (bar.querySelector('.shop-tab[data-tab="cabinet"]')) { setTabLabel(tabLabelText()); return; }

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shop-tab';
    btn.setAttribute('data-tab', 'cabinet');
    btn.innerHTML = '' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.7-3.8 3.6-6 7.2-6s6.5 2.2 7.2 6"/>' +
      '</svg>' +
      '<span class="shop-tab-label">' + esc(tabLabelText()) + '</span>';

    bar.appendChild(btn);

    btn.addEventListener('click', function () {
      var tabs = bar.querySelectorAll('.shop-tab');
      for (var i = 0; i < tabs.length; i++) tabs[i].classList.remove('is-on');
      btn.classList.add('is-on');
      openModal(false);
    });
  }

  function watchTabbar() {
    var app = $('app') || document.body;
    var obs = new MutationObserver(function () { ensureTab(); });
    obs.observe(app, { attributes: true, subtree: true, attributeFilter: ['class'] });

    var bodyObs = new MutationObserver(function () { ensureTab(); });
    bodyObs.observe(document.body, { childList: true, subtree: false });

    ensureTab();
    setInterval(ensureTab, 1200);
  }

  /* ---------------- Публичный API для shop-pay.js ---------------- */
  window.EgaisClient = {
    get: getProfile,
    clientId: clientId,
    open: function (needRegister) { openModal(!!needRegister); },
    requireRegistered: function () {
      if (getProfile()) return true;
      openModal(true);
      return false;
    }
  };

  function start() {
    if (window.__shopClientStarted) return;
    window.__shopClientStarted = true;
    injectCss();
    watchTabbar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
