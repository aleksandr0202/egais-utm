/* ЕГАИС Cloud — «Моя последняя заявка» + заставка при загрузке + модули сайта.
   Заставка показывается СРАЗУ при загрузке страницы (раньше всего остального)
   и держится 5 секунд — главная под ней не мелькает. Клик — пропустить.
   Подключается в index.html после script.js. */
(function () {
  'use strict';

  var CACHE_KEY   = 'egais_orders';
  var OUTBOX_KEY  = 'egais_outbox';
  var CURRENT_KEY = 'egais_current_order';
  var ASSET_VER   = '13';   /* версия ассетов: сбрасывает кэш браузера */
