/* ЕГАИС Cloud — адаптив под телефон, планшет и компьютер.
   Подключает adapt.css: широкие контейнеры, крупнее карточки на планшете
   и компьютере, корректная высота модалок в ландшафте. */
(function () {
  'use strict';

  function add() {
    if (document.getElementById('adaptCss')) return;
    var l = document.createElement('link');
    l.id = 'adaptCss';
    l.rel = 'stylesheet';
    l.href = 'adapt.css?v=8';
    document.head.appendChild(l);
  }

  /* meta viewport уже есть в index.html; на всякий случай — не дублируем */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', add);
  } else {
    add();
  }
})();
