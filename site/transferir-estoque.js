/* Transferir ESTOQUE (saldo) entre Varejo e Sem Venda, nos dois sentidos, e desfazer (só administrador).
   A troca em si roda no banco, numa transação só (sql/transferir_estoque_varejo_sem_venda.sql: transferir_estoque e
   desfazer_transferencia_estoque). Aqui ficam: o botão nas telas de Estoque, a janela (várias medidas de uma vez, mostra
   como o saldo fica antes de confirmar), o histórico e a atualização das telas.
   Só sai saldo LIVRE: no Varejo, entradas - saídas; no Sem Venda, chegou - reservado - vendido, por armazém.
   Para processo que ainda não chegou existe o botão da ficha do processo (transferir-processo.js).
   Carrega DEPOIS do semvenda.js e ANTES do app.js; usa funções dos dois em tempo de execução. */

let treEstado = null; // { sentido: "varejo_para_sv" | "sv_para_varejo", linhas: [{ codigo, armazem, qtd }] }
let treHistorico = [];
let treHistCarregadoEm = 0;
let treHistErro = "";
let treHistCarregando = null;
const treDetalhesAbertos = new Set();

// liberada pelo administrador em Usuários e acessos > Avançado (user_roles.pode_transferir_estoque); administrador sempre pode
let currentUserPodeTransferirEstoque = false;

// o sentido segue o acesso: quem tem o Varejo transfere do Varejo para o Sem Venda; quem tem o Sem Venda, do Sem Venda para o Varejo
function trePodeSentido(sentido) {
  if (!(currentUserIsAdmin || currentUserPodeTransferirEstoque)) return false;
  return sentido === "varejo_para_sv" ? temAcessoVarejo() : temAcessoSemVenda();
}
function trePode() { return trePodeSentido("varejo_para_sv") || trePodeSentido("sv_para_varejo"); }

function treEsc(s) { return escapeHtml(String(s === null || s === undefined ? "" : s)); }

function treNomes(sentido) { return sentido === "varejo_para_sv" ? ["Varejo", "Sem Venda"] : ["Sem Venda", "Varejo"]; }

/* ---------- saldos ---------- */

function treSaldoVarejo(codigo) { return computeProdutoTotais(codigo).saldo; }

function treLinhasSv() {
  const m = new Map();
  svCalcularEstoque().linhas.forEach(l => m.set(l.codigo + "|" + l.armazem, l));
  return m;
}
function treSvLivre(mapa, codigo, armazem) {
  const l = mapa.get(codigo + "|" + (armazem || ""));
  return l ? Math.max(0, l.chegou - l.reservado - l.vendido) : 0;
}
function treSvReservado(mapa, codigo, armazem) {
  const l = mapa.get(codigo + "|" + (armazem || ""));
  return l ? l.reservado + l.vendido : 0;
}
function treSvTotalLivre(mapa, codigo) {
  let t = 0;
  mapa.forEach(l => { if (l.codigo === codigo) t += Math.max(0, l.chegou - l.reservado - l.vendido); });
  return t;
}
function treArmazensComSaldo(mapa, codigo) {
  const a = [];
  mapa.forEach(l => { if (l.codigo === codigo && l.armazem && l.chegou - l.reservado - l.vendido > 0) a.push(l.armazem); });
  return a.sort();
}
// destino da transferência: os armazéns ativos, mais os que só existem nos dados (fora da lista, como sempre). Armazém DESATIVADO
// na lista não recebe estoque novo: fica de fora (ele continua como origem enquanto tiver saldo).
function treTodosArmazens() {
  const extras = new Set();
  const naLista = new Set(SV_ARMAZENS_OPCOES.map(o => o.valor));
  svState.previsoes.forEach(p => { if (p.armazem && !naLista.has(p.armazem)) extras.add(p.armazem); });
  return [...SV_ARMAZENS, ...[...extras].sort()];
}

// processo da entrada mais recente do produto no Varejo: é o número que acompanha o saldo no Sem Venda
function treProcessoDoProduto(codigo) {
  const ent = state.movimentos.filter(m => m.codigo === codigo && m.tipo === "entrada" && m.processo)
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  return ent.length ? ent[0].processo : "";
}

function treProdutoLabel(codigo) {
  const p = getProduto(codigo) || svGetProduto(codigo);
  return codigo + (p ? " · " + p.medida : "");
}

