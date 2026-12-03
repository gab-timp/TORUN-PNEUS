/* Sem Venda: relatórios (Estoque atual, Estoque previsto, Reservas e vendas).
   Mesma estrutura dos relatórios do Varejo: cada um entra no REPORT_DEFS do app.js (o app.js junta SV_REPORT_DEFS lá)
   e build() devolve { columns, rows, summaryLines, subtitulo }. Os cartões da tela "sv-relatorios" usam os botões
   "Gerar PDF" e "Gerar Excel" que já existem. noLogo: o PDF do Sem Venda não leva o logo do Varejo.
   Carrega DEPOIS do semvenda.js (usa svState, svCalcularEstoque, svLivrePorMedida...) e ANTES do app.js. */

const SV_REL_SEM_ARMAZEM = "__sem"; // valor do filtro de armazém para "Sem armazém"

function svRelTipoPneu(cat) {
  const raw = (cat || "").trim();
  if (!raw) return "—";
  return CATEGORIA_NORM_LOOKUP[normalizarCategoria(raw)] || raw;
}

function svRelArmazemTxt(filtro) {
  return !filtro ? "Todos os armazéns" : filtro === SV_REL_SEM_ARMAZEM ? "Sem armazém" : filtro;
}

// "AAAA-MM-DD" -> "mm/aaaa"
function svRelMes(iso) {
  return iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "";
}

