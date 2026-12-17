/* Maiúsculo padrão do sistema.
   Todo campo de texto de uma linha vira MAIÚSCULO sozinho, mesmo que a pessoa digite (ou cole) em minúsculo, e
   também quando o sistema preenche o campo por código (editar um cadastro antigo, consulta de CNPJ/CEP etc.).
   Ficam de fora (mantêm o que foi digitado):
     - e-mail, senha, login, links;
     - observações, motivos, mensagens e outros textos livres (e todo <textarea>);
     - busca e filtros;
     - campos que só escolhem um cadastro existente (os que têm lista <datalist>), o seletor padrão (combo) e
       qualquer campo marcado com data-sem-maiusculo.
   Só mexe em <input type="text">; número, data, e-mail, senha etc. não entram. */
(function () {
  "use strict";

  const ID_EXCLUIDO = /(search|busca|filtro|obs|observ|senha|password|e-?mail|login|conf$|url|link|texto|motivo|mensagem|coment|descri)/i;
  const PLACEHOLDER_EXCLUIDO = /^\s*(buscar|filtrar|pesquis|procurar)|e-?mail|senha|http/i;
  const ROTULO_EXCLUIDO = /e-?mail|senha|observa|motivo|mensagem|coment|busca|pesquis/i;
  const IDS_EXCLUIDOS = new Set(["repDocumento"]); // busca de cliente por nome/CNPJ no pedido (consulta, não cadastro)

  const nativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  const decisoes = new WeakMap(); // campo -> true/false (decidido na primeira vez)

  function rotuloDe(el) {
    const campo = el.closest(".field, .form-group, label");
    const rot = campo && (campo.tagName === "LABEL" ? campo : campo.querySelector("label"));
    return rot ? rot.textContent : "";
  }

  function deveMaiusculo(el) {
    if (!el || el.tagName !== "INPUT") return false;
    if (el.type !== "text") return false;
    if (decisoes.has(el)) return decisoes.get(el);
    const noDom = el.isConnected; // criado e ainda solto: não dá pra ver rótulo/linha, então não guarda a decisão
    const ph = el.getAttribute("placeholder") || "";
    const nao =
      el.hasAttribute("data-sem-maiusculo") || el.hasAttribute("list") ||
      el.classList.contains("item-produto-busca") || !!el.closest(".combo-seletor, .search-row, [data-sem-maiusculo]") ||
      IDS_EXCLUIDOS.has(el.id) || ID_EXCLUIDO.test(el.id || "") || ID_EXCLUIDO.test(el.name || "") || PLACEHOLDER_EXCLUIDO.test(ph) ||
      ROTULO_EXCLUIDO.test(rotuloDe(el)) || /search|busca/i.test(el.getAttribute("aria-label") || "") ||
      /\b(email|senha|password|search)\b/i.test(el.getAttribute("autocomplete") || "") ||
      el.getAttribute("inputmode") === "email" || el.getAttribute("type") === "search";
    if (noDom) decisoes.set(el, !nao);
    return !nao;
  }

  // preenchimento por código (value = ...) também sai em maiúsculo
  Object.defineProperty(HTMLInputElement.prototype, "value", {
    configurable: true,
    enumerable: nativo.enumerable,
    get() { return nativo.get.call(this); },
    set(v) {
      if (typeof v === "string" && v && deveMaiusculo(this)) v = v.toUpperCase();
      nativo.set.call(this, v);
    }
  });

  // digitando/colando: converte e mantém o cursor onde estava
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (e.isComposing || !deveMaiusculo(el)) return;
    const atual = nativo.get.call(el);
    const maiusculo = atual.toUpperCase();
    if (atual === maiusculo) return;
    let ini = null, fim = null;
    try { ini = el.selectionStart; fim = el.selectionEnd; } catch (_) { /* tipo sem seleção */ }
    nativo.set.call(el, maiusculo);
    if (ini !== null) { try { el.setSelectionRange(ini, fim); } catch (_) { /* ignora */ } }
  }, true);
})();