/* ---------- janela ---------- */

function treNovaLinha(sentido, codigo, armazem) {
  const mapa = treLinhasSv();
  let cod = codigo;
  if (!cod) {
    const usados = new Set((treEstado ? treEstado.linhas : []).map(l => l.codigo));
    const lista = treOpcoesProduto(sentido, mapa);
    const livre = lista.find(c => !usados.has(c));
    cod = livre || lista[0] || "";
  }
  const arm = sentido === "sv_para_varejo" ? (armazem || treArmazensComSaldo(mapa, cod)[0] || "") : "";
  return { codigo: cod, armazem: arm, qtd: "" };
}

function treOpcoesProduto(sentido, mapa) {
  if (sentido === "varejo_para_sv") return state.produtos.filter(p => treSaldoVarejo(p.codigo) > 0).map(p => p.codigo).sort();
  return svState.produtos.filter(p => treSvTotalLivre(mapa, p.codigo) > 0).map(p => p.codigo).sort();
}

async function treAbrir(sentido, codigo, armazem) {
  if (!trePodeSentido(sentido)) { toast("Você não tem permissão para transferir estoque nesse sentido."); return; }
  // dados do Sem Venda atualizados na hora: o saldo livre depende das reservas de agora (quem não tem o Sem Venda não lê essas tabelas)
  if (temAcessoSemVenda() && !(await svCarregarDados(true))) return;
  treEstado = { sentido, linhas: [] };
  treEstado.linhas = [treNovaLinha(sentido, codigo, armazem)];
  document.getElementById("treMotivo").value = "";
  document.getElementById("treErro").style.display = "none";
  document.getElementById("treOverlay").classList.add("show");
  treRenderJanela();
}

function treFechar() {
  document.getElementById("treOverlay").classList.remove("show");
  treEstado = null;
}

function treRenderJanela() {
  const s = treEstado.sentido;
  const n = treNomes(s);
  document.getElementById("treFluxo").innerHTML =
    `<span>${n[0]}</span><span class="transf-seta">→</span><span>${n[1]}</span>${trePodeSentido(s === "varejo_para_sv" ? "sv_para_varejo" : "varejo_para_sv") ? '<button type="button" class="btn small outline" id="treInverter" title="Inverter o sentido">⇄ Inverter sentido</button>' : ""}`;
  const btnInv = document.getElementById("treInverter");
  if (btnInv) btnInv.addEventListener("click", () => {
    treEstado.sentido = treEstado.sentido === "varejo_para_sv" ? "sv_para_varejo" : "varejo_para_sv";
    treEstado.linhas = [treNovaLinha(treEstado.sentido)];
    treRenderJanela();
  });
  const sv2v = s === "sv_para_varejo";
  document.getElementById("treCampoArm").style.display = sv2v ? "none" : "";
  if (!sv2v) {
    const sel = document.getElementById("treArmDestino");
    const atual = sel.value;
    const arms = treTodosArmazens();
    sel.innerHTML = `<option value="">Escolha o armazém</option>` + arms.map(a => `<option value="${escapeAttr(a)}">${treEsc(a)}</option>`).join("");
    sel.value = arms.includes(atual) ? atual : "";
  }
  treRenderMarcaBox();
  document.getElementById("treMarcaInfo").innerHTML = "";
  treRenderLinhas();
  treRenderResumo();
}

/* ---------- marca inteira ---------- */

function treMarcaDe(codigo) { return String((getProduto(codigo) || svGetProduto(codigo) || {}).marca || "").trim(); }

// linhas que a marca traria: uma por produto (Varejo) ou por produto+armazém (Sem Venda), com o saldo livre todo
function treLinhasDaMarca(marca, sentido) {
  const sv2v = sentido === "sv_para_varejo";
  const out = [];
  if (!sv2v) {
    state.produtos.filter(p => String(p.marca || "").trim() === marca).forEach(p => {
      const livre = treSaldoVarejo(p.codigo);
      if (livre > 0) out.push({ codigo: p.codigo, armazem: "", livre });
    });
  } else {
    treLinhasSv().forEach(l => {
      if (treMarcaDe(l.codigo) !== marca) return;
      const livre = l.chegou - l.reservado - l.vendido;
      if (livre > 0 && l.armazem) out.push({ codigo: l.codigo, armazem: l.armazem, livre });
    });
  }
  return out.sort((a, b) => a.codigo.localeCompare(b.codigo) || a.armazem.localeCompare(b.armazem));
}

