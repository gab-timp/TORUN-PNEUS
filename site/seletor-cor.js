/* Seletor de cor livre (Administração > Listas e opções > Status do Estoque Previsto): área de claro/escuro, barra de
   matiz e campo do código, com a prévia do título da coluna. Nada é gravado enquanto a pessoa não clicar em
   "Usar esta cor" (ou der Enter no código); Cancelar, Esc ou clicar fora descartam. Usa as contas de cor-status.js. */
(function () {
  "use strict";

  let pop = null, cfg = null, hsv = [0, 0, 0]; // matiz 0-360, saturação 0-1, brilho 0-1

  function hsvParaHex(h, s, v) {
    const canal = n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return corStatusDeRgb([canal(5), canal(3), canal(1)]);
  }
  function hexParaHsv(hex) {
    const [r, g, b] = corStatusRgb(hex).map(x => x / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    let h = 0;
    if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, max ? d / max : 0, max];
  }
  const entre01 = n => Math.min(1, Math.max(0, n));
  const parte = seletor => pop.querySelector(seletor);

  function fechar(devolverFoco) {
    if (!pop) return;
    pop.remove();
    pop = null;
    const botao = cfg.botao;
    cfg = null;
    botao.setAttribute("aria-expanded", "false");
    if (devolverFoco && botao.isConnected) botao.focus();
  }

  // abaixo do botão; se não couber, acima; sempre dentro da janela. Botão que saiu da tela fecha o seletor
  function posicionar() {
    if (!pop) return;
    if (!cfg.botao.isConnected || !cfg.botao.getClientRects().length) { fechar(); return; }
    const r = cfg.botao.getBoundingClientRect(), p = pop.getBoundingClientRect();
    let topo = r.bottom + 6;
    if (topo + p.height > window.innerHeight - 8) topo = r.top - p.height - 6;
    pop.style.top = Math.max(8, Math.min(topo, window.innerHeight - p.height - 8)) + "px";
    pop.style.left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - p.width - 8)) + "px";
  }

  // manterCodigo: quem está digitando no campo não pode ter o texto reescrito
  function pintar(manterCodigo) {
    const hex = hsvParaHex(...hsv);
    parte(".cor-area").style.setProperty("--cor-matiz", hsvParaHex(hsv[0], 1, 1));
    const marca = parte(".cor-marca");
    marca.style.left = hsv[1] * 100 + "%";
    marca.style.top = (1 - hsv[2]) * 100 + "%";
    marca.style.background = hex;
    parte(".cor-matiz").value = hsv[0];
    parte(".cor-amostra").style.background = hex;
    if (!manterCodigo) parte(".cor-codigo").value = hex;
    parte(".cor-previa").innerHTML = cfg.previa(hex);
    pop.dataset.hex = hex;
  }

  function usar() {
    const { aoUsar, cor } = cfg;
    const hex = pop.dataset.hex;
    fechar(true);
    if (hex !== cor) aoUsar(hex); // sem mudança não grava: a cor de fábrica continua com os tons dela
  }

  function montar() {
    pop = document.createElement("div");
    pop.className = "cor-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Escolher a cor");
    pop.innerHTML = '<div class="cor-area" tabindex="0" role="application" aria-label="Claro e escuro da cor: use as setas"><span class="cor-marca"></span></div>'
      + '<input type="range" class="cor-matiz" min="0" max="359" step="1" aria-label="Cor">'
      + '<div class="cor-linha"><span class="cor-amostra"></span><input type="text" class="cor-codigo" maxlength="7" spellcheck="false" autocomplete="off" data-sem-maiusculo aria-label="Código da cor"></div>'
      + '<div class="cor-previa"></div>'
      + '<div class="cor-acoes"><button type="button" class="btn small outline" data-cor-cancelar>Cancelar</button><button type="button" class="btn small primary" data-cor-usar>Usar esta cor</button></div>';
    document.body.appendChild(pop);

    const area = parte(".cor-area");
    const pegar = ev => {
      const r = area.getBoundingClientRect();
      hsv[1] = entre01((ev.clientX - r.left) / r.width);
      hsv[2] = 1 - entre01((ev.clientY - r.top) / r.height);
      pintar();
    };
    area.addEventListener("pointerdown", ev => { ev.preventDefault(); area.focus({ preventScroll: true }); area.setPointerCapture(ev.pointerId); pegar(ev); });
    area.addEventListener("pointermove", ev => { if (area.hasPointerCapture(ev.pointerId)) pegar(ev); });
    area.addEventListener("keydown", ev => {
      const passo = { ArrowLeft: [1, -0.02], ArrowRight: [1, 0.02], ArrowUp: [2, 0.02], ArrowDown: [2, -0.02] }[ev.key];
      if (!passo) return;
      ev.preventDefault();
      hsv[passo[0]] = entre01(hsv[passo[0]] + passo[1]);
      pintar();
    });
    parte(".cor-matiz").addEventListener("input", ev => { hsv[0] = Number(ev.target.value); pintar(); });
    const codigo = parte(".cor-codigo");
    codigo.addEventListener("input", () => {
      const hex = corStatusHex(codigo.value);
      if (hex) { hsv = hexParaHsv(hex); pintar(true); }
    });
    // preventDefault: sem ele o Enter "clica" no botão que recebe o foco de volta e reabre o seletor
    codigo.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); usar(); } });
    parte("[data-cor-usar]").addEventListener("click", usar);
    parte("[data-cor-cancelar]").addEventListener("click", () => fechar(true));
  }

  // { botao, cor: código atual, previa: hex => HTML do título da coluna, aoUsar: hex => grava }
  // clicar de novo no botão que abriu fecha o seletor
  window.seletorCorAbrir = function (opcoes) {
    const mesmo = !!pop && cfg.botao === opcoes.botao;
    fechar();
    if (mesmo) return;
    cfg = opcoes;
    hsv = hexParaHsv(opcoes.cor);
    montar();
    pintar();
    parte(".cor-codigo").value = opcoes.cor;
    pop.dataset.hex = opcoes.cor; // ida e volta por matiz/saturação pode mudar 1 no código: sem mexer, fica o original
    opcoes.botao.setAttribute("aria-expanded", "true");
    posicionar();
    parte(".cor-area").focus({ preventScroll: true });
  };
  window.seletorCorFechar = () => fechar();

  // pointerdown (e não click): soltar o arrasto fora do quadro não pode fechar
  document.addEventListener("pointerdown", ev => {
    if (pop && !pop.contains(ev.target) && !cfg.botao.contains(ev.target)) fechar();
  });
  document.addEventListener("keydown", ev => {
    if (pop && ev.key === "Escape") { ev.preventDefault(); fechar(true); }
  });
  window.addEventListener("scroll", posicionar, true);
  window.addEventListener("resize", posicionar);
})();
