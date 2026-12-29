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

    /* 3D-оформление формы заявки (экран #screen-form). */
    if (!document.getElementById('form3dScript')) {
      var s = document.createElement('script');
      s.id = 'form3dScript';
      s.src = 'form3d.js?v=13';
      s.defer = true;
      document.head.appendChild(s);
    }

    /* Корзина магазина в стиле Wildberries.
       v=5 — «+» без дёрганья окна, «Купить» в корзине ведёт к оплате,
       зелёная «В корзине ✓» в магазине (повторный клик открывает корзину). */
    if (!document.getElementById('cartWbScript')) {
      var c = document.createElement('script');
      c.id = 'cartWbScript';
      c.src = 'cart-wb.js?v=5';
      c.defer = true;
      document.head.appendChild(c);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', add);
  } else {
    add();
  }
})();