// medidas da marca que existem no sistema de origem mas estão com todo o saldo reservado/vendido
function treMedidasSemLivre(marca, sentido) {
  if (sentido !== "sv_para_varejo") return [];
  const com = new Set(treLinhasDaMarca(marca, sentido).map(l => l.codigo));
  const sem = new Set();
  treLinhasSv().forEach(l => { if (treMarcaDe(l.codigo) === marca && l.chegou > 0 && !com.has(l.codigo)) sem.add(l.codigo); });
  return [...sem].sort();
}

function treRenderMarcaBox() {
  const s = treEstado.sentido;
  const por = new Map();
  const fonte = s === "varejo_para_sv" ? state.produtos.map(p => p.codigo) : svState.produtos.map(p => p.codigo);
  fonte.forEach(c => { const m = treMarcaDe(c); if (m && !por.has(m)) por.set(m, null); });
  const marcas = [];
  por.forEach((_, m) => { const ls = treLinhasDaMarca(m, s); if (ls.length) marcas.push({ m, medidas: new Set(ls.map(x => x.codigo)).size, un: ls.reduce((t, x) => t + x.livre, 0) }); });
  marcas.sort((a, b) => a.m.localeCompare(b.m));
  const sel = document.getElementById("treMarcaSel");
  const atual = sel.value;
  sel.innerHTML = marcas.length
    ? marcas.map(x => `<option value="${escapeAttr(x.m)}">${treEsc(x.m)} · ${x.medidas} medida${x.medidas > 1 ? "s" : ""} · ${fmt(x.un)} un.</option>`).join("")
    : `<option value="">Nenhuma marca com saldo livre</option>`;
  if (marcas.some(x => x.m === atual)) sel.value = atual;
  document.getElementById("treMarcaAdd").disabled = !marcas.length;
  // o seletor-padrao.js embrulha o select: avisa que as opções mudaram
  sel.dispatchEvent(new Event("change", { bubbles: true }));
}

function treMarcaAdicionar() {
  const marca = document.getElementById("treMarcaSel").value;
  if (!marca) return;
  const s = treEstado.sentido, sv2v = s === "sv_para_varejo";
  // tira a linha em branco do começo (sem quantidade) para a marca ocupar o lugar dela
  treEstado.linhas = treEstado.linhas.filter(l => l.codigo && parseInt(l.qtd, 10) > 0);
  const chaveDe = l => l.codigo + (sv2v ? "|" + l.armazem : "");
  const ja = new Set(treEstado.linhas.map(chaveDe));
  let novas = 0, repetidas = 0;
  treLinhasDaMarca(marca, s).forEach(x => {
    if (ja.has(chaveDe(x))) { repetidas++; return; }
    treEstado.linhas.push({ codigo: x.codigo, armazem: x.armazem, qtd: String(x.livre), marca });
    novas++;
  });
  const info = [];
  const sem = treMedidasSemLivre(marca, s);
  if (sem.length) info.push(`${sem.length} medida${sem.length > 1 ? "s" : ""} da marca ficou de fora porque todo o saldo está reservado ou vendido (${sem.join(", ")}).`);
  if (repetidas) info.push(`${repetidas} linha${repetidas > 1 ? "s já estavam" : " já estava"} na lista e foi mantida como está.`);
  document.getElementById("treMarcaInfo").innerHTML = info.map(t => `<div>${treEsc(t)}</div>`).join("");
  if (!treEstado.linhas.length) treEstado.linhas = [treNovaLinha(s)];
  treRenderLinhas();
  treRenderResumo();
}

function treRenderMarcasAdd() {
  const por = new Map();
  treEstado.linhas.forEach(l => { if (l.marca) { const p = por.get(l.marca) || { n: 0, un: 0 }; p.n++; p.un += parseInt(l.qtd, 10) || 0; por.set(l.marca, p); } });
  const el = document.getElementById("treMarcasAdd");
  el.innerHTML = [...por.entries()].map(([m, p]) => `<div class="tre-marca-cab"><span><b>${treEsc(m)}</b> · ${p.n} linha${p.n > 1 ? "s" : ""} · <b>${fmt(p.un)} un.</b></span><button type="button" class="btn small outline" data-tre-rmmarca="${escapeAttr(m)}">Remover a marca</button></div>`).join("");
  el.querySelectorAll("[data-tre-rmmarca]").forEach(b => b.addEventListener("click", () => {
    treEstado.linhas = treEstado.linhas.filter(l => l.marca !== b.dataset.treRmmarca);
    if (!treEstado.linhas.length) treEstado.linhas = [treNovaLinha(treEstado.sentido)];
    treRenderLinhas();
    treRenderResumo();
  }));
}

