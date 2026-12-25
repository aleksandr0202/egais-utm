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

  var API = 'https://script.google.com/macros/s/AKfycbz9C5qu1rcW9Ej3SHRgSjdPnkw2x1dlOxCOWAJfD0pHLB_fzcsIiiKdcA06F7g6jV5U/exec';
  var KEY = 'egais_consent';
  var VERSION = 1;

  var modal = document.getElementById('consentModal');
  if (!modal) return;