const SV_REPORT_DEFS = {
  svEstoque: {
    title: "Relatório de Estoque atual (Sem Venda)", // o "(Sem Venda)" distingue o arquivo baixado do relatório de mesmo nome do Varejo
    hasDateRange: false,
    noLogo: true,
    // filtro = produtos a incluir ("" todos, "disponivel", "zerado"); filtro2 = armazém; filtro3 = marca
    build(de, ate, filtro, codigos, agrupar, filtro2, filtro3) {
      const calc = svCalcularEstoque();
      let linhas = calc.linhas.filter(l => l.chegou > 0);
      if (filtro === "disponivel") linhas = linhas.filter(l => l.disp > 0);
      else if (filtro === "zerado") linhas = linhas.filter(l => l.disp <= 0);
      if (filtro2) linhas = linhas.filter(l => filtro2 === SV_REL_SEM_ARMAZEM ? !l.armazem : l.armazem === filtro2);
      if (filtro3) linhas = linhas.filter(l => { const p = svGetProduto(l.codigo); return p && p.marca === filtro3; });
      linhas.sort((a, b) => a.codigo.localeCompare(b.codigo) || a.armazem.localeCompare(b.armazem));

      const columns = [
        { key: "codigo", label: "Código", mono: true, width: 58 },
        { key: "medida", label: "Medida", width: 170 },
        { key: "marca", label: "Marca", width: 80 },
        { key: "tipo", label: "Tipo", width: 78 },
        { key: "armazem", label: "Armazém", width: 70 },
        { key: "chegou", label: "Chegou", numeric: true, width: 50 },
        { key: "reservado", label: "Reservado", labelPdf: "Reserv.", numeric: true, width: 52 },
        { key: "vendido", label: "Vendido", numeric: true, width: 50 },
        { key: "disp", label: "Disponível", numeric: true, width: 58 },
        { key: "dias", label: "Dias parado", numeric: true, width: 50 }
      ];
      const rows = linhas.map(l => {
        const p = svGetProduto(l.codigo);
        // parado = chegou e ainda não vendido (o reservado continua no armazém, parado); sem nada parado, em branco
        const parado = (l.chegou - l.vendido) > 0 ? svDiasDesde(l.desde) : null;
        return {
          codigo: l.codigo, medida: p ? p.medida : "(produto removido)", marca: (p && p.marca) || "—", tipo: svRelTipoPneu(p && p.categoria),
          armazem: svNomeArmazem(l.armazem), chegou: l.chegou, reservado: l.reservado, vendido: l.vendido, disp: l.disp, dias: parado
        };
      });

      const soma = campo => rows.reduce((s, r) => s + r[campo], 0);
      const maisAntigo = rows.filter(r => r.dias !== null).sort((a, b) => b.dias - a.dias)[0];
      const incluir = filtro === "disponivel" ? "Só com saldo disponível" : filtro === "zerado" ? "Só com saldo zerado" : "Todos os produtos";
      const summaryLines = [
        ...(filtro3 ? [{ label: "Marca", value: filtro3 }] : []),
        { label: "Produtos incluídos", value: fmt(new Set(rows.map(r => r.codigo)).size) },
        { label: "Total que chegou", value: fmt(soma("chegou")) },
        { label: "Reservado e vendido", value: fmt(soma("reservado") + soma("vendido")) },
        { label: "Mais antigo parado", value: maisAntigo ? `${fmt(maisAntigo.dias)} dias (${maisAntigo.codigo} · ${maisAntigo.armazem})` : "—" },
        { label: "Disponível (saldo)", value: fmt(soma("disp")), total: true }
      ];
      return { columns, rows, summaryLines, summaryLarga: true, subtitulo: `Situação em ${formatDateBR(todayISO())} · ${incluir} · ${svRelArmazemTxt(filtro2)}` };
    }
  },

  svPrevisto: {
    title: "Relatório de Estoque previsto (Sem Venda)",
    hasDateRange: true,
    noLogo: true,
    // filtro = mostrar ("" ou "falta" = só o que falta chegar, "chegou", "tudo"); filtro2 = armazém; de/ate = chegada
    build(de, ate, filtro, codigos, agrupar, filtro2) {
      const calc = svCalcularEstoque();
      const modo = filtro || "falta";
      const statusEscolhido = modo.startsWith("st:") ? modo.slice(3) : ""; // "st:PRESENCIADO" = só os processos nesse status
      let procs = svState.previsoes.slice();
      if (statusEscolhido) procs = procs.filter(p => p.status === statusEscolhido);
      else if (modo === "falta") procs = procs.filter(p => !svStatusChegou(p.status));
      else if (modo === "chegou") procs = procs.filter(p => svStatusChegou(p.status));
      if (filtro2) procs = procs.filter(p => filtro2 === SV_REL_SEM_ARMAZEM ? !p.armazem : p.armazem === filtro2);
      // com período de chegada escolhido, processo sem data de chegada fica de fora
      if (de || ate) procs = procs.filter(p => p.dataChegada && (!de || p.dataChegada >= de) && (!ate || p.dataChegada <= ate));
      procs.sort((a, b) => (a.dataChegada || "9999").localeCompare(b.dataChegada || "9999") || a.numeroProcesso.localeCompare(b.numeroProcesso));

      const columns = [
        { key: "processo", label: "Processo", mono: true, width: 58 },
        { key: "status", label: "Status", width: 92 },
        { key: "armazem", label: "Armazém", width: 62 },
        { key: "chegada", label: "Chegada", mono: true, width: 66 },
        { key: "codigo", label: "Código", mono: true, width: 56 },
        { key: "medida", label: "Medida", width: 150 },
        { key: "qtd", label: "Qtd", numeric: true, width: 40 },
        { key: "comprometido", label: "Reservado/vendido", labelPdf: "Res./vend.", numeric: true, width: 50 },
        { key: "livre", label: "Livre", numeric: true, width: 42 },
        { key: "custoUnit", label: "Custo unit.", money: true, width: 66 },
        { key: "custoTotal", label: "Custo total", money: true, width: 78 }
      ];
      const rows = [];
      const porMes = new Map();
      let semData = 0;
      procs.forEach(p => {
        const chegou = svStatusChegou(p.status);
        svLivrePorMedida(p, calc).forEach(m => {
          const prod = svGetProduto(m.codigo);
          const comCusto = p.itens.filter(it => it.codigo === m.codigo && it.custoUnitario !== null && it.custoUnitario !== undefined && Number.isFinite(Number(it.custoUnitario)));
          const qtdCusto = comCusto.reduce((s, it) => s + (Number(it.quantidade) || 0), 0);
          const custoTotal = comCusto.reduce((s, it) => s + (Number(it.quantidade) || 0) * Number(it.custoUnitario), 0);
          rows.push({
            processo: p.numeroProcesso, status: p.status, armazem: svNomeArmazem(p.armazem),
            chegada: p.dataChegada ? formatDateBR(p.dataChegada) : "—",
            codigo: m.codigo, medida: prod ? prod.medida : "(produto removido)", qtd: m.total, comprometido: m.reservado + m.vendido,
            // o que já chegou entra no saldo do armazém (relatório de Estoque atual): "livre" aqui só vale para o que ainda vem
            livre: chegou ? null : m.livre,
            custoUnit: qtdCusto > 0 ? custoTotal / qtdCusto : null, custoTotal: qtdCusto > 0 ? custoTotal : null
          });
          if (p.dataChegada) porMes.set(p.dataChegada.slice(0, 7), (porMes.get(p.dataChegada.slice(0, 7)) || 0) + m.total);
          else semData += m.total;
        });
      });

      const custos = procs.map(p => svCustoDoProcesso(p));
      const livreCaminho = rows.reduce((s, r) => s + (r.livre || 0), 0);
      const modoTxt = statusEscolhido ? `Status: ${statusEscolhido.charAt(0) + statusEscolhido.slice(1).toLowerCase()}` : modo === "chegou" ? "Só o que já chegou" : modo === "tudo" ? "Todos os processos" : "Só o que falta chegar";
      const summaryLines = [
        { label: "Processos incluídos", value: fmt(procs.length) },
        { label: "Processos sem custo informado", value: fmt(custos.filter(c => !c.temCusto).length) },
        ...[...porMes.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([mes, q]) => ({ label: `Chegadas em ${svRelMes(mes)}`, value: `${fmt(q)} un.` })),
        ...(semData ? [{ label: "Sem data de chegada", value: `${fmt(semData)} un.` }] : []),
        { label: "Custo informado (soma)", value: formatMoney(custos.reduce((s, c) => s + (c.temCusto ? c.total : 0), 0)) },
        { label: "A caminho (livre)", value: fmt(livreCaminho), total: true }
      ];
      const periodo = (de || ate) ? ` · Chegada: ${de ? formatDateBR(de) : "início"} até ${ate ? formatDateBR(ate) : "sem limite"}` : "";
      return { columns, rows, summaryLines, summaryLarga: true, subtitulo: `${modoTxt} · ${svRelArmazemTxt(filtro2)}${periodo}` };
    }
  },

  svReservasVendas: {
    title: "Relatório de Reservas e Vendas (Sem Venda)",
    hasDateRange: true,
    noLogo: true,
    // filtro = situação ("" = reservas e vendas, "ativa", "vendida", "cancelada", "todas"); filtro2 = vendedor interno;
    // filtro3 = representante; agrupar = armazém (o 5º parâmetro não agrupa nada aqui: é a vaga do select de armazém do cartão)
    build(de, ate, filtro, codigos, agrupar, filtro2, filtro3) {
      const SITUACAO = { ATIVA: "Reserva", VENDIDA: "Vendida", CANCELADA: "Cancelada" };
      const aceita = { "": ["ATIVA", "VENDIDA"], ativa: ["ATIVA"], vendida: ["VENDIDA"], cancelada: ["CANCELADA"], todas: ["ATIVA", "VENDIDA", "CANCELADA"] }[filtro || ""] || ["ATIVA", "VENDIDA"];
      const dia = r => (r.situacao === "VENDIDA" ? svDiaDaVenda(r) : "") || r.data || "";
      const armazemDe = r => { const prev = r.previsaoId ? svState.previsoes.find(p => p.id === r.previsaoId) : null; return prev ? prev.armazem : r.armazem; };

      // reserva de cliente de outro executivo vem mascarada do servidor: fica fora do relatório
      let lista = svState.reservas.filter(r => !svReservaMascarada(r) && aceita.includes(r.situacao));
      if (de) lista = lista.filter(r => dia(r) >= de);
      if (ate) lista = lista.filter(r => dia(r) && dia(r) <= ate);
      if (filtro2) lista = lista.filter(r => r.vendedorInterno === filtro2);
      if (filtro3) lista = lista.filter(r => filtro3 === SV_REL_SEM_ARMAZEM ? !r.representante : r.representante === filtro3);
      if (agrupar) lista = lista.filter(r => agrupar === SV_REL_SEM_ARMAZEM ? !armazemDe(r) : armazemDe(r) === agrupar);
      lista.sort((a, b) => dia(a).localeCompare(dia(b)) || (a.numeroPedido || 0) - (b.numeroPedido || 0) || a.codigo.localeCompare(b.codigo));

      const columns = [
        { key: "pedido", label: "Pedido", mono: true, width: 38 },
        { key: "data", label: "Data", mono: true, width: 62 },
        { key: "situacao", label: "Situação", width: 52 },
        { key: "cliente", label: "Cliente", width: 120 },
        { key: "vendedor", label: "Vendedor interno", labelPdf: "Vend. int.", width: 58 },
        { key: "representante", label: "Representante", labelPdf: "Repres.", width: 58 },
        { key: "codigo", label: "Código", mono: true, width: 54 },
        { key: "medida", label: "Medida", width: 120 },
        { key: "qtd", label: "Qtd", numeric: true, width: 34 },
        { key: "preco", label: "Preço unit.", money: true, width: 64 },
        { key: "total", label: "Total", money: true, width: 72 },
        { key: "pagamento", label: "Pagamento", width: 58 },
        { key: "armazem", label: "Armazém", width: 54 }
      ];
      const rows = lista.map(r => {
        const prod = svGetProduto(r.codigo);
        const vendida = r.situacao === "VENDIDA";
        const preco = vendida ? svPrecoDaVenda(r) : null;
        return {
          pedido: r.numeroPedido !== null && r.numeroPedido !== undefined ? String(r.numeroPedido) : "—",
          data: dia(r) ? formatDateBR(dia(r)) : "—", situacao: SITUACAO[r.situacao] || r.situacao, cliente: r.cliente || "—",
          vendedor: r.vendedorInterno || "—", representante: r.representante || "—", codigo: r.codigo, medida: prod ? prod.medida : "(produto removido)",
          qtd: r.quantidade, preco, total: preco !== null ? preco * r.quantidade : null,
          pagamento: r.formaPagamento || r.condicaoPagamento || "—", armazem: svNomeArmazem(armazemDe(r)),
          _r: r
        };
      });

      const pneus = sit => lista.filter(r => r.situacao === sit).reduce((s, r) => s + r.quantidade, 0);
      const vendidas = rows.filter(x => x._r.situacao === "VENDIDA");
      const porVendedor = new Map();
      vendidas.forEach(x => { if (x.total !== null) porVendedor.set(x._r.vendedorInterno || "Sem vendedor", (porVendedor.get(x._r.vendedorInterno || "Sem vendedor") || 0) + x.total); });
      const semPreco = vendidas.filter(x => x.total === null).length;
      const totalVendido = vendidas.reduce((s, x) => s + (x.total || 0), 0);
      const situacaoTxt = { "": "Reservas e vendas", ativa: "Só reservas em aberto", vendida: "Só vendas", cancelada: "Só canceladas", todas: "Todas as situações" }[filtro || ""] || "Reservas e vendas";
      const summaryLines = [
        { label: "Pedidos incluídos", value: fmt(new Set(lista.map(r => r.pedidoId || r.id)).size) },
        { label: "Reservas em aberto (pneus)", value: fmt(pneus("ATIVA")) },
        ...(aceita.includes("CANCELADA") ? [{ label: "Canceladas (pneus)", value: fmt(pneus("CANCELADA")) }] : []),
        { label: "Vendas (pneus)", value: fmt(pneus("VENDIDA")) },
        ...(semPreco ? [{ label: "Vendas sem preço informado", value: fmt(semPreco) }] : []),
        ...[...porVendedor.entries()].sort((a, b) => b[1] - a[1]).map(([nome, v]) => ({ label: `Vendido por ${nome}`, value: formatMoney(v) })),
        { label: "Total vendido", value: formatMoney(totalVendido), total: true }
      ];
      const periodo = `Período: ${de ? formatDateBR(de) : "início"} até ${ate ? formatDateBR(ate) : "hoje"}`;
      const extras = [filtro2 ? `Vendedor: ${filtro2}` : "", filtro3 ? `Representante: ${filtro3 === SV_REL_SEM_ARMAZEM ? "sem representante" : filtro3}` : "", agrupar ? `Armazém: ${svRelArmazemTxt(agrupar)}` : ""].filter(Boolean);
      return { columns, rows, summaryLines, summaryLarga: true, subtitulo: [periodo, situacaoTxt, ...extras].join(" · ") };
    }
  }
};