function treRenderLinhas() {
  treRenderMarcasAdd();
  const s = treEstado.sentido;
  const sv2v = s === "sv_para_varejo";
  const mapa = treLinhasSv();
  const opcoes = new Set(treOpcoesProduto(s, mapa));
  treEstado.linhas.forEach(l => { if (l.codigo) opcoes.add(l.codigo); });
  const lista = [...opcoes].sort();
  let h = `<div class="table-wrap"><table class="tre-linhas"><thead><tr><th>Produto</th>${sv2v ? `<th class="tre-col-arm">Armazém de origem</th>` : ""}<th class="num tre-col-livre">Livre em ${treNomes(s)[0]}</th><th class="num tre-col-qtd">Quantidade</th><th class="tre-col-x"></th></tr></thead><tbody>`;
  treEstado.linhas.forEach((l, i) => {
    const optProd = lista.map(c => {
      const sufixo = sv2v ? ` (${fmt(treSvTotalLivre(mapa, c))} un.)` : ` (${fmt(treSaldoVarejo(c))} un.)`;
      return `<option value="${escapeAttr(c)}"${c === l.codigo ? " selected" : ""}>${treEsc(treProdutoLabel(c) + sufixo)}</option>`;
    }).join("");
    let armCol = "";
    if (sv2v) {
      const arms = new Set(treArmazensComSaldo(mapa, l.codigo));
      if (l.armazem) arms.add(l.armazem);
      armCol = `<td><select class="cell-input" data-tre-i="${i}" data-tre-k="armazem" aria-label="Armazém de origem">${[...arms].sort().map(a => `<option value="${escapeAttr(a)}"${a === l.armazem ? " selected" : ""}>${treEsc(a)} (${fmt(treSvLivre(mapa, l.codigo, a))})</option>`).join("")}</select></td>`;
    }
    h += `<tr><td><select class="cell-input" data-tre-i="${i}" data-tre-k="codigo" aria-label="Produto">${optProd}</select></td>${armCol}
      <td class="num" data-tre-livre="${i}">${fmt(treLivreOrigem(l, mapa))}</td>
      <td><input type="number" class="cell-input tre-qtd" min="1" step="1" inputmode="numeric" placeholder="0" value="${escapeAttr(l.qtd)}" data-tre-i="${i}" data-tre-k="qtd" aria-label="Quantidade"></td>
      <td><button type="button" class="icon-btn" data-tre-rm="${i}" title="Tirar este produto"${treEstado.linhas.length === 1 ? " disabled" : ""}>×</button></td></tr>`;
  });
  h += `</tbody></table></div>`;
  const wrap = document.getElementById("treLinhas");
  wrap.innerHTML = h;
  wrap.querySelectorAll("select[data-tre-k]").forEach(el => {
    el.addEventListener("change", () => {
      const l = treEstado.linhas[Number(el.dataset.treI)];
      l[el.dataset.treK] = el.value;
      if (el.dataset.treK === "codigo") delete l.marca;
      if (el.dataset.treK === "codigo") delete l.marca;
      if (el.dataset.treK === "codigo" && treEstado.sentido === "sv_para_varejo") l.armazem = treArmazensComSaldo(treLinhasSv(), l.codigo)[0] || "";
      treRenderLinhas();
      treRenderResumo();
    });
  });
  wrap.querySelectorAll("input[data-tre-k=qtd]").forEach(el => {
    el.addEventListener("input", () => { treEstado.linhas[Number(el.dataset.treI)].qtd = el.value; treRenderResumo(); });
  });
  wrap.querySelectorAll("[data-tre-rm]").forEach(b => {
    b.addEventListener("click", () => { treEstado.linhas.splice(Number(b.dataset.treRm), 1); treRenderLinhas(); treRenderResumo(); });
  });
}

function treLivreOrigem(l, mapa) {
  return treEstado.sentido === "varejo_para_sv" ? Math.max(0, treSaldoVarejo(l.codigo)) : treSvLivre(mapa || treLinhasSv(), l.codigo, l.armazem);
}

