/* Pedido com mais de uma forma de pagamento (portal do representante e janela do pedido em Entregas).
 *
 * No banco (sql/pedido_pagamento_dividido.sql):
 *   entregas.divisao_pagamento  [{ forma_pagamento, valor, parcelamento }]  só quando há 2 formas ou mais;
 *   entregas.forma_pagamento    a forma "principal": BOLETO quando há boleto na divisão (é o que a trava de crédito
 *                               e as telas antigas olham), senão a primeira;
 *   entregas.condicao_parcelamento  o parcelamento da linha principal.
 * Só a parte em BOLETO consome limite de crédito; divisão que não fecha com o total do pedido vale o pedido inteiro
 * (mesma regra da função valor_boleto_entrega no banco).
 */
const PagamentoDividido = (function () {
  const FORMAS = [["", "Selecione…"], ["PIX", "PIX"], ["DINHEIRO", "Dinheiro"], ["CARTÃO", "Cartão"], ["BOLETO", "Boleto"]];
  const brl = n => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n || 0);
  const centavos = n => Math.round((Number(n) || 0) * 100) / 100;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ehBoleto = forma => /^BOLETO/i.test(String(forma || "").trim());
  const aVista = forma => forma === "PIX" || forma === "DINHEIRO";
  const nomeForma = forma => (FORMAS.find(f => f[0] === forma) || [forma, forma])[1];
  const dividido = divisao => Array.isArray(divisao) && divisao.length > 1;

  function valorBoleto(forma, divisao, total) {
    if (dividido(divisao)) {
      const soma = divisao.reduce((a, p) => a + (Number(p.valor) || 0), 0);
      if (Math.abs(soma - total) <= 0.01) {
        return centavos(divisao.filter(p => ehBoleto(p.forma_pagamento)).reduce((a, p) => a + (Number(p.valor) || 0), 0));
      }
      return divisao.some(p => ehBoleto(p.forma_pagamento)) || ehBoleto(forma) ? total : 0;
    }
    return ehBoleto(forma) ? total : 0;
  }

  // "PIX R$ 60.000,00" / "Boleto R$ 40.000,00 (30/60/90)", uma por linha; null quando o pedido tem uma forma só
  function linhasTexto(divisao) {
    if (!dividido(divisao)) return null;
    return divisao.map(p => `${nomeForma(p.forma_pagamento)} ${brl(p.valor)}${p.parcelamento ? ` (${p.parcelamento})` : ""}`);
  }
  const html = (forma, divisao, vazio) => {
    const l = linhasTexto(divisao);
    return l ? l.map(esc).join("<br>") : esc(forma || vazio || "—");
  };

  // monta o bloco dentro de "caixa". opts.total() = total do pedido; opts.aoMudar() = a pessoa mexeu em algo;
  // opts.podeAdicionar() (opcional) = false esconde o "+ Adicionar forma": o que já está dividido continua ajustável
  function criar(caixa, opts) {
    caixa.classList.add("pg");
    caixa.innerHTML = `
      <div class="pg-titulo">${esc(opts.titulo || "Condição de pagamento")}</div>
      <div class="pg-linha pg-cab"><span>Forma</span><span>Valor (R$)</span><span>Parcelamento</span><span></span></div>
      <div class="pg-linhas"></div>
      <button type="button" class="btn small outline pg-add">+ Adicionar forma</button>
      <div class="divisao-pagamento-resumo pg-resumo" aria-live="polite"></div>`;
    const lista = caixa.querySelector(".pg-linhas");
    const linhas = () => [...lista.querySelectorAll(".pg-linha")];
    const total = () => centavos(opts.total());
    const lerLinha = l => ({
      forma_pagamento: l.querySelector(".pg-forma").value,
      valor: centavos(l.querySelector(".pg-valor").value),
      parcelamento: l.querySelector(".pg-parc").value.trim()
    });
    const soma = () => centavos(linhas().reduce((a, l) => a + lerLinha(l).valor, 0));
    const podeAdicionar = () => !opts.podeAdicionar || !!opts.podeAdicionar();

    function novaLinha(forma, valor, parcelamento) {
      const l = document.createElement("div");
      l.className = "pg-linha";
      const opcoes = FORMAS.slice();
      if (forma && !opcoes.some(f => f[0] === forma)) opcoes.push([forma, forma]); // texto antigo continua como está
      l.innerHTML = `<select class="pg-forma" aria-label="Forma de pagamento">${opcoes.map(f => `<option value="${esc(f[0])}">${esc(f[1])}</option>`).join("")}</select>
        <input type="number" class="pg-valor" min="0" step="0.01" aria-label="Valor desta forma">
        <input type="text" class="pg-parc" aria-label="Condição de parcelamento">
        <button type="button" class="btn small danger pg-rm" title="Remover" aria-label="Remover forma">✕</button>`;
      lista.appendChild(l);
      l.querySelector(".pg-forma").value = forma || "";
      l.querySelector(".pg-valor").value = valor == null ? "" : valor;
      l.querySelector(".pg-parc").value = parcelamento || "";
    }

    function atualizar() {
      const ls = linhas(), unica = ls.length === 1, t = total();
      caixa.querySelector(".pg-add").style.display = podeAdicionar() ? "" : "none";
      ls.forEach(l => {
        const forma = l.querySelector(".pg-forma").value, v = l.querySelector(".pg-valor"), p = l.querySelector(".pg-parc");
        p.disabled = aVista(forma);
        p.placeholder = aVista(forma) ? "À vista" : "Ex.: 20/40/60";
        if (aVista(forma) && p.value) p.value = "";
        v.disabled = unica;
        if (unica) v.value = t > 0 ? t : "";
        l.querySelector(".pg-rm").style.visibility = unica ? "hidden" : "visible";
      });
      const resumo = caixa.querySelector(".pg-resumo");
      resumo.style.display = unica ? "none" : "block";
      if (unica) return;
      const dif = centavos(t - soma());
      const ok = Math.abs(dif) <= 0.01 && t > 0;
      resumo.innerHTML = `<div class="divisao-resumo-linha"><span>Total das formas</span><span class="mono">${brl(soma())} de ${brl(t)}</span></div>
        <div class="divisao-resumo-status ${ok || t <= 0 ? "ok" : "erro"}">${t <= 0 ? "Pedido sem valores: a soma não é conferida." : ok ? "✓ Soma confere com o total" : dif > 0 ? `Faltam ${brl(dif)}` : `Passou ${brl(-dif)}`}</div>`;
    }

    function definir(forma, parcelamento, divisao) {
      lista.innerHTML = "";
      if (dividido(divisao)) divisao.forEach(p => novaLinha(p.forma_pagamento, p.valor, p.parcelamento));
      else novaLinha(forma, null, parcelamento);
      atualizar();
    }

    // o que vai para o banco. erro = mensagem pra mostrar e não salvar
    function ler() {
      const ls = linhas().map(lerLinha), t = total();
      const principal = ls.find(p => ehBoleto(p.forma_pagamento)) || ls[0];
      const r = {
        forma_pagamento: principal.forma_pagamento || null,
        condicao_parcelamento: principal.parcelamento || null,
        divisao: ls.length > 1 ? ls : null,
        erro: null
      };
      if (ls.length > 1) {
        if (ls.some(p => !p.forma_pagamento || !(p.valor > 0))) r.erro = "Preencha a forma e o valor em todas as linhas do pagamento.";
        else if (t > 0 && Math.abs(soma() - t) > 0.01) r.erro = `A soma das formas de pagamento (${brl(soma())}) precisa bater com o total do pedido (${brl(t)}).`;
      }
      return r;
    }

    caixa.addEventListener("click", e => {
      if (e.target.closest(".pg-add")) {
        if (!podeAdicionar()) return;
        const resto = centavos(total() - (linhas().length > 1 ? soma() : 0));
        // a 1ª linha estava com o total: ao abrir a divisão ela é zerada pra pessoa dizer quanto vai em cada uma
        if (linhas().length === 1) linhas()[0].querySelector(".pg-valor").value = "";
        novaLinha("", linhas().length > 1 && resto > 0 ? resto : null, "");
      } else if (e.target.closest(".pg-rm")) e.target.closest(".pg-linha").remove();
      else return;
      atualizar();
      if (opts.aoMudar) opts.aoMudar();
    });
    const mudou = e => {
      if (!e.target.closest(".pg-linha")) return;
      atualizar();
      if (opts.aoMudar) opts.aoMudar();
    };
    caixa.addEventListener("input", mudou);
    caixa.addEventListener("change", mudou);

    definir("", "", null);
    return {
      definir, ler, atualizar,
      valorBoleto: () => { const ls = linhas().map(lerLinha); return ls.length > 1
        ? centavos(ls.filter(p => ehBoleto(p.forma_pagamento)).reduce((a, p) => a + p.valor, 0))
        : (ehBoleto(ls[0].forma_pagamento) ? total() : 0); },
      temBoleto: () => linhas().some(l => ehBoleto(l.querySelector(".pg-forma").value))
    };
  }

  return { criar, valorBoleto, linhasTexto, html, dividido, ehBoleto };
})();
