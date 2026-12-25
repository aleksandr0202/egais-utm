/* ЕГАИС Cloud — пункт «Установить ЕГАИС Cloud» в самом низу бокового меню.
   Сайт подключает этот файл сам (см. script.js / index.html).
   APK лежит в репозитории: app/egais-cloud-release.apk */

(function () {
  'use strict';

  var APK_URL = 'app/egais-cloud-release.apk';
  var APK_NAME = 'egais-cloud-release.apk';
  var BTN_ID = 'btnInstallApp';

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

  function buildItem() {
    var wrap = document.createElement('div');
    wrap.className = 'drawer-group';
    wrap.id = 'drawerInstallGroup';

    var link = document.createElement('a');
    link.id = BTN_ID;
    link.className = 'drawer-item';
    link.href = APK_URL;
    link.setAttribute('download', APK_NAME);
    link.style.textDecoration = 'none';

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

    link.addEventListener('click', function () {
      // Меню закрываем, чтобы ссылка отработала на странице
      var drawer = document.getElementById('drawer');
      if (drawer) {
        drawer.classList.add('hidden');
        document.body.classList.remove('modal-open');
      }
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