// valida as linhas e devolve { erros, avisos, validas, incompleta }
function treAnalisar() {
  const s = treEstado.sentido, sv2v = s === "sv_para_varejo";
  const mapa = treLinhasSv();
  const erros = [], avisos = [], validas = [], vistos = new Set();
  let incompleta = false;
  treEstado.linhas.forEach(l => {
    const q = parseInt(l.qtd, 10);
    if (!l.codigo || !(q > 0)) { incompleta = true; return; }
    if (sv2v && !l.armazem) { erros.push(`${l.codigo}: escolha o armazém de origem.`); return; }
    const chave = l.codigo + (sv2v ? "|" + l.armazem : "");
    if (vistos.has(chave)) { erros.push(`${l.codigo} aparece mais de uma vez${sv2v ? ` no ${l.armazem}` : ""}. Junte as quantidades numa linha só.`); return; }
    vistos.add(chave);
    const livre = treLivreOrigem(l, mapa);
    if (q > livre) {
      const res = sv2v ? treSvReservado(mapa, l.codigo, l.armazem) : 0;
      erros.push(`${l.codigo}: só ${fmt(livre)} un. estão livres ${sv2v ? "no " + l.armazem : "no Varejo"}.${res ? ` ${fmt(res)} un. estão reservadas ou vendidas e não saem.` : ""}`);
      return;
    }
    validas.push({ l, q, livre });
  });
  validas.forEach(v => {
    const c = v.l.codigo;
    if (!sv2v) {
      const depois = v.livre - v.q;
      if (depois < ESTOQUE_BAIXO_LIMITE) avisos.push(`${c} vai ficar com ${fmt(depois)} un. no Varejo (limite de estoque baixo: ${ESTOQUE_BAIXO_LIMITE}). A saída gera um aviso de estoque baixo.`);
      if (!svGetProduto(c)) avisos.push(`O produto ${c} não existe no Sem Venda. Ele será cadastrado lá, copiando o cadastro do Varejo.`);
    } else {
      const depois = treSvTotalLivre(mapa, c) - v.q;
      if (depois < SV_ESTOQUE_BAIXO_LIMITE) avisos.push(`${c} vai ficar com ${fmt(depois)} un. livres no Sem Venda (limite de estoque baixo: ${fmt(SV_ESTOQUE_BAIXO_LIMITE)}).`);
      if (!getProduto(c)) avisos.push(`O produto ${c} não existe no Varejo. Ele será cadastrado lá, copiando o cadastro do Sem Venda.`);
    }
  });
  if (sv2v && validas.length) avisos.push("O armazém e o custo do Sem Venda não existem no Varejo e se perdem na transferência.");
  return { erros, avisos, validas, incompleta, mapa };
}

