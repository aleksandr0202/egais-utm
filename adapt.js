/* ЕГАИС Cloud — адаптив под телефон, планшет и компьютер.
   Подключает adapt.css (+ 3D-оформление экрана «Приём накладных» — form3d.js)
   и корзину магазина в стиле карточек Wildberries (cart-wb.js). */
(function () {
  'use strict';

  function add() {
    if (!document.getElementById('adaptCss')) {
      var l = document.createElement('link');
      l.id = 'adaptCss';
      l.rel = 'stylesheet';
      l.href = 'adapt.css?v=9';
      document.head.appendChild(l);
    }

    /* 3D-оформление формы заявки (экран #screen-form).
       v=13 — список адресов больше не перекрывается кнопками. */
    if (!document.getElementById('form3dScript')) {
      var s = document.createElement('script');
      s.id = 'form3dScript';
      s.src = 'form3d.js?v=13';
      s.defer = true;
      document.head.appendChild(s);
    }

    /* Корзина магазина в стиле Wildberries (карточки товара: фото, цена,
       старая цена, дата, «Бесплатный отказ», количество − / +, «Купить»).
       v=2 — без пустого квадрата на фото и без строки «Розыгрыш». */
    if (!document.getElementById('cartWbScript')) {
      var c = document.createElement('script');
      c.id = 'cartWbScript';
      c.src = 'cart-wb.js?v=2';
      c.defer = true;
      document.head.appendChild(c);
    }
  }

  /* meta viewport уже есть в index.html; на всякий случай — не дублируем */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', add);
  } else {
    add();
  }
})();
