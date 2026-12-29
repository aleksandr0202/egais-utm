/* ЕГАИС Cloud — адаптив под телефон, планшет и компьютер.
   Подключает adapt.css (+ 3D-оформление экрана «Приём накладных» — form3d.js):
   широкие контейнеры, крупнее карточки на планшете и компьютере, корректная
   высота модалок в ландшафте. */
(function () {
  'use strict';

  function add() {
    if (!document.getElementById('adaptCss')) {
      var l = document.createElement('link');
      l.id = 'adaptCss';
      l.rel = 'stylesheet';
      l.href = 'adapt.css?v=8';
      document.head.appendChild(l);
    }

    /* 3D-оформление формы заявки (экран #screen-form).
       v=13 — исправление: список адресов больше не перекрывается кнопками. */
    if (!document.getElementById('form3dScript')) {
      var s = document.createElement('script');
      s.id = 'form3dScript';
      s.src = 'form3d.js?v=13';
      s.defer = true;
      document.head.appendChild(s);
    }
  }

  /* meta viewport уже есть в index.html; на всякий случай — не дублируем */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', add);
  } else {
    add();
  }
})();