function treRenderResumo() {
  const s = treEstado.sentido, sv2v = s === "sv_para_varejo", n = treNomes(s);
  const a = treAnalisar();
  const armDest = document.getElementById("treArmDestino").value;

  let h = "";
  if (a.erros.length) h += `<div class="transf-aviso erro"><b>Não dá para transferir agora.</b><ul>${a.erros.map(e => `<li>${treEsc(e)}</li>`).join("")}</ul></div>`;
  a.avisos.forEach(x => { h += `<div class="transf-aviso info">${treEsc(x)}</div>`; });
  document.getElementById("treAvisos").innerHTML = h;

  let q = "";
  if (a.validas.length) {
    let total = 0;
    q = `<div class="tre-quadro"><table><thead><tr><th>Produto</th><th class="num">${n[0]} (sai)</th><th class="num">${n[1]} (entra)</th></tr></thead><tbody>`;
    a.validas.forEach(v => {
      total += v.q;
      const c = v.l.codigo;
      const antes = sv2v ? treSaldoVarejo(c) : (armDest ? treSvLivre(a.mapa, c, armDest) : null);
      const dest = antes === null ? `<span class="muted">escolha o armazém</span>` : `${fmt(antes)}<span class="tre-seta">→</span><span class="tre-mais">${fmt(antes + v.q)}</span>`;
      const sub = sv2v ? `do ${v.l.armazem}` : (armDest ? `para ${armDest}` : "");
      const proc = !sv2v ? treProcessoDoProduto(c) : "";
      q += `<tr><td><span class="mono">${treEsc(c)}</span> · ${treEsc((getProduto(c) || svGetProduto(c) || {}).medida || "")}<div class="tre-sub">${treEsc(sub)}${proc ? ` · processo ${treEsc(proc)}` : ""}</div></td>
        <td class="num">${fmt(v.livre)}<span class="tre-seta">→</span><span class="tre-menos">${fmt(v.livre - v.q)}</span></td><td class="num">${dest}</td></tr>`;
    });
    q += `<tr class="total"><td>Total</td><td class="num" colspan="2">${fmt(total)} un. de ${a.validas.length} produto${a.validas.length > 1 ? "s" : ""}</td></tr></tbody></table></div>`;
  }
  document.getElementById("treQuadro").innerHTML = q;

  document.getElementById("treEfeitos").innerHTML = sv2v
    ? `<li>Sai do <b>Sem Venda</b> dos processos já chegados daquele armazém (o mais antigo primeiro) e entra no <b>Varejo</b> como entrada de estoque, com o número do processo.</li><li>Fica no histórico com o seu nome, o motivo e o armazém de onde saiu.</li>`
    : `<li>Sai do <b>Varejo</b> como movimentação do tipo Transferência (aparece em Movimentações) e entra no <b>Sem Venda</b>, no armazém escolhido, como estoque já chegado e sem custo, com o número do processo de origem.</li><li>Fica no histórico com o seu nome e o motivo.</li>`;

  const motivo = document.getElementById("treMotivo").value.trim();
  const faltas = [];
  if (!a.validas.length || a.incompleta) faltas.push("informe a quantidade de cada produto");
  if (!sv2v && !armDest) faltas.push("escolha o armazém");
  if (!motivo) faltas.push("escreva o motivo");
  else if (!/[a-zA-ZÀ-ÖØ-öø-ÿ]/.test(motivo)) faltas.push("o motivo não pode ser só números");
  const ok = !a.erros.length && !faltas.length;
  const btn = document.getElementById("treOk");
  const unidades = a.validas.reduce((t, v) => t + v.q, 0);
  btn.disabled = !ok;
  btn.textContent = ok ? `Transferir ${fmt(unidades)} un.` : "Transferir estoque";
  document.getElementById("treHint").textContent = ok || a.erros.length ? "" : `Falta: ${faltas.join(", ")}.`;
  treEstado.linhas.forEach((l, i) => { const c = document.querySelector(`[data-tre-livre="${i}"]`); if (c) c.textContent = fmt(treLivreOrigem(l, a.mapa)); });
}

async function treConfirmar() {
  if (!treEstado) return;
  const a = treAnalisar();
  const sv2v = treEstado.sentido === "sv_para_varejo";
  const armDest = document.getElementById("treArmDestino").value;
  const motivo = document.getElementById("treMotivo").value.trim();
  if (a.erros.length || !a.validas.length || a.incompleta || !motivo || (!sv2v && !armDest)) { treRenderResumo(); return; }
  const itens = a.validas.map(v => ({
    codigo: v.l.codigo,
    quantidade: v.q,
    armazem: sv2v ? v.l.armazem : armDest,
    processo: sv2v ? null : (treProcessoDoProduto(v.l.codigo) || null)
  }));
  const ok = document.getElementById("treOk");
  const erro = document.getElementById("treErro");
  ok.disabled = true;
  ok.textContent = "Transferindo...";
  erro.style.display = "none";
  const { data, error } = await sb.rpc("transferir_estoque", { p_sentido: treEstado.sentido, p_itens: itens, p_motivo: motivo });
  if (error) {
    erro.textContent = error.message || "Não foi possível transferir o estoque.";
    erro.style.display = "block";
    treRenderResumo();
    return;
  }
  const sentido = treEstado.sentido;
  treFechar();
  await treAposMudanca(data);
  toast(`${fmt(data.total)} un. transferidas ${sentido === "varejo_para_sv" ? "do Varejo para o Sem Venda" : "do Sem Venda para o Varejo"}.`, 5000);
}

