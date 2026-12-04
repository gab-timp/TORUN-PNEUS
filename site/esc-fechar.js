/* Esc fecha a janela (modal/gaveta) que estiver no topo, em todo o sistema.
   Usa o próprio botão Fechar/Cancelar da janela, para rodar a mesma limpeza do clique. */
(function () {
  "use strict";

  function visivel(el) {
    return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  }

  function overlayDoTopo() {
    var lista = Array.prototype.filter.call(
      document.querySelectorAll(".modal-overlay.show"), visivel);
    var topo = null, zTopo = -Infinity;
    lista.forEach(function (el) {
      var z = parseInt(getComputedStyle(el).zIndex, 10);
      if (isNaN(z)) z = 0;
      if (z >= zTopo) { zTopo = z; topo = el; } // empate: o último no DOM fica por cima
    });
    return topo;
  }

  // Listas suspensas abertas (combo de produto/cliente etc.): Esc fecha só a lista
  function listaSuspensaAberta() {
    var el = document.activeElement;
    if (!el || el === document.body) return false;
    var pai = el.parentElement;
    for (var i = 0; pai && i < 3; i++, pai = pai.parentElement) {
      if (pai.querySelector('[class*="lista"].show, [class*="combo"].show, [class*="dropdown"].show, [class*="dropdown"].open')) return true;
    }
    return false;
  }

  var SELETORES_FECHAR = [
    '[aria-label="Fechar"]', '[title="Fechar"]', ".drawer-simple-close", ".drawer-close",
    '[id$="Fechar"]', '[id$="Close"]', '[id$="Cancelar"]', '[id$="Cancel"]',
    '[id$="Voltar"]', '[id$="FecharX"]', '[id$="X"]'
  ];

  function fechar(overlay) {
    for (var i = 0; i < SELETORES_FECHAR.length; i++) {
      var btns = overlay.querySelectorAll(SELETORES_FECHAR[i]);
      for (var j = 0; j < btns.length; j++) {
        if (visivel(btns[j]) && !btns[j].disabled) { btns[j].click(); return; }
      }
    }
    overlay.classList.remove("show"); // janela sem botão de fechar
  }

  var alvo = null, tinhaLista = false;

  // Captura: guarda o estado ANTES de qualquer outro tratador de Esc rodar
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    alvo = overlayDoTopo();
    tinhaLista = listaSuspensaAberta();
  }, true);

  // Bolha: só age se ninguém tratou o Esc e a janela ainda estiver aberta
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
    var a = alvo; alvo = null;
    if (!a || tinhaLista) return;
    if (!a.classList.contains("show") || !visivel(a)) return;
    e.preventDefault();
    fechar(a);
  });
})();