/* ---------- Tela "Relatórios" do Sem Venda: só preenche as listas dos filtros (os botões são os do app.js) ---------- */

function svRelPreencherSelect(id, primeira, opcoes) {
  const sel = document.getElementById(id);
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = `<option value="">${primeira}</option>` + opcoes.map(([v, t]) => `<option value="${escapeAttr(v)}">${escapeHtml(t)}</option>`).join("");
  if (opcoes.some(([v]) => v === atual)) sel.value = atual;
}

function svRenderRelatorios() {
  const armazens = [...SV_ARMAZENS, ...[...new Set([
    ...svState.previsoes.map(p => p.armazem),
    ...svState.reservas.map(r => r.armazem)
  ])].filter(a => a && !SV_ARMAZENS.includes(a)).sort()].map(a => [a, a]);
  armazens.push([SV_REL_SEM_ARMAZEM, "Sem armazém"]);
  const marcas = [...new Set(svState.produtos.map(p => p.marca).filter(Boolean))].sort().map(m => [m, m]);
  const vendedores = [...new Set(svState.reservas.map(r => r.vendedorInterno).filter(Boolean))].sort().map(v => [v, v]);
  const representantes = [...new Set(svState.reservas.map(r => r.representante).filter(Boolean))].sort().map(v => [v, v]);
  representantes.push([SV_REL_SEM_ARMAZEM, "Sem representante"]);

  svRelPreencherSelect("svRelEstArmazem", "Todos os armazéns", armazens);
  svRelPreencherSelect("svRelEstMarca", "Todas as marcas", marcas);
  svRelPreencherSelect("svRelPrevArmazem", "Todos os armazéns", armazens);
  // "Mostrar" do Estoque previsto: as 3 opções fixas do HTML + um status específico (valor "st:STATUS")
  const mostrar = document.getElementById("svRelPrevMostrar");
  if (mostrar) {
    const atual = mostrar.value;
    mostrar.querySelectorAll("optgroup").forEach(g => g.remove());
    const grupo = document.createElement("optgroup");
    grupo.label = "Um status específico";
    SV_PREVISTO_STATUS.forEach(s => {
      const o = document.createElement("option");
      o.value = "st:" + s;
      o.textContent = s.charAt(0) + s.slice(1).toLowerCase();
      grupo.appendChild(o);
    });
    mostrar.appendChild(grupo);
    if ([...mostrar.options].some(o => o.value === atual)) mostrar.value = atual;
  }
  svRelPreencherSelect("svRelResVendedor", "Todos os vendedores", vendedores);
  svRelPreencherSelect("svRelResRepresentante", "Todos os representantes", representantes);
  svRelPreencherSelect("svRelResArmazem", "Todos os armazéns", armazens);
}