// traz o que o banco mudou (movimentos do Varejo, processos do Sem Venda, produtos copiados) e redesenha
async function treAposMudanca(data) {
  try {
    const ids = (data && data.movimentos) || [];
    if (ids.length) {
      const { data: movs } = await sb.from("movimentos").select("*").in("id", ids);
      (movs || []).forEach(r => guardarNoEstado("movimentos", "id", movimentoFromRow(r)));
    }
    if (data && data.produtos_cadastrados > 0) {
      const cods = [...new Set(((data.itens) || []).map(i => i.codigo))];
      const { data: prods } = await sb.from("produtos").select("*").in("codigo", cods);
      (prods || []).forEach(r => { if (!state.produtos.some(x => x.codigo === r.codigo)) state.produtos.push(produtoFromRow(r)); });
    }
    if (temAcessoSemVenda()) await svCarregarDados(true);
    renderEstoque();
    svRenderEstoque();
    if (document.getElementById("view-movimentacoes").classList.contains("active")) renderMovimentos();
    await treHistCarregar(true);
  } catch (e) {
    console.error("Transferência feita, mas a tela não atualizou:", e);
    toast("Estoque transferido, mas a tela não atualizou sozinha. Recarregue a página.");
  }
}

/* ---------- histórico ---------- */

function treHistCarregar(forcar) {
  if (!trePode()) return Promise.resolve();
  if (treHistCarregando) return treHistCarregando;
  if (!forcar && treHistCarregadoEm && Date.now() - treHistCarregadoEm < 60000) return Promise.resolve();
  treHistCarregando = (async () => {
    const { data, error } = await sb.from("transferencias_estoque").select("*").order("created_at", { ascending: false }).limit(200);
    treHistCarregando = null;
    if (error) { treHistErro = error.message || "erro"; treHistorico = []; }
    else { treHistErro = ""; treHistorico = data || []; }
    treHistCarregadoEm = Date.now();
    treRenderHist();
  })();
  return treHistCarregando;
}

function treDataHora(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) + " " + d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}

function treRenderHist() {
  ["treHistV", "treHistSV"].forEach(id => {
    const alvo = document.getElementById(id);
    if (!alvo) return;
    const card = alvo.closest(".card");
    if (card) card.style.display = trePode() ? "" : "none";
    if (treHistErro) {
      alvo.innerHTML = `<div class="empty-state">Não foi possível carregar o histórico (${treEsc(treHistErro)}). Se for a primeira vez, falta rodar o SQL transferir_estoque_varejo_sem_venda.sql.</div>`;
      return;
    }
    if (!treHistorico.length) { alvo.innerHTML = `<div class="empty-state">Nenhuma transferência de estoque ainda.</div>`; return; }
    const admin = !!currentUserIsAdmin;
    alvo.innerHTML = `<table><thead><tr><th>Data</th><th>Sentido</th><th>Produtos</th><th class="num">Unidades</th><th>Quem</th><th>Motivo</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${treHistorico.map(t => {
      const n = treNomes(t.sentido);
      const itens = Array.isArray(t.itens) ? t.itens : [];
      const cods = new Set(itens.map(i => i.codigo));
      const situacao = t.desfeita_em
        ? `<span class="status-pill pill-neutro" title="${treEsc(t.desfeita_motivo || "")}">Desfeita em ${treEsc(treDataHora(t.desfeita_em).split(" ")[0])}</span>`
        : (t.desfazimento_de ? `<span class="status-pill pill-neutro">Desfazimento</span>` : `<span class="status-pill pill-normal">Valendo</span>`);
      const podeDesfazer = admin && !t.desfeita_em && !t.desfazimento_de;
      const aberto = treDetalhesAbertos.has(t.id);
      let linha = `<tr>
        <td class="mono">${treEsc(treDataHora(t.created_at))}</td>
        <td><span class="badge transferencia">${n[0]} → ${n[1]}</span></td>
        <td>${cods.size} produto${cods.size === 1 ? "" : "s"}</td>
        <td class="num">${fmt(t.total_unidades)}</td>
        <td>${treEsc(t.por || "—")}</td>
        <td>${treEsc(t.motivo)}</td>
        <td>${situacao}</td>
        <td><div class="row-actions"><button type="button" class="btn small outline" data-tre-det="${escapeAttr(t.id)}">${aberto ? "Esconder itens" : "Ver itens"}</button>${podeDesfazer ? `<button type="button" class="btn small danger" data-tre-desfazer="${escapeAttr(t.id)}">Desfazer</button>` : ""}</div></td></tr>`;
      if (aberto) {
        linha += `<tr class="tre-det"><td colspan="8"><table><thead><tr><th>Código</th><th>Medida</th><th>Armazém</th><th>Processo</th><th class="num">Qtd.</th></tr></thead><tbody>${itens.map(i =>
          `<tr><td class="mono">${treEsc(i.codigo)}</td><td>${treEsc(i.medida || "")}</td><td>${treEsc(i.armazem || "—")}</td><td class="mono">${treEsc(i.processo || "—")}</td><td class="num">${fmt(i.quantidade)}</td></tr>`).join("")}</tbody></table></td></tr>`;
      }
      return linha;
    }).join("")}</tbody></table>`;
  });
}

async function treDesfazer(id) {
  const t = treHistorico.find(x => x.id === id);
  if (!t || !currentUserIsAdmin) return;
  const n = treNomes(t.sentido);
  const motivo = await motivoModal("Desfazer transferência", `Isto faz a transferência no sentido contrário (${n[1]} → ${n[0]}, ${fmt(t.total_unidades)} un.), com as mesmas quantidades, armazéns e processos. Só dá certo se esse saldo ainda estiver livre. Por que desfazer?`);
  if (!motivo) return;
  const { data, error } = await sb.rpc("desfazer_transferencia_estoque", { p_id: id, p_motivo: motivo });
  if (error) { toast(error.message || "Não foi possível desfazer a transferência.", 9000); return; }
  await treAposMudanca(data);
  toast("Transferência desfeita.", 5000);
}

/* ---------- ligações com as telas ---------- */

// chamado pelos renders de Estoque: mostra/esconde os botões conforme a permissão e redesenha o histórico
function treAtualizarTela() {
  [["btnTransfEstoqueV", "varejo_para_sv"], ["btnTransfEstoqueSV", "sv_para_varejo"]].forEach(([id, sent]) => { const b = document.getElementById(id); if (b) b.style.display = trePodeSentido(sent) ? "" : "none"; });
  treHistCarregar(false).then(treRenderHist);
  treRenderHist();
}

// botão ⇄ da linha da tabela de Estoque
function treBotaoLinha(sentido, codigo) {
  if (!trePodeSentido(sentido)) return "";
  const destino = sentido === "varejo_para_sv" ? "Sem Venda" : "Varejo";
  return `<button type="button" class="icon-btn tre-btn-linha" data-tre-abrir="${escapeAttr(codigo)}" data-tre-sentido="${sentido}" title="Transferir este produto para o ${destino}" aria-label="Transferir este produto para o ${destino}">⇄</button>`;
}

function initTransferirEstoque() {
  const ov = document.getElementById("treOverlay");
  if (!ov) return;
  document.getElementById("treCancelar").addEventListener("click", treFechar);
  ov.addEventListener("click", (e) => { if (e.target.id === "treOverlay") treFechar(); });
  document.getElementById("treOk").addEventListener("click", treConfirmar);
  document.getElementById("treMotivo").addEventListener("input", treRenderResumo);
  document.getElementById("treArmDestino").addEventListener("change", treRenderResumo);
  document.getElementById("treMarcaAdd").addEventListener("click", treMarcaAdicionar);
  document.getElementById("treAdd").addEventListener("click", () => {
    treEstado.linhas.push(treNovaLinha(treEstado.sentido));
    treRenderLinhas();
    treRenderResumo();
  });
  document.getElementById("btnTransfEstoqueV").addEventListener("click", () => treAbrir("varejo_para_sv"));
  document.getElementById("btnTransfEstoqueSV").addEventListener("click", () => treAbrir("sv_para_varejo"));
  // botões ⇄ das linhas (as tabelas são redesenhadas, então o clique fica no corpo da tabela)
  ["estoqueTbody", "svEstTbody"].forEach(id => {
    document.getElementById(id).addEventListener("click", (e) => {
      const b = e.target.closest("[data-tre-abrir]");
      if (b) treAbrir(b.dataset.treSentido, b.dataset.treAbrir);
    });
  });
  ["treHistV", "treHistSV"].forEach(id => {
    document.getElementById(id).addEventListener("click", (e) => {
      const det = e.target.closest("[data-tre-det]");
      if (det) {
        const t = det.dataset.treDet;
        if (treDetalhesAbertos.has(t)) treDetalhesAbertos.delete(t); else treDetalhesAbertos.add(t);
        treRenderHist();
        return;
      }
      const des = e.target.closest("[data-tre-desfazer]");
      if (des) treDesfazer(des.dataset.treDesfazer);
    });
  });
}
