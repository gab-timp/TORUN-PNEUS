/* ==========================================================
   TORUN PNEUS · Controle de Estoque — dados no Supabase
   ========================================================== */

const SUPABASE_URL = "https://ypygfgpqaupnjsjxgjfl.supabase.co";
const SUPABASE_KEY = "sb_publishable_aLmz08KOlT7P7e_Ae4-AEw_aaWpTyKz";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let currentUser = null;
let currentUserRole = "editor";
let currentUserVisibleViews = null;
let currentUserVisibleEtapas = null; // etapas de Entregas liberadas (user_roles.visible_etapas); null = todas
let currentUserIsAdmin = false;
let currentUserPodeAutorizarGerencia = false;
let currentUserPodeExportarBackup = false;
let currentUserPodeAcessarSemVenda = false;
let currentUserEditableTables = null;
let currentUserKanbanColapsadas = [];
let currentUserNome = "";
let currentUserTema = null;
let currentUserNotifNovaProposta = true;
let currentUserNotifMudancaEtapa = true;
let currentUserNotifEstoqueBaixo = true;
let currentUserNotifPrecadastroNovo = true;
let currentUserNotifPedidoParado = true;
let currentUserNotifPrevistoChegando = true;
let currentUserUltimaNotifVista = null;
let currentUserTelefone = "";
let currentUserAvatarPath = null;
let currentUserTamanhoLetra = null;
const AVATAR_BUCKET = "avatares-usuarios";
const FONT_SIZE_KEY = "torun_font_size_v1";
let configuracoesSite = null;

const TIPO_LABEL = {
  entrada: "Entrada",
  venda: "Venda",
  reserva: "Reserva",
  transferencia: "Transferência",
  avariado: "Avariado"
};

const MES_ABREV = {
  "01": "Jan", "02": "Fev", "03": "Mar", "04": "Abr", "05": "Mai", "06": "Jun",
  "07": "Jul", "08": "Ago", "09": "Set", "10": "Out", "11": "Nov", "12": "Dez"
};

const MES_NOME = {
  "01": "janeiro", "02": "fevereiro", "03": "março", "04": "abril", "05": "maio", "06": "junho",
  "07": "julho", "08": "agosto", "09": "setembro", "10": "outubro", "11": "novembro", "12": "dezembro"
};

const UF_LIST = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"
];

let state = { produtos: [], movimentos: [], fretes: [], clientes: [], vendas: [], previsoes: [], reservasPrevisto: [], entregas: [], representantes: [], notificacoes: [] };

let editingMovimentoId = null;
let editingFreteId = null;
let editingPrevistoId = null;
let editingMovimentoUpdatedAt = null;
let editingFreteUpdatedAt = null;
let editingPrevistoUpdatedAt = null;
let editingVendaId = null;
let editingVendaUpdatedAt = null;
const VENDAS_LIMITE = 10;
let vendasMostrarTodas = false;

const CONFLITO_MSG = "Este registro foi alterado por outra pessoa enquanto você editava. A tela foi atualizada com a versão mais recente — confira e tente salvar de novo.";

// O DTC não é mais uma coluna: virou a etiqueta `dtc` do processo (previsoes.dtc), que vale em qualquer coluna.
// Status do Estoque Previsto. UMA lista só para o Varejo, o Sem Venda (SV_PREVISTO_STATUS em semvenda.js, com FATURADO a mais)
// e o portal do representante. O padrão abaixo é o que o código sempre teve e vale quando o banco ainda não tem a lista;
// com a tabela listas_opcoes (sql/listas_opcoes.sql), quem manda é ela, editada em Administração > Listas e opções.
// FINALIZADO e FATURADO são fixos: o banco usa esses nomes (estoque, trava de saldo, transferência de processo).
// cor de cada coluna do kanban (accent = borda/contador, deep = texto, pale = fundo do título) e a classe do selo (badge)
const PREVISTO_PALETA = {
  cinza: { rotulo: "Cinza", accent: "#78716C", deep: "#44403C", pale: "#EFECEA", badge: "st-aguardando" },
  laranja: { rotulo: "Laranja", accent: "#FF6A13", deep: "#C64F0C", pale: "#FFE7D6", badge: "st-aguardando" },
  azul: { rotulo: "Azul", accent: "#2F80ED", deep: "#1D4FA8", pale: "#E4EEFD", badge: "st-agua" },
  rosa: { rotulo: "Rosa", accent: "#EC4899", deep: "#BE185D", pale: "#FCE7F3", badge: "st-presenca" },
  roxo: { rotulo: "Roxo", accent: "#8B5CF6", deep: "#5B21B6", pale: "#EDE7FD", badge: "st-presenca" },
  ambar: { rotulo: "Âmbar", accent: "#D97706", deep: "#92400E", pale: "#FCECC9", badge: "st-porto" },
  vermelho: { rotulo: "Vermelho", accent: "#DC2626", deep: "#991B1B", pale: "#FEE2E2", badge: "st-aguardando" },
  ciano: { rotulo: "Ciano", accent: "#0891B2", deep: "#155E75", pale: "#CFFAFE", badge: "st-agua" },
  verde: { rotulo: "Verde", accent: "#22C55E", deep: "#15803D", pale: "#E1F8E8", badge: "st-chegou" },
  teal: { rotulo: "Verde-água", accent: "#0D9488", deep: "#115E59", pale: "#D5F5F0", badge: "st-chegou" }
};
// Além dos nomes acima, a cor de um status pode ser um código "#RRGGBB" escolhido no seletor (cor-status.js calcula os tons).
const PREVISTO_STATUS_PADRAO = [
  { valor: "AGUARDANDO PRONTIDÃO", cor: "cinza" }, { valor: "AGUARDANDO EMBARQUE", cor: "laranja" }, { valor: "PROCESSO EM AGUA", cor: "azul" },
  { valor: "AGUARDANDO PRESENÇA", cor: "rosa" }, { valor: "PRESENCIADO", cor: "roxo" }, { valor: "NACIONALIZADO, AG RETIRADA DO PORTO", cor: "ambar" },
  { valor: "FINALIZADO", cor: "verde", fixo: true }, { valor: "FATURADO", cor: "teal", fixo: true, soSemVenda: true }
];
let PREVISTO_STATUS = [];       // colunas do Varejo e do portal (sem o que é só do Sem Venda)
let PREVISTO_COR = {};          // por nome do status: { accent, deep, pale }
let PREVISTO_BADGE = {};        // por nome do status: classe do selo
let PREVISTO_OPCOES = [];       // a lista completa, com ordem, ativo, cor, fixo: é o que a Administração edita
let PREVISTO_LINHAS = null;     // as linhas como vieram do banco (null = sem tabela, vale o padrão)

// Monta as listas a partir das linhas do banco (ou do padrão, se não vier nenhuma). Um status desativado deixa de ser
// oferecido para processos novos, mas continua como coluna enquanto algum processo estiver nele (emUsoVarejo / emUsoSv
// são Sets com os status que têm processo agora). Sem FINALIZADO na lista o banco não está confiável: vale o padrão.
function previstoStatusAplicar(linhas, emUsoVarejo, emUsoSv) {
  const valida = Array.isArray(linhas) && linhas.some(l => l.valor === "FINALIZADO");
  const base = valida ? linhas : PREVISTO_STATUS_PADRAO.map((o, i) => ({ valor: o.valor, ordem: i, ativo: true, cor: o.cor, fixo: !!o.fixo, extra: o.soSemVenda ? { soSemVenda: true } : {} }));
  PREVISTO_LINHAS = valida ? linhas : null;
  PREVISTO_OPCOES = base.slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).map(l => ({
    valor: l.valor, ordem: l.ordem || 0, ativo: l.fixo ? true : l.ativo !== false, cor: PREVISTO_PALETA[l.cor] ? l.cor : (corStatusHex(l.cor) || "cinza"), fixo: !!l.fixo, soSemVenda: !!(l.extra && l.extra.soSemVenda)
  }));
  PREVISTO_COR = {};
  PREVISTO_BADGE = {};
  PREVISTO_OPCOES.forEach(o => {
    const p = corStatusDe(o.cor, PREVISTO_PALETA);
    PREVISTO_COR[o.valor] = { accent: p.accent, deep: p.deep, pale: p.pale };
    PREVISTO_BADGE[o.valor] = p.badge;
  });
  const aparece = (o, emUso) => o.ativo || !!(emUso && emUso.has(o.valor));
  PREVISTO_STATUS = PREVISTO_OPCOES.filter(o => !o.soSemVenda && aparece(o, emUsoVarejo)).map(o => o.valor);
  SV_PREVISTO_STATUS = PREVISTO_OPCOES.filter(o => aparece(o, emUsoSv)).map(o => o.valor);
}
// O mesmo, com os processos que estão carregados agora (Varejo em state, Sem Venda em svState).
// Se as colunas mudaram (por exemplo, o último processo saiu de um status desativado), remonta os quadros: um quadro
// montado com a lista antiga não pode ser preenchido com a nova.
function previstoStatusReaplicar() {
  const emUso = lista => new Set((lista || []).map(p => p.status));
  const assinatura = () => PREVISTO_STATUS.join("|") + "#" + SV_PREVISTO_STATUS.join("|");
  const antes = assinatura();
  previstoStatusAplicar(PREVISTO_LINHAS, emUso(state.previsoes), emUso(typeof svState !== "undefined" ? svState.previsoes : []));
  if (assinatura() !== antes) previstoRemontarQuadros();
}
// status que um processo NOVO pode receber: os ativos do Varejo; o primeiro é o que já vem marcado
function previstoStatusParaNovo() { return PREVISTO_OPCOES.filter(o => o.ativo && !o.soSemVenda).map(o => o.valor); }
previstoStatusAplicar(null);

/* ---------------- persistence ---------------- */

function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

// Dias de calendário desde uma data "AAAA-MM-DD": 0 = hoje, positivo = no passado, negativo = no futuro.
// Os dois lados são só data (sem hora), então a virada é à meia-noite. A conta antiga, `new Date() - new Date(data)`,
// comparava "agora" com a meia-noite UTC da data: depois das 9h em Brasília o resultado ganhava um dia, e os cortes
// de 60 e 120 dias (selo do cliente), "vencida" da análise de crédito e a faixa de atraso viravam no meio da manhã.
// "cliente novo" = cadastrado/aprovado nas últimas 24 horas (filtro e etiqueta das telas de Clientes).
// As 24 horas são o padrão; o valor vale o que estiver em Administração > Configurações do site (configuracoes_site.cliente_novo_horas).
let CLIENTE_NOVO_HORAS = 24;
function clienteEhNovo(createdAt) {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  if (isNaN(t)) return false;
  const h = (Date.now() - t) / 3600000;
  return h >= 0 && h <= CLIENTE_NOVO_HORAS;
}
let CLIENTE_NOVO_SELO = '<span class="selo-novo" title="Cadastrado nas últimas 24 horas">Novo</span>';
// troca as horas e os textos que citam o prazo (selo, filtros das telas de Clientes e do CRM)
function clienteNovoAplicar(horas) {
  if (!Number.isInteger(horas) || horas < 1) return;
  CLIENTE_NOVO_HORAS = horas;
  CLIENTE_NOVO_SELO = `<span class="selo-novo" title="Cadastrado nas últimas ${horas} ${horas === 1 ? "hora" : "horas"}">Novo</span>`;
  document.querySelectorAll('#cliFiltroNovos option[value="novos"], #crmCliSituacao option[value="novos"]').forEach(o => { o.textContent = `Clientes novos (${horas}h)`; });
}

function diasDesde(dataISO) {
  return Math.round((Date.parse(todayISO()) - Date.parse(String(dataISO || "").slice(0, 10))) / 86400000);
}

// "N dias atrás" em ISO local (mesma lógica de fuso que todayISO) -- usado
// pro período padrão das listas pesadas (plano de capacidade, camada "fazer
// em breve": Movimentações/Histórico carregavam tudo sem filtro padrão).
function diasAtrasISO(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

// data ISO + n dias (n negativo = pra trás) -- usado pra sugerir o vencimento
// da venda (data da venda + 30 dias, só um chute inicial, editável).
function dataMaisDias(dataISO, n) {
  const d = new Date(dataISO + "T00:00:00");
  d.setDate(d.getDate() + n);
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

/* ---------------- parcela por parcela na venda (form #formVenda) ---------------- */
// com 2+ parcelas, cada uma ganha valor/vencimento/status/data de pagamento próprios,
// em vez de UM status pra venda inteira -- ver saldoEmAbertoDaVenda() e
// sql/vendas_parcelas_detalhe.sql.

function createParcelaRow(numero, total, valorSugerido, vencimentoSugerido) {
  const row = document.createElement("div");
  row.className = "form-row parcela-detalhe-row";
  row.innerHTML = `
    <div class="field" style="flex:0 0 64px;">
      <label>Parcela</label>
      <div style="height:38px; display:flex; align-items:center; font-weight:800;">${numero}/${total}</div>
    </div>
    <div class="field">
      <label>Valor (R$)</label>
      <input type="number" class="parcela-valor" min="0" step="0.01" value="${valorSugerido.toFixed(2)}">
    </div>
    <div class="field">
      <label>Vencimento</label>
      <input type="date" class="parcela-vencimento" value="${vencimentoSugerido}">
    </div>
    <div class="field">
      <label>Status</label>
      <select class="parcela-status">
        <option value="em_aberto">Em aberto</option>
        <option value="pago">Pago</option>
      </select>
    </div>
    <div class="field parcela-datapagamento-field" style="display:none;">
      <label>Data de pagamento</label>
      <input type="date" class="parcela-datapagamento">
    </div>
  `;
  row.querySelector(".parcela-valor").addEventListener("input", atualizarSomaParcelas);
  row.querySelector(".parcela-status").addEventListener("change", (e) => {
    const pago = e.target.value === "pago";
    row.querySelector(".parcela-datapagamento-field").style.display = pago ? "" : "none";
    const inputData = row.querySelector(".parcela-datapagamento");
    if (pago && !inputData.value) inputData.value = todayISO();
  });
  return row;
}

// Quanto as parcelas precisam somar. Venda sem divisão: o valor inteiro, de sempre.
// Venda dividida (PIX + Boleto, por exemplo): só a parte de fora do PIX -- o PIX é
// recebido à vista na hora, não faz sentido ele entrar no parcelamento do Boleto.
// o select de parcelas vai de 1x a 6x pra venda NOVA. Uma venda dividida por pagamento parcial pode
// passar de 6 parcelas: ao abrir "Editar" ela ganha a opção do seu número (sem isso o select ficava
// em branco e salvar apagava as parcelas). Sai ao cancelar/salvar, então o limite de 6 pra venda
// nova continua.
// No CARTÃO o limite é 12x; nas outras formas (boleto etc.) continua 6x.
function ajustarOpcoesParcelas(n, forma) {
  const sel = document.getElementById("venParcelas");
  const f = forma !== undefined ? forma : document.getElementById("venFormaPagamento").value;
  const limite = f === "CARTÃO" ? 12 : 6;
  Array.from(sel.options).forEach(o => { if (Number(o.value) > 6) o.remove(); });
  for (let i = 7; i <= limite; i++) {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `${i}x`;
    sel.appendChild(o);
  }
  if (n > limite) {
    const o = document.createElement("option");
    o.value = String(n);
    o.textContent = `${n}x`;
    sel.appendChild(o);
  }
}

function valorBaseParcelas() {
  const valorTotal = parseFloat(document.getElementById("venValor").value) || 0;
  if (!document.getElementById("venDividirPagamento").checked) return valorTotal;
  const linhasParcelaveis = Array.from(document.querySelectorAll("#venDivisaoLista .divisao-row"))
    .filter(row => row.querySelector(".divisao-forma").value !== "PIX" && row.querySelector(".divisao-forma").value !== "DINHEIRO");
  if (!linhasParcelaveis.length) return valorTotal;
  return linhasParcelaveis.reduce((a, row) => a + (parseFloat(row.querySelector(".divisao-valor").value) || 0), 0);
}

function atualizarSomaParcelas() {
  const container = document.getElementById("venParcelasDetalheContainer");
  const resumo = document.getElementById("venParcelasSomaResumo");
  if (!container.children.length) { resumo.textContent = ""; return; }
  const soma = Array.from(container.querySelectorAll(".parcela-valor")).reduce((a, inp) => a + (parseFloat(inp.value) || 0), 0);
  const valorBase = valorBaseParcelas();
  const bate = Math.abs(soma - valorBase) < 0.01;
  resumo.innerHTML = `Soma das parcelas: <strong>${formatMoney(soma)}</strong>${bate
    ? " — bate com o valor a parcelar"
    : ` — <span style="color:#B91C1C;">precisa bater com ${formatMoney(valorBase)} pra salvar</span>`}`;
}

// regenera os N blocos do zero -- chamado ao trocar a Qtd. de parcelas (sempre do
// zero, já que mudar a quantidade não tem como preservar parcela por parcela) e ao
// abrir "Editar" numa venda que já tem parcelasDetalhe (nesse caso com `prefill`).
function regenerarParcelasDetalhe(prefill) {
  const n = parseInt(document.getElementById("venParcelas").value, 10) || 0;
  const wrap = document.getElementById("venParcelasDetalheWrap");
  const unico = document.getElementById("venPagamentoUnicoRow");
  const container = document.getElementById("venParcelasDetalheContainer");
  container.innerHTML = "";
  if (n < 2) {
    wrap.style.display = "none";
    unico.style.display = "";
    return;
  }
  unico.style.display = "none";
  wrap.style.display = "";

  const valorVenda = valorBaseParcelas();
  const dataVenda = document.getElementById("venData").value || todayISO();
  for (let i = 1; i <= n; i++) {
    const pre = prefill && prefill[i - 1];
    let valorSugerido;
    if (pre) {
      valorSugerido = pre.valor;
    } else {
      // divide igual, a última parcela absorve o resto do arredondamento pra soma
      // fechar exata com o valor da venda por padrão.
      const base = Math.floor((valorVenda / n) * 100) / 100;
      valorSugerido = i < n ? base : Math.round((valorVenda - base * (n - 1)) * 100) / 100;
    }
    const vencimentoSugerido = pre ? pre.vencimento : dataMaisDias(dataVenda, 30 * i);
    const row = createParcelaRow(i, n, valorSugerido, vencimentoSugerido);
    container.appendChild(row);
    if (pre) {
      row.querySelector(".parcela-status").value = pre.status || "em_aberto";
      if (pre.status === "pago") {
        row.querySelector(".parcela-datapagamento-field").style.display = "";
        row.querySelector(".parcela-datapagamento").value = pre.dataPagamento || "";
      }
    }
  }
  atualizarSomaParcelas();
}

function coletarParcelasDetalhe() {
  return Array.from(document.querySelectorAll("#venParcelasDetalheContainer .parcela-detalhe-row")).map((row, i) => {
    const statusRow = row.querySelector(".parcela-status").value;
    return {
      numero: i + 1,
      valor: parseFloat(row.querySelector(".parcela-valor").value) || 0,
      vencimento: row.querySelector(".parcela-vencimento").value || null,
      status: statusRow,
      dataPagamento: statusRow === "pago" ? (row.querySelector(".parcela-datapagamento").value || null) : null
    };
  });
}

// vendas.parcelas é texto livre digitado por quem fatura (ex: "3x", "3", "12X") --
// nunca existe pra PIX (à vista) e é opcional pro resto, então pode estar em branco
// mesmo em venda parcelada. Exige que a string INTEIRA seja só o número + "x" opcional
// -- não basta ter dígito em qualquer lugar (achado em revisão: um "30 dias" digitado
// ali virava "30 parcelas", inflando a média absurdamente com uma amostra pequena).
// Devolve null quando não bate esse formato -- não adivinha, exclui.
function parseParcelasNum(raw) {
  if (!raw) return null;
  const m = String(raw).trim().match(/^(\d+)\s*x?$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n > 0 ? n : null;
}

// média de parcelas de uma lista de vendas -- só entre as que têm parcelas
// informadas e válidas; PIX e campos em branco ficam de fora (decisão do usuário:
// não dá pra saber se "em branco" foi à vista ou esqueceram de preencher).
function mediaParcelasDe(vendasLista) {
  const validas = vendasLista.map(v => parseParcelasNum(v.parcelas)).filter(n => n != null);
  return {
    media: validas.length ? validas.reduce((a, n) => a + n, 0) / validas.length : null,
    qtd: validas.length
  };
}

function uid(prefix) {
  return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

async function updateWithConflictCheck(table, id, updatedAtSnapshot, payload) {
  const { data, error } = await sb.from(table).update(payload).eq("id", id).eq("updated_at", updatedAtSnapshot).select();
  if (error) return { conflict: false, error };
  if (!data || data.length === 0) return { conflict: true, error: null, row: null };
  return { conflict: false, error: null, row: data[0] };
}

function encontrarMovimentoDuplicado(tipo, data, numero, itens) {
  if (!numero) return null;
  return itens.find(it => state.movimentos.some(m =>
    m.tipo === tipo && m.data === data && m.numero === numero &&
    m.codigo === it.codigo && m.quantidade === it.quantidade
  )) || null;
}

function freteToRow(f) {
  return {
    id: f.id, referencia: f.referencia, cep: f.cep || null, localidade: f.localidade || null,
    valor_nf: f.valorNF, data: f.data, obs: f.obs || null,
    cotacoes: f.cotacoes || [], contratada_id: f.contratadaId || null
  };
}
function freteFromRow(r) {
  return {
    id: r.id, referencia: r.referencia, cep: r.cep || "", localidade: r.localidade || "",
    valorNF: r.valor_nf != null ? Number(r.valor_nf) : null, data: r.data, obs: r.obs || "",
    cotacoes: r.cotacoes || [], contratadaId: r.contratada_id, createdAt: r.created_at, updatedAt: r.updated_at
  };
}

function clienteToRow(c) {
  return {
    nome: c.nome, estado: c.estado || null, cidade: c.cidade || null,
    documento: c.documento || null, telefone: c.telefone || null, email: c.email || null,
    endereco: c.endereco || null, cep: c.cep || null, contato: c.contato || null, razao_social: c.razaoSocial || null,
    tags: c.tags || [], notas: c.notas || [], tipo_cliente: c.tipoCliente || null,
    limite_credito: c.limiteCredito != null ? c.limiteCredito : null,
    validade_analise_credito: c.validadeAnaliseCredito || null,
    tipo_pessoa: c.tipoPessoa || null,
    // só quando preenchida: não exige a coluna nova (sql/cliente_inscricao_estadual.sql) para salvar cliente sem inscrição
    ...(c.inscricaoEstadual ? { inscricao_estadual: c.inscricaoEstadual } : {}),
    // idem: só quando preenchida (sql/cliente_forma_pagamento.sql)
    ...(c.formaPagamento ? { forma_pagamento: c.formaPagamento } : {}),
    // idem: só quando preenchidos (sql/cliente_endereco_numero_tipo.sql e sql/cliente_tipo_imovel.sql)
    ...(c.tipoImovel ? { tipo_imovel: c.tipoImovel } : {}),
    ...(c.numeroEndereco ? { numero_endereco: c.numeroEndereco } : {}),
    // idem (sql/cliente_referencia_parecer.sql)
    ...(c.referenciaComercial ? { referencia_comercial: c.referenciaComercial } : {}),
    ...(c.parecerRepresentante ? { parecer_representante: c.parecerRepresentante } : {})
  };
}
function clienteFromRow(r) {
  return {
    nome: r.nome, estado: r.estado || "", cidade: r.cidade || "",
    documento: r.documento || "", telefone: r.telefone || "", email: r.email || "",
    endereco: r.endereco || "", cep: r.cep || "", contato: r.contato || "", razaoSocial: r.razao_social || "",
    tags: r.tags || [], notas: r.notas || [], createdAt: r.created_at, tipoCliente: r.tipo_cliente || "",
    limiteCredito: r.limite_credito != null ? Number(r.limite_credito) : null,
    validadeAnaliseCredito: r.validade_analise_credito || "",
    tipoPessoa: r.tipo_pessoa || "",
    inscricaoEstadual: r.inscricao_estadual || "",
    formaPagamento: r.forma_pagamento || "",
    tipoImovel: r.tipo_imovel || "",
    numeroEndereco: r.numero_endereco || "",
    referenciaComercial: r.referencia_comercial || "",
    parecerRepresentante: r.parecer_representante || ""
  };
}

function vendaToRow(v) {
  return {
    id: v.id, data: v.data, numero_pedido: v.numeroPedido || null, numero_nf_venda: v.numeroNFVenda || null,
    numero_nf_entrada: v.numeroNFEntrada || null, cliente: v.cliente, quantidade_pneus: v.quantidadePneus,
    valor_venda: v.valorVenda, forma_pagamento: v.formaPagamento || null, vendedor: v.vendedor || null,
    comissao_percentual: v.comissaoPercentual || 0, comissao: v.comissao || 0,
    valor_frete: v.valorFrete, transportadora: v.transportadora || null, obs: v.obs || null,
    valor_recebido: v.valorRecebido != null ? v.valorRecebido : null, parcelas: v.parcelas != null ? v.parcelas : null,
    pagamentos_divididos: v.pagamentosDivididos && v.pagamentosDivididos.length ? v.pagamentosDivididos : null,
    status_pagamento: v.statusPagamento || "em_aberto",
    data_pagamento: v.statusPagamento === "pago" ? (v.dataPagamento || null) : null,
    data_vencimento: v.dataVencimento || null,
    parcelas_detalhe: v.parcelasDetalhe && v.parcelasDetalhe.length ? v.parcelasDetalhe : null,
    // só manda a coluna quando há sub-representante (ou quando a venda tinha e agora não tem mais):
    // vendas comuns continuam salvando mesmo antes do SQL sql/vendas_sub_representantes.sql rodar
    ...(subsParaColuna(v.subRepresentantes).length
      ? { sub_representantes: subsParaColuna(v.subRepresentantes) }
      : (v.limparSubRepresentantes ? { sub_representantes: null } : {}))
  };
}
// Comissão do líder da equipe: com o SQL sql/equipes_comissao_lider_tabela.sql rodado fica na tabela vendas_comissao_lider
// (o pré-posto não lê); sem ele, continua dentro de vendas.sub_representantes ("lider": true), como antes.
let liderTabelaOk = false;
let liderPorVenda = new Map();
function subsParaColuna(subs) {
  const lista = Array.isArray(subs) ? subs : [];
  return liderTabelaOk ? lista.filter(s => !s.lider) : lista;
}
async function carregarLideresDasVendas() {
  try {
    const { data, error } = await sb.from("vendas_comissao_lider").select("venda_id, lider_nome, pct, valor");
    if (error) throw error;
    liderTabelaOk = true;
    liderPorVenda = new Map((data || []).map(r => [r.venda_id, { nome: r.lider_nome, pct: Number(r.pct) || 0, valor: Number(r.valor) || 0, lider: true }]));
  } catch (_) { liderTabelaOk = false; liderPorVenda = new Map(); }
}
// grava (ou apaga) a linha do líder da venda; chamada depois de salvar a venda
async function gravarLiderDaVenda(vendaId, subs) {
  if (!liderTabelaOk) return;
  const lider = (Array.isArray(subs) ? subs : []).find(s => s.lider);
  try {
    if (lider) {
      const { error } = await sb.from("vendas_comissao_lider").upsert({ venda_id: vendaId, lider_nome: lider.nome, pct: lider.pct, valor: lider.valor, updated_at: new Date().toISOString() }, { onConflict: "venda_id" });
      if (error) throw error;
      liderPorVenda.set(vendaId, { nome: lider.nome, pct: Number(lider.pct) || 0, valor: Number(lider.valor) || 0, lider: true });
    } else if (liderPorVenda.has(vendaId)) {
      const { error } = await sb.from("vendas_comissao_lider").delete().eq("venda_id", vendaId);
      if (error) throw error;
      liderPorVenda.delete(vendaId);
    }
  } catch (e) { toast("A venda foi salva, mas não consegui gravar a comissão do líder: " + (e.message || e)); }
}
function vendaFromRow(r) {
  return {
    id: r.id, data: r.data, numeroPedido: r.numero_pedido || "", numeroNFVenda: r.numero_nf_venda || "",
    numeroNFEntrada: r.numero_nf_entrada || "", cliente: r.cliente, quantidadePneus: Number(r.quantidade_pneus),
    valorVenda: Number(r.valor_venda), formaPagamento: r.forma_pagamento || "", vendedor: r.vendedor || "",
    comissaoPercentual: Number(r.comissao_percentual || 0), comissao: Number(r.comissao || 0),
    valorFrete: r.valor_frete != null ? Number(r.valor_frete) : null,
    transportadora: r.transportadora, obs: r.obs || "",
    valorRecebido: r.valor_recebido != null ? Number(r.valor_recebido) : null,
    parcelas: r.parcelas || null,
    pagamentosDivididos: r.pagamentos_divididos || null,
    statusPagamento: r.status_pagamento || "em_aberto",
    dataPagamento: r.data_pagamento || null,
    dataVencimento: r.data_vencimento || null,
    parcelasDetalhe: r.parcelas_detalhe || null,
    subRepresentantes: Array.isArray(r.sub_representantes) ? r.sub_representantes : [],
    createdAt: r.created_at, updatedAt: r.updated_at
  };
}

// Sub-representantes da venda: [{ nome, pct, valor }]. O representante principal continua nas colunas
// vendedor / comissao_percentual / comissao (por isso vendas antigas seguem valendo sem mexer em nada).
// A % de cada sub é sobre o valor TOTAL da venda e a venda conta inteira no faturamento de cada um.
function subsDaVenda(v) {
  const base = v && Array.isArray(v.subRepresentantes) ? v.subRepresentantes : [];
  const lider = v && liderPorVenda.get(v.id);
  return lider && !base.some(s => s.lider) ? base.concat([lider]) : base;
}
// todos os representantes da venda (principal primeiro), cada um com a comissão que lhe cabe
function participantesVenda(v) {
  const lista = [{ nome: (v.vendedor || "").trim(), pct: v.comissaoPercentual || 0, comissao: v.comissao || 0, principal: true }];
  subsDaVenda(v).forEach(s => lista.push({ nome: (s.nome || "").trim(), pct: Number(s.pct) || 0, comissao: Number(s.valor) || 0, principal: false }));
  return lista;
}
// comissão total paga na venda (principal + subs) -- é a que entra nos totais gerais
function comissaoTotalVenda(v) {
  return (v.comissao || 0) + subsDaVenda(v).reduce((a, s) => a + (Number(s.valor) || 0), 0);
}
// compara sem caixa, sem acento e com apelido (Fran = FRANCIANE), pros filtros pegarem todas as grafias do mesmo nome
function mesmoNomeRep(a, b) {
  return chaveNomeVendedor((a || "").trim()) === chaveNomeVendedor((b || "").trim());
}
function vendaTemRepresentante(v, nome) {
  return participantesVenda(v).some(p => p.nome && mesmoNomeRep(p.nome, nome));
}
// a parte de um representante na venda (comissão e %) ou null se ele não participa
function participacaoDe(v, nome) {
  return participantesVenda(v).find(p => p.nome && mesmoNomeRep(p.nome, nome)) || null;
}
// uma linha por (venda, representante): é o que as telas "por representante" somam
function linhasPorRepresentante(vendas) {
  const linhas = [];
  vendas.forEach(v => participantesVenda(v).forEach(p => {
    if (p.principal || p.nome) linhas.push({ v, nome: p.nome || "(sem representante)", comissao: p.comissao, pct: p.pct, principal: p.principal });
  }));
  return linhas;
}
// "Marcos Teixeira" ou "Marcos Teixeira + Ana Paula Reis" (texto pra tabela, busca e relatório)
function textoRepresentantes(v) {
  const nomes = participantesVenda(v).map(p => p.nome).filter(Boolean);
  return nomes.length ? nomes.join(" + ") : "";
}

// Representantes do processo: lista (previsoes.representantes). A coluna antiga `representante` (um nome só)
// continua sendo gravada com o 1º da lista pra versões antigas do site e pra política de leitura do portal
// (sql/previsoes_varios_representantes.sql); ao ler, uma linha só com o campo antigo vira lista de 1 nome.
function previstoToRow(p) {
  const representantes = p.representantes || [];
  return {
    id: p.id, numero_processo: p.numeroProcesso, itens: p.itens || [],
    data_chegada: p.dataChegada || null, status: p.status, obs: p.obs || null,
    representantes, representante: representantes[0] || null,
    quantidade_containers: p.quantidadeContainers || null,
    dtc: !!p.dtc
  };
}
function previstoFromRow(r) {
  const lista = Array.isArray(r.representantes) ? r.representantes.filter(Boolean) : [];
  const representantes = lista.length ? lista : (r.representante ? [r.representante] : []);
  return {
    id: r.id, numeroProcesso: r.numero_processo, itens: r.itens || [],
    dataChegada: r.data_chegada || "", status: r.status, obs: r.obs || "", representantes,
    quantidadeContainers: r.quantidade_containers || null,
    dtc: !!r.dtc, transferencia: r.transferencia || null,
    createdAt: r.created_at, updatedAt: r.updated_at
  };
}

function entregaToRow(e) {
  return {
    id: e.id, numero_nf: e.numeroNF || null, numero_pedido: e.numeroPedido || null, data: e.data || null,
    vendedor: e.vendedor || null, cliente: e.cliente || null, destino: e.destino || null,
    transportadora: e.transportadora || null, itens: e.itens || [], etapa: e.etapa,
    data_prevista: e.dataPrevista || null, data_entrega: e.dataEntrega || null, cte_status: e.cteStatus || "aguardando", obs: e.obs || null,
    razao_social: e.razaoSocial || null, documento_cliente: e.documentoCliente || null, condicao_frete: e.condicaoFrete || null,
    finalidade: e.finalidade || null, condicao_pagamento: e.condicaoPagamento || null, forma_pagamento: e.formaPagamento || null,
    prazo_pagamento: e.prazoPagamento || null, obs_impressao_nf: e.obsImpressaoNF || null, origem: e.origem || "interno",
    reserva: !!e.reserva, reserva_status: e.reservaStatus || null, reserva_expira_em: e.reservaExpiraEm || null,
    tabela_preco_regiao: e.tabelaPrecoRegiao || null, tabela_preco_condicao: e.tabelaPrecoCondicao || null,
    tabela_preco_tipo_cliente: e.tabelaPrecoTipoCliente || null,
    condicao_parcelamento: e.condicaoParcelamento || null,
    // só quando a coluna existe no banco (veio na leitura) ou há divisão a gravar
    ...(e.divisaoPagamento !== undefined ? { divisao_pagamento: e.divisaoPagamento } : {})
  };
}
function entregaFromRow(r) {
  return {
    id: r.id, numeroNF: r.numero_nf || "", numeroPedido: r.numero_pedido || "", data: r.data || "",
    vendedor: r.vendedor || "", cliente: r.cliente || "", destino: r.destino || "",
    transportadora: r.transportadora || "", itens: r.itens || [], etapa: r.etapa,
    dataPrevista: r.data_prevista || "", dataEntrega: r.data_entrega || "", cteStatus: r.cte_status || "aguardando",
    obs: r.obs || "", anexos: r.anexos || [], createdAt: r.created_at, updatedAt: r.updated_at,
    razaoSocial: r.razao_social || "", documentoCliente: r.documento_cliente || "", condicaoFrete: r.condicao_frete || "",
    finalidade: r.finalidade || "", condicaoPagamento: r.condicao_pagamento || "", formaPagamento: r.forma_pagamento || "",
    prazoPagamento: r.prazo_pagamento || "", obsImpressaoNF: r.obs_impressao_nf || "", origem: r.origem || "interno",
    reserva: !!r.reserva, reservaStatus: r.reserva_status || null, reservaExpiraEm: r.reserva_expira_em || null,
    tabelaPrecoRegiao: r.tabela_preco_regiao || "", tabelaPrecoCondicao: r.tabela_preco_condicao || "",
    tabelaPrecoTipoCliente: r.tabela_preco_tipo_cliente || "",
    condicaoParcelamento: r.condicao_parcelamento || "",
    divisaoPagamento: r.divisao_pagamento,
    cancelado: !!r.cancelado, canceladoMotivo: r.cancelado_motivo || "",
    canceladoEm: r.cancelado_em || null, canceladoPor: r.cancelado_por || null,
    previsaoId: r.previsao_id || null, createdBy: r.created_by || null,
    creditoStatus: r.credito_status || null, creditoExcede: r.credito_excede != null ? Number(r.credito_excede) : null,
    creditoDecididoEm: r.credito_decidido_em || null, creditoDecididoPor: r.credito_decidido_por || "",
    creditoMotivo: r.credito_motivo || "", creditoObs: r.credito_obs || ""
  };
}

const ETAPA_LABEL = {
  PRE_VENDA: "Pré-venda", ENTRADA: "Pedido", AUTORIZACAO_GERENCIA: "Pedido confirmado", ANALISE_CREDITO: "Análise de Crédito",
  AGUARDANDO_PAGAMENTO: "Aguardando Pagamento", VALIDACAO_TRANSPORTE: "Validação de Transporte",
  FATURAMENTO: "Faturamento", SEPARACAO: "Separação",
  AGUARDANDO_COLETA: "Aguardando Coleta", COLETA: "Coletado", RASTREIO: "Rastreio", FINALIZADOS: "Finalizados",
  FINANCEIRO: "Financeiro (etapa antiga)"
};

const CTE_STATUS_ORDEM = ["aguardando", "recebido", "cliente_retira"];
const CTE_STATUS_LABEL = { aguardando: "CTE aguardando", recebido: "CTE recebido", cliente_retira: "Cliente retira" };

/* ---------------- peso e cubagem unitários (cadastro) e totais por medida (pedidos) ---------------- */

// aceita "68", "68,5", "0,12", "68 kg"; devolve número > 0 ou null
function lerNumeroPositivoBR(texto) {
  const n = parseFloat(String(texto == null ? "" : texto).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}
function fmtPesoKg(n) { return n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kg"; }
function fmtCubM3(n) { return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " m³"; }

// itens: [{ medida, qtd, pesoUnit (kg ou null), cubUnit (m³ ou null) }]; várias linhas da mesma medida somam numa só
function resumoPesoCubagem(itens) {
  const porMedida = new Map();
  (itens || []).forEach(it => {
    const qtd = Number(it.qtd) || 0;
    if (qtd <= 0) return;
    const chave = it.medida || it.codigo || "";
    const r = porMedida.get(chave) || { medida: chave, qtd: 0, peso: 0, cub: 0, semDados: false };
    r.qtd += qtd;
    if (it.pesoUnit != null && it.cubUnit != null) { r.peso += it.pesoUnit * qtd; r.cub += it.cubUnit * qtd; }
    else r.semDados = true;
    porMedida.set(chave, r);
  });
  const linhas = [...porMedida.values()];
  return {
    linhas,
    qtd: linhas.reduce((s, l) => s + l.qtd, 0),
    peso: linhas.reduce((s, l) => s + l.peso, 0),
    cub: linhas.reduce((s, l) => s + l.cub, 0),
    parcial: linhas.some(l => l.semDados)
  };
}

// tabela "Peso e cubagem por medida" (HTML pronto; vazio quando não há item)
function htmlPesoCubagem(resumo) {
  if (!resumo || resumo.linhas.length === 0) return "";
  const linhas = resumo.linhas.map(l => l.semDados
    ? `<tr><td>${escapeHtml(l.medida)}</td><td>${l.qtd}</td><td colspan="2" class="peso-cub-sem">sem peso/cubagem cadastrados</td></tr>`
    : `<tr><td>${escapeHtml(l.medida)}</td><td>${l.qtd}</td><td>${fmtPesoKg(l.peso)}</td><td>${fmtCubM3(l.cub)}</td></tr>`).join("");
  return `<div class="peso-cub-box"><h4>Peso e cubagem por medida</h4>
    <table class="peso-cub-tab"><thead><tr><th>Medida</th><th>Qtd</th><th>Peso total</th><th>Cubagem total</th></tr></thead>
    <tbody>${linhas}</tbody>
    <tfoot><tr><td>Total do pedido</td><td>${resumo.qtd}</td><td>${fmtPesoKg(resumo.peso)}</td><td>${fmtCubM3(resumo.cub)}</td></tr></tfoot></table>
    ${resumo.parcial ? `<div class="peso-cub-aviso">Total parcial: há medida sem peso/cubagem cadastrados no produto.</div>` : ""}</div>`;
}

// Varejo: itens de uma entrega ({codigo, quantidade}) -> resumo, lendo peso/cubagem do cadastro
function resumoPesoCubagemEntrega(itens) {
  return resumoPesoCubagem((itens || []).map(it => {
    const p = getProduto(it.codigo);
    return { medida: p ? p.medida : it.codigo, qtd: it.quantidade, pesoUnit: p ? lerNumeroPositivoBR(p.pesoKg) : null, cubUnit: p ? p.cubagemM3 : null };
  }));
}

// bloco do formulário "Novo pedido" do Varejo, lido das linhas que estão na tela
function atualizarPesoCubagemPedido() {
  const el = document.getElementById("pedPesoCubagem");
  if (!el) return;
  const itens = [...document.querySelectorAll("#pedItens .item-row")].map(r => ({
    codigo: r.querySelector(".item-produto").value, quantidade: Number(r.querySelector(".item-qtd").value) || 0
  })).filter(i => i.codigo);
  el.innerHTML = htmlPesoCubagem(resumoPesoCubagemEntrega(itens));
}

function produtoFromRow(r) {
  return {
    codigo: r.codigo, medida: r.medida, createdAt: r.created_at,
    categoria: r.categoria || "", modelo: r.modelo || "", icIv: r.ic_iv || "", pr: r.pr || "",
    cintas: r.cintas || "", capCarga: r.cap_carga || "", psi: r.psi || "",
    sulcoMm: r.sulco_mm || "", largBandaMm: r.larg_banda_mm || "", pesoKg: r.peso_kg || "",
    cubagemM3: r.cubagem_m3 === null || r.cubagem_m3 === undefined ? null : Number(r.cubagem_m3),
    fotoPath: r.foto_path || null, fotoPath2: r.foto_path_2 || null,
    marca: r.marca || "", carcaca: r.carcaca || "", ncm: r.ncm || "", situacao: r.situacao || "ATIVO"
  };
}
function romaneioFromRow(r) {
  return {
    id: r.id, entregaId: r.entrega_id, transportadora: r.transportadora || "",
    motoristaNome: r.motorista_nome || "", motoristaDocumento: r.motorista_documento || "",
    veiculoPlaca: r.veiculo_placa || "", dataColeta: r.data_coleta || "",
    assinaturaPath: r.assinatura_path || null, assinadoEm: r.assinado_em || null,
    cancelado: !!r.cancelado, canceladoMotivo: r.cancelado_motivo || "", canceladoEm: r.cancelado_em || null,
    createdAt: r.created_at, updatedAt: r.updated_at
  };
}
function rastreioEventoFromRow(r) {
  return { id: r.id, entregaId: r.entrega_id, texto: r.texto || "", ocorridoEm: r.ocorrido_em, createdAt: r.created_at, anexoPath: r.anexo_path || null, anexoNome: r.anexo_nome || null };
}
function precoFromRow(r) {
  return { id: r.id, codigo: r.codigo, regiao: r.regiao, tipoCliente: r.tipo_cliente, condicaoPagamento: r.condicao_pagamento, frete: r.frete || FRETE_PADRAO, preco: Number(r.preco) };
}
function movimentoFromRow(r) {
  return {
    id: r.id, data: r.data, tipo: r.tipo, codigo: r.codigo, quantidade: Number(r.quantidade),
    numero: r.numero || "", pedido: r.pedido || "", processo: r.processo || "", obs: r.obs || "",
    entregaId: r.entrega_id || null,
    createdAt: r.created_at, updatedAt: r.updated_at
  };
}

function notificacaoFromRow(r) {
  return {
    id: r.id, tipo: r.tipo, titulo: r.titulo, descricao: r.descricao || "",
    linkView: r.link_view || null, linkId: r.link_id || null, createdAt: r.created_at
  };
}

async function fetchComRetry(builderFn, tentativas = 3, delayMs = 800) {
  let ultimoResultado = null;
  for (let i = 0; i < tentativas; i++) {
    ultimoResultado = await builderFn();
    if (!ultimoResultado.error) return ultimoResultado;
    if (i < tentativas - 1) await new Promise(r => setTimeout(r, delayMs));
  }
  return ultimoResultado;
}

// O servidor devolve no MÁXIMO 1000 linhas por consulta, e um select sem ordem sai na ordem física do
// banco -- onde uma linha editada vai pro FIM. Com a tabela acima de 1000 linhas, a carga trazia um pedaço
// qualquer e os preços de uma medida recém-editada caíam fora: a tela mostrava tudo vazio ao reabrir a
// edição, mesmo com os preços intactos no banco. Aqui traz tudo, em páginas, ordenado por uma coluna fixa.
// ordenarPor pode ser uma lista (o último critério desempata, pra página não repetir nem pular linha) e
// decrescente = true inverte a ordem. Paginar também evita o tempo limite (~8 s) do servidor em tabelas grandes.
async function selectTudoPaginado(tabela, ordenarPor, tamanhoPagina = 1000, decrescente = false) {
  const linhas = [];
  const colunas = Array.isArray(ordenarPor) ? ordenarPor : [ordenarPor];
  for (let de = 0; ; de += tamanhoPagina) {
    let q = sb.from(tabela).select("*");
    colunas.forEach(c => { q = q.order(c, { ascending: !decrescente }); });
    const { data, error } = await q.range(de, de + tamanhoPagina - 1);
    if (error) return { data: null, error };
    linhas.push(...data);
    if (data.length < tamanhoPagina) return { data: linhas, error: null };
  }
}

// Reservas de processo feitas pelos representantes (sql/reserva_processo_representante.sql). Consulta à parte e
// tolerante: sem o SQL a tabela não existe e o Estoque Previsto segue como antes.
async function carregarReservasPrevisto() {
  try {
    const { data, error } = await sb.from("previsoes_reservas").select("*").order("created_at");
    state.reservasPrevisto = error ? [] : (data || []);
  } catch (_) { state.reservasPrevisto = []; }
}

// "usada" de cada reserva vem das propostas dos representantes (entregas.previsao_id), mesma conta do banco
function reservaUsadaPrevisto(r) {
  return (state.entregas || []).filter(e => e.previsaoId === r.previsao_id && e.createdBy === r.representante_id && !e.cancelado && e.etapa !== "DECLINADA")
    .reduce((a, e) => a + (e.itens || []).filter(it => it.codigo === r.codigo).reduce((b, it) => b + (Number(it.quantidade) || 0), 0), 0);
}

async function loadState() {
  // visible_etapas vem numa consulta à parte, sem fetchComRetry e sem aviso: se a coluna ainda não existir no banco
  // a consulta falha e fica sem restrição de etapas, em vez de derrubar o perfil de todo mundo (ver o select de
  // user_roles logo abaixo, que não pode ganhar coluna nova antes do SQL rodar).
  const [results, configRes, etapasRes, crmRes, listasRes] = await Promise.all([
    Promise.all([
      fetchComRetry(() => sb.from("produtos").select("*").order("codigo")),
      fetchComRetry(() => selectTudoPaginado("produtos_precos", "id")),
      fetchComRetry(() => selectTudoPaginado("movimentos", ["data", "id"])),
      fetchComRetry(() => selectTudoPaginado("fretes", ["data", "id"])),
      fetchComRetry(() => sb.from("clientes").select("*").order("nome")),
      fetchComRetry(() => selectTudoPaginado("vendas", ["data", "id"])),
      fetchComRetry(() => sb.from("previsoes").select("*")),
      fetchComRetry(() => selectTudoPaginado("entregas", ["data", "id"], 1000, true)),
      fetchComRetry(() => sb.from("romaneios").select("*").order("created_at", { ascending: false })),
      fetchComRetry(() => sb.from("rastreio_eventos").select("*").order("ocorrido_em", { ascending: true })),
      fetchComRetry(() => sb.rpc("representantes_ativos")),
      fetchComRetry(() => sb.from("user_roles").select("role, nome, email, visible_views, is_admin, editable_tables, pode_autorizar_gerencia, pode_exportar_backup, pode_acessar_sem_venda, telefone, avatar_path").eq("user_id", currentUser.id).maybeSingle()),
      fetchComRetry(() => sb.from("user_preferences").select("kanban_colunas_recolhidas, tema, notif_nova_proposta, notif_mudanca_etapa, notif_estoque_baixo, notif_precadastro_novo, notif_pedido_parado, notif_previsto_chegando, tamanho_letra, ultima_notificacao_vista_em").eq("user_id", currentUser.id).maybeSingle()),
      fetchComRetry(() => sb.from("clientes_pendentes").select("*").eq("status", "pendente").order("created_at")),
      fetchComRetry(() => sb.from("notificacoes").select("*").order("created_at", { ascending: false }).limit(50))
    ]),
    fetchComRetry(() => sb.from("configuracoes_site").select("*").maybeSingle()),
    sb.from("user_roles").select("visible_etapas").eq("user_id", currentUser.id).maybeSingle().then(r => r, () => ({ data: null, error: true })),
    // papel no CRM (sql/crm_nucleo.sql): consulta à parte, pelo mesmo motivo de visible_etapas -- sem o SQL a coluna não
    // existe e o perfil do usuário não pode quebrar por causa disso (o CRM só fica sem acesso)
    sb.from("user_roles").select("*").eq("user_id", currentUser.id).maybeSingle().then(r => r, () => ({ data: null, error: true })),
    // listas editáveis (sql/listas_opcoes.sql e listas_opcoes_catalogo.sql): status do Estoque Previsto, regiões e condições do
    // Catálogo. Consulta à parte; sem a tabela (ou sem as linhas) valem as listas padrão do código
    sb.from("listas_opcoes").select("lista, valor, ordem, ativo, cor, fixo, extra").in("lista", ["previsto_status", "catalogo_regiao", "catalogo_condicao", "armazem", "motivo_declinio", "motivo_negacao_credito", "sv_forma_pagamento"]).then(r => r, () => ({ data: null, error: true }))
  ]);
  const [produtosRes, precosRes, movRes, fretesRes, clientesRes, vendasRes, previsoesRes, entregasRes, romaneiosRes, rastreioEventosRes, representantesRes, roleRes, prefRes, preCadRes, notifRes] = results;
  if (configRes.error) console.error("Erro ao carregar configurações do site (usando padrões):", configRes.error);
  configuracoesSite = configRes.data || null;
  aplicarConfiguracoesSite(configuracoesSite);
  const labels = ["produtos", "preços do catálogo", "movimentos", "fretes", "clientes", "vendas", "previsões", "entregas", "romaneios", "eventos de rastreio", "representantes", "papel do usuário", "preferências do usuário", "pré-cadastros de clientes", "notificações"];
  let falhaCritica = false;
  let falhaPerfil = null;
  results.forEach((r, i) => {
    if (r.error) {
      console.error(`Erro ao carregar ${labels[i]}:`, r.error);
      toast(`Erro ao carregar ${labels[i]} do servidor.`);
      if (labels[i] === "produtos" || labels[i] === "movimentos") falhaCritica = true;
      if (labels[i] === "papel do usuário") falhaPerfil = r.error;
    }
  });
  if (falhaCritica) {
    await confirmModal(
      "Falha ao carregar dados de estoque",
      "Não foi possível carregar produtos/movimentações após várias tentativas. Os números de estoque e relatórios podem aparecer errados (zerados). Recarregue a página antes de continuar."
    );
  }
  // Sem o perfil de acesso o sistema cai nos padrões (nome = e-mail, papel Editor, sem foto, sem
  // restrição de telas, sem admin) e parece tudo normal -- o toast acima some em 2,6s no meio do
  // carregamento. Aviso que fica na tela (achado: coluna nova pedida no select antes de existir no
  // banco derrubava a leitura do perfil de todo mundo e ninguém percebeu).
  if (falhaPerfil) {
    await confirmModal(
      "Falha ao carregar seu perfil de acesso",
      `Não foi possível ler seu cadastro de permissões. Nome, foto, papel e telas liberadas podem aparecer errados (como Editor, sem restrição), e administradores perdem o acesso à Administração. Recarregue a página; se continuar assim, avise um administrador. Detalhe técnico: ${falhaPerfil.message || falhaPerfil}`
    );
  }
  currentUserRole = (roleRes.data && roleRes.data.role) || "editor";
  currentUserVisibleViews = (roleRes.data && roleRes.data.visible_views) || null;
  currentUserVisibleEtapas = (!etapasRes.error && etapasRes.data && Array.isArray(etapasRes.data.visible_etapas) && etapasRes.data.visible_etapas.length)
    ? etapasRes.data.visible_etapas : null;
  document.body.classList.toggle("etapas-restritas", !!currentUserVisibleEtapas);
  currentUserIsAdmin = !!(roleRes.data && roleRes.data.is_admin);
  currentUserPodeAutorizarGerencia = !!(roleRes.data && roleRes.data.pode_autorizar_gerencia);
  currentUserPodeExportarBackup = !!(roleRes.data && roleRes.data.pode_exportar_backup);
  currentUserPodeAcessarSemVenda = !!(roleRes.data && roleRes.data.pode_acessar_sem_venda);
  crmDefinirPerfil(!crmRes.error ? crmRes.data : null);
  // permissão de transferir estoque (sql/permissao_transferir_estoque.sql): vem do select("*") do CRM, que não quebra se a coluna ainda não existe
  currentUserPodeTransferirEstoque = !!(!crmRes.error && crmRes.data && crmRes.data.pode_transferir_estoque);
  currentUserEditableTables = (roleRes.data && roleRes.data.editable_tables) || null;
  currentUserNome = (roleRes.data && roleRes.data.nome) || currentUser.email;
  currentUserTelefone = (roleRes.data && roleRes.data.telefone) || "";
  currentUserAvatarPath = (roleRes.data && roleRes.data.avatar_path) || null;
  currentUserKanbanColapsadas = (prefRes.data && prefRes.data.kanban_colunas_recolhidas) || [];
  currentUserTema = (prefRes.data && prefRes.data.tema) || null;
  currentUserNotifNovaProposta = prefRes.data ? prefRes.data.notif_nova_proposta !== false : true;
  currentUserNotifMudancaEtapa = prefRes.data ? prefRes.data.notif_mudanca_etapa !== false : true;
  currentUserNotifEstoqueBaixo = prefRes.data ? prefRes.data.notif_estoque_baixo !== false : true;
  currentUserNotifPrecadastroNovo = prefRes.data ? prefRes.data.notif_precadastro_novo !== false : true;
  currentUserNotifPedidoParado = prefRes.data ? prefRes.data.notif_pedido_parado !== false : true;
  currentUserNotifPrevistoChegando = prefRes.data ? prefRes.data.notif_previsto_chegando !== false : true;
  currentUserUltimaNotifVista = (prefRes.data && prefRes.data.ultima_notificacao_vista_em) || null;
  currentUserTamanhoLetra = (prefRes.data && prefRes.data.tamanho_letra) || null;
  document.body.classList.toggle("is-viewer", currentUserRole === "viewer");
  document.body.classList.toggle("is-admin", currentUserIsAdmin);
  document.body.classList.toggle("can-export-backup", currentUserIsAdmin || currentUserPodeExportarBackup);
  if (currentUserEditableTables) {
    document.body.setAttribute("data-editable-tables", currentUserEditableTables.join(" "));
  } else {
    document.body.removeAttribute("data-editable-tables");
  }
  applyViewRestrictions();
  updateSidebarUserChip();
  if (currentUserTema && localStorage.getItem(THEME_KEY) !== currentUserTema) {
    localStorage.setItem(THEME_KEY, currentUserTema);
    applyThemeChoice(currentUserTema);
  }
  if (currentUserTamanhoLetra && localStorage.getItem(FONT_SIZE_KEY) !== currentUserTamanhoLetra) {
    localStorage.setItem(FONT_SIZE_KEY, currentUserTamanhoLetra);
    applyFontSizeChoice(currentUserTamanhoLetra);
  }

  state = {
    produtos: (produtosRes.data || []).map(produtoFromRow),
    // se a leitura falhou, mantém os preços que já estavam na tela em vez de zerar tudo (o aviso de erro já saiu acima)
    produtos_precos: precosRes.error ? (state.produtos_precos || []) : (precosRes.data || []).map(precoFromRow),
    movimentos: (movRes.data || []).map(movimentoFromRow),
    fretes: (fretesRes.data || []).map(freteFromRow),
    clientes: (clientesRes.data || []).map(clienteFromRow),
    vendas: (vendasRes.data || []).map(vendaFromRow),
    previsoes: (previsoesRes.data || []).map(previstoFromRow),
    entregas: (entregasRes.data || []).map(entregaFromRow),
    romaneios: (romaneiosRes.data || []).map(romaneioFromRow),
    rastreio_eventos: (rastreioEventosRes.data || []).map(rastreioEventoFromRow),
    representantes: (representantesRes.data || []).map(r => r.nome).filter(Boolean),
    clientesPendentes: preCadRes.data || [],
    clientesRejeitados: [],
    notificacoes: (notifRes.data || []).map(notificacaoFromRow)
  };

  // lista de status do Estoque Previsto: com os processos já carregados, decide quais status desativados ainda viram coluna
  const listasLinhas = listasRes && !listasRes.error && Array.isArray(listasRes.data) ? listasRes.data : null;
  PREVISTO_LINHAS = listasLinhas ? listasLinhas.filter(l => l.lista === "previsto_status") : null;
  previstoStatusReaplicar();
  catalogoListasAplicar(listasLinhas);
  if (typeof svArmazensAplicar === "function") svArmazensAplicar(listasLinhas); // armazéns do Sem Venda (semvenda.js)
  if (typeof svFormasAplicar === "function") svFormasAplicar(listasLinhas); // formas de pagamento do Sem Venda (semvenda.js)
  motivosListasAplicar(listasLinhas); // motivos de declínio e de negação de crédito

  await carregarReservasPrevisto();
  await carregarSolicitacoesCredito();
  await carregarLideresDasVendas();
  await carregarEquipesVenda();
  atualizarAlertaEstoqueBaixo();
  atualizarAlertaNovaProposta();
  await carregarPreCadRejeitados();
  renderPreCadastrosClientes();
  renderSinoNotificacoes();
}

/* ---------------- derived data ---------------- */

function getProduto(codigo) {
  return state.produtos.find(p => p.codigo === codigo);
}

/* ---------------- catálogo: preços por região e condição ---------------- */

const CATALOGO_BUCKET = "produtos-fotos";
// Regiões e condições do Catálogo: o padrão abaixo é o que o código sempre teve e vale quando o banco ainda não tem as
// listas; com as linhas de listas_opcoes (sql/listas_opcoes_catalogo.sql), quem manda é a tabela, editada em
// Administração > Listas e opções. A VISTA é fixa (o código a usa como condição padrão).
// tabelas: NORMAL = Consumo, Frota e Revenda; INDUSTRIA = a tabela Indústria.
const CATALOGO_REGIOES_PADRAO = [
  { valor: "SC", tabelas: ["NORMAL", "INDUSTRIA"] }, { valor: "RS", tabelas: ["NORMAL", "INDUSTRIA"] }, { valor: "PR", tabelas: ["NORMAL", "INDUSTRIA"] },
  { valor: "SP", tabelas: ["INDUSTRIA"] }, { valor: "MG", tabelas: ["NORMAL", "INDUSTRIA"] }, { valor: "MT", tabelas: ["NORMAL"] }
];
const CATALOGO_CONDICOES_PADRAO = ["A VISTA", "30 DIAS", "2X", "3X", "4X"];
let CATALOGO_REGIOES = [];            // regiões das tabelas Consumo/Frota/Revenda (só as ativas, na ordem da lista)
let CATALOGO_REGIOES_INDUSTRIA = [];  // regiões da tabela Indústria (só pneu Cargas/TBR)
let CATALOGO_REGIOES_FILTRO = [];     // união das duas, para os seletores que não dependem de um tipo (filtros, pedido, relatório)
let CATALOGO_CONDICOES = [];          // condições ativas, na ordem da lista (A VISTA primeiro)
let CATALOGO_REGIOES_OPCOES = [];     // a lista completa (com inativas e as tabelas de cada região): é o que a Administração edita
let CATALOGO_CONDICOES_OPCOES = [];
// linhas = registros de listas_opcoes (de qualquer lista; pega só as do catálogo). Sem as de condição válidas (A VISTA) ou sem
// nenhuma região, o banco não está confiável e valem os padrões. extra.tabelas ausente = a região aparece nas duas tabelas.
function catalogoListasAplicar(linhas) {
  const doCatalogo = (lista) => (Array.isArray(linhas) ? linhas : []).filter(l => l.lista === lista).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  let regs = doCatalogo("catalogo_regiao"), conds = doCatalogo("catalogo_condicao");
  if (!conds.some(c => c.valor === "A VISTA") || !regs.length) {
    regs = CATALOGO_REGIOES_PADRAO.map((r, i) => ({ valor: r.valor, ordem: i, ativo: true, extra: { tabelas: r.tabelas } }));
    conds = CATALOGO_CONDICOES_PADRAO.map((c, i) => ({ valor: c, ordem: i, ativo: true, fixo: c === "A VISTA", extra: {} }));
  }
  CATALOGO_REGIOES_OPCOES = regs.map(r => ({
    valor: r.valor, ordem: r.ordem || 0, ativo: r.ativo !== false,
    tabelas: r.extra && Array.isArray(r.extra.tabelas) ? r.extra.tabelas.filter(t => t === "NORMAL" || t === "INDUSTRIA") : ["NORMAL", "INDUSTRIA"]
  }));
  CATALOGO_CONDICOES_OPCOES = conds.map(c => ({ valor: c.valor, ordem: c.ordem || 0, ativo: c.fixo ? true : c.ativo !== false, fixo: !!c.fixo }));
  const regioesDa = (tabela) => CATALOGO_REGIOES_OPCOES.filter(r => r.ativo && r.tabelas.includes(tabela)).map(r => r.valor);
  CATALOGO_REGIOES = regioesDa("NORMAL");
  CATALOGO_REGIOES_INDUSTRIA = regioesDa("INDUSTRIA");
  CATALOGO_REGIOES_FILTRO = CATALOGO_REGIOES_OPCOES.filter(r => r.ativo && r.tabelas.length).map(r => r.valor);
  CATALOGO_CONDICOES = CATALOGO_CONDICOES_OPCOES.filter(c => c.ativo).map(c => c.valor);
  // os filtros do Catálogo são montados uma vez só (só se estiverem com a opção "Todas"): esvazia para montar de novo com a lista nova
  ["catCondicao", "catRegiao"].forEach(id => { const s = document.getElementById(id); if (s) while (s.options.length > 1) s.remove(1); });
}
catalogoListasAplicar(null);
const TIPO_CLIENTE_OPCOES = ["CONSUMO", "FROTA", "REVENDA", "INDUSTRIA"];
const TIPO_CLIENTE_LABEL = { REVENDA: "Revenda c/ ST", FROTA: "Frota/Revenda TTD/Consumo Contribuinte", CONSUMO: "Consumo", INDUSTRIA: "Indústria" };
// Cada preço é de uma tabela de frete: CIF (frete incluso) ou FOB (cliente retira / paga o frete).
// As condições de pagamento e as regiões são as mesmas nas duas.
const FRETE_OPCOES = ["CIF", "FOB"];
const FRETE_PADRAO = "CIF";
// A tabela Indústria (só pneu Cargas/TBR) tem as suas regiões; as demais tabelas usam CATALOGO_REGIOES.
function regioesDoTipo(tipo) { return tipo === "INDUSTRIA" ? CATALOGO_REGIOES_INDUSTRIA : CATALOGO_REGIOES; }

const PRECO_ABA_LABEL = TIPO_CLIENTE_LABEL;

function getPrecoProduto(codigo, regiao, tipoCliente, condicaoPagamento, frete) {
  const f = frete || FRETE_PADRAO;
  const p = state.produtos_precos.find(x => x.codigo === codigo && x.regiao === regiao && x.tipoCliente === tipoCliente && x.condicaoPagamento === condicaoPagamento && x.frete === f);
  return p ? p.preco : null;
}

// `frete` vazio = as duas tabelas (CIF e FOB) juntas.
function getPrecosDoProduto(codigo, tipoCliente, frete) {
  return state.produtos_precos.filter(p => p.codigo === codigo && (!tipoCliente || p.tipoCliente === tipoCliente) && (!frete || p.frete === frete));
}

function fotoProdutoUrl(fotoPath) {
  if (!fotoPath) return null;
  const { data } = sb.storage.from(CATALOGO_BUCKET).getPublicUrl(fotoPath);
  return data ? data.publicUrl : null;
}

function fotoAvatarUsuarioUrl(avatarPath) {
  if (!avatarPath) return null;
  const { data } = sb.storage.from(AVATAR_BUCKET).getPublicUrl(avatarPath);
  return data ? data.publicUrl : null;
}

function extractMedidaBase(medida) {
  // Formato radial padrão (carga/passeio), com prefixo "P" opcional (passeio,
  // ex. P235/75R15) ignorado na base -- junta com a versão sem "P" -- e "Z"
  // opcional antes do "R" (velocidade, ex. 205/55ZR16) mantido na base --
  // fica separado da versão sem "Z".
  const radial = medida.match(/^\s*P?\s*(\d{3}\/\d{2}\s?Z?R\s?\d{1,2}(?:[.,]\d)?)/i);
  if (radial) return radial[1].replace(/\s+/g, "").toUpperCase();
  // Formato OTR/agrícola, com hífen no lugar do "R" -- ex. "18.4-26" ou
  // "600/55-26.5". Largura de 1 dígito e com 2 casas decimais também é comum
  // em pneu de caminhão (ex. "9.00-20", "10.00-20", "12.00-24") -- gap real
  // achado na revisão de código, confirmado com dados de produção.
  const otr = medida.match(/^\s*(\d{1,3}(?:[.,]\d{1,2})?(?:\/\d{2})?-\d{1,2}(?:[.,]\d)?)/);
  if (otr) return otr[1].replace(/\s+/g, "").toUpperCase();
  return "OUTRA";
}

function computeProdutoTotais(codigo) {
  let entradas = 0, saidas = 0, vendas = 0, reservas = 0, transferencias = 0, avariados = 0;
  state.movimentos.forEach(m => {
    if (m.codigo !== codigo) return;
    if (m.tipo === "entrada") entradas += m.quantidade;
    else {
      saidas += m.quantidade;
      if (m.tipo === "venda") vendas += m.quantidade;
      if (m.tipo === "reserva") reservas += m.quantidade;
      if (m.tipo === "transferencia") transferencias += m.quantidade;
      if (m.tipo === "avariado") avariados += m.quantidade;
    }
  });
  return {
    entradas, saidas, vendas, reservas, transferencias, avariados,
    saldo: entradas - saidas
  };
}

function getProcessosProduto(codigo) {
  const processos = state.movimentos
    .filter(m => m.codigo === codigo && m.tipo === "entrada" && m.processo)
    .sort((a, b) => (b.data || "").localeCompare(a.data || ""))
    .map(m => m.processo);
  return [...new Set(processos)];
}

function getProcessoBreakdown(codigo) {
  const porProcesso = {};
  state.movimentos.forEach(m => {
    if (m.codigo !== codigo) return;
    const chave = m.processo || "Sem processo";
    if (m.tipo === "entrada") {
      porProcesso[chave] = (porProcesso[chave] || 0) + m.quantidade;
    } else {
      porProcesso[chave] = (porProcesso[chave] || 0) - m.quantidade;
    }
  });
  return Object.entries(porProcesso)
    .filter(([, qtd]) => qtd !== 0)
    .sort((a, b) => b[1] - a[1]);
}

function openProcessoModal(codigo) {
  const p = getProduto(codigo);
  const breakdown = getProcessoBreakdown(codigo);
  if (breakdown.length === 0) { toast("Nenhuma entrada registrada para esse produto ainda."); return; }
  const saldo = computeProdutoTotais(codigo).saldo;

  document.getElementById("processoModalTitle").textContent = p ? p.medida : codigo;
  document.getElementById("processoModalTotal").innerHTML = `
    <span class="lbl">Estoque atual</span>
    <span class="val">${fmt(saldo)} un.</span>
  `;
  document.getElementById("processoModalList").innerHTML = breakdown.map(([proc, qtd]) => `
    <div class="processo-modal-row">
      <span>${escapeHtml(proc)}</span>
      <span class="val">${fmt(qtd)} un.</span>
    </div>
  `).join("");

  document.getElementById("processoModalOverlay").classList.add("show");
}

function closeProcessoModal() {
  document.getElementById("processoModalOverlay").classList.remove("show");
}

function listEstoque() {
  return state.produtos.map(p => ({
    ...p,
    ...computeProdutoTotais(p.codigo),
    processos: getProcessosProduto(p.codigo)
  }));
}

let ESTOQUE_BAIXO_LIMITE = 20;

function getProdutosEstoqueBaixo() {
  return listEstoque()
    .filter(p => p.saldo < ESTOQUE_BAIXO_LIMITE)
    .sort((a, b) => a.saldo - b.saldo);
}

// mesma regra do getProdutosEstoqueBaixo() (saldo < ESTOQUE_BAIXO_LIMITE), só que
// separando o caso mais grave (esgotado) e somando uma faixa de "atenção" (perto
// do limite, mas ainda não baixo) -- usada pela pilula/barra da tabela de Estoque.
// getProdutosEstoqueBaixo()/os tiles de "saldo baixo" continuam só com baixo+esgotado.
const ESTOQUE_ATENCAO_MARGEM = 5;
function statusEstoque(saldo) {
  if (saldo <= 0) return "esgotado";
  if (saldo < ESTOQUE_BAIXO_LIMITE) return "baixo";
  if (saldo < ESTOQUE_BAIXO_LIMITE + ESTOQUE_ATENCAO_MARGEM) return "atencao";
  return "normal";
}

let codigosEstoqueBaixoConhecidos = null;

function mostrarAlertaEstoqueBaixoPopup(p) {
  const container = document.getElementById("estoqueBaixoAlerts");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "estoque-baixo-alert-item";
  el.innerHTML = `
    <div class="titulo">
      <span>Estoque baixo</span>
      <button type="button" class="fechar">✕</button>
    </div>
    <div>${escapeHtml(p.codigo)} — ${escapeHtml(p.medida)}: ${fmt(p.saldo)} un.</div>
  `;
  container.appendChild(el);
  el.querySelector(".fechar").addEventListener("click", () => el.remove());
  setTimeout(() => el.remove(), 8000);
}

function atualizarAlertaEstoqueBaixo() {
  const baixos = getProdutosEstoqueBaixo();

  if (codigosEstoqueBaixoConhecidos !== null) {
    baixos.forEach(p => {
      if (!codigosEstoqueBaixoConhecidos.has(p.codigo)) {
        mostrarAlertaEstoqueBaixoPopup(p);
      }
    });
  }
  codigosEstoqueBaixoConhecidos = new Set(baixos.map(p => p.codigo));

  const badge = document.getElementById("navBadgeEstoque");
  if (baixos.length > 0) {
    badge.textContent = baixos.length;
    badge.style.display = "";
  } else {
    badge.style.display = "none";
  }
}

/* ---------------- aviso: nova proposta de representante (só popup, sem card fixo) ---------------- */

let idsPropostasConhecidos = null;

function mostrarAlertaNovaPropostaPopup(p) {
  const container = document.getElementById("propostaAlerts");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "proposta-alert-item";
  el.innerHTML = `
    <div class="titulo">
      <span>Nova proposta</span>
      <button type="button" class="fechar">✕</button>
    </div>
    <div>${escapeHtml(p.cliente || "—")} — ${escapeHtml(p.vendedor || "—")}${p.numeroPedido ? ` · Nº ${escapeHtml(p.numeroPedido)}` : ""}</div>
  `;
  container.appendChild(el);
  el.querySelector(".fechar").addEventListener("click", () => el.remove());
  setTimeout(() => el.remove(), 8000);
}

function atualizarAlertaNovaProposta() {
  const propostas = state.entregas.filter(e => e.origem === "representante" && e.etapa === "PRE_VENDA");
  if (idsPropostasConhecidos !== null && currentUserNotifNovaProposta) {
    propostas.forEach(p => {
      if (!idsPropostasConhecidos.has(p.id)) mostrarAlertaNovaPropostaPopup(p);
    });
  }
  idsPropostasConhecidos = new Set(propostas.map(p => p.id));
}

/* ---------------- toast / modal ---------------- */

let toastTimer = null;
function toast(msg, ms) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms || 2600);
}

function confirmModal(title, text, okLabel, cancelLabel) {
  return new Promise(resolve => {
    const overlay = document.getElementById("confirmOverlay");
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmText").textContent = text;
    // rótulos opcionais; sem eles o modal volta sempre ao padrão "Confirmar"/"Cancelar"
    document.getElementById("confirmOk").textContent = okLabel || "Confirmar";
    document.getElementById("confirmCancel").textContent = cancelLabel || "Cancelar";
    overlay.classList.add("show");
    const cleanup = (result) => {
      overlay.classList.remove("show");
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      resolve(result);
    };
    const okBtn = document.getElementById("confirmOk");
    const cancelBtn = document.getElementById("confirmCancel");
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
  });
}

// pergunta quando o cliente pagou: devolve a data (YYYY-MM-DD, de hoje pra trás) ou null se cancelar.
// Começa em hoje. Data futura não vale: "paga" é o que já aconteceu, e uma data de pagamento em
// mês futuro some do Fluxo de Caixa (que só mostra os últimos 6 meses).
function pagamentoModal(title, text) {
  return new Promise(resolve => {
    const overlay = document.getElementById("pagamentoOverlay");
    document.getElementById("pagamentoTitle").textContent = title;
    document.getElementById("pagamentoText").textContent = text;
    const input = document.getElementById("pagamentoData");
    const erro = document.getElementById("pagamentoErro");
    input.max = todayISO();
    input.value = todayISO();
    erro.style.display = "none";
    overlay.classList.add("show");
    const okBtn = document.getElementById("pagamentoOk");
    const cancelBtn = document.getElementById("pagamentoCancel");
    const cleanup = (result) => {
      overlay.classList.remove("show");
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      resolve(result);
    };
    const onOk = () => {
      const data = input.value;
      if (!data) { erro.textContent = "Informe a data do pagamento."; erro.style.display = "block"; return; }
      if (data > todayISO()) { erro.textContent = "A data do pagamento não pode ser no futuro."; erro.style.display = "block"; return; }
      cleanup(data);
    };
    const onCancel = () => cleanup(null);
    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
  });
}

function initMotivoSugestoes() {
  document.getElementById("motivoSugestoes").addEventListener("change", (e) => {
    if (e.target.value) document.getElementById("motivoInput").value = e.target.value;
  });
}

function motivoModal(title, text) {
  return new Promise(resolve => {
    const overlay = document.getElementById("motivoOverlay");
    document.getElementById("motivoTitle").textContent = title;
    document.getElementById("motivoText").textContent = text;
    const input = document.getElementById("motivoInput");
    const erro = document.getElementById("motivoErro");
    input.value = "";
    document.getElementById("motivoSugestoes").value = "";
    erro.style.display = "none";
    overlay.classList.add("show");
    const cleanup = (result) => {
      overlay.classList.remove("show");
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      resolve(result);
    };
    const okBtn = document.getElementById("motivoOk");
    const cancelBtn = document.getElementById("motivoCancel");
    const onOk = () => {
      const motivo = input.value.trim();
      if (!motivo) {
        erro.textContent = "Informe o motivo para continuar.";
        erro.style.display = "block";
        return;
      }
      if (!/[a-zA-ZÀ-ÖØ-öø-ÿ]/.test(motivo)) {
        erro.textContent = "O motivo não pode ser só números — descreva o que aconteceu.";
        erro.style.display = "block";
        return;
      }
      cleanup(motivo);
    };
    const onCancel = () => cleanup(null);
    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
  });
}

async function registrarLog(tabela, registroId, acao, motivo, descricao) {
  const { error } = await sb.from("log_alteracoes").insert({
    tabela, registro_id: String(registroId), acao, motivo, descricao,
    user_id: currentUser ? currentUser.id : null,
    user_email: currentUser ? currentUser.email : null
  });
  if (error) console.error("Erro ao registrar log de alteração:", error);
}

/* ---------------- navigation ---------------- */

function applyViewRestrictions() {
  // o cartão de cada relatório some para quem não tem a tela de onde vêm os dados (frete já nasce escondido: fica fora)
  Object.keys(RELATORIO_TELA).forEach(k => {
    const cartao = document.querySelector(`.report-card[data-report="${k}"]`);
    if (cartao && k !== "frete") cartao.style.display = viewPermitida(RELATORIO_TELA[k]) ? "" : "none";
  });
  document.querySelectorAll(".nav-item").forEach(b => {
    if (b.dataset.view.startsWith("sv-") || b.dataset.view.startsWith("crm-")) return; // Sem Venda e CRM: o acesso é pela permissão própria, não por "telas visíveis"
    // administrador vê todas as telas, mesmo que a própria lista de telas visíveis tenha ficado restrita
    const chaveTela = b.dataset.view === "precadastro" ? "clientes" : b.dataset.view; // Pré-cadastro acompanha Clientes
    b.style.display = (currentUserIsAdmin || !currentUserVisibleViews || currentUserVisibleViews.includes(chaveTela)) ? "" : "none";
  });
  // a "gaveta" (grupo do menu) sem nenhuma tela liberada some junto, com o título
  document.querySelectorAll("#navVarejo .nav-group").forEach(g => {
    const itens = Array.from(g.querySelectorAll(".nav-item"));
    g.classList.toggle("tela-oculta", itens.length > 0 && itens.every(x => x.style.display === "none"));
  });
}

function primeiraViewPermitida() {
  if (!currentUserVisibleViews || currentUserVisibleViews.length === 0) return "dashboard";
  return currentUserVisibleViews[0];
}

// Telas liberadas pro usuário (Administração > telas visíveis). Sem lista = todas. Sem Venda ("sv-") tem
// permissão própria, fora dessa lista (temAcessoSemVenda() vem do semvenda.js; sem ele não existe tela sv-).
// A tela de entrada é sempre permitida (lista vazia cai no dashboard).
// Só esconder o botão do menu não bastava: a busca do topo, o sino e os links dentro das telas abriam
// qualquer tela por cima.
function viewPermitida(view) {
  // "Acesso de uma pessoa" (Administração > Usuários): só administrador, mesmo sem a tela estar na lista de telas visíveis
  if (view === "usuario-acesso" || view === "administracao") return !!currentUserIsAdmin;
  // administrador abre qualquer tela (Varejo, Sem Venda, Atacado e Encomenda)
  if (currentUserIsAdmin) return true;
  // Atacado e Encomenda (telas "crm-") têm papel próprio (Administração > Usuários), fora da lista de telas visíveis
  if (typeof telaSvCrmLiberada === "function" && !telaSvCrmLiberada(view)) return false;
  if (view === "crm-meu-painel") return typeof crmPodeVerPainelRep === "function" ? crmPodeVerPainelRep() : false;
  if (view === "crm-relatorio") return typeof crmPodeVerFaturamento === "function" ? crmPodeVerFaturamento() : false;
  if (view === "crm-faturamento") return typeof crmPodeVerFaturamento === "function" ? crmPodeVerFaturamento() : false;
  if (view === "crm-dashboard") return typeof crmPodeVerDashboard === "function" ? crmPodeVerDashboard() : false;
  if (view === "crm-desempenho") return typeof crmPodeVerDesempenho === "function" ? crmPodeVerDesempenho() : false;
  if (view === "crm-ligacoes") return typeof crmPodeVerLigacoes === "function" ? crmPodeVerLigacoes() : false;
  if (view === "crm-metas") return typeof crmPodeVerMetas === "function" ? crmPodeVerMetas() : false;
  if (String(view).startsWith("crm-")) return typeof temAcessoCrm === "function" ? temAcessoCrm() : false;
  if (String(view).startsWith("sv-")) return typeof temAcessoSemVenda === "function" ? temAcessoSemVenda() : true;
  // quem está com o Torun (Varejo) desligado não abre nenhuma tela dele (cartão, menu, busca e links incluídos)
  if (typeof temAcessoVarejo === "function" && !temAcessoVarejo()) return false;
  // Pré-cadastro não tem chave própria na lista de telas: quem enxerga Clientes enxerga o pré-cadastro (já era assim, o card morava em Clientes)
  if (view === "precadastro") view = "clientes";
  return !currentUserVisibleViews || currentUserVisibleViews.includes(view) || view === primeiraViewPermitida();
}

// Etapas de Entregas que o usuário enxerga; sem lista = todas. Quem tem lista também só manda o pedido pra uma
// etapa liberada ou pra SEGUINTE à última liberada (a coluna dessa etapa aparece vazia, só pra receber o card).
function etapaVisivel(etapa) {
  return !currentUserVisibleEtapas || currentUserVisibleEtapas.includes(etapa);
}
function etapaDestinoPermitida(etapa) {
  if (!currentUserVisibleEtapas) return true;
  const idx = currentUserVisibleEtapas.map(e => ETAPAS_PEDIDO.indexOf(e)).filter(i => i >= 0);
  if (!idx.length) return true;
  const alvo = ETAPAS_PEDIDO.indexOf(etapa);
  return alvo >= Math.min(...idx) && alvo <= Math.max(...idx) + 1;
}
function pedidoVisivelPorId(id) {
  const e = state.entregas.find(x => x.id === id);
  return !!e && etapaVisivel(e.etapa);
}

function setView(view) {
  if (!viewPermitida(view)) { toast("Você não tem acesso a essa tela."); return; }
  // sair de Coleta com um romaneio aberto (ex: clicou em "Estoque" sem clicar em "Voltar pra
  // lista") sem isso deixava coletaEditingId pendurado -- ao voltar depois pra Coleta pelo menu, a
  // pessoa caía direto de volta no mesmo romaneio (às vezes com o quadro de assinatura quebrado, já
  // que o resize da janela nesse meio-tempo redimensionava um canvas escondido) em vez da lista
  // (achado em revisão)
  if (view !== "coleta" && coletaEditingId) {
    coletaEditingId = null;
    document.getElementById("coletaDetalheWrap").style.display = "none";
    document.getElementById("coletaListaWrap").style.display = "block";
  }
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + view));
  if (view === "dashboard") renderDashboard();
  if (view === "estoque") renderEstoque();
  if (view === "previsto") { renderProdutoSelects(); renderPrevistos(); carregarReservasPrevisto().then(() => { if (document.getElementById("view-previsto").classList.contains("active")) renderPrevistos(); }); }
  if (view === "movimentacoes") { renderProdutoSelects(); renderMovimentos(); }
  if (view === "produtos") renderProdutos();
  if (view === "catalogo") renderCatalogo();
  if (view === "fretes") renderFretes();
  if (view === "coleta") renderColeta();
  if (view === "entregas") { renderClienteSelect(); renderFaturamentoDatalists(); renderEntregas(); }
  if (view === "faturamento") { renderClienteSelect(); renderFaturamentoDatalists(); renderFaturamento(); renderVendas(); }
  if (view === "clientes") renderClientes();
  if (view === "precadastro") renderPreCadastrosClientes();
  if (view === "limitecredito") { renderLimiteCredito(); carregarSolicitacoesCredito().then(renderLimiteCredito); }
  if (view === "contasreceber") renderContasReceber();
  if (view === "comissoes") renderComissoes();
  if (view === "historicocredito") renderHistoricoCredito();
  if (view === "fluxocaixa") renderFluxoCaixa();
  if (view === "historico") renderHistorico();
  if (view === "relatorios") { renderRelatorioCodigoListas(); renderRelatorioMarcaListas(); renderRelatorioStatusListas(); }
  if (view === "administracao") { renderAdministracao(); svAoAbrirAdministracao(); }
  if (view === "usuario-acesso") usrRenderAcesso();
  if (view.startsWith("sv-")) svAoAbrirView(view);
  if (view.startsWith("crm-")) crmAoAbrirView(view);
}

/* ---------------- render: ESTOQUE ---------------- */

function fmt(n) {
  return new Intl.NumberFormat("pt-BR").format(n);
}

function formatMoney(n) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n || 0);
}

function renderEstoqueKpis() {
  const rows = listEstoque();
  const totalSaldo = rows.reduce((a, r) => a + r.saldo, 0);
  const totalEntradas = rows.reduce((a, r) => a + r.entradas, 0);
  const totalSaidas = rows.reduce((a, r) => a + r.saidas, 0);
  const zerados = rows.filter(r => r.saldo <= 0).length;
  const baixos = getProdutosEstoqueBaixo().length;
  const hoje = todayISO();
  const movHoje = state.movimentos.filter(m => m.data === hoje).length;

  const kpis = [
    { lbl: "Pneus em estoque (saldo)", val: fmt(totalSaldo), accent: true },
    { lbl: "Total recebido (histórico)", val: fmt(totalEntradas) },
    { lbl: "Total de saídas (histórico)", val: fmt(totalSaidas) },
    { lbl: "Produtos com saldo zerado", val: fmt(zerados) },
    { lbl: "Produtos com saldo baixo", val: fmt(baixos) },
    { lbl: "Movimentações hoje", val: fmt(movHoje) }
  ];
  document.getElementById("estoqueKpis").innerHTML = kpis.map(k => `
    <div class="kpi ${k.accent ? "accent" : ""}">
      <div class="lbl">${k.lbl}</div>
      <div class="val">${k.val}</div>
    </div>
  `).join("");
}

function renderEstoqueDonutMedida() {
  const rows = listEstoque().filter(r => r.saldo > 0);
  const porMedida = {};
  rows.forEach(r => {
    const base = extractMedidaBase(r.medida);
    porMedida[base] = (porMedida[base] || 0) + r.saldo;
  });
  const entries = Object.entries(porMedida).sort((a, b) => b[1] - a[1]);
  const empty = document.getElementById("estoqueDonutEmpty");
  if (entries.length === 0) {
    if (dashCharts["chartEstoqueMedida"]) { dashCharts["chartEstoqueMedida"].destroy(); delete dashCharts["chartEstoqueMedida"]; }
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  const folded = foldTopN(entries.map(([m]) => m), entries.map(([, q]) => q), 6);
  dashChart("chartEstoqueMedida",
    dashDonutConfig(folded.labels, folded.data, { valueIsMoney: false }),
    { type: "donut", title: "Estoque por Medida", labels: folded.labels, data: folded.data, opts: { valueIsMoney: false } }
  );
}

function renderEstoqueSaldoBaixoLista() {
  const baixos = getProdutosEstoqueBaixo();
  const countEl = document.getElementById("estoqueSaldoBaixoCount");
  const listEl = document.getElementById("estoqueSaldoBaixoLista");
  countEl.textContent = baixos.length;
  if (baixos.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nenhum produto com saldo baixo.</div>`;
    return;
  }
  listEl.innerHTML = baixos.map(p => `
    <div class="alerta-item">
      <span class="codigo">${escapeHtml(p.codigo)}</span>
      <span class="medida">${escapeHtml(p.medida)}</span>
      <span class="saldo ${p.saldo <= 0 ? "saldo-zero" : "saldo-baixo"}">${fmt(p.saldo)} un.</span>
    </div>
  `).join("");
}

const ESTOQUE_SIDE_WIDTH_KEY = "torun_estoque_side_width_v1";
const ESTOQUE_SIDE_WIDTH_MIN = 240;
const ESTOQUE_SIDE_WIDTH_MAX = 560;

function initEstoqueResize() {
  const layout = document.querySelector(".estoque-layout");
  const handle = document.getElementById("estoqueResizeHandle");
  if (!layout || !handle) return;

  const salvo = parseInt(localStorage.getItem(ESTOQUE_SIDE_WIDTH_KEY), 10);
  if (salvo && salvo >= ESTOQUE_SIDE_WIDTH_MIN && salvo <= ESTOQUE_SIDE_WIDTH_MAX) {
    layout.style.setProperty("--estoque-side-width", salvo + "px");
  }

  let arrastando = false;

  handle.addEventListener("mousedown", (e) => {
    arrastando = true;
    handle.classList.add("dragging");
    document.body.style.userSelect = "none";
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!arrastando) return;
    const rect = layout.getBoundingClientRect();
    let largura = rect.right - e.clientX;
    largura = Math.max(ESTOQUE_SIDE_WIDTH_MIN, Math.min(ESTOQUE_SIDE_WIDTH_MAX, largura));
    layout.style.setProperty("--estoque-side-width", largura + "px");
  });

  document.addEventListener("mouseup", () => {
    if (!arrastando) return;
    arrastando = false;
    handle.classList.remove("dragging");
    document.body.style.userSelect = "";
    const largura = layout.style.getPropertyValue("--estoque-side-width");
    if (largura) {
      localStorage.setItem(ESTOQUE_SIDE_WIDTH_KEY, parseInt(largura, 10));
    }
    if (dashCharts["chartEstoqueMedida"]) dashCharts["chartEstoqueMedida"].resize();
  });
}

function populateEstoqueFiltroMarca() {
  const sel = document.getElementById("estoqueFiltroMarca");
  const atual = sel.value;
  const marcas = [...new Set(state.produtos.map(p => p.marca).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">Todas</option>` + marcas.map(m => `<option value="${escapeAttr(m)}">${escapeHtml(m)}</option>`).join("");
  if (marcas.includes(atual)) sel.value = atual;
}

function renderEstoque() {
  treAtualizarTela(); // botão e histórico de transferência de estoque (transferir-estoque.js)
  populateEstoqueFiltroMarca();
  renderEstoqueKpis();
  renderEstoqueDonutMedida();
  renderEstoqueSaldoBaixoLista();
  atualizarAlertaEstoqueBaixo();
  const search = (document.getElementById("estoqueSearch").value || "").trim().toLowerCase();
  const filtro = document.getElementById("estoqueFiltro").value;
  const fTipo = document.getElementById("estoqueFiltroTipo").value;
  const fMarca = document.getElementById("estoqueFiltroMarca").value;
  const fCarcaca = document.getElementById("estoqueFiltroCarcaca").value;
  const fSituacao = document.getElementById("estoqueFiltroSituacao").value;
  const fStatus = document.getElementById("estoqueFiltroStatus").value;

  let rows = listEstoque();
  if (search) {
    rows = rows.filter(r =>
      r.codigo.toLowerCase().includes(search) ||
      r.medida.toLowerCase().includes(search) ||
      r.processos.some(proc => proc.toLowerCase().includes(search))
    );
  }
  if (filtro === "disponivel") rows = rows.filter(r => r.saldo > 0);
  if (filtro === "zerado") rows = rows.filter(r => r.saldo <= 0);
  if (fTipo === "__sem") rows = rows.filter(r => !r.categoria);
  else if (fTipo) rows = rows.filter(r => normalizarCategoria(r.categoria || "") === normalizarCategoria(fTipo));
  if (fMarca) rows = rows.filter(r => r.marca === fMarca);
  if (fCarcaca === "__sem") rows = rows.filter(r => !r.carcaca);
  else if (fCarcaca) rows = rows.filter(r => r.carcaca === fCarcaca);
  if (fSituacao) rows = rows.filter(r => (r.situacao || "ATIVO") === fSituacao);
  if (fStatus === "completo") rows = rows.filter(r => produtoTemPreco(r.codigo));
  else if (fStatus === "sem_preco") rows = rows.filter(r => !produtoTemPreco(r.codigo));

  rows.sort((a, b) => a.codigo.localeCompare(b.codigo));

  const tbody = document.getElementById("estoqueTbody");
  const empty = document.getElementById("estoqueEmpty");

  if (rows.length === 0) {
    tbody.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  tbody.innerHTML = rows.map(r => {
    const status = statusEstoque(r.saldo);
    const pillLabel = status === "esgotado" ? "Esgotado" : status === "baixo" ? "Baixo" : status === "atencao" ? "Atenção" : "Normal";
    const pct = r.entradas > 0 ? Math.max(0, Math.min(100, (r.saldo / r.entradas) * 100)) : 0;
    return `
      <tr>
        <td class="mono">${escapeHtml(r.codigo)}</td>
        <td class="${r.entradas > 0 ? "estoque-medida-click" : ""}" ${r.entradas > 0 ? `data-medidacodigo="${escapeAttr(r.codigo)}"` : ""}>${escapeHtml(r.medida)}</td>
        <td class="mono muted">${r.processos.length ? escapeHtml(r.processos.join(", ")) : "—"}</td>
        <td class="num">${fmt(r.entradas)}</td>
        <td class="num">${fmt(r.saidas)}</td>
        <td class="num">
          <div class="saldo-cell">
            <span class="saldo-bar"><span class="saldo-bar-fill fill-${status}" style="width:${pct}%"></span></span>
            <span class="saldo-val">${fmt(r.saldo)}</span>
            <span class="status-pill pill-${status}">${pillLabel}</span>
          </div>
        </td>
        <td>
          <div class="row-actions"><button class="btn small outline" data-hist="${escapeAttr(r.codigo)}">Histórico</button>${treBotaoLinha("varejo_para_sv", r.codigo)}</div>
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-hist]").forEach(btn => {
    btn.addEventListener("click", () => {
      setView("movimentacoes");
      document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === "movimentacoes"));
      document.getElementById("movSearch").value = btn.dataset.hist;
      renderMovimentos();
      document.getElementById("view-movimentacoes").scrollIntoView({ behavior: "smooth" });
    });
  });

  tbody.querySelectorAll("[data-medidacodigo]").forEach(td => {
    td.addEventListener("click", () => openProcessoModal(td.dataset.medidacodigo));
  });
}

/* ---------------- render: ESTOQUE PREVISTO ---------------- */

// popula os 2 <select> de status do Estoque Previsto (form de criar + filtro da lista)
// a partir da MESMA lista (PREVISTO_STATUS) -- antes cada um tinha as opções escritas
// direto no HTML, então mudar os status exigia editar em 3 lugares desalinhados.
// Só oferece os status ativos. `atual` é o status do processo que está sendo editado: se ele foi desativado depois,
// continua na lista para a tela não esvaziar o campo.
function populatePrevistoStatusSelects(atual) {
  const lista = previstoStatusParaNovo();
  if (atual && !lista.includes(atual)) lista.push(atual);
  document.getElementById("prevStatus").innerHTML = lista.map(s => `<option value="${escapeAttr(s)}">${escapeHtml(s)}</option>`).join("");
}

// a classe do selo vem da cor do status (PREVISTO_PALETA); status que não está na lista fica no selo "aguardando"
function statusBadgeClass(status) {
  return PREVISTO_BADGE[status] || "st-aguardando";
}
// tons do selo quando o status usa uma cor escolhida no seletor (classe st-cor); nas outras classes não são usados
function statusBadgeCores(badge, cor) {
  ["accent", "deep", "pale"].forEach(k => badge.style.setProperty("--st-" + k, cor ? cor[k] : ""));
}

/* ---- representantes do processo previsto: painel de caixas (vários por processo) ---- */

function prevRepSelecionados() {
  return Array.from(document.querySelectorAll("#prevRepLista input")).filter(cb => cb.checked).map(cb => cb.dataset.rep);
}

function atualizarBotaoPrevRep() {
  const marcados = prevRepSelecionados();
  const btn = document.getElementById("prevRepBtn");
  btn.textContent = marcados.length === 0 ? "Nenhum" : marcados.length === 1 ? marcados[0] : `${marcados.length} representantes`;
}

// monta a lista com os representantes cadastrados; `selecionados` mantém o que estava marcado (ou o que o
// processo em edição já tinha). Nome vinculado que não está mais na lista continua aparecendo, marcado, pra
// salvar sem querer não tirar o vínculo.
function renderPrevRepLista(selecionados) {
  const lista = document.getElementById("prevRepLista");
  const marcar = new Set(selecionados || prevRepSelecionados());
  const nomes = [...new Set([...state.representantes, ...marcar])];
  lista.innerHTML = nomes.map(nome => `
    <label class="dash-filter-item">
      <input type="checkbox" data-rep="${escapeAttr(nome)}" ${marcar.has(nome) ? "checked" : ""}>
      ${escapeHtml(nome)}${state.representantes.includes(nome) ? "" : " (fora da lista)"}
    </label>
  `).join("") || `<div class="note">Nenhum representante cadastrado.</div>`;
  atualizarBotaoPrevRep();
}

function fecharPainelPrevRep() {
  document.getElementById("prevRepPanel").style.display = "none";
  document.getElementById("prevRepBtn").setAttribute("aria-expanded", "false");
}

function initPrevRepresentantes() {
  const btn = document.getElementById("prevRepBtn");
  const panel = document.getElementById("prevRepPanel");
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const abrir = panel.style.display === "none";
    panel.style.display = abrir ? "block" : "none";
    btn.setAttribute("aria-expanded", String(abrir));
  });
  document.getElementById("prevRepLista").addEventListener("change", atualizarBotaoPrevRep);
  document.getElementById("prevRepLimpar").addEventListener("click", () => {
    document.querySelectorAll("#prevRepLista input").forEach(cb => { cb.checked = false; });
    atualizarBotaoPrevRep();
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".prev-rep-wrap")) fecharPainelPrevRep();
  });
}


/* ---- Estoque Previsto em kanban (igual ao de Entregas): uma coluna por status, arrasta o card pra mudar ---- */

// Quem pode mexer em processos previstos: não é "viewer" e, se o usuário só edita certas telas, essa tela
// está na lista. (Entregas só olha "viewer"; aqui também respeitamos editable_tables.)
function podeEditarPrevisoes() {
  if (currentUserRole === "viewer") return false;
  return !currentUserEditableTables || currentUserEditableTables.includes("previsoes");
}

let prevSortables = [];

// Monta as colunas (lazy, no 1º render): a lista vem de PREVISTO_STATUS, então status novo vira coluna nova sem editar HTML.
// Quando a lista de status muda (Administração > Listas e opções), previstoRemontarQuadros() esvazia o quadro e o
// próximo render monta de novo; por isso os ouvintes do quadro todo entram uma vez só.
function montarKanbanPrevisto() {
  const board = document.getElementById("prevBoard");
  prevSortables.forEach(s => s.destroy());
  board.innerHTML = PREVISTO_STATUS.map((status, i) => {
    const cor = PREVISTO_COR[status] || { accent: "#78716C", deep: "#44403C", pale: "#EFECEA" };
    return `
      <div class="kanban-col" style="--col-accent:${cor.accent}; --col-deep:${cor.deep}; --col-pale:${cor.pale};">
        <div class="kanban-col-head"><span>${escapeHtml(status)}</span><span class="kanban-count" id="prevCount${i}">0</span><span class="kanban-col-toggle">⌄</span></div>
        <div class="kanban-cards" id="prevCol${i}" data-status="${escapeAttr(status)}"></div>
      </div>`;
  }).join("");

  board.querySelectorAll(".kanban-col-head").forEach(head => {
    head.addEventListener("click", () => head.closest(".kanban-col").classList.toggle("collapsed"));
  });
  if (!board.dataset.ligado) {
    board.dataset.ligado = "1";
    board.addEventListener("click", (e) => {
      const card = e.target.closest(".kanban-card");
      if (card) abrirPrevistoDetalhe(card.dataset.id);
    });
    initKanbanBoardDragScroll("prevBoard");
  }

  prevSortables = PREVISTO_STATUS.map((_, i) => Sortable.create(document.getElementById("prevCol" + i), {
    group: "prev-kanban",
    animation: 150,
    disabled: !podeEditarPrevisoes(),
    onEnd: moverPrevistoDeColuna
  }));
}

// a lista de status mudou: esvazia os quadros do Estoque Previsto (Varejo e Sem Venda) e refaz os seletores;
// o próximo render de cada tela monta as colunas de novo
function previstoRemontarQuadros() {
  ["prevBoard", "svPrevBoard"].forEach(id => { const b = document.getElementById(id); if (b) b.innerHTML = ""; });
  populatePrevistoStatusSelects();
  if (typeof svPopularStatusPrevisto === "function") svPopularStatusPrevisto();
}

async function moverPrevistoDeColuna(evt) {
  const id = evt.item.dataset.id;
  const novoStatus = evt.to.dataset.status;
  const statusAntigo = evt.from.dataset.status;
  if (novoStatus === statusAntigo) return;
  const alvo = state.previsoes.find(x => x.id === id);
  if (!alvo) return;
  const ok = await confirmModal("Mudar status do processo?",
    `Tem certeza que deseja mudar o processo ${alvo.numeroProcesso} para "${novoStatus}"?`);
  if (!ok) { renderPrevistos(); return; }

  const anterior = alvo.status;
  alvo.status = novoStatus;
  // .select().single() pra atualizar o updatedAt local: sem isso, "Editar" logo em seguida (antes do realtime
  // chegar) dava conflito de edição contra a própria ação do usuário (mesma causa corrigida em Entregas).
  const { data: rowAtualizada, error } = await sb.from("previsoes").update({ status: novoStatus }).eq("id", id).select().single();
  if (error) {
    alvo.status = anterior;
    toast("Erro ao mover processo: " + error.message);
    renderPrevistos();
    return;
  }
  if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at;
  await registrarLog("previsoes", id, "edicao", "Ação automática",
    `Status do processo ${alvo.numeroProcesso} alterado de ${anterior} para ${novoStatus}`);
  renderPrevistos();
  toast("Status atualizado.");
}

function prevTextoContainers(n) {
  return `${n} ${n === 1 ? "contêiner" : "contêineres"}`;
}

// "Reservado: Carlos 300" por representante, no card do processo
function prevReservasChips(p) {
  const por = {};
  (state.reservasPrevisto || []).filter(r => r.previsao_id === p.id).forEach(r => {
    const nome = r.representante_nome || "Representante";
    por[nome] = (por[nome] || 0) + (Number(r.quantidade) || 0);
  });
  return Object.entries(por).map(([nome, q]) =>
    `<span class="kanban-card-tag reserva" title="Reserva do representante (pneus reservados)">Reservado: ${escapeHtml(nome.split(" ")[0])} ${fmt(q)}</span>`).join("");
}

function renderPrevistos() {
  renderPrevRepLista();
  if (!document.getElementById("prevCol0")) montarKanbanPrevisto();
  const search = (document.getElementById("prevSearch").value || "").trim().toLowerCase();

  let rows = state.previsoes.slice();
  if (search) {
    rows = rows.filter(p => {
      const medidas = p.itens.map(it => { const prod = getProduto(it.codigo); return prod ? prod.medida : it.codigo; }).join(" ");
      return (p.numeroProcesso + " " + medidas).toLowerCase().includes(search);
    });
  }
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  document.getElementById("prevEmpty").style.display = state.previsoes.length === 0 ? "block" : "none";

  PREVISTO_STATUS.forEach((status, i) => {
    const doStatus = rows.filter(p => p.status === status);
    // ordem escolhida no seletor (padrão: chegada mais próxima no topo); sem data sempre no fim. Empate mantém a ordem por criação (sort é estável).
    const desc = (document.getElementById("prevOrdem") || {}).value === "DESC";
    doStatus.sort((a, b) => {
      if (!a.dataChegada || !b.dataChegada) return (a.dataChegada ? 0 : 1) - (b.dataChegada ? 0 : 1);
      return desc ? b.dataChegada.localeCompare(a.dataChegada) : a.dataChegada.localeCompare(b.dataChegada);
    });
    document.getElementById("prevCount" + i).textContent = doStatus.length;
    document.getElementById("prevCol" + i).innerHTML = doStatus.map(p => {
      const itensHtml = p.itens.map(it => {
        const prod = getProduto(it.codigo);
        return `
          <li>
            <span class="mono">${escapeHtml(it.codigo)}</span>
            <span class="medida-txt">${escapeHtml(prod ? prod.medida : "(produto removido)")}</span>
            <span class="num mono">${fmt(it.quantidade)}</span>
          </li>`;
      }).join("");
      return `
        <div class="kanban-card" data-id="${p.id}">
          <div class="kanban-card-nf">${escapeHtml(p.numeroProcesso)}</div>
          ${p.itens.length ? `<ul class="kanban-card-itens-list">${itensHtml}</ul>` : ""}
          <div class="kanban-card-meta">
            ${p.quantidadeContainers ? `<span class="kanban-card-tag containers" title="Quantidade de contêineres do processo">${prevTextoContainers(p.quantidadeContainers)}</span>` : ""}
            ${p.dataChegada
              ? `<span class="kanban-card-tag ${status === "FINALIZADO" ? "entregue" : ""}">Chegada ${formatDateBR(p.dataChegada)}</span>`
              : `<span class="kanban-card-tag sem-data">Sem data de chegada</span>`}
            ${p.dtc ? `<span class="kanban-card-tag dtc" title="Processo com DTC">DTC</span>` : ""}
            ${p.representantes.map(nome => `<span class="kanban-card-tag" title="Representante vinculado">${escapeHtml(nome)}</span>`).join("")}
            ${prevReservasChips(p)}
          </div>
          ${p.obs ? `<div class="kanban-card-obs">${escapeHtml(p.obs)}</div>` : ""}
        </div>`;
    }).join("");
  });

  // permissão pode mudar depois do 1º render (o perfil carrega junto com os dados)
  prevSortables.forEach(s => s.option("disabled", !podeEditarPrevisoes()));
}

/* ---- janela do card (clique) ---- */

let prevDetalheId = null;

function abrirPrevistoDetalhe(id) {
  const p = state.previsoes.find(x => x.id === id);
  if (!p) return;
  prevDetalheId = id;

  const cor = PREVISTO_COR[p.status];
  document.querySelector("#prevDetalheOverlay .modal").style.setProperty("--col-accent", cor ? cor.accent : "var(--orange)");
  document.getElementById("prevDetalheTitulo").textContent = p.numeroProcesso;
  const badge = document.getElementById("prevDetalheStatus");
  badge.className = "prev-status-badge " + statusBadgeClass(p.status);
  statusBadgeCores(badge, cor);
  badge.textContent = p.status;
  atualizarDtcDaJanela(p);

  const valor = (html, vazio) => `<div class="prev-detalhe-valor${vazio ? " vazio" : ""}">${html}</div>`;
  document.getElementById("prevDetalheInfo").innerHTML = `
    <div class="prev-detalhe-cel"><span class="prev-detalhe-lbl">Contêineres</span>${
      p.quantidadeContainers ? valor(`<span class="mono">${p.quantidadeContainers}</span>`) : valor("Não informado", true)}</div>
    <div class="prev-detalhe-cel"><span class="prev-detalhe-lbl">Data de chegada</span>${
      p.dataChegada ? valor(`<span class="mono">${formatDateBR(p.dataChegada)}</span>`) : valor("Sem data de chegada", true)}</div>
    <div class="prev-detalhe-cel"><span class="prev-detalhe-lbl">Representantes</span>${
      p.representantes.length ? valor(p.representantes.map(n => `<span class="kanban-card-tag">${escapeHtml(n)}</span>`).join("")) : valor("Nenhum", true)}</div>`;

  const total = p.itens.reduce((a, it) => a + (it.quantidade || 0), 0);
  document.getElementById("prevDetalheMedidas").innerHTML = p.itens.length ? `
    <table class="prev-detalhe-tabela">
      <thead><tr><th style="width:20%;">Código</th><th>Medida</th><th class="num" style="width:14%;">Qtd.</th></tr></thead>
      <tbody>
        ${p.itens.map(it => { const prod = getProduto(it.codigo); return `
          <tr><td class="mono">${escapeHtml(it.codigo)}</td><td class="medida-txt">${escapeHtml(prod ? prod.medida : "(produto removido)")}</td><td class="num mono">${fmt(it.quantidade)}</td></tr>`; }).join("")}
        <tr class="total"><td colspan="2">Total do processo</td><td class="num mono">${fmt(total)}</td></tr>
      </tbody>
    </table>` : `<div class="prev-detalhe-obs">Nenhuma medida cadastrada.</div>`;

  renderPrevistoReservas(p);
  document.getElementById("prevDetalheTransf").innerHTML = transfAvisoHtml(p);
  document.getElementById("prevDetalheObs").textContent = p.obs || "Sem observação.";

  const pode = podeEditarPrevisoes();
  document.getElementById("prevDetalheEditar").style.display = pode ? "" : "none";
  document.getElementById("prevDetalheExcluir").style.display = pode ? "" : "none";
  transfAtualizarBotao("varejo", p);
  document.getElementById("prevDetalheOverlay").classList.add("show");
}

function renderPrevistoReservas(p) {
  const bloco = document.getElementById("prevDetalheReservasBloco");
  const reservas = (state.reservasPrevisto || []).filter(r => r.previsao_id === p.id);
  bloco.style.display = reservas.length ? "" : "none";
  if (!reservas.length) return;
  const pode = podeEditarPrevisoes();
  document.getElementById("prevDetalheReservas").innerHTML = `
    <table class="prev-detalhe-tabela">
      <thead><tr><th>Representante</th><th>Medida</th><th class="num">Reservado</th><th class="num">Usado em propostas</th><th class="num">Saldo</th><th></th></tr></thead>
      <tbody>
        ${reservas.map(r => { const prod = getProduto(r.codigo); const usada = reservaUsadaPrevisto(r); const saldo = (Number(r.quantidade) || 0) - usada; return `
          <tr><td>${escapeHtml(r.representante_nome || "—")}</td><td class="medida-txt">${escapeHtml(prod ? prod.medida : r.codigo)}</td>
          <td class="num mono">${fmt(r.quantidade)}</td><td class="num mono">${fmt(usada)}</td><td class="num mono">${fmt(saldo)}</td>
          <td>${pode && saldo > 0 ? `<button type="button" class="btn small outline" data-cancelar-reserva="${escapeHtml(r.id)}">Cancelar saldo</button>` : ""}</td></tr>`; }).join("")}
      </tbody>
    </table>`;
}

async function cancelarReservaPrevisto(reservaId) {
  if (!window.confirm("Cancelar o saldo desta reserva? O que o representante já usou em propostas continua com ele.")) return;
  const { error } = await sb.rpc("cancelar_reserva_processo", { p_reserva_id: reservaId });
  if (error) { toast("Não foi possível cancelar: " + error.message, 6000); return; }
  await carregarReservasPrevisto();
  const p = state.previsoes.find(x => x.id === prevDetalheId);
  if (p) renderPrevistoReservas(p);
  renderPrevistos();
  toast("Saldo da reserva cancelado.");
}

function fecharPrevistoDetalhe() {
  document.getElementById("prevDetalheOverlay").classList.remove("show");
  prevDetalheId = null;
}

// etiqueta DTC ao lado do status e caixa "DTC" da janela do card (só quem edita mexe na caixa)
function atualizarDtcDaJanela(p) {
  document.getElementById("prevDetalheDtcTag").style.display = p.dtc ? "" : "none";
  const caixa = document.getElementById("prevDetalheDtc");
  caixa.checked = !!p.dtc;
  caixa.disabled = !podeEditarPrevisoes();
}

// Marca/desmarca o DTC na hora, sem passar pelo formulário (mesmo jeito de mover o card de coluna).
async function alternarDtcPrevisto(id, valor) {
  const alvo = state.previsoes.find(x => x.id === id);
  if (!alvo) return;
  const anterior = !!alvo.dtc;
  alvo.dtc = valor;
  // .select().single() pra atualizar o updatedAt local: sem isso, "Editar" logo em seguida dava conflito de edição
  const { data: rowAtualizada, error } = await sb.from("previsoes").update({ dtc: valor }).eq("id", id).select().single();
  if (error) {
    alvo.dtc = anterior;
    atualizarDtcDaJanela(alvo);
    toast("Erro ao salvar o DTC: " + error.message);
    return;
  }
  if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at;
  await registrarLog("previsoes", id, "edicao", "Ação automática",
    `DTC do processo ${alvo.numeroProcesso} ${valor ? "marcado" : "desmarcado"}`);
  atualizarDtcDaJanela(alvo);
  renderPrevistos();
  toast(valor ? "DTC marcado." : "DTC desmarcado.");
}

async function excluirPrevisto(id) {
  const motivo = await motivoModal("Excluir processo previsto?", "Remove esse processo e as medidas associadas a ele desta lista. Informe o motivo da exclusão.");
  if (!motivo) return false;
  const alvo = state.previsoes.find(p => p.id === id);
  const { error } = await sb.from("previsoes").delete().eq("id", id);
  if (error) { toast("Erro ao excluir: " + error.message); return false; }
  await registrarLog("previsoes", id, "exclusao", motivo, alvo ? `Processo ${alvo.numeroProcesso}` : "");
  if (editingPrevistoId === id) cancelEditPrevisto();
  state.previsoes = state.previsoes.filter(p => p.id !== id);
  renderPrevistos();
  toast("Processo removido.");
  return true;
}

function initPrevDetalhe() {
  document.getElementById("prevDetalheX").addEventListener("click", fecharPrevistoDetalhe);
  document.getElementById("prevDetalheFechar").addEventListener("click", fecharPrevistoDetalhe);
  document.getElementById("prevDetalheOverlay").addEventListener("click", (e) => {
    if (e.target.id === "prevDetalheOverlay") fecharPrevistoDetalhe();
  });
  document.getElementById("prevDetalheReservas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cancelar-reserva]");
    if (b) cancelarReservaPrevisto(b.dataset.cancelarReserva);
  });
  document.getElementById("prevDetalheDtc").addEventListener("change", (e) => {
    if (prevDetalheId) alternarDtcPrevisto(prevDetalheId, e.target.checked);
  });
  document.getElementById("prevDetalheEditar").addEventListener("click", () => {
    const id = prevDetalheId;
    fecharPrevistoDetalhe();
    if (id) startEditPrevisto(id);
  });
  document.getElementById("prevDetalheExcluir").addEventListener("click", async () => {
    const id = prevDetalheId;
    if (!id) return;
    if (await excluirPrevisto(id)) fecharPrevistoDetalhe();
  });
}

// Seletor − n + da quantidade de contêineres (Estoque Previsto). Campo vazio: "+" começa em 1 e "−" não
// faz nada; depois disso nunca desce de 1. O valor também pode ser digitado direto.
function initPrevContainers() {
  const input = document.getElementById("prevContainers");
  const passo = (delta) => {
    const atual = parseInt(input.value, 10);
    if (Number.isNaN(atual)) { if (delta > 0) input.value = 1; return; }
    input.value = Math.max(1, atual + delta);
  };
  document.getElementById("prevContainersMais").addEventListener("click", () => passo(1));
  document.getElementById("prevContainersMenos").addEventListener("click", () => passo(-1));
}

function startEditPrevisto(id) {
  const p = state.previsoes.find(x => x.id === id);
  if (!p) return;
  editingPrevistoId = id;
  editingPrevistoUpdatedAt = p.updatedAt;

  document.getElementById("prevNumeroProcesso").value = p.numeroProcesso;
  document.getElementById("prevDataChegada").value = p.dataChegada || "";
  populatePrevistoStatusSelects(p.status);
  document.getElementById("prevStatus").value = p.status;
  document.getElementById("prevDtc").checked = !!p.dtc;
  document.getElementById("prevObs").value = p.obs || "";
  document.getElementById("prevContainers").value = p.quantidadeContainers || ""; // processo antigo vem vazio: precisa preencher pra salvar
  renderPrevRepLista(p.representantes);

  const container = document.getElementById("prevItens");
  container.innerHTML = "";
  (p.itens.length ? p.itens : [{ codigo: "", quantidade: "" }]).forEach(it => {
    const row = createItemRow("prevItens");
    container.appendChild(row);
    if (it.codigo) row.querySelector(".item-produto").value = it.codigo;
    row.querySelector(".item-qtd").value = it.quantidade;
  });
  updateItemRemoveVisibility("prevItens");

  document.getElementById("prevFormTitle").textContent = "Editar processo previsto";
  document.getElementById("prevEditBanner").style.display = "block";
  document.getElementById("btnSubmitPrevisto").textContent = "Salvar alterações";
  document.getElementById("formPrevisto").closest(".card-collapsible")?.classList.remove("collapsed");
  document.getElementById("formPrevisto").scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelEditPrevisto() {
  editingPrevistoId = null;
  editingPrevistoUpdatedAt = null;
  document.getElementById("formPrevisto").reset();
  populatePrevistoStatusSelects();
  document.getElementById("prevStatus").value = previstoStatusParaNovo()[0];
  renderPrevRepLista([]); // form.reset() devolve as caixas ao estado do HTML; refaz a lista vazia
  fecharPainelPrevRep();
  resetItens("prevItens");
  document.getElementById("prevFormTitle").textContent = "Novo processo previsto";
  document.getElementById("prevEditBanner").style.display = "none";
  document.getElementById("btnSubmitPrevisto").textContent = "Adicionar processo";
}

/* ---------------- render: PRODUTO SELECTS (movimentações) ---------------- */

function produtoOptionsHTML() {
  return '<option value="">Selecione o produto…</option>' + state.produtos
    .slice()
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
    .map(p => `<option value="${escapeAttr(p.codigo)}">${escapeHtml(p.codigo)} — ${escapeHtml(p.medida)}</option>`)
    .join("");
}

function relatorioCodigoCards() {
  return Array.from(document.querySelectorAll(".report-card")).filter(c => c.querySelector(".report-codigo-lista"));
}

function relatorioCodigosSelecionados(card) {
  return Array.from(card.querySelectorAll(".report-codigo-lista input")).filter(cb => cb.checked).map(cb => cb.dataset.codigo);
}

function atualizarBotaoCodigoRelatorio(card) {
  const checkboxes = card.querySelectorAll(".report-codigo-lista input");
  const total = checkboxes.length;
  const marcados = Array.from(checkboxes).filter(cb => cb.checked).length;
  const btn = card.querySelector(".report-codigo-btn");
  if (total === 0 || marcados === total) btn.textContent = "Todos os produtos";
  else if (marcados === 0) btn.textContent = "Nenhum produto selecionado";
  else btn.textContent = `${marcados} produto${marcados > 1 ? "s" : ""} selecionado${marcados > 1 ? "s" : ""}`;
}

function renderRelatorioCodigoListas() {
  relatorioCodigoCards().forEach(card => {
    const lista = card.querySelector(".report-codigo-lista");
    const jaTinhaItens = lista.children.length > 0;
    const anterior = jaTinhaItens ? new Set(relatorioCodigosSelecionados(card)) : null;
    lista.innerHTML = state.produtos.slice().sort((a, b) => a.codigo.localeCompare(b.codigo)).map(p => `
      <label class="dash-filter-item">
        <input type="checkbox" data-codigo="${escapeAttr(p.codigo)}" ${(!jaTinhaItens || anterior.has(p.codigo)) ? "checked" : ""}>
        ${escapeHtml(p.codigo)} — ${escapeHtml(p.medida)}
      </label>
    `).join("");
    atualizarBotaoCodigoRelatorio(card);
  });
}

/* ---- filtro de marca do relatório (hoje só no Estoque atual): mesmo painel de caixas do filtro de código ---- */

// marcas do cadastro como opções do filtro: "" = produtos sem marca (aparece como "Sem marca")
function marcasDoCadastro() {
  const marcas = new Set(state.produtos.map(p => (p.marca || "").trim()));
  return [...marcas].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
}

function relatorioMarcaCards() {
  return Array.from(document.querySelectorAll(".report-card")).filter(c => c.querySelector(".report-marca-lista"));
}

function relatorioMarcasSelecionadas(card) {
  return Array.from(card.querySelectorAll(".report-marca-lista input")).filter(cb => cb.checked).map(cb => cb.dataset.marca);
}

function atualizarBotaoMarcaRelatorio(card) {
  const checkboxes = card.querySelectorAll(".report-marca-lista input");
  const total = checkboxes.length;
  const marcados = Array.from(checkboxes).filter(cb => cb.checked).length;
  const btn = card.querySelector(".report-marca-btn");
  if (total === 0 || marcados === total) btn.textContent = "Todas as marcas";
  else if (marcados === 0) btn.textContent = "Nenhuma marca selecionada";
  else btn.textContent = `${marcados} marca${marcados > 1 ? "s" : ""} selecionada${marcados > 1 ? "s" : ""}`;
}

function renderRelatorioMarcaListas() {
  relatorioMarcaCards().forEach(card => {
    const lista = card.querySelector(".report-marca-lista");
    const jaTinhaItens = lista.children.length > 0;
    const anterior = jaTinhaItens ? new Set(relatorioMarcasSelecionadas(card)) : null;
    lista.innerHTML = marcasDoCadastro().map(m => `
      <label class="dash-filter-item">
        <input type="checkbox" data-marca="${escapeAttr(m)}" ${(!jaTinhaItens || anterior.has(m)) ? "checked" : ""}>
        ${m ? escapeHtml(m) : "Sem marca"}
      </label>
    `).join("");
    atualizarBotaoMarcaRelatorio(card);
  });
}

function marcasResumo(marcas) {
  if (!Array.isArray(marcas)) return null;
  const todas = marcasDoCadastro();
  if (marcas.length >= todas.length) return null; // todas selecionadas = sem filtro
  if (marcas.length === 0) return "Nenhuma marca selecionada";
  return marcas.map(m => m || "Sem marca").join(", ");
}

/* ---- filtro de status do relatório de Estoque previsto: mesmo painel de caixas; Finalizado já vem desmarcado ---- */

const PREVISTO_STATUS_FORA_DO_PADRAO = ["FINALIZADO"];

// "AGUARDANDO PRONTIDÃO" -> "Aguardando prontidão" (o status é gravado em caixa alta)
function statusLegivel(s) {
  const t = String(s || "").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function relatorioStatusCards() {
  return Array.from(document.querySelectorAll(".report-card")).filter(c => c.querySelector(".report-status-lista"));
}

function relatorioStatusSelecionados(card) {
  return Array.from(card.querySelectorAll(".report-status-lista input")).filter(cb => cb.checked).map(cb => cb.dataset.status);
}

function atualizarBotaoStatusRelatorio(card) {
  const checkboxes = card.querySelectorAll(".report-status-lista input");
  const total = checkboxes.length;
  const marcados = Array.from(checkboxes).filter(cb => cb.checked).length;
  const btn = card.querySelector(".report-status-btn");
  let cont = card.querySelector(".report-status-count");
  if (!cont) {
    cont = document.createElement("span");
    cont.className = "report-status-count";
    card.querySelector(".report-status-panel .dash-filter-actions").prepend(cont);
  }
  cont.innerHTML = `${marcados} de ${total} <small>marcados</small>`;
  if (total === 0 || marcados === total) btn.textContent = "Todos os status";
  else if (marcados === 0) btn.textContent = "Nenhum status selecionado";
  else btn.textContent = `${marcados} status selecionado${marcados > 1 ? "s" : ""}`;
}

function renderRelatorioStatusListas() {
  relatorioStatusCards().forEach(card => {
    const lista = card.querySelector(".report-status-lista");
    const jaTinhaItens = lista.children.length > 0;
    const anterior = jaTinhaItens ? new Set(relatorioStatusSelecionados(card)) : null;
    const sv = !!card.dataset.statusSv; // cartão do Sem Venda: usa as colunas do Sem Venda (com FATURADO) e vem sem o que já chegou
    const statusDoCard = sv ? SV_PREVISTO_STATUS : PREVISTO_STATUS;
    const foraDoPadrao = s => sv ? svStatusChegou(s) : PREVISTO_STATUS_FORA_DO_PADRAO.includes(s);
    // bolinha na cor da coluna do kanban; os que já chegaram vêm separados no fim, com a etiqueta "já chegou"
    const cor = s => (sv ? svCorPrevisto(s) : PREVISTO_COR[s]) || { accent: "#999" };
    const jaChegou = s => sv ? svStatusChegou(s) : s === "FINALIZADO";
    lista.innerHTML = statusDoCard.map((s, i) => `
      ${jaChegou(s) && (i === 0 || !jaChegou(statusDoCard[i - 1])) ? '<div class="report-status-sep"></div>' : ""}
      <label class="dash-filter-item">
        <input type="checkbox" data-status="${escapeAttr(s)}" ${(jaTinhaItens ? anterior.has(s) : !foraDoPadrao(s)) ? "checked" : ""}>
        <span class="report-status-dot" style="background:${cor(s).accent}"></span>
        ${escapeHtml(statusLegivel(s))}
        ${jaChegou(s) ? '<span class="report-status-tag">já chegou</span>' : ""}
      </label>
    `).join("");
    atualizarBotaoStatusRelatorio(card);
  });
}

// texto do resumo do PDF: "Todos", "Todos, exceto Finalizado" ou a lista dos escolhidos
function statusResumo(selecionados, todos = PREVISTO_STATUS) {
  const faltando = todos.filter(s => !selecionados.includes(s));
  if (faltando.length === 0) return "Todos";
  if (selecionados.length === 0) return "Nenhum status selecionado";
  if (faltando.length < selecionados.length) return "Todos, exceto " + faltando.map(statusLegivel).join(", ");
  return selecionados.map(statusLegivel).join(", ");
}

function initRelatorioStatusFiltros() {
  relatorioStatusCards().forEach(card => {
    const btn = card.querySelector(".report-status-btn");
    const panel = card.querySelector(".report-status-panel");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const abrir = panel.style.display === "none";
      fecharPaineisFiltroRelatorio();
      panel.style.display = abrir ? "block" : "none";
      btn.setAttribute("aria-expanded", String(abrir));
    });
    card.querySelector(".report-status-lista").addEventListener("change", (e) => {
      if (!e.target.matches("[data-status]")) return;
      atualizarBotaoStatusRelatorio(card);
    });
    card.querySelector(".report-status-todos").addEventListener("click", () => {
      card.querySelectorAll(".report-status-lista input").forEach(cb => { cb.checked = true; });
      atualizarBotaoStatusRelatorio(card);
    });
    card.querySelector(".report-status-nenhum").addEventListener("click", () => {
      card.querySelectorAll(".report-status-lista input").forEach(cb => { cb.checked = false; });
      atualizarBotaoStatusRelatorio(card);
    });
  });
}

// fecha os painéis de filtro (código, marca e status) de todos os cartões de relatório
function fecharPaineisFiltroRelatorio() {
  document.querySelectorAll(".report-codigo-panel, .report-marca-panel, .report-status-panel").forEach(p => { p.style.display = "none"; });
  document.querySelectorAll(".report-marca-btn, .report-codigo-btn, .report-status-btn").forEach(b => b.setAttribute("aria-expanded", "false"));
}

function initRelatorioMarcaFiltros() {
  relatorioMarcaCards().forEach(card => {
    const btn = card.querySelector(".report-marca-btn");
    const panel = card.querySelector(".report-marca-panel");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const abrir = panel.style.display === "none";
      fecharPaineisFiltroRelatorio();
      panel.style.display = abrir ? "block" : "none";
      btn.setAttribute("aria-expanded", String(abrir));
    });
    card.querySelector(".report-marca-lista").addEventListener("change", (e) => {
      if (!e.target.matches("[data-marca]")) return;
      atualizarBotaoMarcaRelatorio(card);
    });
    card.querySelector(".report-marca-todas").addEventListener("click", () => {
      card.querySelectorAll(".report-marca-lista input").forEach(cb => { cb.checked = true; });
      atualizarBotaoMarcaRelatorio(card);
    });
    card.querySelector(".report-marca-nenhuma").addEventListener("click", () => {
      card.querySelectorAll(".report-marca-lista input").forEach(cb => { cb.checked = false; });
      atualizarBotaoMarcaRelatorio(card);
    });
  });
}

function initRelatorioCodigoFiltros() {
  relatorioCodigoCards().forEach(card => {
    const btn = card.querySelector(".report-codigo-btn");
    const panel = card.querySelector(".report-codigo-panel");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const abrir = panel.style.display === "none";
      fecharPaineisFiltroRelatorio();
      panel.style.display = abrir ? "block" : "none";
      btn.setAttribute("aria-expanded", String(abrir));
    });
    card.querySelector(".report-codigo-lista").addEventListener("change", (e) => {
      if (!e.target.matches("[data-codigo]")) return;
      atualizarBotaoCodigoRelatorio(card);
    });
    card.querySelector(".report-codigo-todos").addEventListener("click", () => {
      card.querySelectorAll(".report-codigo-lista input").forEach(cb => { cb.checked = true; });
      atualizarBotaoCodigoRelatorio(card);
    });
    card.querySelector(".report-codigo-nenhum").addEventListener("click", () => {
      card.querySelectorAll(".report-codigo-lista input").forEach(cb => { cb.checked = false; });
      atualizarBotaoCodigoRelatorio(card);
    });
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".report-codigo-wrap, .report-marca-wrap, .report-status-wrap")) fecharPaineisFiltroRelatorio();
  });
}


/* ---------------- busca de medida (código ou medida) nas linhas de item ---------------- */
/* Mesmo campo de busca do portal do representante (pedido-representante.js): digita o código ou a medida e escolhe na lista.
   O <select class="item-produto"> continua no lugar, escondido, e é ele que guarda o produto: todo o resto do código
   (.value, selectedOptions, evento "change") segue como era, sem saber que por cima agora há um campo de busca. */

const PRODUTO_COMBO_LIMITE = 50;

function destacarBuscaProduto(texto, termo) {
  if (!termo) return escapeHtml(texto);
  const i = texto.toLowerCase().indexOf(termo.toLowerCase());
  if (i === -1) return escapeHtml(texto);
  return escapeHtml(texto.slice(0, i)) + "<mark>" + escapeHtml(texto.slice(i, i + termo.length)) + "</mark>" + escapeHtml(texto.slice(i + termo.length));
}

function produtoComboAprimorar(select) {
  if (!select || select.dataset.combo) return;
  select.dataset.combo = "1";
  const wrap = document.createElement("div");
  wrap.className = "produto-combo";
  const busca = document.createElement("input");
  busca.type = "text";
  busca.className = "item-produto-busca";
  busca.placeholder = "Digite o código ou a medida...";
  busca.autocomplete = "off";
  busca.required = true;
  const lista = document.createElement("div");
  lista.className = "produto-combo-lista";
  select.parentNode.insertBefore(wrap, select);
  wrap.append(busca, select, lista);
  select.style.display = "none";
  select.required = false; // quem exige o preenchimento é o campo de busca

  const nativo = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  const rotulo = () => { const o = select.selectedOptions[0]; return o && o.value ? o.textContent : ""; };
  const sincronizar = () => { busca.value = rotulo(); };
  // quem muda o produto por código (sel.value = ...) também atualiza o que aparece no campo
  Object.defineProperty(select, "value", {
    configurable: true,
    get() { return nativo.get.call(this); },
    set(v) { nativo.set.call(this, v); sincronizar(); }
  });
  new MutationObserver(sincronizar).observe(select, { childList: true });
  sincronizar();

  function desenharLista() {
    const termo = busca.value.trim().toLowerCase();
    const todas = Array.from(select.options).filter(o => o.value);
    const achados = termo ? todas.filter(o => o.textContent.toLowerCase().includes(termo)) : todas;
    if (!achados.length) {
      lista.innerHTML = '<div class="produto-combo-empty">Nenhum produto encontrado.</div>';
    } else {
      lista.innerHTML = achados.slice(0, PRODUTO_COMBO_LIMITE).map(o => {
        const partes = o.textContent.split(" — ");
        const medida = partes.slice(1).join(" — ") || o.textContent;
        return '<div class="produto-combo-item" data-codigo="' + escapeAttr(o.value) + '"><span class="med">' + destacarBuscaProduto(medida, busca.value.trim()) + '</span><span class="cod">' + destacarBuscaProduto(o.value, busca.value.trim()) + '</span></div>';
      }).join("") + (achados.length > PRODUTO_COMBO_LIMITE ? '<div class="produto-combo-empty">+' + (achados.length - PRODUTO_COMBO_LIMITE) + ' outros — digite mais pra refinar</div>' : "");
    }
    lista.classList.add("show");
  }

  busca.addEventListener("input", () => {
    if (nativo.get.call(select) !== "") { nativo.set.call(select, ""); select.dispatchEvent(new Event("change", { bubbles: true })); }
    desenharLista();
  });
  busca.addEventListener("focus", desenharLista);
  busca.addEventListener("blur", () => {
    // pequeno atraso pra deixar o "mousedown" da lista disparar antes: clicar numa opção não conta como sair do campo
    setTimeout(() => lista.classList.remove("show"), 150);
  });
  busca.addEventListener("keydown", (e) => { if (e.key === "Escape") lista.classList.remove("show"); });
  lista.addEventListener("mousedown", (e) => {
    const item = e.target.closest(".produto-combo-item");
    if (!item) return;
    select.value = item.dataset.codigo;
    lista.classList.remove("show");
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function renderProdutoSelects() {
  const opts = produtoOptionsHTML();
  document.querySelectorAll("#entItens .item-produto, #saiItens .item-produto, #prevItens .item-produto").forEach(sel => {
    const prev = sel.value;
    sel.innerHTML = opts;
    if (prev) sel.value = prev;
  });
}

/* ---------------- novo pedido: aviso e trava de estoque por medida ---------------- */

// "zerado" = saldo <= 0 (trava o pedido novo); "baixo" = saldo > 0 e abaixo do limite
// configurado em Administração (só avisa). Mesmo critério de statusEstoque().
// "excede" = a quantidade pedida (somando as linhas da mesma medida) passa do saldo (trava o pedido novo).
function nivelEstoqueItem(codigo, qtdPedida) {
  if (!codigo) return null;
  const saldo = computeProdutoTotais(codigo).saldo;
  const status = statusEstoque(saldo);
  if (status === "esgotado") return { nivel: "zerado", saldo };
  if (qtdPedida > saldo) return { nivel: "excede", saldo, qtd: qtdPedida };
  if (status === "baixo") return { nivel: "baixo", saldo };
  return null;
}

// quantidade pedida por código no formulário de novo pedido (soma as linhas repetidas da mesma medida)
function qtdPedidaPorCodigoNovoPedido() {
  const porCodigo = {};
  document.querySelectorAll("#pedItens .item-row").forEach(r => {
    const cod = r.querySelector(".item-produto").value;
    if (cod) porCodigo[cod] = (porCodigo[cod] || 0) + (parseFloat(r.querySelector(".item-qtd").value) || 0);
  });
  return porCodigo;
}

function atualizarAvisosEstoqueNovoPedido() {
  const porCodigo = qtdPedidaPorCodigoNovoPedido();
  document.querySelectorAll("#pedItens .item-row").forEach(r => atualizarAvisoEstoqueLinha(r, porCodigo));
}

function estoqueAvisoHTML(info) {
  if (info.nivel === "excede") {
    return `<div class="estoque-aviso zerado">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6"/><path d="m15 9-6 6"/></svg>
      <span>Só há <span class="mono">${info.saldo} un.</span> em estoque e o pedido tem <span class="mono">${info.qtd}</span>. Reduza para no máximo <span class="mono">${info.saldo}</span>.</span>
    </div>`;
  }
  if (info.nivel === "zerado") {
    return `<div class="estoque-aviso zerado">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6"/><path d="m15 9-6 6"/></svg>
      <span>Medida sem estoque. Remova este item para continuar.</span>
    </div>`;
  }
  return `<div class="estoque-aviso baixo">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5"/><path d="M12 17.6v.1"/></svg>
    <span>Estoque baixo: restam só <span class="mono">${info.saldo} un.</span> desta medida.</span>
  </div>`;
}

// Redesenha o aviso da linha conforme a medida escolhida; devolve o nível ou null.
// Só vale pra pedido NOVO: ao editar um pedido que já existe, a linha fica como estava.
function atualizarAvisoEstoqueLinha(row, porCodigo) {
  const antigo = row.querySelector(".estoque-aviso-linha");
  if (antigo) antigo.remove();
  row.classList.remove("estoque-baixo", "estoque-zerado");
  if (editingPedidoId) return null;
  const codigo = row.querySelector(".item-produto").value;
  const info = nivelEstoqueItem(codigo, (porCodigo || qtdPedidaPorCodigoNovoPedido())[codigo] || 0);
  if (!info) return null;
  row.classList.add(info.nivel === "baixo" ? "estoque-baixo" : "estoque-zerado");
  row.insertAdjacentHTML("beforeend", `<div class="estoque-aviso-linha">${estoqueAvisoHTML(info)}</div>`);
  return info;
}

/* ---------------- entrada/saída: linhas de medida (item rows) ---------------- */

function createItemRow(containerId, comProcesso) {
  const row = document.createElement("div");
  row.className = "item-row";
  row.innerHTML = `
    <select class="item-produto" required>${produtoOptionsHTML()}</select>
    <input type="number" class="item-qtd" min="1" step="1" placeholder="Qtd" required>
    ${comProcesso ? `<input type="text" class="item-processo" placeholder="Processo (ex: 3061-26)">` : ""}
    <button type="button" class="btn small danger item-remove" title="Remover medida">✕</button>
  `;
  produtoComboAprimorar(row.querySelector(".item-produto"));
  if (containerId === "pedItens") {
    const atualizarAviso = () => { atualizarAvisosEstoqueNovoPedido(); atualizarPesoCubagemPedido(); };
    row.querySelector(".item-produto").addEventListener("change", atualizarAviso);
    row.querySelector(".item-qtd").addEventListener("input", atualizarAviso);
  }
  row.querySelector(".item-remove").addEventListener("click", () => {
    const container = document.getElementById(containerId);
    if (container.children.length > 1) {
      row.remove();
      updateItemRemoveVisibility(containerId);
    }
  });
  return row;
}

function updateItemRemoveVisibility(containerId) {
  const rows = document.querySelectorAll(`#${containerId} .item-row`);
  rows.forEach(r => {
    r.querySelector(".item-remove").style.visibility = rows.length > 1 ? "visible" : "hidden";
  });
  if (containerId === "pedItens") atualizarPesoCubagemPedido();
}

function resetItens(containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";
  container.appendChild(createItemRow(containerId));
  updateItemRemoveVisibility(containerId);
}

/* ---------------- entrada: puxa as medidas do Estoque Previsto pelo processo ---------------- */

// último processo já consultado nesta entrada (normalizado); evita consultar duas vezes o mesmo
// valor (Enter + perda de foco) e perguntar "substituir?" de novo à toa
let entProcessoUltimoBuscado = "";
// quando as medidas foram puxadas pela última vez; o submit usa isso pra não registrar na mesma
// ação do clique (blur do campo -> medidas aparecem -> clique em Registrar) sem a pessoa ver
let entMedidasPuxadasEm = 0;

function normalizarProcesso(s) {
  return String(s || "").trim().toLowerCase();
}

function mostrarFaixaProcessoEntrada(tipo, titulo, detalhe) {
  const el = document.getElementById("entProcessoHint");
  if (!tipo) {
    el.style.display = "none";
    el.innerHTML = "";
    return;
  }
  el.className = "proc-hint proc-hint-" + tipo;
  el.innerHTML = `<div class="proc-hint-titulo">${escapeHtml(titulo)}</div>` +
    (detalhe ? `<div class="proc-hint-detalhe">${escapeHtml(detalhe)}</div>` : "");
  el.style.display = "";
}

function limparProcessoEntrada() {
  entProcessoUltimoBuscado = "";
  entMedidasPuxadasEm = 0;
  mostrarFaixaProcessoEntrada(null);
}

function entradaTemMedidasDigitadas() {
  const rows = document.querySelectorAll("#entItens .item-row");
  if (rows.length > 1) return true;
  return Array.from(rows).some(r =>
    r.querySelector(".item-qtd").value !== "" || r.querySelector(".item-produto").selectedIndex > 0);
}

async function puxarMedidasDoProcessoEntrada() {
  if (editingMovimentoId) return;
  const processo = document.getElementById("entProcesso").value.trim();
  const chave = normalizarProcesso(processo);
  if (!chave) { limparProcessoEntrada(); return; }
  if (chave === entProcessoUltimoBuscado) return;
  entProcessoUltimoBuscado = chave;

  const achados = state.previsoes.filter(p => normalizarProcesso(p.numeroProcesso) === chave);
  if (achados.length === 0) {
    mostrarFaixaProcessoEntrada("info", `Processo ${processo} não está no Estoque Previsto.`, "Preencha as medidas manualmente.");
    return;
  }
  if (achados.length > 1) {
    mostrarFaixaProcessoEntrada("aviso", `${achados.length} cadastros com o processo ${processo} no Estoque Previsto.`,
      "Nenhuma medida foi puxada; confira o Estoque Previsto ou digite à mão.");
    return;
  }

  const prev = achados[0];
  const validos = (prev.itens || []).filter(it => it && state.produtos.some(p => p.codigo === it.codigo) && it.quantidade > 0);
  const ignorados = (prev.itens || []).length - validos.length;
  if (validos.length === 0) {
    mostrarFaixaProcessoEntrada("aviso", `O processo ${processo} não tem medidas que possam ser puxadas.`,
      "Preencha as medidas manualmente.");
    return;
  }

  const plural = validos.length === 1;
  if (entradaTemMedidasDigitadas()) {
    const ok = await confirmModal(
      "Substituir as medidas?",
      `Esta entrada já tem medidas preenchidas. Trocar ${plural ? "pela medida" : `pelas ${validos.length} medidas`} do processo ${processo}, do Estoque Previsto?`,
      "Substituir", "Manter as minhas");
    if (!ok) { mostrarFaixaProcessoEntrada(null); return; }
  }

  const container = document.getElementById("entItens");
  container.innerHTML = "";
  validos.forEach(it => {
    const row = createItemRow("entItens");
    container.appendChild(row);
    row.querySelector(".item-produto").value = it.codigo;
    row.querySelector(".item-qtd").value = it.quantidade;
  });
  updateItemRemoveVisibility("entItens");
  entMedidasPuxadasEm = Date.now();

  const partes = [`Processo ${processo}`, prev.status];
  if (prev.dataChegada) partes.push(`${prev.status === "FINALIZADO" ? "chegada" : "chegada prevista"} em ${formatDateBR(prev.dataChegada)}`);
  if (ignorados > 0) partes.push(`${ignorados} ${ignorados === 1 ? "medida ignorada" : "medidas ignoradas"} (produto não cadastrado)`);
  mostrarFaixaProcessoEntrada(ignorados > 0 ? "aviso" : "ok",
    `${validos.length} ${plural ? "medida puxada" : "medidas puxadas"} do Estoque Previsto`, partes.join(" · "));
}

/* ---------------- render: MOVIMENTAÇÕES ---------------- */

function extrairClienteDeObs(obs) {
  if (!obs) return "";
  const m = obs.match(/Cliente:\s*(.+)$/);
  if (!m) return "";
  const nome = m[1].trim();
  return nome === "—" ? "" : nome;
}

function renderMovimentosStats() {
  const hoje = todayISO();
  const de30 = new Date();
  de30.setDate(de30.getDate() - 30);
  // mesma correção de fuso do todayISO() -- sem isso, nas últimas horas do dia
  // (fuso BR = UTC-3) o toISOString() cru já rolou pro dia seguinte em UTC e o
  // corte de 30 dias fica 1 dia adiantado, excluindo movimentação do limite
  // (achado em revisão).
  const tz30 = de30.getTimezoneOffset() * 60000;
  const de30ISO = new Date(de30 - tz30).toISOString().slice(0, 10);

  // "Saídas (30 dias)" é só o que saiu -- a pedido do usuário, não é mais um
  // saldo líquido (entradas − saídas). Entradas continuam visíveis noutro
  // tile ("Entradas hoje"), só não entram mais nessa conta.
  const janela = state.movimentos.filter(m => m.data >= de30ISO);
  const saidasQtd = janela.filter(m => m.tipo !== "entrada").reduce((a, m) => a + m.quantidade, 0);

  const entradasHoje = state.movimentos.filter(m => m.tipo === "entrada" && m.data === hoje).reduce((a, m) => a + m.quantidade, 0);
  const saidasHoje = state.movimentos.filter(m => m.tipo !== "entrada" && m.data === hoje).reduce((a, m) => a + m.quantidade, 0);

  const automaticas = janela.filter(m => m.entregaId).length;
  const manuais = janela.filter(m => !m.entregaId).length;

  const stats = [
    { hero: true, lbl: "Saídas (30 dias)", val: `${fmt(saidasQtd)} un.` },
    { lbl: "Entradas hoje", val: `+${fmt(entradasHoje)}`, up: true },
    { lbl: "Saídas hoje", val: saidasHoje > 0 ? `−${fmt(saidasHoje)}` : "0" },
    { lbl: "Automáticas (30 dias)", val: fmt(automaticas), sub: "geradas por pedidos em Entrada ou depois" },
    { lbl: "Manuais (30 dias)", val: fmt(manuais) }
  ];

  document.getElementById("movStats").innerHTML = stats.map(s => `
    <div class="stat ${s.hero ? "hero" : ""}">
      <div class="lbl">${s.lbl}</div>
      <div class="val ${s.up ? "up" : ""}">${s.val}</div>
      ${s.sub ? `<div class="sub">${s.sub}</div>` : ""}
    </div>
  `).join("");
}

function renderMovimentosDonut() {
  const saidas = state.movimentos.filter(m => m.tipo !== "entrada");
  const porTipo = {};
  saidas.forEach(m => { porTipo[m.tipo] = (porTipo[m.tipo] || 0) + m.quantidade; });
  const entries = Object.entries(porTipo).sort((a, b) => b[1] - a[1]);
  const empty = document.getElementById("movDonutEmpty");
  if (entries.length === 0) {
    if (dashCharts["chartMovimentosTipo"]) { dashCharts["chartMovimentosTipo"].destroy(); delete dashCharts["chartMovimentosTipo"]; }
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";
  const labels = entries.map(([t]) => TIPO_LABEL[t] || t);
  const data = entries.map(([, q]) => q);
  dashChart("chartMovimentosTipo",
    dashDonutConfig(labels, data, { valueIsMoney: false }),
    { type: "donut", title: "Saídas por Tipo", labels, data, opts: { valueIsMoney: false } }
  );
}

function renderMovimentosAutomaticos() {
  const autos = state.movimentos
    .filter(m => m.entregaId)
    .sort((a, b) => (b.data + b.createdAt).localeCompare(a.data + a.createdAt))
    .slice(0, 5);
  const listEl = document.getElementById("movAutomaticosLista");
  const emptyEl = document.getElementById("movAutomaticosEmpty");
  if (autos.length === 0) {
    listEl.innerHTML = "";
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";
  listEl.innerHTML = autos.map(m => {
    const p = getProduto(m.codigo);
    const cliente = extrairClienteDeObs(m.obs);
    const titulo = m.pedido ? `Ped. ${m.pedido}${cliente ? " · " + cliente : ""}` : (cliente || TIPO_LABEL[m.tipo] || m.tipo);
    const sub = `${m.codigo}${p ? " · " + p.medida : ""} · ${formatDateBR(m.data)}`;
    const up = m.tipo === "entrada";
    return `
      <div class="auto-item">
        <div class="auto-icon"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 10h10M11 6l4 4-4 4"/></svg></div>
        <div class="auto-body">
          <div class="auto-title">${escapeHtml(titulo)}</div>
          <div class="auto-sub">${escapeHtml(sub)}</div>
        </div>
        <div class="auto-qtd ${up ? "up" : ""}">${up ? "+" : "−"}${fmt(m.quantidade)}</div>
      </div>
    `;
  }).join("");
}

function renderMovimentos() {
  renderMovimentosStats();
  renderMovimentosDonut();
  renderMovimentosAutomaticos();
  atualizarAlertaEstoqueBaixo();
  const search = (document.getElementById("movSearch").value || "").trim().toLowerCase();
  const tipoF = document.getElementById("movFiltroTipo").value;
  const de = document.getElementById("movFiltroDe").value;
  const ate = document.getElementById("movFiltroAte").value;

  let rows = state.movimentos.slice();

  if (search) {
    rows = rows.filter(m => {
      const p = getProduto(m.codigo);
      const hay = [m.codigo, p ? p.medida : "", m.numero, m.pedido || "", m.processo || ""].join(" ").toLowerCase();
      return hay.includes(search);
    });
  }
  if (tipoF !== "todos") rows = rows.filter(m => m.tipo === tipoF);
  if (de) rows = rows.filter(m => m.data >= de);
  if (ate) rows = rows.filter(m => m.data <= ate);

  rows.sort((a, b) => (b.data + b.createdAt).localeCompare(a.data + a.createdAt));

  document.getElementById("movCount").textContent = `${rows.length} de ${state.movimentos.length} movimentações`;

  const tbody = document.getElementById("movTbody");
  const empty = document.getElementById("movEmpty");

  if (rows.length === 0) {
    tbody.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  tbody.innerHTML = rows.map(m => {
    const p = getProduto(m.codigo);
    const sinal = m.tipo === "entrada" ? "+" : "−";
    return `
      <tr>
        <td class="mono">${formatDateBR(m.data)}</td>
        <td><span class="badge ${m.tipo}">${TIPO_LABEL[m.tipo]}</span></td>
        <td>
          <div class="mono">${escapeHtml(m.codigo)}</div>
          <div class="muted" style="font-size:11px;">${escapeHtml(p ? p.medida : "(produto removido)")}</div>
        </td>
        <td class="num mono">${sinal}${fmt(m.quantidade)}</td>
        <td class="mono">${escapeHtml(m.numero || "—")}${m.pedido ? `<div class="muted" style="font-size:11px;">Ped. ${escapeHtml(m.pedido)}</div>` : ""}${m.processo ? `<div class="muted" style="font-size:11px;">Proc. ${escapeHtml(m.processo)}</div>` : ""}</td>
        <td class="muted">${escapeHtml(m.obs || "—")}</td>
        <td>${m.entregaId
          ? `<span class="origem-tag auto"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 10h10M11 6l4 4-4 4"/></svg>Automático</span>`
          : `<span class="origem-tag">Manual</span>`}</td>
        <td style="white-space:nowrap;">
          ${m.entregaId
            ? `<span class="muted" style="font-size:11px;">Editar pelo pedido</span>`
            : `<span class="write-ui">
                <button class="btn small outline" data-edit="${m.id}">Editar</button>
                <button class="btn small danger" data-del="${m.id}">Excluir</button>
              </span>`}
        </td>
      </tr>
    `;
  }).join("");

  // Movimentação automática (m.entregaId setado) não tem botão de editar/excluir de
  // propósito -- ela é a fonte da verdade do trigger de baixa automática de estoque
  // (sql/baixa_automatica_e_cancelamento_pedidos.sql, que decide "esse pedido já
  // baixou estoque?" só pela EXISTÊNCIA dessa linha). Editar/excluir direto aqui
  // desencontra o saldo do que o pedido realmente tem no Kanban sem o trigger saber
  // (achado em revisão) -- pra mudar, edita os itens do pedido ou cancela ele.
  tbody.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => startEditMovimento(btn.dataset.edit));
  });

  tbody.querySelectorAll("[data-del]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const motivo = await motivoModal("Excluir movimentação?", "Essa ação não pode ser desfeita. O saldo do produto será recalculado. Informe o motivo da exclusão.");
      if (!motivo) return;
      const alvo = state.movimentos.find(m => m.id === btn.dataset.del);
      const { error } = await sb.from("movimentos").delete().eq("id", btn.dataset.del);
      if (error) { toast("Erro ao excluir: " + error.message); return; }
      await registrarLog("movimentos", btn.dataset.del, "exclusao", motivo,
        alvo ? `${TIPO_LABEL[alvo.tipo] || alvo.tipo} · NF ${alvo.numero || "—"} · ${alvo.codigo} · ${alvo.quantidade} un.` : "");
      if (editingMovimentoId === btn.dataset.del && alvo) {
        cancelEditMovimento(alvo.tipo === "entrada" ? "entrada" : "saida");
      }
      state.movimentos = state.movimentos.filter(m => m.id !== btn.dataset.del);
      renderMovimentos();
      toast("Movimentação excluída.");
    });
  });
}

function openEntradaModal() {
  document.getElementById("entradaModalOverlay").classList.add("show");
}
function closeEntradaModal() {
  document.getElementById("entradaModalOverlay").classList.remove("show");
}
function openSaidaModal() {
  document.getElementById("saidaModalOverlay").classList.add("show");
}
function closeSaidaModal() {
  document.getElementById("saidaModalOverlay").classList.remove("show");
}

function startEditMovimento(movId) {
  const m = state.movimentos.find(x => x.id === movId);
  if (!m) return;
  editingMovimentoId = movId;
  editingMovimentoUpdatedAt = m.updatedAt;

  if (m.tipo === "entrada") {
    document.getElementById("entData").value = m.data;
    document.getElementById("entNumero").value = m.numero || "";
    document.getElementById("entPedido").value = m.pedido || "";
    document.getElementById("entProcesso").value = m.processo || "";
    limparProcessoEntrada();
    document.getElementById("entObs").value = m.obs || "";
    const container = document.getElementById("entItens");
    container.innerHTML = "";
    const row = createItemRow("entItens");
    container.appendChild(row);
    row.querySelector(".item-produto").value = m.codigo;
    row.querySelector(".item-qtd").value = m.quantidade;
    updateItemRemoveVisibility("entItens");
    document.getElementById("btnAddItemEntrada").style.display = "none";
    document.getElementById("entFormTitle").textContent = "Editar entrada";
    document.getElementById("entEditBanner").style.display = "block";
    document.getElementById("btnSubmitEntrada").textContent = "Salvar alterações";
    openEntradaModal();
  } else {
    document.getElementById("saiTipo").value = m.tipo;
    document.getElementById("saiTipo").dispatchEvent(new Event("change"));
    document.getElementById("saiData").value = m.data;
    document.getElementById("saiNumero").value = m.numero || "";
    document.getElementById("saiPedido").value = m.pedido || "";
    document.getElementById("saiProcesso").value = m.processo || "";
    document.getElementById("saiObs").value = m.obs || "";
    const container = document.getElementById("saiItens");
    container.innerHTML = "";
    const row = createItemRow("saiItens");
    container.appendChild(row);
    row.querySelector(".item-produto").value = m.codigo;
    row.querySelector(".item-qtd").value = m.quantidade;
    updateItemRemoveVisibility("saiItens");
    document.getElementById("btnAddItemSaida").style.display = "none";
    document.getElementById("saiFormTitle").textContent = "Editar saída";
    document.getElementById("saiEditBanner").style.display = "block";
    document.getElementById("btnSubmitSaida").textContent = "Salvar alterações";
    openSaidaModal();
  }
}

function cancelEditMovimento(which) {
  editingMovimentoId = null;
  editingMovimentoUpdatedAt = null;
  if (which === "entrada") {
    document.getElementById("formEntrada").reset();
    document.getElementById("entData").value = todayISO();
    resetItens("entItens");
    limparProcessoEntrada();
    document.getElementById("btnAddItemEntrada").style.display = "";
    document.getElementById("entFormTitle").textContent = "Nova entrada";
    document.getElementById("entEditBanner").style.display = "none";
    document.getElementById("btnSubmitEntrada").textContent = "Registrar entrada";
    closeEntradaModal();
  } else {
    document.getElementById("formSaida").reset();
    document.getElementById("saiData").value = todayISO();
    document.getElementById("saiNumeroLabel").textContent = "Nº NF de venda";
    resetItens("saiItens");
    document.getElementById("btnAddItemSaida").style.display = "";
    document.getElementById("saiFormTitle").textContent = "Nova saída";
    document.getElementById("saiEditBanner").style.display = "none";
    document.getElementById("btnSubmitSaida").textContent = "Registrar saída";
    closeSaidaModal();
  }
}


/* ---------------- render: PRODUTOS ---------------- */

let prodSortKey = "codigo";
let prodSortAsc = true;

function produtoTemPreco(codigo) {
  return state.produtos_precos.some(pr => pr.codigo === codigo);
}

function populateProdFiltroMarca() {
  const sel = document.getElementById("prodFiltroMarca");
  const atual = sel.value;
  const marcas = [...new Set(state.produtos.map(p => p.marca).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">Todas</option>` + marcas.map(m => `<option value="${escapeAttr(m)}">${escapeHtml(m)}</option>`).join("");
  if (marcas.includes(atual)) sel.value = atual;
}

function renderProdutos() {
  populateProdFiltroMarca();

  const search = (document.getElementById("prodSearch").value || "").trim().toLowerCase();
  const fTipo = document.getElementById("prodFiltroTipo").value;
  const fMarca = document.getElementById("prodFiltroMarca").value;
  const fCarcaca = document.getElementById("prodFiltroCarcaca").value;
  const fSituacao = document.getElementById("prodFiltroSituacao").value;
  const fStatus = document.getElementById("prodFiltroStatus").value;

  let rows = state.produtos.slice();
  if (search) {
    rows = rows.filter(p => p.codigo.toLowerCase().includes(search) || p.medida.toLowerCase().includes(search));
  }
  if (fTipo === "__sem") rows = rows.filter(p => !p.categoria);
  else if (fTipo) rows = rows.filter(p => normalizarCategoria(p.categoria || "") === normalizarCategoria(fTipo));
  if (fMarca) rows = rows.filter(p => p.marca === fMarca);
  if (fCarcaca === "__sem") rows = rows.filter(p => !p.carcaca);
  else if (fCarcaca) rows = rows.filter(p => p.carcaca === fCarcaca);
  if (fSituacao) rows = rows.filter(p => (p.situacao || "ATIVO") === fSituacao);
  if (fStatus === "completo") rows = rows.filter(p => produtoTemPreco(p.codigo));
  else if (fStatus === "sem_preco") rows = rows.filter(p => !produtoTemPreco(p.codigo));

  rows.sort((a, b) => {
    let r;
    if (prodSortKey === "status") r = Number(produtoTemPreco(a.codigo)) - Number(produtoTemPreco(b.codigo));
    else r = a[prodSortKey].localeCompare(b[prodSortKey]);
    return prodSortAsc ? r : -r;
  });

  const temFiltro = !!(search || fTipo || fMarca || fCarcaca || fSituacao || fStatus);
  document.getElementById("prodCount").textContent = temFiltro
    ? `${rows.length} de ${state.produtos.length} produto(s)`
    : `${state.produtos.length} produto(s) cadastrado(s)`;

  document.getElementById("prodTbody").innerHTML = rows.map(p => {
    const completo = produtoTemPreco(p.codigo);
    return `
    <tr>
      <td class="mono">${escapeHtml(p.codigo)}</td>
      <td>${escapeHtml(p.medida)}</td>
      <td>${p.categoria ? escapeHtml(CATEGORIA_NORM_LOOKUP[normalizarCategoria(p.categoria)] || p.categoria) : '<span class="muted">—</span>'}</td>
      <td>${p.marca ? escapeHtml(p.marca) : '<span class="muted">—</span>'}</td>
      <td>${p.carcaca === "RADIAL" ? "Radial" : p.carcaca === "DIAGONAL" ? "Diagonal" : '<span class="muted">—</span>'}</td>
      <td>${p.situacao === "DESCONTINUADO" ? '<span class="status-pill pill-esgotado">Descontinuado</span>' : '<span class="muted">Ativo</span>'}</td>
      <td><span class="status-pill ${completo ? "pill-normal" : "pill-baixo"}">${completo ? "Completo" : "Sem preço"}</span></td>
      <td>
        <div class="row-actions">
          <button type="button" class="icon-btn write-ui" data-editprod="${escapeAttr(p.codigo)}" title="Editar"><svg class="ic" viewBox="0 0 20 20"><use href="#i-pencil"/></svg></button>
          <button type="button" class="icon-btn" data-vercatalogo="${escapeAttr(p.codigo)}" title="Ver no Catálogo"><svg class="ic" viewBox="0 0 20 20"><use href="#i-image"/></svg></button>
          <button type="button" class="icon-btn" data-verestoque="${escapeAttr(p.codigo)}" title="Ver no Estoque"><svg class="ic" viewBox="0 0 20 20"><use href="#i-box"/></svg></button>
          <button class="btn small danger write-ui" data-delprod="${escapeAttr(p.codigo)}">Excluir</button>
        </div>
      </td>
    </tr>
  `;
  }).join("");

  document.querySelectorAll("[data-delprod]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const codigo = btn.dataset.delprod;
      const temMov = state.movimentos.some(m => m.codigo === codigo);
      if (temMov) {
        toast("Não é possível excluir: esse produto já tem movimentações.");
        return;
      }
      // achado em revisão: faltava essa checagem -- produto referenciado só num
      // processo previsto (sem movimentação ainda, já que não chegou) podia ser
      // excluído, e depois o <select> de itens da previsão (que só lista produtos
      // existentes) não achava mais o código, travando o formulário de edição
      // inteiro (nem os outros campos davam pra salvar).
      const temPrevisto = state.previsoes.some(pr => (pr.itens || []).some(it => it.codigo === codigo));
      if (temPrevisto) {
        toast("Não é possível excluir: esse produto está numa medida de Estoque Previsto.");
        return;
      }
      const motivo = await motivoModal("Excluir produto?", `Remover "${codigo}" do cadastro? Informe o motivo da exclusão.`);
      if (!motivo) return;
      const { error } = await sb.from("produtos").delete().eq("codigo", codigo);
      if (error) { toast("Erro ao excluir produto: " + error.message); return; }
      await registrarLog("produtos", codigo, "exclusao", motivo, codigo);
      state.produtos = state.produtos.filter(p => p.codigo !== codigo);
      renderProdutos();
      toast("Produto removido.");
    });
  });
  document.querySelectorAll("[data-editprod]").forEach(btn => {
    btn.addEventListener("click", () => abrirProdutoEditDrawer(btn.dataset.editprod));
  });
  document.querySelectorAll("[data-vercatalogo]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("catSearch").value = btn.dataset.vercatalogo;
      setView("catalogo");
    });
  });
  document.querySelectorAll("[data-verestoque]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("estoqueSearch").value = btn.dataset.verestoque;
      setView("estoque");
    });
  });

  document.querySelectorAll("[data-prodsort]").forEach(th => {
    th.classList.toggle("sorted", th.dataset.prodsort === prodSortKey);
    th.classList.toggle("desc", th.dataset.prodsort === prodSortKey && !prodSortAsc);
  });
}

function abrirProdutoEditDrawer(codigo) {
  const p = getProduto(codigo);
  if (!p) return;
  const codigoInput = document.getElementById("prodEditCodigo");
  const hint = document.getElementById("prodEditCodigoHint");
  codigoInput.value = p.codigo;
  codigoInput.dataset.original = p.codigo;
  document.getElementById("prodEditMedida").value = p.medida || "";
  document.getElementById("prodEditMarca").value = p.marca || "";
  document.getElementById("prodEditModelo").value = p.modelo || "";
  document.getElementById("prodEditCategoria").value = p.categoria || "";
  document.getElementById("prodEditCarcaca").value = p.carcaca || "";
  document.getElementById("prodEditSituacao").value = p.situacao || "ATIVO";
  document.getElementById("prodEditIcIv").value = p.icIv || "";
  document.getElementById("prodEditPr").value = p.pr || "";
  document.getElementById("prodEditCintas").value = p.cintas || "";
  document.getElementById("prodEditCapCarga").value = p.capCarga || "";
  document.getElementById("prodEditPsi").value = p.psi || "";
  document.getElementById("prodEditSulco").value = p.sulcoMm || "";
  document.getElementById("prodEditLargBanda").value = p.largBandaMm || "";
  document.getElementById("prodEditPeso").value = p.pesoKg || "";
  document.getElementById("prodEditCubagem").value = p.cubagemM3 != null ? String(p.cubagemM3).replace(".", ",") : "";
  document.getElementById("prodEditNcm").value = p.ncm || "";

  const temMov = state.movimentos.some(m => m.codigo === codigo);
  const temPreco = produtoTemPreco(codigo);
  codigoInput.disabled = temMov || temPreco;
  if (temMov) {
    hint.textContent = "Não dá pra mudar o código de um produto que já tem movimentação registrada (evita desencontrar o histórico).";
    hint.style.display = "";
  } else if (temPreco) {
    // produtos_precos.codigo referencia produtos(codigo) sem "on update cascade"
    // (sql/catalogo_setup_agosto2026.sql) -- renomear aqui quebraria a gravação
    // inteira com um erro cru de FK do Postgres, inclusive nos outros campos
    // editados junto. Precisa apagar/refazer os preços antes de poder renomear.
    hint.textContent = "Não dá pra mudar o código de um produto que já tem preço cadastrado no Catálogo (evita quebrar a referência no banco).";
    hint.style.display = "";
  } else {
    hint.style.display = "none";
  }

  atualizarFotosDrawer(codigo);
  const precoEditor = document.getElementById("prodEditPrecoEditor");
  precoEditor.innerHTML = buildPrecoEditorHtml(getPrecosDoProduto(codigo));
  wirePrecoEditor(precoEditor);
  aplicarCategoriaPrecoEditor(precoEditor, p.categoria);

  document.getElementById("prodEditOverlay").classList.add("show");
}

function fecharProdutoEditDrawer() {
  document.getElementById("prodEditOverlay").classList.remove("show");
}

async function salvarProdutoEdit() {
  const codigoInput = document.getElementById("prodEditCodigo");
  const codigoOriginal = codigoInput.dataset.original;
  const novoCodigo = codigoInput.value.trim();
  const novaMedida = document.getElementById("prodEditMedida").value.trim();
  if (!novoCodigo || !novaMedida) { toast("Código e medida não podem ficar em branco."); return; }
  const novoPeso = document.getElementById("prodEditPeso").value.trim();
  const novaCubagem = lerNumeroPositivoBR(document.getElementById("prodEditCubagem").value);
  if (lerNumeroPositivoBR(novoPeso) === null) { toast("Informe o peso unitário (kg), maior que zero."); document.getElementById("prodEditPeso").focus(); return; }
  if (novaCubagem === null) { toast("Informe a cubagem unitária (m³), maior que zero."); document.getElementById("prodEditCubagem").focus(); return; }

  const payload = {
    medida: novaMedida,
    marca: document.getElementById("prodEditMarca").value.trim(),
    modelo: document.getElementById("prodEditModelo").value.trim(),
    categoria: document.getElementById("prodEditCategoria").value.trim(),
    carcaca: document.getElementById("prodEditCarcaca").value.trim() || null,
    situacao: document.getElementById("prodEditSituacao").value.trim() || "ATIVO",
    ic_iv: document.getElementById("prodEditIcIv").value.trim(),
    pr: document.getElementById("prodEditPr").value.trim(),
    cintas: document.getElementById("prodEditCintas").value.trim(),
    cap_carga: document.getElementById("prodEditCapCarga").value.trim(),
    psi: document.getElementById("prodEditPsi").value.trim(),
    sulco_mm: document.getElementById("prodEditSulco").value.trim(),
    larg_banda_mm: document.getElementById("prodEditLargBanda").value.trim(),
    peso_kg: novoPeso,
    cubagem_m3: novaCubagem,
    ncm: document.getElementById("prodEditNcm").value.trim()
  };
  if (!codigoInput.disabled) payload.codigo = novoCodigo;

  const { error } = await sb.from("produtos").update(payload).eq("codigo", codigoOriginal);
  if (error) { toast("Erro ao salvar produto: " + error.message); return; }

  // Atualiza a referência ANTES de qualquer outro await que possa falhar --
  // se o preço adiante for inválido e a função voltar aqui, um reenvio
  // precisa mirar o código NOVO (achado na revisão de código: antes ficava
  // preso no código antigo, que já não existe mais na base depois do rename).
  if (payload.codigo) codigoInput.dataset.original = payload.codigo;

  await registrarLog("produtos", payload.codigo || codigoOriginal, "edicao", "Ação automática", `Produto editado: ${codigoOriginal}${payload.codigo && payload.codigo !== codigoOriginal ? ` → ${payload.codigo}` : ""}`);

  // preços (todos os tipos de cliente, das 3 grades do editor)
  const codigoFinal = payload.codigo || codigoOriginal;
  const resPreco = await salvarPrecosProduto(document.getElementById("prodEditPrecoEditor"), codigoFinal);
  if (!resPreco.ok) return; // erro de banco -- salvarPrecosProduto já mostrou o toast
  if (resPreco.mexeu) await registrarLog("produtos", codigoFinal, "edicao", "Ação automática", `Preços atualizados: ${codigoFinal}`);

  const idx = state.produtos.findIndex(p => p.codigo === codigoOriginal);
  if (idx !== -1) {
    state.produtos[idx] = {
      ...state.produtos[idx], codigo: payload.codigo || codigoOriginal, medida: novaMedida,
      marca: payload.marca, modelo: payload.modelo, categoria: payload.categoria,
      carcaca: payload.carcaca || "", situacao: payload.situacao, ncm: payload.ncm,
      icIv: payload.ic_iv, pr: payload.pr, cintas: payload.cintas, capCarga: payload.cap_carga,
      psi: payload.psi, sulcoMm: payload.sulco_mm, largBandaMm: payload.larg_banda_mm, pesoKg: payload.peso_kg, cubagemM3: payload.cubagem_m3
    };
  }
  fecharProdutoEditDrawer();
  renderProdutos();
  renderCatalogo();
  toast(resPreco.invalidos.length
    ? `Produto atualizado, mas preço inválido não foi salvo em: ${resPreco.invalidos.join(", ")}.`
    : "Produto atualizado.");
}

function initProdutoEdit() {
  document.getElementById("prodEditClose").addEventListener("click", fecharProdutoEditDrawer);
  document.getElementById("prodEditCancelar").addEventListener("click", fecharProdutoEditDrawer);
  document.getElementById("prodEditSalvar").addEventListener("click", salvarProdutoEdit);
  document.getElementById("prodEditOverlay").addEventListener("click", (e) => {
    if (e.target.id === "prodEditOverlay") fecharProdutoEditDrawer();
  });

  // Auto-save da tabela de preço: ao sair da célula (change), grava na hora, sem precisar de "Salvar alterações".
  // Uma gravação por vez (fila), pra duas células seguidas não se atropelarem. Célula inválida é ignorada, como no Salvar.
  let filaPrecoAuto = Promise.resolve();
  document.getElementById("prodEditCategoria").addEventListener("change", () => {
    aplicarCategoriaPrecoEditor(document.getElementById("prodEditPrecoEditor"), document.getElementById("prodEditCategoria").value);
  });
  document.getElementById("prodEditPrecoEditor").addEventListener("change", (e) => {
    if (!e.target.classList.contains("catalogo-preco-input")) return;
    const codigoInput = document.getElementById("prodEditCodigo");
    const codigo = codigoInput.dataset.original;
    if (!codigo) return;
    filaPrecoAuto = filaPrecoAuto.then(async () => {
      const res = await salvarPrecosProduto(document.getElementById("prodEditPrecoEditor"), codigo);
      if (!res.ok || !res.mexeu) return;
      await registrarLog("produtos", codigo, "edicao", "Ação automática", `Preços atualizados (salvo automaticamente): ${codigo}`);
      // produto que acaba de ganhar preço não pode mais trocar de código (FK sem cascade): trava o campo, como ao abrir um produto com preço
      if (!codigoInput.disabled) {
        codigoInput.value = codigo;
        codigoInput.disabled = true;
        const hint = document.getElementById("prodEditCodigoHint");
        if (hint) { hint.textContent = "Não dá pra mudar o código de um produto que já tem preço cadastrado no Catálogo (evita quebrar a referência no banco)."; hint.style.display = ""; }
      }
      renderCatalogo();
      toast("Preço salvo automaticamente.");
    }).catch(err => console.error("Auto-save de preço falhou:", err));
  });

  [1, 2].forEach(slot => {
    document.getElementById(`btnProdEditFoto${slot}`).addEventListener("click", () => {
      document.getElementById(`prodEditFotoInput${slot}`).click();
    });
    document.getElementById(`prodEditFotoInput${slot}`).addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      const codigo = document.getElementById("prodEditCodigo").dataset.original;
      if (file && codigo) await uploadFotoProduto(codigo, file, slot);
    });
    document.getElementById(`btnProdEditRemoverFoto${slot}`).addEventListener("click", async () => {
      const codigo = document.getElementById("prodEditCodigo").dataset.original;
      if (!codigo) return;
      const ok = await confirmModal("Remover foto?", "Essa foto do produto será removida.");
      if (ok) await removerFotoProduto(codigo, slot);
    });
  });
  document.querySelectorAll("[data-prodsort]").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.prodsort;
      if (prodSortKey === key) prodSortAsc = !prodSortAsc;
      else { prodSortKey = key; prodSortAsc = true; }
      renderProdutos();
    });
  });
}

/* ---------------- render: CATALOGO ---------------- */

let catalogoEditingCodigo = null;
const catalogoPrazosAbertos = new Set();
const CATALOGO_TODOS_TIPOS = "TODOS"; // valor do filtro "Tipo de cliente" que lista todos os pneus

function populateCatalogoFiltroCategoria() {
  const sel = document.getElementById("catFiltroCategoria");
  const atual = sel.value;
  const categorias = [...new Set(state.produtos.map(p => p.categoria).filter(Boolean))].sort();
  // valor da option continua o bruto (é o que renderCatalogo compara direto
  // contra p.categoria) -- só o texto mostrado passa pela normalização, senão
  // o dropdown mostrava "CARGAS_TBR" em vez de "Cargas/TBR" (achado em revisão).
  sel.innerHTML = `<option value="">Todas</option>` + categorias.map(c =>
    `<option value="${escapeAttr(c)}">${escapeHtml(CATEGORIA_NORM_LOOKUP[normalizarCategoria(c)] || c)}</option>`
  ).join("");
  if (categorias.includes(atual)) sel.value = atual;
}

function populateCatalogoCondicao() {
  const selCondicao = document.getElementById("catCondicao");
  if (selCondicao.options.length <= 1) {
    selCondicao.innerHTML = `<option value="">Todas as condições</option>` + CATALOGO_CONDICOES.map(c => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join("");
  }
  const selRegiao = document.getElementById("catRegiao");
  if (selRegiao && selRegiao.options.length <= 1) {
    selRegiao.innerHTML = `<option value="">Todas as regiões</option>` + CATALOGO_REGIOES_FILTRO.map(r => `<option value="${escapeAttr(r)}">${escapeHtml(r)}</option>`).join("");
  }
}

// Tabela de preço "Consumo" só existe para pneu de passeio (e produto ainda sem categoria).
function categoriaTemConsumo(categoria) {
  const bruta = (categoria || "").trim();
  if (!bruta) return true;
  return normalizarCategoria(bruta) === "PASSEIO";
}

// Indústria só existe para Cargas/TBR.
function categoriaTemIndustria(categoria) {
  return normalizarCategoria((categoria || "").trim()) === "CARGASTBR";
}

// Consumo = só Passeio (e sem categoria); Indústria = só Cargas/TBR; os demais tipos valem para todas.
function tipoValeParaCategoria(tipo, categoria) {
  if (tipo === "CONSUMO") return categoriaTemConsumo(categoria);
  if (tipo === "INDUSTRIA") return categoriaTemIndustria(categoria);
  return true;
}

// Agrícola/Florestal só vende para Consumo e Revenda; Consumo só existe para Passeio. Esconde do filtro
// os tipos que não valem para a categoria escolhida.
function restringirTiposPorCategoria(idCategoria, idTipo) {
  const sel = document.getElementById(idTipo);
  if (!sel) return;
  const cat = document.getElementById(idCategoria).value;
  const agro = cat === "AGRICOLA_FLORESTAL";
  const semConsumo = !!cat && !categoriaTemConsumo(cat);
  const semIndustria = !!cat && !categoriaTemIndustria(cat);
  Array.from(sel.options).forEach(o => {
    o.hidden = (agro && o.value !== "CONSUMO" && o.value !== "REVENDA" && o.value !== CATALOGO_TODOS_TIPOS)
      || (semConsumo && o.value === "CONSUMO") || (semIndustria && o.value === "INDUSTRIA");
  });
  const atual = sel.options[sel.selectedIndex];
  if (atual && atual.hidden) {
    const livre = Array.from(sel.options).find(o => !o.hidden && o.value !== CATALOGO_TODOS_TIPOS);
    sel.value = livre ? livre.value : "CONSUMO";
  }
}

function populateCatalogoTipoCliente() {
  const opcoesHtml = TIPO_CLIENTE_OPCOES.map(t => `<option value="${escapeAttr(t)}">${escapeHtml(TIPO_CLIENTE_LABEL[t])}</option>`).join("");
  // "Todos os tipos" só existe no filtro da lista (mostra todos os pneus, sem valores); o
  // seletor do modal precisa de um tipo concreto pra montar a grade de preços.
  [[document.getElementById("catTipoCliente"), `<option value="${CATALOGO_TODOS_TIPOS}">Todos os tipos</option>`],
   [document.getElementById("catalogoModalTipoCliente"), ""]].forEach(([sel, extra]) => {
    if (sel && sel.options.length === 0) {
      sel.innerHTML = extra + opcoesHtml;
      sel.value = "CONSUMO";
    }
  });
}

function buildPrecoMatrixHtml(codigo, tipoCliente, frete) {
  const f = frete || FRETE_PADRAO;
  const precos = getPrecosDoProduto(codigo, tipoCliente, f);
  if (precos.length === 0) {
    return `<div class="muted" style="padding:8px 0;">Nenhum preço ${f} cadastrado para este produto (${escapeHtml(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente)}) ainda.</div>`;
  }
  const regs = regioesDoTipo(tipoCliente);
  const linhas = CATALOGO_CONDICOES.map(cond => {
    const cells = regs.map(r => precos.find(x => x.regiao === r && x.condicaoPagamento === cond));
    if (cells.every(c => !c)) return "";
    return `<tr><td class="mono">${escapeHtml(cond)}</td>${cells.map(c => `<td class="num mono">${c ? formatMoney(c.preco) : "—"}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="catalogo-preco-table">
    <thead><tr><th>Condição</th>${regs.map(r => `<th>${escapeHtml(r)}</th>`).join("")}</tr></thead>
    <tbody>${linhas}</tbody>
  </table></div>`;
}

// ---------------- editor de preços (abas por tipo de cliente) ----------------
// Um editor só, usado no drawer "Editar produto" E no form "Novo produto".
// Renderiza as 3 grades (Consumo/Frota/Revenda), uma visível por vez; as
// escondidas ficam no DOM com os valores digitados preservados, então salvar lê
// as 3 de uma vez. `precosExistentes` = linhas de produtos_precos do produto
// (array vazio quando é produto novo).
function buildPrecoEditorHtml(precosExistentes) {
  const fretes = FRETE_OPCOES.map((f, i) =>
    `<button type="button" class="preco-editor-frete-btn${i === 0 ? " ativo" : ""}" data-frete="${escapeAttr(f)}"><b>${f}</b><small>${f === "CIF" ? "frete incluso" : "cliente paga o frete"}</small></button>`
  ).join("");
  const tabs = TIPO_CLIENTE_OPCOES.map((tipo, i) =>
    `<button type="button" class="preco-editor-tab${i === 0 ? " ativo" : ""}" data-tipo="${escapeAttr(tipo)}">${escapeHtml(PRECO_ABA_LABEL[tipo])}</button>`
  ).join("");
  const grades = FRETE_OPCOES.flatMap(frete => TIPO_CLIENTE_OPCOES.map((tipo, i) => {
    const precos = (precosExistentes || []).filter(p => p.tipoCliente === tipo && p.frete === frete);
    const regs = regioesDoTipo(tipo);
    const linhas = CATALOGO_CONDICOES.map(cond => {
      const cells = regs.map(r => {
        const p = precos.find(x => x.regiao === r && x.condicaoPagamento === cond);
        return `<td><input type="number" step="0.01" min="0" class="catalogo-preco-input" data-regiao="${escapeAttr(r)}" data-condicao="${escapeAttr(cond)}" value="${p ? p.preco : ""}" placeholder="—"></td>`;
      }).join("");
      return `<tr><td class="mono">${escapeHtml(cond)}</td>${cells}</tr>`;
    }).join("");
    return `<div class="preco-editor-grade" data-frete="${escapeAttr(frete)}" data-tipo="${escapeAttr(tipo)}"${frete === FRETE_OPCOES[0] && i === 0 ? "" : " hidden"}>
      <div class="table-wrap"><table class="catalogo-preco-table catalogo-preco-table-edit">
        <thead><tr><th>Condição</th>${regs.map(r => `<th>${escapeHtml(r)}</th>`).join("")}</tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>`;
  })).join("");
  return `<div class="preco-editor-frete" role="group" aria-label="Tabela de frete">${fretes}</div>
    <div class="note preco-editor-frete-nota">Editando a tabela <b data-freteatual>${FRETE_OPCOES[0]}</b>. As condições de pagamento são as mesmas nas duas; o que muda é o preço.</div>
    <div class="preco-editor-tabs">${tabs}</div>${grades}`;
}

// Esconde no editor as abas que não valem para a categoria do produto (Consumo = só Passeio, Indústria = só
// Cargas/TBR). Os preços já gravados ficam intactos no banco; a aba escondida não é lida nem alterada ao salvar.
function aplicarCategoriaPrecoEditor(container, categoria) {
  let trocar = false;
  ["CONSUMO", "INDUSTRIA"].forEach(tipo => {
    const tab = container.querySelector('.preco-editor-tab[data-tipo="' + tipo + '"]');
    if (!tab) return;
    const vale = tipoValeParaCategoria(tipo, categoria);
    tab.style.display = vale ? "" : "none";
    if (!vale && tab.classList.contains("ativo")) trocar = true;
  });
  if (trocar) {
    const outra = Array.from(container.querySelectorAll(".preco-editor-tab")).find(t => t.style.display !== "none");
    if (outra) outra.click();
  }
}

function wirePrecoEditor(container) {
  // mostra só a grade do frete + tipo de cliente ativos; as outras ficam no DOM com o que foi digitado
  const atualizar = () => {
    const fAtivo = container.querySelector(".preco-editor-frete-btn.ativo");
    const tAtivo = container.querySelector(".preco-editor-tab.ativo");
    const frete = fAtivo ? fAtivo.dataset.frete : FRETE_OPCOES[0];
    const tipo = tAtivo ? tAtivo.dataset.tipo : TIPO_CLIENTE_OPCOES[0];
    container.querySelectorAll(".preco-editor-grade").forEach(g => { g.hidden = g.dataset.frete !== frete || g.dataset.tipo !== tipo; });
    const rotulo = container.querySelector("[data-freteatual]");
    if (rotulo) rotulo.textContent = frete;
  };
  container.querySelectorAll(".preco-editor-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      container.querySelectorAll(".preco-editor-tab").forEach(t => t.classList.toggle("ativo", t === tab));
      atualizar();
    });
  });
  container.querySelectorAll(".preco-editor-frete-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      container.querySelectorAll(".preco-editor-frete-btn").forEach(b => b.classList.toggle("ativo", b === btn));
      atualizar();
    });
  });
}

// Lê as 3 grades e devolve o que mudou vs. o que já está em state pro produto.
// `invalidos` lista as células com texto que não é preço válido -- essas
// células ficam de fora de upserts/remocoesIds, mas NÃO bloqueiam as outras
// (achado na revisão "pente fino": bloquear tudo por 1 célula ruim fazia o
// fluxo de "Novo produto" criar o produto sem salvar preço NENHUM, nem os
// válidos, e ainda mostrar "Produto adicionado." como se tivesse dado certo,
// porque aquele caller não checava o retorno). salvarPrecosProduto salva o
// que der e devolve `invalidos` pro chamador avisar especificamente o que
// ficou de fora.
function coletarPrecosEditor(container, codigo) {
  const upserts = [];
  const remocoesIds = [];
  const invalidos = [];
  FRETE_OPCOES.forEach(frete => TIPO_CLIENTE_OPCOES.forEach(tipo => {
    const grade = container.querySelector(`.preco-editor-grade[data-frete="${frete}"][data-tipo="${tipo}"]`);
    if (!grade) return;
    const abaTipo = container.querySelector(`.preco-editor-tab[data-tipo="${tipo}"]`);
    if (abaTipo && abaTipo.style.display === "none") return; // aba escondida pela categoria: não mexe nesses preços
    const existentes = getPrecosDoProduto(codigo, tipo, frete);
    grade.querySelectorAll(".catalogo-preco-input").forEach(inp => {
      const regiao = inp.dataset.regiao, condicao = inp.dataset.condicao;
      const existente = existentes.find(x => x.regiao === regiao && x.condicaoPagamento === condicao);
      const raw = inp.value.trim();
      if (raw === "") { if (existente) remocoesIds.push(existente.id); return; }
      const valor = parseFloat(raw.replace(",", "."));
      if (!(valor >= 0)) { invalidos.push(`${frete} · ${PRECO_ABA_LABEL[tipo]} · ${regiao} · ${condicao}`); return; }
      if (!existente || existente.preco !== valor) {
        upserts.push({ codigo, regiao, tipo_cliente: tipo, condicao_pagamento: condicao, frete, preco: valor, atualizado_em: new Date().toISOString() });
      }
    });
  }));
  return { upserts, remocoesIds, invalidos };
}

// Aplica no banco + atualiza state.produtos_precos. Devolve { ok, mexeu, invalidos }.
// Célula inválida NUNCA bloqueia as outras -- salva o que der certo e devolve
// `invalidos` pro chamador avisar o que ficou de fora (antes, 1 célula ruim
// travava a grade inteira, inclusive as válidas -- achado na revisão de código).
async function salvarPrecosProduto(container, codigo) {
  const { upserts, remocoesIds, invalidos } = coletarPrecosEditor(container, codigo);
  let mexeu = false;
  if (upserts.length) {
    const { error } = await sb.from("produtos_precos").upsert(upserts, { onConflict: "codigo,regiao,tipo_cliente,condicao_pagamento,frete" });
    if (error) { toast("Erro ao salvar preços: " + error.message); return { ok: false, mexeu: false, invalidos }; }
    mexeu = true;
  }
  if (remocoesIds.length) {
    const { error } = await sb.from("produtos_precos").delete().in("id", remocoesIds);
    if (error) { toast("Erro ao remover preço: " + error.message); return { ok: false, mexeu: false, invalidos }; }
    mexeu = true;
  }
  if (mexeu) {
    const { data, error: erroLer } = await sb.from("produtos_precos").select("*").eq("codigo", codigo);
    if (erroLer) {
      // antes o erro era ignorado e os preços do produto sumiam da tela (state sem eles) mesmo salvos no banco
      console.error("Preços salvos, mas a releitura falhou:", erroLer);
      toast("Preços salvos, mas não consegui atualizar a tela. Recarregue a página para ver os valores.");
      return { ok: true, mexeu, invalidos };
    }
    state.produtos_precos = state.produtos_precos.filter(p => p.codigo !== codigo).concat((data || []).map(precoFromRow));
  }
  return { ok: true, mexeu, invalidos };
}

// ---------------- "Novo produto": fotos ficam só em memória (arquivo escolhido) até o produto ser salvo com sucesso ----------------
let prodFotoFile1 = null;
let prodFotoFile2 = null;

function stageFotoProdutoNovo(slot, file) {
  const inputEl = document.getElementById(`prodFotoInput${slot}`);
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { toast("Imagem muito grande (máx. 5 MB)."); inputEl.value = ""; return; }
  if (slot === 2) prodFotoFile2 = file; else prodFotoFile1 = file;
  const previewEl = document.getElementById(`prodFotoPreview${slot}`);
  previewEl.classList.remove("sem-foto");
  previewEl.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="Foto ${slot}">`;
  document.getElementById(`btnProdRemoverFoto${slot}`).style.display = "";
  inputEl.value = "";
}

function limparFotoProdutoNovo(slot) {
  if (slot === 2) prodFotoFile2 = null; else prodFotoFile1 = null;
  const previewEl = document.getElementById(`prodFotoPreview${slot}`);
  previewEl.classList.add("sem-foto");
  previewEl.innerHTML = `<div class="catalogo-foto-placeholder">Sem foto</div>`;
  document.getElementById(`btnProdRemoverFoto${slot}`).style.display = "none";
}

function resetFotosProdutoNovo() {
  limparFotoProdutoNovo(1);
  limparFotoProdutoNovo(2);
}

async function persistirFotoProdutoNovo(codigo, slot, file) {
  const campo = slot === 2 ? "foto_path_2" : "foto_path";
  const path = `${codigo}/${slot === 2 ? "2-" : "1-"}${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(CATALOGO_BUCKET).upload(path, file);
  if (uploadError) { toast(`Produto salvo, mas houve erro ao enviar a foto ${slot}: ` + uploadError.message); return null; }
  const { error } = await sb.from("produtos").update({ [campo]: path }).eq("codigo", codigo);
  if (error) {
    toast(`Produto salvo, mas houve erro ao registrar a foto ${slot}: ` + error.message);
    await sb.storage.from(CATALOGO_BUCKET).remove([path]); // desfaz o upload -- sem isso, ficava órfão no bucket (achado em revisão)
    return null;
  }
  return path;
}

// Pneus que o Catálogo considera antes dos filtros de preço/tipo de cliente -- usado pela lista
// da tela e pelo PDF, pra os dois nunca divergirem.
// Vendedor (papel "representante") só vê o que tem em estoque; os demais usuários veem o catálogo
// inteiro, inclusive o que está sem estoque (o card mostra "Sem estoque").
// Pneu marcado como Descontinuado fica fora (é assim que se tira uma marca/linha da lista sem
// apagar o cadastro nem o histórico).
function catalogoProdutosVisiveis(search, categoria) {
  const soComEstoque = currentUserRole === "representante";
  let rows = state.produtos.filter(p =>
    p.situacao !== "DESCONTINUADO" && (!soComEstoque || computeProdutoTotais(p.codigo).saldo > 0));
  if (search) {
    rows = rows.filter(p =>
      p.codigo.toLowerCase().includes(search) ||
      p.medida.toLowerCase().includes(search) ||
      (p.modelo || "").toLowerCase().includes(search)
    );
  }
  if (categoria) rows = rows.filter(p => p.categoria === categoria);
  return rows;
}

function renderCatalogo() {
  populateCatalogoFiltroCategoria();
  populateCatalogoCondicao();
  populateCatalogoTipoCliente();
  restringirTiposPorCategoria("catFiltroCategoria", "catTipoCliente");

  const search = (document.getElementById("catSearch").value || "").trim().toLowerCase();
  const categoria = document.getElementById("catFiltroCategoria").value;
  const condicao = document.getElementById("catCondicao").value;
  const regiao = document.getElementById("catRegiao").value;
  const frete = document.getElementById("catFrete").value || FRETE_PADRAO;
  const tipoSelecionado = document.getElementById("catTipoCliente").value || "CONSUMO";
  // "Todos os tipos": lista todos os pneus e o card mostra em quais tipos há preço, sem
  // valores. Nesse modo o tipo concreto abaixo nunca é usado pra ler preço (tipoFiltro = "").
  const todosTipos = tipoSelecionado === CATALOGO_TODOS_TIPOS;
  const tipoCliente = todosTipos ? "CONSUMO" : tipoSelecionado;
  const tipoFiltro = todosTipos ? "" : tipoCliente;

  const soComEstoque = currentUserRole === "representante";
  let rows = catalogoProdutosVisiveis(search, categoria);
  // Tipos restritos por categoria (Consumo = Passeio, Indústria = Cargas/TBR): os demais pneus nem entram na lista
  if (tipoFiltro) rows = rows.filter(p => tipoValeParaCategoria(tipoFiltro, p.categoria));

  // Pneu com preço só aparece se tiver preço que bata com TODOS os filtros de preço
  // ativos: tipo de cliente (sempre) + condição de pagamento e/ou região (quando
  // escolhidas -- "Todas" = não filtra por aquilo). O card avisa à parte quando
  // não há filtro de condição e falta o preço da condição exibida por padrão.
  // Já o pneu que ainda não tem NENHUM preço (em nenhum tipo de cliente) aparece
  // com o aviso "Sem preço cadastrado" -- senão os que nunca foram precificados
  // (ex: os que estavam sem estoque) sumiam do catálogo. Com filtro de condição ou
  // região ligado ele não pode bater com o filtro, então sai da lista.
  const codigosComPreco = new Set(state.produtos_precos.map(x => x.codigo));
  const rowsAntesFiltroPreco = rows.length;
  rows = rows.filter(p => !codigosComPreco.has(p.codigo)
    ? (!condicao && !regiao)
    : getPrecosDoProduto(p.codigo, tipoFiltro, frete).some(x =>
        (!condicao || x.condicaoPagamento === condicao) && (!regiao || x.regiao === regiao)
      ));

  rows.sort((a, b) => a.codigo.localeCompare(b.codigo));

  // Contador: quantos pneus a lista mostra, de quantos batem com a busca e a categoria. Serve pra
  // conferir de relance se algum pneu está ficando de fora e por quê.
  const semPrecoMostrados = rows.filter(p => !codigosComPreco.has(p.codigo)).length;
  const ocultos = rowsAntesFiltroPreco - rows.length;
  const partesContador = [`Mostrando <span class="num">${fmt(rows.length)}</span> de <span class="num">${fmt(rowsAntesFiltroPreco)}</span> pneus`];
  if (semPrecoMostrados) partesContador.push(`<span class="num">${fmt(semPrecoMostrados)}</span> sem preço cadastrado`);
  if (ocultos) {
    partesContador.push(`<span class="aviso-oculto">${condicao || regiao
      ? `${fmt(ocultos)} sem preço que bata com os filtros de preço`
      : `${fmt(ocultos)} ${ocultos === 1 ? "tem" : "têm"} preço só de outro tipo de cliente ou da outra tabela de frete — escolha "Todos os tipos" para ver`}</span>`);
  }
  document.getElementById("catalogoContador").innerHTML = partesContador.map(t => `<span>${t}</span>`).join("");

  const grid = document.getElementById("catalogoGrid");
  const empty = document.getElementById("catalogoEmpty");
  if (rows.length === 0) {
    const alvoPartes = [];
    if (!todosTipos) alvoPartes.push(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente);
    if (condicao) alvoPartes.push(condicao);
    if (regiao) alvoPartes.push(`região ${regiao}`);
    const alvo = alvoPartes.join(" · ");
    grid.innerHTML = "";
    empty.textContent = rowsAntesFiltroPreco > 0
      ? (todosTipos
          ? `Nenhum pneu com preço cadastrado para ${alvo} (entre os que batem com a busca e a categoria).`
          : `Nenhum pneu com preço de ${alvo} cadastrado (entre os que batem com a busca e a categoria).`)
      : (soComEstoque ? "Nenhum pneu em estoque encontrado." : "Nenhum pneu encontrado.");
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  const condicaoAtual = condicao || "A VISTA";

  grid.innerHTML = rows.map(p => {
    const fotoUrl = fotoProdutoUrl(p.fotoPath);
    const fotoUrl2 = fotoProdutoUrl(p.fotoPath2);
    const fotosCard = [fotoUrl, fotoUrl2].filter(Boolean);
    const aberto = catalogoPrazosAbertos.has(p.codigo);
    const specs = [
      ["PR / Lonas", p.pr], ["Cintas", p.cintas], ["Cap. carga", p.capCarga],
      ["PSI", p.psi], ["Sulco (mm)", p.sulcoMm], ["Peso (kg)", p.pesoKg]
    ];
    const temAlgumSpec = specs.some(([, v]) => v);
    const saldoProduto = computeProdutoTotais(p.codigo).saldo;
    const statusSaldo = statusEstoque(saldoProduto);

    // o pneu já passou pelo filtro -- mas pode não ter preço pra condição exibida
    // agora (na região filtrada, se houver). Nesse caso troca a lista por um aviso.
    const semPrecoNenhum = !codigosComPreco.has(p.codigo);
    // modo "Todos os tipos": um chip por tipo de cliente, marcado quando o pneu tem preço daquele
    // tipo (respeitando os filtros de condição/região, se ligados) -- igual à regra da lista.
    const chipsTipos = todosTipos ? TIPO_CLIENTE_OPCOES.filter(t => tipoValeParaCategoria(t, p.categoria)).map(t => {
      const tem = getPrecosDoProduto(p.codigo, t, frete).some(x =>
        (!condicao || x.condicaoPagamento === condicao) && (!regiao || x.regiao === regiao));
      return `<span class="cat-tipo-chip${tem ? " tem" : ""}">${tem ? "✓ " : "— "}${escapeHtml(TIPO_CLIENTE_LABEL[t])}</span>`;
    }).join("") : "";
    const temPrecoNestaCondicao = getPrecosDoProduto(p.codigo, tipoCliente, frete)
      .some(x => x.condicaoPagamento === condicaoAtual && (!regiao || x.regiao === regiao));
    // Card compacto: só as regiões COM preço pra essa condição (linha "—"
    // escondida, a pedido do usuário). Com região filtrada, mostra só ela.
    // A tabela "Ver todos os prazos" continua mostrando tudo, com "—".
    const precoPorRegiao = temPrecoNestaCondicao ? regioesDoTipo(tipoCliente)
      .filter(r => !regiao || r === regiao)
      .map(r => ({ r, preco: getPrecoProduto(p.codigo, r, tipoCliente, condicaoAtual, frete) }))
      .filter(x => x.preco !== null)
      .map(({ r, preco }) => `<div class="catalogo-prazo-row">
        <span>${escapeHtml(r)}</span>
        <span class="mono">${formatMoney(preco)}</span>
      </div>`).join("") : "";

    // slots da foto em destaque: 2 fotos dividem lado a lado, 1 ocupa tudo,
    // 0 mostra um placeholder neutro (sem foto de verdade ainda cadastrada).
    const slotsFoto = fotosCard.length > 0 ? fotosCard : [null];
    const fotoHeroHtml = slotsFoto.map((url, i) => `
      <div class="catalogo-card-foto-slot" ${url ? `data-catfoto="${escapeAttr(p.codigo)}" data-catfotoidx="${i}"` : ""}>
        ${url ? `<img src="${escapeAttr(url)}" alt="${escapeAttr(p.codigo)}">` : `<div class="catalogo-foto-vazia"><svg class="ic" viewBox="0 0 20 20"><use href="#i-image"/></svg></div>`}
      </div>
    `).join("");

    return `
      <div class="catalogo-card" data-catcard="${escapeAttr(p.codigo)}">
        <div class="catalogo-foto-hero">${fotoHeroHtml}</div>
        <div class="catalogo-foto-overlay-top">
          ${p.categoria ? `<span class="catalogo-badge">${escapeHtml(CATEGORIA_NORM_LOOKUP[normalizarCategoria(p.categoria)] || p.categoria)}</span>` : "<span></span>"}
          <span class="status-pill pill-${statusSaldo}">${saldoProduto > 0 ? `${fmt(saldoProduto)} un.` : "Sem estoque"}</span>
        </div>
        <button type="button" class="catalogo-card-editbtn write-ui" data-editcard="${escapeAttr(p.codigo)}" title="Ver no Catálogo (fotos e preços)">
          <svg class="ic" viewBox="0 0 20 20"><use href="#i-pencil"/></svg>
        </button>
        ${fotosCard.length > 1 ? `<span class="catalogo-foto-count"><svg class="ic" viewBox="0 0 20 20"><use href="#i-image"/></svg>${fotosCard.length} fotos</span>` : ""}

        <div class="catalogo-card-body">
          <div class="catalogo-card-titulo-wrap">
            <div class="catalogo-card-titulo">${escapeHtml(p.modelo || p.codigo)}</div>
            <div class="catalogo-card-codigo mono muted">${escapeHtml(p.codigo)}</div>
          </div>
          <div class="catalogo-card-medida">${escapeHtml(p.medida)}</div>

        ${temAlgumSpec ? `
          <div class="catalogo-card-divider"></div>
          <div class="catalogo-specs-grid">
            ${specs.map(([lbl, v]) => `<div><span class="lbl">${escapeHtml(lbl)}</span><span class="val">${v ? escapeHtml(v) : "—"}</span></div>`).join("")}
          </div>
        ` : ""}

        <div class="catalogo-card-divider"></div>
        ${semPrecoNenhum ? `<div class="catalogo-preco-aviso" style="margin-top:0;">Sem preço cadastrado ainda.</div>` : todosTipos ? `
        <div class="catalogo-preco-condicao">Preços cadastrados</div>
        <div class="cat-tipos">${chipsTipos}</div>
        <div class="cat-dica">Escolha um tipo de cliente acima para ver os valores.</div>` : `
        <div class="catalogo-preco-condicao">Preço ${frete} —${escapeHtml(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente)} · ${escapeHtml(condicaoAtual)}${regiao ? ` · ${escapeHtml(regiao)}` : ""}</div>
        ${temPrecoNestaCondicao
          ? `<div class="catalogo-prazos-lista aberto">${precoPorRegiao}</div>`
          : `<div class="catalogo-preco-aviso">Tem preço de ${escapeHtml(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente)}, mas não pra "${escapeHtml(condicaoAtual)}"${regiao ? ` na região ${escapeHtml(regiao)}` : ""}. Veja "Ver todos os prazos" abaixo.</div>`}

        <button type="button" class="btn small outline" style="width:100%;margin-top:10px;" data-toggleprazos="${escapeAttr(p.codigo)}">${aberto ? "Ocultar todos os prazos" : "Ver todos os prazos"}</button>
        <div class="catalogo-prazos-matriz" data-prazoslista="${escapeAttr(p.codigo)}" style="display:${aberto ? "" : "none"};">
          ${aberto ? buildPrecoMatrixHtml(p.codigo, tipoCliente, frete) : ""}
        </div>`}
        </div>
      </div>
    `;
  }).join("");

  grid.querySelectorAll("[data-editcard]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openCatalogoModal(btn.dataset.editcard);
    });
  });
  grid.querySelectorAll("[data-catfoto]").forEach(img => {
    img.addEventListener("click", (e) => {
      e.stopPropagation();
      const prod = getProduto(img.dataset.catfoto);
      if (!prod) return;
      const urls = [fotoProdutoUrl(prod.fotoPath), fotoProdutoUrl(prod.fotoPath2)].filter(Boolean);
      openCatalogoFotoLightbox(urls, Number(img.dataset.catfotoidx) || 0);
    });
  });
  grid.querySelectorAll("[data-toggleprazos]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const codigo = btn.dataset.toggleprazos;
      if (catalogoPrazosAbertos.has(codigo)) catalogoPrazosAbertos.delete(codigo);
      else catalogoPrazosAbertos.add(codigo);
      renderCatalogo();
    });
  });
}

/* ---------------- Catálogo em PDF (sem preço) ---------------- */
// Mesmo mecanismo dos relatórios: monta a página em #reportPrintArea e abre a impressão do
// navegador ("Salvar como PDF"). O botão abre um pop-up onde se escolhem os tipos de pneu; entram os
// pneus da lista da tela com a busca aplicada (mas não tipo de cliente/condição/região, já que o PDF
// não tem preço), só dos tipos marcados, agrupados por categoria.

const CATALOGO_PDF_FOTO_LADO_MAX = 640;      // px do maior lado de cada foto no PDF
const CATALOGO_PDF_FOTO_QUALIDADE = 0.78;    // qualidade do JPEG gerado
const CATALOGO_PDF_FOTO_TIMEOUT_MS = 25000;  // tempo máximo esperando uma foto abrir
const CATALOGO_PDF_FOTOS_EM_PARALELO = 4;
let catalogoPdfBlobUrls = [];                // fotos reduzidas em memória; liberadas no fim da impressão

// Baixa a foto e a reencoda no navegador como JPEG de no máximo CATALOGO_PDF_FOTO_LADO_MAX px no maior
// lado. Sempre reencoda, mesmo foto pequena: o PDF do navegador embute JPEG como está (leve), mas
// PNG/WebP ele guarda sem perda -- com fotos de celular (e a cópia WebP do Supabase) o arquivo de um
// catálogo passou de 60MB. Devolve uma URL blob: ou null se não deu pra ler (rede, CORS, formato).
// As fotos de pneu costumam ser quadradas, com o pneu estreito no meio e muito branco em volta. Na moldura
// larga do PDF isso virava um "filete" de pneu. Acha o retângulo que contém tudo que não é branco (com
// uma folga) pra cortar só a sobra branca: o pneu continua inteiro, só fica maior. Devolve null se não
// achar nada ou se quase não sobrar o que cortar.
function areaUtilDaFoto(bmp) {
  const lado = 200, e = lado / Math.max(bmp.width, bmp.height);
  const w = Math.max(1, Math.round(bmp.width * e)), h = Math.max(1, Math.round(bmp.height * e));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
  x.drawImage(bmp, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 4;
      if (d[k] < 240 || d[k + 1] < 240 || d[k + 2] < 240) {
        if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
      }
    }
  }
  if (x1 < 0) return null;
  const folga = 2;
  x0 = Math.max(0, x0 - folga); y0 = Math.max(0, y0 - folga);
  x1 = Math.min(w - 1, x1 + folga); y1 = Math.min(h - 1, y1 + folga);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > w * h * 0.9) return null;
  return {
    sx: Math.round(x0 / e), sy: Math.round(y0 / e),
    sw: Math.min(bmp.width, Math.round((x1 - x0 + 1) / e)), sh: Math.min(bmp.height, Math.round((y1 - y0 + 1) / e))
  };
}

async function reduzirFotoParaPdf(url) {
  if (!url) return null;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), CATALOGO_PDF_FOTO_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { signal: controle.signal });
    if (!resp.ok) return null;
    const bmp = await createImageBitmap(await resp.blob()); // já respeita a rotação EXIF
    try {
      const a = areaUtilDaFoto(bmp) || { sx: 0, sy: 0, sw: bmp.width, sh: bmp.height };
      const escala = Math.min(1, CATALOGO_PDF_FOTO_LADO_MAX / Math.max(a.sw, a.sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(a.sw * escala));
      canvas.height = Math.max(1, Math.round(a.sh * escala));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; // JPEG não tem transparência
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, a.sx, a.sy, a.sw, a.sh, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", CATALOGO_PDF_FOTO_QUALIDADE));
      if (!jpeg) return null;
      const blobUrl = URL.createObjectURL(jpeg);
      catalogoPdfBlobUrls.push(blobUrl);
      return blobUrl;
    } finally {
      bmp.close();
    }
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Abre uma foto pra confirmar que ela carrega, sem reduzir (último recurso)
function fotoAbre(url) {
  return new Promise(resolve => {
    if (!url) { resolve(false); return; }
    const img = new Image();
    const timer = setTimeout(() => resolve(false), CATALOGO_PDF_FOTO_TIMEOUT_MS);
    img.onload = () => { clearTimeout(timer); resolve(true); };
    img.onerror = () => { clearTimeout(timer); resolve(false); };
    img.src = url;
  });
}

// Tenta primeiro a cópia reduzida do Supabase Storage (baixa bem menos, se a transformação de imagem
// estiver ativa no projeto) e, se ela falhar, a original; qualquer uma sai reduzida e em JPEG. Se o
// navegador não deixar ler a foto (ex: CORS), usa a URL direta, sem reduzir. Devolve a URL a usar, ou
// null se nenhuma abriu (o card sai sem essa foto).
async function carregarFotoParaPdf(fotoPath) {
  // Sem transformação de imagem do Supabase (estourava a cota de 100 imagens/mês do plano): baixa a
  // original e a redução é toda feita aqui no navegador (reduzirFotoParaPdf).
  const candidatas = [fotoProdutoUrl(fotoPath)];
  for (const url of candidatas) {
    const reduzida = await reduzirFotoParaPdf(url);
    if (reduzida) return reduzida;
  }
  for (const url of candidatas) {
    if (await fotoAbre(url)) return url;
  }
  return null;
}

// paths -> Map(path -> url que abriu | null), com poucas fotos por vez pra não saturar a conexão
async function carregarFotosParaPdf(paths, onProgresso) {
  const unicas = [...new Set(paths)];
  const resultado = new Map();
  let proxima = 0, feitas = 0;
  const trabalhador = async () => {
    while (proxima < unicas.length) {
      const path = unicas[proxima++];
      resultado.set(path, await carregarFotoParaPdf(path));
      feitas++;
      onProgresso(feitas, unicas.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CATALOGO_PDF_FOTOS_EM_PARALELO, unicas.length) }, trabalhador));
  return resultado;
}

// categoria na ordem do sistema (Passeio, Cargas/TBR, Agrícola/Florestal, Outro); categoria fora
// da lista vem depois e "sem categoria" por último
function catalogoPdfCategoria(p) {
  const bruta = (p.categoria || "").trim();
  if (!bruta) return { ordem: 99, rotulo: "Sem categoria" };
  const rotulo = CATEGORIA_NORM_LOOKUP[normalizarCategoria(bruta)] || bruta;
  const idx = Object.values(CATEGORIA_LABEL).indexOf(rotulo);
  return { ordem: idx === -1 ? 50 : idx, rotulo };
}

function buildCatalogoPdfHtml(produtos, fotos) {
  const porCategoria = new Map();
  produtos.forEach(p => {
    const { ordem, rotulo } = catalogoPdfCategoria(p);
    if (!porCategoria.has(rotulo)) porCategoria.set(rotulo, { ordem, rotulo, itens: [] });
    porCategoria.get(rotulo).itens.push(p);
  });
  const cmp = (a, b) => (a || "").localeCompare(b || "", "pt-BR", { numeric: true, sensitivity: "base" });
  const grupos = [...porCategoria.values()].sort((a, b) => a.ordem - b.ordem || cmp(a.rotulo, b.rotulo));

  // Fotos: mesma moldura do card da tela (2 fotos dividem a faixa em partes iguais, 1 ocupa tudo, 0 é
  // um quadro cinza) e a foto preenche a moldura (object-fit: cover), então o PDF corta e enquadra
  // igual ao Catálogo da tela. A faixa tem a mesma proporção da tela (ver .pc-foto em styles.css).
  const cardHtml = (p) => {
    const urls = [p.fotoPath, p.fotoPath2].map(path => path ? fotos.get(path) : null).filter(Boolean);
    const slots = urls.length
      ? urls.map(u => `<div class="pc-slot"><img src="${escapeAttr(u)}" alt="${escapeAttr(p.codigo)}"></div>`).join("")
      : `<div class="pc-slot"><svg class="ic" viewBox="0 0 20 20"><use href="#i-image"/></svg></div>`;
    const disponivel = computeProdutoTotais(p.codigo).saldo > 0;
    const specs = [
      ["PR / Lonas", p.pr], ["Cintas", p.cintas], ["Cap. carga", p.capCarga],
      ["PSI", p.psi], ["Sulco (mm)", p.sulcoMm], ["Peso (kg)", p.pesoKg]
    ].filter(([, v]) => v);
    return `
      <div class="pc-card">
        <div class="pc-foto">${slots}<span class="pc-chip${disponivel ? " ok" : ""}">${disponivel ? "Disponível" : "Sob consulta"}</span></div>
        <div class="pc-corpo">
          <div class="pc-linha"><span class="pc-marca">${escapeHtml(p.marca || "")}</span><span class="pc-cod">${escapeHtml(p.codigo)}</span></div>
          <div class="pc-modelo">${escapeHtml(p.modelo || p.codigo)}</div>
          <div class="pc-medida">${escapeHtml(p.medida)}</div>
          ${specs.length ? `<div class="pc-specs">${specs.map(([l, v]) => `<div><span class="l">${escapeHtml(l)}</span><span class="v">${escapeHtml(v)}</span></div>`).join("")}</div>` : ""}
        </div>
      </div>`;
  };

  const secoes = grupos.map(g => {
    const itens = g.itens.slice().sort((a, b) => cmp(a.marca, b.marca) || cmp(a.medida, b.medida) || cmp(a.codigo, b.codigo));
    return `
      <section class="pc-grupo">
        <div class="pc-cat"><h2>${escapeHtml(g.rotulo)}</h2><span>${fmt(itens.length)} ${itens.length === 1 ? "pneu" : "pneus"}</span></div>
        <div class="pc-grade">${itens.map(cardHtml).join("")}</div>
      </section>`;
  }).join("");

  return `
    <div class="print-catalogo">
      <div class="pc-topo">
        <img src="assets/logo-light.png" class="pc-logo" alt="Torun Pneus">
        <div>
          <h1>Catálogo de pneus</h1>
          <div class="pc-sub">Atualizado em ${formatDateBR(todayISO())}<br>Valores e condições de pagamento sob consulta.</div>
        </div>
      </div>
      ${secoes}
    </div>`;
}

// Paginação do catálogo. O navegador quebra a página onde a linha de cards não cabe, e isso deixava:
// categorias misturadas na mesma página, 1 card sozinho no topo de uma página e espaço em branco no
// fim de várias. Aqui as páginas são montadas à mão, com a altura real de cada linha de cards:
// - cada categoria começa numa página nova;
// - as linhas vão enchendo a página; se a última página da categoria ficar com 1 card só, ela recebe a
//   última linha da página anterior;
// - em página bem cheia, a sobra de altura é dividida entre as linhas (a faixa de fotos cresce até
//   50px, ficando mais parecida com a moldura da tela) em vez de ficar em branco no fim.
const CATALOGO_PDF_PAGINA_ALTURA = 1006; // px úteis da página A4 (297mm - 12mm - 16mm de margem = 1016px, com folga)
const CATALOGO_PDF_LARGURA = 703;        // px úteis da página A4 (210mm - 2 x 12mm)
const CATALOGO_PDF_COLUNAS = 3;
const CATALOGO_PDF_VAO_LINHAS = 12;      // igual ao gap do .pc-grade em styles.css
const CATALOGO_PDF_FOTO_EXTRA_MAX = 50;
const CATALOGO_PDF_FOTO_ALTURA = 225;   // igual ao .pc-foto em styles.css

async function paginarCatalogoPdf(area) {
  const raiz = area.querySelector(".print-catalogo");
  const medir = (el) => {
    const cs = getComputedStyle(el);
    return el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
  };
  // mede com a área fora da tela mas com o layout real (mesma largura útil da página)
  area.style.cssText = `display:block; position:absolute; left:-10000px; top:0; width:${CATALOGO_PDF_LARGURA}px; visibility:hidden;`;
  // a altura dos cards depende das fontes: o navegador só pede a fonte quando o texto entra em layout,
  // então força o layout, carrega as fontes usadas e só então mede (com a fonte reserva o texto
  // quebrava em outros pontos e a paginação estourava a página)
  void area.offsetHeight;
  if (document.fonts && document.fonts.load) {
    await Promise.all(["400 12px Inter", "700 12px Inter", "800 12px Inter", "400 10px 'Space Mono'", "700 10px 'Space Mono'"]
      .map(f => document.fonts.load(f).catch(() => {})));
  }
  if (document.fonts && document.fonts.ready) await document.fonts.ready;

  const alturaTopo = medir(raiz.querySelector(".pc-topo"));
  const grupos = [...raiz.querySelectorAll(".pc-grupo")].map(sec => {
    const cab = sec.querySelector(".pc-cat");
    const cards = [...sec.querySelectorAll(".pc-card")];
    const linhas = [];
    for (let i = 0; i < cards.length; i += CATALOGO_PDF_COLUNAS) {
      const cs = cards.slice(i, i + CATALOGO_PDF_COLUNAS);
      linhas.push({ cards: cs, h: Math.max(...cs.map(c => c.offsetHeight)), extra: 0 });
    }
    return { cab, linhas, alturaCab: medir(cab) };
  });

  const paginas = [];
  grupos.forEach((g, gi) => {
    const capacidade = (continuacao) => CATALOGO_PDF_PAGINA_ALTURA - g.alturaCab - (!continuacao && gi === 0 ? alturaTopo : 0);
    const nova = (continuacao) => ({ g, continuacao, linhas: [], usado: 0, cap: capacidade(continuacao) });
    const doGrupo = [nova(false)];
    g.linhas.forEach(l => {
      let atual = doGrupo[doGrupo.length - 1];
      if (atual.linhas.length && atual.usado + CATALOGO_PDF_VAO_LINHAS + l.h > atual.cap) {
        atual = nova(true);
        doGrupo.push(atual);
      }
      atual.usado += (atual.linhas.length ? CATALOGO_PDF_VAO_LINHAS : 0) + l.h;
      atual.linhas.push(l);
    });
    // 1 card sozinho na última página: traz a última linha da página anterior pra ela
    const ult = doGrupo[doGrupo.length - 1], ant = doGrupo[doGrupo.length - 2];
    if (ant && ult.linhas.length === 1 && ult.linhas[0].cards.length === 1 && ant.linhas.length > 1) {
      const mov = ant.linhas[ant.linhas.length - 1];
      if (ult.usado + CATALOGO_PDF_VAO_LINHAS + mov.h <= ult.cap) {
        ant.linhas.pop();
        ant.usado -= CATALOGO_PDF_VAO_LINHAS + mov.h;
        ult.linhas.unshift(mov);
        ult.usado += CATALOGO_PDF_VAO_LINHAS + mov.h;
      }
    }
    // página bem cheia: reparte a sobra entre as linhas (a foto cresce)
    doGrupo.forEach(p => {
      const sobra = p.cap - p.usado;
      if (p.linhas.length && sobra > 0 && p.usado / p.cap >= 0.6) {
        const extra = Math.floor(Math.min(sobra / p.linhas.length, CATALOGO_PDF_FOTO_EXTRA_MAX));
        p.linhas.forEach(l => { l.extra = extra; });
      }
    });
    paginas.push(...doGrupo);
  });

  // remonta o DOM: uma <section class="pc-pagina"> por página, com os mesmos cards
  raiz.querySelectorAll(".pc-grupo").forEach(sec => sec.remove());
  paginas.forEach(p => {
    const pagina = document.createElement("section");
    pagina.className = "pc-pagina";
    const cab = p.g.cab.cloneNode(true); // toda página da categoria repete o mesmo título, sem marca de continuação
    const grade = document.createElement("div");
    grade.className = "pc-grade";
    p.linhas.forEach(l => l.cards.forEach(c => {
      if (l.extra) c.querySelector(".pc-foto").style.height = (CATALOGO_PDF_FOTO_ALTURA + l.extra) + "px";
      grade.appendChild(c);
    }));
    pagina.append(cab, grade);
    raiz.appendChild(pagina);
  });
  area.style.cssText = ""; // volta ao CSS normal (a área só aparece na impressão)
  return paginas.length;
}

function limparImpressaoCatalogo() {
  document.body.classList.remove("imprimindo-doc");
  document.body.style.zoom = ""; // volta ao tamanho de letra escolhido pelo usuário
  document.getElementById("reportPrintArea").innerHTML = "";
  catalogoPdfBlobUrls.forEach(u => URL.revokeObjectURL(u)); // libera as fotos reduzidas da memória
  catalogoPdfBlobUrls = [];
}

// Pop-up "Gerar catálogo em PDF": escolha dos tipos de pneu (categorias) que entram. Conta os pneus
// como a lista da tela (busca aplicada, Descontinuado fora), mas sem o filtro de Categoria da tela --
// é aqui que se escolhe; se a tela está filtrada por uma categoria, só ela vem pré-marcada.
function abrirCatalogoPdfModal() {
  const search = (document.getElementById("catSearch").value || "").trim().toLowerCase();
  const produtos = catalogoProdutosVisiveis(search, "");
  if (produtos.length === 0) { toast("Nenhum pneu na lista para gerar o catálogo."); return; }

  const porTipo = new Map();
  produtos.forEach(p => {
    const { ordem, rotulo } = catalogoPdfCategoria(p);
    if (!porTipo.has(rotulo)) porTipo.set(rotulo, { ordem, rotulo, qtd: 0 });
    porTipo.get(rotulo).qtd++;
  });
  // os tipos do sistema aparecem sempre (esmaecidos se não tiverem pneu na lista); outros só se tiverem
  Object.values(CATEGORIA_LABEL).forEach((rotulo, i) => {
    if (!porTipo.has(rotulo)) porTipo.set(rotulo, { ordem: i, rotulo, qtd: 0 });
  });
  const tipos = [...porTipo.values()].sort((a, b) => a.ordem - b.ordem || a.rotulo.localeCompare(b.rotulo, "pt-BR"));

  const filtroTela = document.getElementById("catFiltroCategoria").value;
  const soEste = filtroTela ? catalogoPdfCategoria({ categoria: filtroTela }).rotulo : null;

  document.getElementById("catalogoPdfLista").innerHTML = tipos.map(t => `
    <label class="catpdf-linha${t.qtd === 0 ? " vazia" : ""}">
      <input type="checkbox" data-rotulo="${escapeAttr(t.rotulo)}" data-qtd="${t.qtd}" ${t.qtd === 0 ? "disabled" : (!soEste || t.rotulo === soEste ? "checked" : "")}>
      <span class="nome">${escapeHtml(t.rotulo)}</span>
      <span class="qtd">${fmt(t.qtd)} ${t.qtd === 1 ? "pneu" : "pneus"}</span>
    </label>`).join("");
  atualizarCatalogoPdfResumo();
  document.getElementById("catalogoPdfOverlay").classList.add("show");
}

function fecharCatalogoPdfModal() {
  document.getElementById("catalogoPdfOverlay").classList.remove("show");
}

function catalogoPdfCaixas() {
  return [...document.querySelectorAll("#catalogoPdfLista input[type=checkbox]")];
}

function atualizarCatalogoPdfResumo() {
  const marcadas = catalogoPdfCaixas().filter(c => c.checked);
  const total = marcadas.reduce((soma, c) => soma + Number(c.dataset.qtd), 0);
  document.getElementById("catalogoPdfResumo").innerHTML = marcadas.length
    ? `<span class="num">${fmt(total)}</span> ${total === 1 ? "pneu" : "pneus"} em <span class="num">${fmt(marcadas.length)}</span> ${marcadas.length === 1 ? "tipo" : "tipos"}`
    : "Nenhum tipo marcado";
  document.getElementById("catalogoPdfGerar").disabled = marcadas.length === 0;
}

// rotulos = Set com os tipos (rótulos normalizados de catalogoPdfCategoria) que entram; sem ele, todos
async function gerarCatalogoPdf(rotulos) {
  const btn = document.getElementById("btnCatalogoPdf");
  if (btn.disabled) return;
  const search = (document.getElementById("catSearch").value || "").trim().toLowerCase();
  const produtos = catalogoProdutosVisiveis(search, "")
    .filter(p => !rotulos || rotulos.has(catalogoPdfCategoria(p).rotulo));
  if (produtos.length === 0) { toast("Nenhum pneu na lista para gerar o catálogo."); return; }

  const rotuloOriginal = btn.textContent;
  btn.disabled = true;
  try {
    const paths = produtos.flatMap(p => [p.fotoPath, p.fotoPath2]).filter(Boolean);
    btn.textContent = paths.length ? "Preparando fotos…" : "Gerando…";
    const fotos = await carregarFotosParaPdf(paths, (feitas, total) => {
      btn.textContent = `Preparando fotos… ${feitas}/${total}`;
    });
    const area = document.getElementById("reportPrintArea");
    // tamanho de letra do app (zoom no body) fora enquanto mede e imprime: senão a paginação, medida em
    // px, não bate com a página impressa
    document.body.style.zoom = "1";
    document.body.classList.add("imprimindo-doc"); // esconde o app na impressão (senão sai página em branco)
    area.innerHTML = buildCatalogoPdfHtml(produtos, fotos);
    await paginarCatalogoPdf(area);
    // só abre a impressão quando o logo e as fotos estiverem decodificados (com teto de tempo: se a
    // aba estiver em segundo plano o navegador pode segurar o decode, e a impressão não pode ficar presa)
    const esperaLimite = new Promise(resolve => setTimeout(resolve, 10000));
    await Promise.race([
      Promise.all([...area.querySelectorAll("img")].map(img => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()))),
      esperaLimite
    ]);
    window.addEventListener("afterprint", limparImpressaoCatalogo, { once: true });
    window.print();
  } catch (err) {
    console.error("Erro ao gerar o catálogo em PDF:", err);
    limparImpressaoCatalogo();
    toast("Não foi possível gerar o PDF do catálogo: " + (err.message || err));
  } finally {
    btn.disabled = false;
    btn.textContent = rotuloOriginal;
  }
}

function renderCatalogoModalPrecos(codigo) {
  const tipoCliente = document.getElementById("catalogoModalTipoCliente").value || "CONSUMO";
  const frete = document.getElementById("catalogoModalFrete").value || FRETE_PADRAO;
  document.getElementById("catalogoModalPrecoWrap").innerHTML = buildPrecoMatrixHtml(codigo, tipoCliente, frete);
}

function openCatalogoModal(codigo) {
  const p = getProduto(codigo);
  if (!p) return;
  catalogoEditingCodigo = codigo;

  document.getElementById("catalogoModalTitulo").textContent = `${p.codigo} — ${p.medida}`;

  const fotoUrl = fotoProdutoUrl(p.fotoPath);
  const fotoUrl2 = fotoProdutoUrl(p.fotoPath2);
  // índice calculado pela posição real no array já filtrado -- antes comparava
  // "url === fotoUrl" pra decidir 0 ou 1, o que dava índice errado (fora dos
  // limites) quando a foto 1 não existia e a 2 sim.
  const fotosModal = [fotoUrl, fotoUrl2].filter(Boolean);
  [[1, fotoUrl], [2, fotoUrl2]].forEach(([slot, url]) => {
    const previewEl = document.getElementById(`catalogoModalFotoPreview${slot}`);
    previewEl.classList.toggle("sem-foto", !url);
    previewEl.innerHTML = url
      ? `<img src="${escapeAttr(url)}" alt="${escapeAttr(p.codigo)} - foto ${slot}">`
      : `<div class="catalogo-foto-placeholder">Sem foto</div>`;
    previewEl.onclick = url ? () => openCatalogoFotoLightbox(fotosModal, fotosModal.indexOf(url)) : null;
  });

  const specs = [
    ["Marca", p.marca], ["Categoria", p.categoria ? (CATEGORIA_NORM_LOOKUP[normalizarCategoria(p.categoria)] || p.categoria) : ""], ["Modelo", p.modelo],
    ["Carcaça", p.carcaca === "RADIAL" ? "Radial" : p.carcaca === "DIAGONAL" ? "Diagonal" : ""],
    ["IC/IV", p.icIv], ["PR", p.pr], ["Cintas", p.cintas], ["Cap. carga", p.capCarga], ["PSI", p.psi],
    ["Sulco (mm)", p.sulcoMm], ["Larg. banda (mm)", p.largBandaMm], ["Peso (kg)", p.pesoKg], ["NCM", p.ncm]
  ].filter(([, v]) => v);
  document.getElementById("catalogoModalInfo").innerHTML = specs.length
    ? specs.map(([lbl, v]) => `<div class="catalogo-info-row"><span class="lbl">${escapeHtml(lbl)}</span><span class="val">${escapeHtml(v)}</span></div>`).join("")
    : `<div class="muted">Nenhuma especificação técnica cadastrada ainda.</div>`;
  document.getElementById("catalogoModalSituacaoPill").style.display = p.situacao === "DESCONTINUADO" ? "inline-flex" : "none";

  populateCatalogoTipoCliente();
  document.getElementById("catalogoModalFrete").value = document.getElementById("catFrete").value || FRETE_PADRAO; // abre na tabela que a tela está mostrando
  const selTipoModal = document.getElementById("catalogoModalTipoCliente");
  Array.from(selTipoModal.options).forEach(o => { o.hidden = !tipoValeParaCategoria(o.value, p.categoria); });
  if (selTipoModal.options[selTipoModal.selectedIndex] && selTipoModal.options[selTipoModal.selectedIndex].hidden) selTipoModal.value = "FROTA";
  renderCatalogoModalPrecos(codigo);

  document.getElementById("catalogoModalOverlay").classList.add("show");
}

function closeCatalogoModal() {
  document.getElementById("catalogoModalOverlay").classList.remove("show");
  catalogoEditingCodigo = null;
}

let catalogoLightboxUrls = [];
let catalogoLightboxIndex = 0;

function renderCatalogoFotoLightbox() {
  const total = catalogoLightboxUrls.length;
  document.getElementById("catalogoFotoLightboxImg").src = catalogoLightboxUrls[catalogoLightboxIndex] || "";
  const temVarias = total > 1;
  document.getElementById("catalogoFotoLightboxPrev").style.display = temVarias ? "" : "none";
  document.getElementById("catalogoFotoLightboxNext").style.display = temVarias ? "" : "none";
  const counter = document.getElementById("catalogoFotoLightboxCounter");
  counter.style.display = temVarias ? "" : "none";
  if (temVarias) counter.textContent = `${catalogoLightboxIndex + 1} / ${total}`;
}

function openCatalogoFotoLightbox(urls, index) {
  catalogoLightboxUrls = Array.isArray(urls) ? urls : [urls];
  catalogoLightboxIndex = index || 0;
  renderCatalogoFotoLightbox();
  document.getElementById("catalogoFotoLightboxOverlay").classList.add("show");
}

function catalogoFotoLightboxPrev() {
  if (catalogoLightboxUrls.length < 2) return;
  catalogoLightboxIndex = (catalogoLightboxIndex - 1 + catalogoLightboxUrls.length) % catalogoLightboxUrls.length;
  renderCatalogoFotoLightbox();
}

function catalogoFotoLightboxNext() {
  if (catalogoLightboxUrls.length < 2) return;
  catalogoLightboxIndex = (catalogoLightboxIndex + 1) % catalogoLightboxUrls.length;
  renderCatalogoFotoLightbox();
}

function closeCatalogoFotoLightbox() {
  document.getElementById("catalogoFotoLightboxOverlay").classList.remove("show");
  document.getElementById("catalogoFotoLightboxImg").src = "";
  catalogoLightboxUrls = [];
}

/* ---------------- fotos do produto (editadas no drawer "Editar produto") ---------------- */

// atualiza os 2 previews de foto do drawer + visibilidade do botão "Remover"
function atualizarFotosDrawer(codigo) {
  const p = getProduto(codigo);
  if (!p) return;
  [[1, p.fotoPath], [2, p.fotoPath2]].forEach(([slot, path]) => {
    const url = fotoProdutoUrl(path);
    const previewEl = document.getElementById(`prodEditFotoPreview${slot}`);
    if (!previewEl) return;
    previewEl.classList.toggle("sem-foto", !url);
    previewEl.innerHTML = url
      ? `<img src="${escapeAttr(url)}" alt="${escapeAttr(p.codigo)} - foto ${slot}">`
      : `<div class="catalogo-foto-placeholder">Sem foto</div>`;
    document.getElementById(`btnProdEditRemoverFoto${slot}`).style.display = path ? "" : "none";
  });
}

async function uploadFotoProduto(codigo, file, slot) {
  if (file.size > 5 * 1024 * 1024) { toast("Imagem muito grande (máx. 5 MB)."); return; }

  const campo = slot === 2 ? "foto_path_2" : "foto_path";
  const propState = slot === 2 ? "fotoPath2" : "fotoPath";
  const p = getProduto(codigo);
  const pathAntigo = p ? p[propState] : null;

  const path = `${codigo}/${slot === 2 ? "2-" : "1-"}${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(CATALOGO_BUCKET).upload(path, file);
  if (uploadError) { toast("Erro ao enviar foto: " + uploadError.message); return; }

  const { error } = await sb.from("produtos").update({ [campo]: path }).eq("codigo", codigo);
  if (error) {
    toast("Erro ao salvar foto: " + error.message);
    await sb.storage.from(CATALOGO_BUCKET).remove([path]); // desfaz o upload -- sem isso, ficava órfão no bucket (achado em revisão)
    return;
  }

  if (p) p[propState] = path;
  if (pathAntigo) await sb.storage.from(CATALOGO_BUCKET).remove([pathAntigo]);

  await registrarLog("produtos", codigo, "edicao", "Ação automática", `Foto ${slot === 2 ? "2" : "1"} atualizada: ${codigo}`);
  atualizarFotosDrawer(codigo);
  renderCatalogo();
  toast("Foto enviada.");
}

async function removerFotoProduto(codigo, slot) {
  const campo = slot === 2 ? "foto_path_2" : "foto_path";
  const propState = slot === 2 ? "fotoPath2" : "fotoPath";
  const p = getProduto(codigo);
  if (!p || !p[propState]) return;
  const path = p[propState];

  const { error: removeError } = await sb.storage.from(CATALOGO_BUCKET).remove([path]);
  if (removeError) { toast("Erro ao remover foto: " + removeError.message); return; }

  const { error } = await sb.from("produtos").update({ [campo]: null }).eq("codigo", codigo);
  if (error) { toast("Erro ao salvar: " + error.message); return; }

  p[propState] = null;
  await registrarLog("produtos", codigo, "edicao", "Ação automática", `Foto ${slot === 2 ? "2" : "1"} removida: ${codigo}`);
  atualizarFotosDrawer(codigo);
  renderCatalogo();
  toast("Foto removida.");
}

function initCatalogo() {
  document.getElementById("catSearch").addEventListener("input", renderCatalogo);
  document.getElementById("catFiltroCategoria").addEventListener("change", renderCatalogo);
  document.getElementById("catCondicao").addEventListener("change", renderCatalogo);
  document.getElementById("catRegiao").addEventListener("change", renderCatalogo);
  document.getElementById("catTipoCliente").addEventListener("change", renderCatalogo);
  document.getElementById("btnCatalogoPdf").addEventListener("click", abrirCatalogoPdfModal);
  document.getElementById("catalogoPdfLista").addEventListener("change", atualizarCatalogoPdfResumo);
  document.getElementById("catalogoPdfTodos").addEventListener("click", () => {
    catalogoPdfCaixas().forEach(c => { if (!c.disabled) c.checked = true; });
    atualizarCatalogoPdfResumo();
  });
  document.getElementById("catalogoPdfLimpar").addEventListener("click", () => {
    catalogoPdfCaixas().forEach(c => { c.checked = false; });
    atualizarCatalogoPdfResumo();
  });
  document.getElementById("catalogoPdfCancelar").addEventListener("click", fecharCatalogoPdfModal);
  document.getElementById("catalogoPdfOverlay").addEventListener("click", (e) => {
    if (e.target.id === "catalogoPdfOverlay") fecharCatalogoPdfModal();
  });
  document.getElementById("catalogoPdfGerar").addEventListener("click", () => {
    const rotulos = new Set(catalogoPdfCaixas().filter(c => c.checked).map(c => c.dataset.rotulo));
    if (rotulos.size === 0) return;
    fecharCatalogoPdfModal();
    gerarCatalogoPdf(rotulos);
  });

  document.getElementById("catalogoFotoLightboxClose").addEventListener("click", closeCatalogoFotoLightbox);
  document.getElementById("catalogoFotoLightboxOverlay").addEventListener("click", (e) => {
    if (e.target.id === "catalogoFotoLightboxOverlay") closeCatalogoFotoLightbox();
  });
  document.getElementById("catalogoFotoLightboxPrev").addEventListener("click", (e) => { e.stopPropagation(); catalogoFotoLightboxPrev(); });
  document.getElementById("catalogoFotoLightboxNext").addEventListener("click", (e) => { e.stopPropagation(); catalogoFotoLightboxNext(); });

  document.getElementById("catalogoModalClose").addEventListener("click", closeCatalogoModal);
  document.getElementById("catalogoModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "catalogoModalOverlay") closeCatalogoModal();
  });

  // O modal do Catálogo é só leitura -- preço e fotos são editados no drawer
  // "Editar produto" (aba Produtos). Aqui o seletor de tipo de cliente só troca
  // a tabela de preços exibida.
  ["catalogoModalTipoCliente", "catalogoModalFrete"].forEach(id => document.getElementById(id).addEventListener("change", () => {
    if (catalogoEditingCodigo) renderCatalogoModalPrecos(catalogoEditingCodigo);
  }));
  document.getElementById("catFrete").addEventListener("change", renderCatalogo);
}

/* ---------------- render: FRETES ---------------- */

function renderFreteKpis() {
  const totalCotacoes = state.fretes.length;
  const totalTransportadoras = state.fretes.reduce((a, f) => a + (f.cotacoes || []).length, 0);

  const freq = {};
  state.fretes.forEach(f => (f.cotacoes || []).forEach(c => {
    const key = (c.transportadora || "").trim().toUpperCase();
    if (!key) return;
    freq[key] = (freq[key] || 0) + 1;
  }));
  let topCarrier = "—";
  let topCount = 0;
  Object.entries(freq).forEach(([k, v]) => { if (v > topCount) { topCount = v; topCarrier = k; } });

  const contratadas = state.fretes.filter(f => f.contratadaId).length;

  const kpis = [
    { lbl: "Cotações registradas", val: fmt(totalCotacoes) },
    { lbl: "Transportadoras comparadas", val: fmt(totalTransportadoras) },
    { lbl: "Transportadora mais cotada", val: topCarrier, accent: true },
    { lbl: "Fretes já contratados", val: fmt(contratadas) }
  ];
  document.getElementById("freteKpis").innerHTML = kpis.map(k => `
    <div class="kpi ${k.accent ? "accent" : ""}">
      <div class="lbl">${k.lbl}</div>
      <div class="val">${k.val}</div>
    </div>
  `).join("");
}

function renderFretes() {
  renderFreteKpis();
  const search = (document.getElementById("freteSearch").value || "").trim().toLowerCase();
  const filtroStatus = document.getElementById("freteFiltroStatus").value;
  const de = document.getElementById("freteFiltroDe").value;
  const ate = document.getElementById("freteFiltroAte").value;

  let rows = state.fretes.slice();
  if (search) {
    rows = rows.filter(f => {
      const hay = [f.referencia, f.cep, f.localidade, ...(f.cotacoes || []).map(c => c.transportadora)].join(" ").toLowerCase();
      return hay.includes(search);
    });
  }
  if (filtroStatus === "pendente") rows = rows.filter(f => !f.contratadaId);
  if (filtroStatus === "ok") rows = rows.filter(f => f.contratadaId);
  if (de) rows = rows.filter(f => f.data >= de);
  if (ate) rows = rows.filter(f => f.data <= ate);

  // pendentes primeiro (mais antiga primeiro -- é a que está esperando decisão
  // há mais tempo), depois os já contratados (mais recente primeiro) -- sem essa
  // separação, uma cotação pendente antiga ficava enterrada embaixo de outras
  // mais novas já decididas, só por causa da ordenação por data.
  const pendentes = rows.filter(f => !f.contratadaId).sort((a, b) => a.data.localeCompare(b.data));
  const contratados = rows.filter(f => f.contratadaId).sort((a, b) => (b.data + b.createdAt).localeCompare(a.data + a.createdAt));
  rows = [...pendentes, ...contratados];

  document.getElementById("freteCount").textContent = `${rows.length} de ${state.fretes.length} cotações`;

  const wrap = document.getElementById("freteList");
  const empty = document.getElementById("freteEmpty");

  if (rows.length === 0) {
    wrap.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  wrap.innerHTML = rows.map(f => {
    const cotacoes = (f.cotacoes || []).slice().sort((a, b) => a.valorFrete - b.valorFrete);
    const min = cotacoes.length ? cotacoes[0].valorFrete : null;
    const max = cotacoes.length ? Math.max(...cotacoes.map(c => c.valorFrete)) : 1;
    const pendente = !f.contratadaId;

    const linhas = cotacoes.map(c => {
      const pct = f.valorNF ? (c.valorFrete / f.valorNF * 100) : null;
      const isMin = c.valorFrete === min;
      const isContratada = c.id === f.contratadaId;
      return `
        <tr class="${isContratada ? "frete-row-contratada" : ""}">
          <td>${escapeHtml(c.transportadora || "—")}${isMin ? '<span class="badge-mini barata">mais barata</span>' : ""}${isContratada ? '<span class="badge-mini contratada">contratada</span>' : ""}</td>
          <td class="num">${valorBarCellHtml(c.valorFrete, max)}</td>
          <td class="num mono">${pct !== null ? pct.toFixed(1).replace(".", ",") + "%" : "—"}</td>
          <td>
            <span class="write-ui">
              ${!isContratada
                ? `<button class="btn small outline" data-contratar="${f.id}|${c.id}">Marcar contratada</button>`
                : `<button class="btn small outline" data-desmarcar="${f.id}">Desmarcar</button>`}
              <button class="btn small danger" data-delcotacao="${f.id}|${c.id}">✕</button>
            </span>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="frete-group">
        <div class="frete-group-head">
          <div>
            <span class="mono frete-ref">${escapeHtml(f.referencia)}</span>${f.localidade ? `<span class="muted"> · ${escapeHtml(f.localidade)}</span>` : ""}${f.cep ? `<span class="muted"> · CEP ${escapeHtml(f.cep)}</span>` : ""}
            <span class="status-pill ${pendente ? "pill-atencao" : "pill-normal"}" style="margin-left:8px;">${pendente ? "Aguardando decisão" : "Contratado"}</span>
          </div>
          <div class="frete-group-meta">
            ${f.valorNF ? `<span class="muted">NF: ${formatMoney(f.valorNF)}</span>` : ""}
            <span class="muted">${formatDateBR(f.data)}</span>
            <button class="btn small outline write-ui" data-editgrupo="${f.id}">Editar</button>
            <button class="btn small danger write-ui" data-delgrupo="${f.id}">Excluir cotação</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Transportadora</th><th class="num">Valor do frete</th><th class="num">%</th><th></th></tr></thead>
            <tbody>${linhas}</tbody>
          </table>
        </div>
        ${f.obs ? `<div class="muted" style="margin-top:8px;font-size:12px;">${escapeHtml(f.obs)}</div>` : ""}
      </div>
    `;
  }).join("");

  wrap.querySelectorAll("[data-contratar]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const [freteId, cotId] = btn.dataset.contratar.split("|");
      const f = state.fretes.find(x => x.id === freteId);
      if (!f) return;
      // .select().single() pra pegar o updated_at novo de volta -- sem isso, a próxima
      // vez que o usuário abrisse "Editar" nesse mesmo frete levava o updated_at velho
      // pro updateWithConflictCheck, que dava falso positivo de "editado por outra
      // pessoa" mesmo sendo a própria ação do usuário segundos antes (achado em revisão).
      const { data: rowAtualizada, error } = await sb.from("fretes").update({ contratada_id: cotId }).eq("id", freteId).select().single();
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      f.contratadaId = cotId;
      if (rowAtualizada) f.updatedAt = rowAtualizada.updated_at;
      const cot = f.cotacoes.find(c => c.id === cotId);
      await registrarLog("fretes", freteId, "edicao", "Ação automática",
        `Transportadora ${cot ? cot.transportadora : cotId} marcada como contratada no frete ${f.referencia}`);
      renderFretes();
      toast("Transportadora marcada como contratada.");
    });
  });

  wrap.querySelectorAll("[data-desmarcar]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const f = state.fretes.find(x => x.id === btn.dataset.desmarcar);
      if (!f) return;
      const cotAnterior = f.cotacoes.find(c => c.id === f.contratadaId);
      const { data: rowAtualizada, error } = await sb.from("fretes").update({ contratada_id: null }).eq("id", f.id).select().single();
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      f.contratadaId = null;
      if (rowAtualizada) f.updatedAt = rowAtualizada.updated_at;
      await registrarLog("fretes", f.id, "edicao", "Ação automática",
        `Transportadora ${cotAnterior ? cotAnterior.transportadora : "—"} desmarcada como contratada no frete ${f.referencia}`);
      renderFretes();
    });
  });

  wrap.querySelectorAll("[data-delcotacao]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const [freteId, cotId] = btn.dataset.delcotacao.split("|");
      const motivo = await motivoModal("Remover transportadora?", "Remove só esta cotação de transportadora, mantendo as demais. Informe o motivo.");
      if (!motivo) return;
      const f = state.fretes.find(x => x.id === freteId);
      if (!f) return;
      const cotacaoRemovida = f.cotacoes.find(c => c.id === cotId);
      const novasCotacoes = f.cotacoes.filter(c => c.id !== cotId);
      const novaContratadaId = f.contratadaId === cotId ? null : f.contratadaId;
      const { data: rowAtualizada, error } = await sb.from("fretes").update({ cotacoes: novasCotacoes, contratada_id: novaContratadaId }).eq("id", freteId).select().single();
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      await registrarLog("fretes", freteId, "exclusao", motivo,
        `Cotação de ${cotacaoRemovida ? cotacaoRemovida.transportadora : cotId} removida do frete ${f.referencia}`);
      f.cotacoes = novasCotacoes;
      f.contratadaId = novaContratadaId;
      if (rowAtualizada) f.updatedAt = rowAtualizada.updated_at;
      renderFretes();
    });
  });

  wrap.querySelectorAll("[data-editgrupo]").forEach(btn => {
    btn.addEventListener("click", () => startEditFrete(btn.dataset.editgrupo));
  });

  wrap.querySelectorAll("[data-delgrupo]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const motivo = await motivoModal("Excluir cotação de frete?", "Remove a referência e todas as transportadoras cotadas para ela. Informe o motivo da exclusão.");
      if (!motivo) return;
      const alvo = state.fretes.find(f => f.id === btn.dataset.delgrupo);
      const { error } = await sb.from("fretes").delete().eq("id", btn.dataset.delgrupo);
      if (error) { toast("Erro ao excluir: " + error.message); return; }
      await registrarLog("fretes", btn.dataset.delgrupo, "exclusao", motivo, alvo ? `Cotação ${alvo.referencia}` : "");
      if (editingFreteId === btn.dataset.delgrupo) cancelEditFrete();
      state.fretes = state.fretes.filter(f => f.id !== btn.dataset.delgrupo);
      renderFretes();
      toast("Cotação de frete excluída.");
    });
  });
}

function startEditFrete(freteId) {
  const f = state.fretes.find(x => x.id === freteId);
  if (!f) return;
  editingFreteId = freteId;
  editingFreteUpdatedAt = f.updatedAt;

  document.getElementById("freteRef").value = f.referencia || "";
  document.getElementById("freteCep").value = f.cep || "";
  document.getElementById("freteLocalidade").value = f.localidade || "";
  document.getElementById("freteValorNF").value = f.valorNF != null ? f.valorNF : "";
  document.getElementById("freteData").value = f.data || todayISO();
  document.getElementById("freteObs").value = f.obs || "";

  const container = document.getElementById("freteItens");
  container.innerHTML = "";
  (f.cotacoes && f.cotacoes.length ? f.cotacoes : [{ transportadora: "", valorFrete: "" }]).forEach(c => {
    const row = createFreteItemRow(c.id);
    container.appendChild(row);
    row.querySelector(".frete-transportadora").value = c.transportadora || "";
    row.querySelector(".frete-valor").value = c.valorFrete != null ? c.valorFrete : "";
  });
  updateFreteItemRemoveVisibility();

  document.getElementById("freteFormTitle").textContent = "Editar cotação";
  document.getElementById("freteEditBanner").style.display = "block";
  document.getElementById("btnSubmitFrete").textContent = "Salvar alterações";
  const formFrete = document.getElementById("formFrete");
  formFrete.closest(".card-collapsible")?.classList.remove("collapsed"); // nasce fechada -- abre pra mostrar o formulário preenchido
  formFrete.scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelEditFrete() {
  editingFreteId = null;
  editingFreteUpdatedAt = null;
  document.getElementById("formFrete").reset();
  document.getElementById("freteData").value = todayISO();
  resetFreteItens();
  document.getElementById("freteFormTitle").textContent = "Nova cotação";
  document.getElementById("freteEditBanner").style.display = "none";
  document.getElementById("btnSubmitFrete").textContent = "Registrar cotação";
}

/* ---------------- fretes: linhas de transportadora (item rows) ---------------- */

function createFreteItemRow(cotacaoId) {
  const row = document.createElement("div");
  row.className = "item-row";
  // guarda o id estável da cotação (quando é uma linha já existente sendo
  // reaberta pra edição) no próprio elemento -- sem isso, o submit reconhecia
  // uma cotação "a mesma de antes" comparando o TEXTO da transportadora, e só
  // corrigir um typo no nome já bastava pra gerar um id novo e desmarcar
  // silenciosamente a transportadora contratada (achado em revisão).
  if (cotacaoId) row.dataset.cotacaoId = cotacaoId;
  row.innerHTML = `
    <input type="text" class="item-text frete-transportadora" placeholder="Transportadora">
    <input type="number" class="item-valor frete-valor" min="0" step="0.01" placeholder="Valor frete">
    <button type="button" class="btn small danger item-remove" title="Remover transportadora">✕</button>
  `;
  row.querySelector(".item-remove").addEventListener("click", () => {
    const container = document.getElementById("freteItens");
    if (container.children.length > 1) {
      row.remove();
      updateFreteItemRemoveVisibility();
    }
  });
  return row;
}

function updateFreteItemRemoveVisibility() {
  const rows = document.querySelectorAll("#freteItens .item-row");
  rows.forEach(r => {
    r.querySelector(".item-remove").style.visibility = rows.length > 1 ? "visible" : "hidden";
  });
}

function resetFreteItens() {
  const container = document.getElementById("freteItens");
  container.innerHTML = "";
  container.appendChild(createFreteItemRow());
  container.appendChild(createFreteItemRow());
  updateFreteItemRemoveVisibility();
}

/* ---------------- render: COLETA (ROMANEIO) ---------------- */
// "Coleta" fica aninhada embaixo de "Fretes" no menu (atrás da flecha, ver
// initFretesColetaToggle), mas é uma view própria (data-view="coleta"), não uma subaba dentro da
// tela de Fretes -- Fretes continua uma tela normal, sem nada disso dentro dela.
//
// Um romaneio por Nota Fiscal (decisão do usuário): a linha em `romaneios` nasce no clique de
// "Gerar romaneio" (INSERT já com created_by, transportadora e data de hoje pré-preenchidos) e só
// fica de verdade "Assinado" depois de romCtx/assinaturaCanvas terem um traço e
// salvarEAssinarRomaneio() gravar a imagem + travar os campos. Se alguém sai da tela antes de
// assinar, o rascunho continua em "Romaneios gerados" como "Aguardando assinatura" (o pedido NÃO
// volta pra "prontos pra carregar" -- só cancelando o rascunho libera outro), mas motorista/
// documento/placa digitados sem salvar se perdem (não tem autosave a cada tecla, igual ao resto
// do sistema) -- só transportadora e data (gravadas no INSERT) sobrevivem.

const ROMANEIO_BUCKET = "romaneios-assinaturas";
let coletaEditingId = null;

function coletaBuscaTexto(e, r) {
  return [e.numeroNF, e.numeroPedido, e.cliente, e.destino, e.transportadora, r && r.motoristaNome, r && r.veiculoPlaca]
    .filter(Boolean).join(" ").toLowerCase();
}

function coletaRomaneioAtual() {
  return state.romaneios.find(x => x.id === coletaEditingId);
}

// Etapas do Kanban em que já faz sentido carregar o caminhão -- fatia de ETAPAS_PEDIDO (definido
// mais abaixo, na seção de Entregas) em vez de copiar as 3 etapas à mão, pra nunca desalinhar se o
// pipeline mudar. Só pode ser lido de dentro de uma função: ETAPAS_PEDIDO ainda não existe aqui no
// topo do arquivo, só depois que o script inteiro carrega (e a UI só chama isso bem depois disso).
function coletaEtapasElegiveis() {
  return ETAPAS_PEDIDO.slice(ETAPAS_PEDIDO.indexOf("SEPARACAO"), ETAPAS_PEDIDO.indexOf("COLETA") + 1);
}

// Pedidos que ainda não têm romaneio ativo, nas etapas em que já faz sentido carregar o caminhão.
function entregasProntasParaColeta() {
  const etapas = coletaEtapasElegiveis();
  return state.entregas.filter(e =>
    !e.cancelado && e.numeroNF && etapas.includes(e.etapa) &&
    !state.romaneios.some(r => r.entregaId === e.id && !r.cancelado)
  );
}

function renderColeta() {
  const termo = (document.getElementById("coletaBusca").value || "").trim().toLowerCase();

  const pendentes = entregasProntasParaColeta()
    .filter(e => !termo || coletaBuscaTexto(e).includes(termo))
    .sort((a, b) => (a.data || "").localeCompare(b.data || ""));
  const listaPendentes = document.getElementById("coletaListaPendentes");
  listaPendentes.innerHTML = pendentes.map(e => `
    <div class="romaneio-row">
      <div class="romaneio-row-main">
        <span class="romaneio-row-nf">NF ${escapeHtml(e.numeroNF)}${e.numeroPedido ? " · Ped. " + escapeHtml(e.numeroPedido) : ""}</span>
        <span class="romaneio-row-cliente">${escapeHtml(e.cliente || "—")}${e.destino ? " — " + escapeHtml(e.destino) : ""}</span>
      </div>
      <span class="romaneio-row-transp">${escapeHtml(e.transportadora || "—")}</span>
      <button type="button" class="btn primary small write-ui" data-gerarromaneio="${escapeAttr(e.id)}">Gerar romaneio</button>
    </div>
  `).join("");
  document.getElementById("coletaPendentesVazio").style.display = pendentes.length ? "none" : "block";
  listaPendentes.querySelectorAll("[data-gerarromaneio]").forEach(btn => {
    btn.addEventListener("click", () => criarRomaneioParaPedido(btn.dataset.gerarromaneio, btn));
  });

  // cancelado também aparece aqui (antes só sumia) -- senão não tinha como um admin achar e excluir
  const gerados = state.romaneios
    .map(r => ({ r, e: state.entregas.find(x => x.id === r.entregaId) }))
    .filter(x => x.e)
    .filter(x => !termo || coletaBuscaTexto(x.e, x.r).includes(termo))
    .sort((a, b) => (b.r.createdAt || "").localeCompare(a.r.createdAt || ""));
  const listaGerados = document.getElementById("coletaListaGerados");
  listaGerados.innerHTML = gerados.map(({ r, e }) => {
    const statusClasse = r.cancelado ? "pill-esgotado" : r.assinadoEm ? "pill-normal" : "pill-atencao";
    const statusTexto = r.cancelado ? "Cancelado" : r.assinadoEm ? "Assinado" : "Aguardando assinatura";
    // cancelado não abre mais pra edição (não tem o que assinar) -- só sobra o Excluir.
    // Nos outros status o Ver/Continuar normal aparece, e admin ganha o Excluir do lado
    // (pra corrigir um romaneio gerado errado mesmo já assinado); quem não é admin nunca
    // vê Excluir.
    const verBtn = r.cancelado ? "" : `<button type="button" class="btn small outline" data-verromaneio="${escapeAttr(r.id)}">${r.assinadoEm ? "Ver" : "Continuar"}</button>`;
    const excluirBtn = currentUserIsAdmin ? `<button type="button" class="btn small danger" data-excluirromaneio="${escapeAttr(r.id)}">Excluir</button>` : "";
    const acao = `${verBtn}${excluirBtn}`;
    return `
    <div class="romaneio-row">
      <div class="romaneio-row-main">
        <span class="romaneio-row-nf">NF ${escapeHtml(e.numeroNF)}${e.numeroPedido ? " · Ped. " + escapeHtml(e.numeroPedido) : ""}</span>
        <span class="romaneio-row-cliente">${escapeHtml(e.cliente || "—")}${e.destino ? " — " + escapeHtml(e.destino) : ""}</span>
      </div>
      <span class="status-pill ${statusClasse}">${statusTexto}</span>
      ${acao}
    </div>
  `;
  }).join("");
  document.getElementById("coletaGeradosVazio").style.display = gerados.length ? "none" : "block";
  listaGerados.querySelectorAll("[data-verromaneio]").forEach(btn => {
    btn.addEventListener("click", () => abrirRomaneioDetalhe(btn.dataset.verromaneio));
  });
  listaGerados.querySelectorAll("[data-excluirromaneio]").forEach(btn => {
    btn.addEventListener("click", () => excluirRomaneio(btn.dataset.excluirromaneio));
  });
}

// `btn` é opcional (só quando chamado do clique na lista) -- trava contra clique duplo, que sem
// isso disparava 2 INSERTs pro mesmo pedido antes do primeiro re-renderizar a lista, e a pessoa via
// o erro cru do Postgres da constraint única (achado em revisão).
async function criarRomaneioParaPedido(entregaId, btn) {
  const entrega = state.entregas.find(e => e.id === entregaId);
  if (!entrega) return;
  if (btn) btn.disabled = true;
  const { data, error } = await sb.from("romaneios").insert({
    entrega_id: entregaId,
    transportadora: entrega.transportadora || "",
    data_coleta: todayISO(),
    created_by: currentUser ? currentUser.id : null
  }).select().single();
  if (error) {
    const duplicado = /duplicate key|unique constraint/i.test(error.message || "");
    toast(duplicado
      ? "Esse pedido já tem um romaneio em andamento -- a lista foi atualizada."
      : "Erro ao gerar romaneio: " + error.message);
    if (duplicado) renderColeta(); // outra pessoa/aba já criou o romaneio -- some da lista de pendentes
    else if (btn) btn.disabled = false;
    return;
  }
  const novo = romaneioFromRow(data);
  guardarNoEstado("romaneios", "id", novo);
  await registrarLog("romaneios", novo.id, "edicao", "Ação automática",
    `Romaneio criado pro pedido NF ${entrega.numeroNF || entrega.numeroPedido || "—"}`);
  abrirRomaneioDetalhe(novo.id);
}

function voltarColetaLista() {
  coletaEditingId = null;
  document.getElementById("coletaDetalheWrap").style.display = "none";
  document.getElementById("coletaListaWrap").style.display = "block";
  renderColeta();
}

async function abrirRomaneioDetalhe(romaneioId) {
  const r = state.romaneios.find(x => x.id === romaneioId);
  const e = r && state.entregas.find(x => x.id === r.entregaId);
  if (!r || !e) { toast("Romaneio não encontrado."); return; }
  fecharPopupAssinatura();
  coletaEditingId = romaneioId;

  document.getElementById("romResumo").innerHTML = `
    <div><span class="lbl">Cliente</span><span class="val">${escapeHtml(e.cliente || "—")}</span></div>
    <div><span class="lbl">Destino</span><span class="val">${escapeHtml(e.destino || "—")}</span></div>
    <div><span class="lbl">Nota Fiscal</span><span class="val mono">${escapeHtml(e.numeroNF || "—")}</span></div>
  `;

  const travado = !!r.assinadoEm;
  document.getElementById("romTransportadora").value = r.transportadora || "";
  document.getElementById("romMotorista").value = r.motoristaNome || "";
  document.getElementById("romDocumento").value = r.motoristaDocumento || "";
  document.getElementById("romPlaca").value = r.veiculoPlaca || "";
  document.getElementById("romData").value = r.dataColeta || "";
  document.querySelectorAll(".romaneio-form input").forEach(el => { el.disabled = travado; });

  const pill = document.getElementById("romStatusPill");
  pill.className = "status-pill " + (travado ? "pill-normal" : "pill-atencao");
  pill.textContent = travado ? "Assinado" : "Aguardando assinatura";

  document.getElementById("romaneioAcoesAntes").style.display = travado ? "none" : "flex";
  document.getElementById("romaneioAcoesDepois").style.display = travado ? "block" : "none";
  // depois de assinado a coleta já aconteceu de verdade -- "cancelar" ia devolver o pedido pra
  // "prontos pra carregar" como se nada tivesse saído, com a assinatura já feita órfã no Storage
  // (achado em revisão)
  document.getElementById("btnCancelarRomaneio").style.display = travado ? "none" : "";
  if (travado) {
    document.getElementById("romAssinadoInfo").textContent =
      `Assinado em ${new Date(r.assinadoEm).toLocaleString("pt-BR")}${r.motoristaNome ? " por " + r.motoristaNome : ""}.`;
  }

  await mostrarAssinaturaSalva(r, travado);
  atualizarBlocoAssinatura();

  document.getElementById("coletaListaWrap").style.display = "none";
  document.getElementById("coletaDetalheWrap").style.display = "block";
  window.scrollTo(0, 0);
}

async function cancelarRomaneioAtual() {
  const r = coletaRomaneioAtual();
  if (!r) return;
  // reforço server-independente do botão escondido acima (abrirRomaneioDetalhe) -- cancelar um
  // romaneio já assinado não devia ser possível por aqui de jeito nenhum
  if (r.assinadoEm) { toast("Romaneio já assinado -- não é possível cancelar por aqui."); return; }
  const motivo = await motivoModal("Cancelar romaneio?",
    "O pedido volta pra lista de \"Pedidos prontos pra carregar\", pra gerar outro romaneio se precisar. Informe o motivo.");
  if (!motivo) return;
  const { data: rowAtualizada, error } = await sb.from("romaneios").update({
    cancelado: true, cancelado_motivo: motivo, cancelado_em: new Date().toISOString(),
    cancelado_por: currentUser ? currentUser.id : null
  }).eq("id", r.id).select().single();
  if (error) { toast("Erro ao cancelar: " + error.message); return; }
  Object.assign(r, romaneioFromRow(rowAtualizada));
  const e = state.entregas.find(x => x.id === r.entregaId);
  await registrarLog("romaneios", r.id, "exclusao", motivo,
    `Romaneio cancelado — NF ${e ? (e.numeroNF || "—") : "—"}`);
  toast("Romaneio cancelado.");
  voltarColetaLista();
}

// Excluir de vez (só admin, qualquer status -- reforçado pela RLS em
// sql/romaneio_excluir_admin_qualquer_status.sql, não só pelo botão escondido). Diferente de
// "Cancelar" (que só marca o romaneio como cancelado, reversível na prática pelo histórico),
// isso apaga o registro sem volta -- por isso passa por motivoModal.
async function excluirRomaneio(romaneioId) {
  const r = state.romaneios.find(x => x.id === romaneioId);
  if (!r) return;
  const e = state.entregas.find(x => x.id === r.entregaId);
  const motivo = await motivoModal("Excluir romaneio?",
    "Isso apaga o registro de vez, sem volta -- diferente de cancelar. Informe o motivo.");
  if (!motivo) return;
  if (r.assinaturaPath) {
    const { error: removeError } = await sb.storage.from(ROMANEIO_BUCKET).remove([r.assinaturaPath]);
    if (removeError) console.error("Erro ao remover assinatura do romaneio excluído:", removeError);
  }
  const { error } = await sb.from("romaneios").delete().eq("id", romaneioId);
  if (error) { toast("Erro ao excluir: " + error.message); return; }
  state.romaneios = state.romaneios.filter(x => x.id !== romaneioId);
  await registrarLog("romaneios", romaneioId, "exclusao", motivo,
    `Romaneio excluído de vez — NF ${e ? (e.numeroNF || "—") : "—"}`);
  toast("Romaneio excluído.");
  renderColeta();
}

/* ---- assinatura (canvas desenhável) ---- */

let romCtx = null, romDrawing = false, romHasStroke = false, romLast = null, romSalvando = false;

function resizeAssinaturaCanvas() {
  const canvas = document.getElementById("assinaturaCanvas");
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  romCtx = canvas.getContext("2d");
  romCtx.setTransform(1, 0, 0, 1, 0, 0);
  romCtx.scale(dpr, dpr);
  romCtx.lineWidth = 2.4;
  romCtx.lineCap = "round";
  romCtx.lineJoin = "round";
  // tinta sempre escura, nunca segue --ink do tema -- a assinatura vira PNG e vai pro PDF
  // impresso (papel branco), então um traço claro (pensado pro fundo escuro) ficaria invisível
  romCtx.strokeStyle = "#161616";
}

// recomeça o quadro do zero (e mede de novo -- só dá certo com o popup visível: medido escondido o
// bitmap sairia 1x1 e o traço não apareceria)
function limparCanvasAssinatura() {
  const canvas = document.getElementById("assinaturaCanvas");
  resizeAssinaturaCanvas();
  romCtx.clearRect(0, 0, canvas.width, canvas.height);
  romHasStroke = false;
  document.getElementById("romCanvasHint").style.display = "flex";
  atualizarBotoesPopupAssinatura();
}

// romaneio já assinado (inclusive reaberto por "Ver" na lista): mostra a imagem salva no bloco da tela
// principal -- URL assinada porque o bucket é privado, igual aos anexos de Entregas
async function mostrarAssinaturaSalva(r, travado) {
  const box = document.getElementById("romAssinaturaSalva");
  const imgAntiga = box.querySelector("img");
  if (imgAntiga) imgAntiga.remove();
  if (!travado || !r.assinaturaPath) return;
  const { data, error } = await sb.storage.from(ROMANEIO_BUCKET).createSignedUrl(r.assinaturaPath, 300);
  if (!error && data) {
    const img = document.createElement("img");
    img.src = data.signedUrl;
    img.alt = "Assinatura do motorista";
    box.appendChild(img);
  }
}

// o popup de tela cheia só abre com os 4 campos do motorista preenchidos (os mesmos que
// salvarEAssinarRomaneio exige); até lá o bloco da assinatura fica bloqueado e diz o que falta
const ROM_CAMPOS_MOTORISTA = [
  { id: "romMotorista", rotulo: "Motorista" },
  { id: "romDocumento", rotulo: "Documento" },
  { id: "romPlaca", rotulo: "Placa do veículo" },
  { id: "romData", rotulo: "Data da coleta" }
];

function romCamposFaltando() {
  return ROM_CAMPOS_MOTORISTA.filter(c => !document.getElementById(c.id).value.trim()).map(c => c.rotulo);
}

function atualizarBlocoAssinatura() {
  const faltam = romCamposFaltando();
  const pronto = faltam.length === 0;
  document.getElementById("romaneioAcoesAntes").dataset.estado = pronto ? "pronto" : "bloqueado";
  document.getElementById("romAssinarTitulo").textContent = pronto ? "Dados completos. Já dá pra assinar." : "Assinatura ainda bloqueada";
  const sub = document.getElementById("romAssinarSub");
  if (pronto) {
    sub.textContent = "Entregue o tablet pro motorista — a tela inteira vira o quadro de assinatura.";
  } else {
    const nomes = faltam.map(n => `<strong>${n}</strong>`); // rótulos fixos acima, nada digitado pelo usuário
    sub.innerHTML = "Falta preencher: " + (nomes.length > 1 ? nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1] : nomes[0]) + ".";
  }
  document.getElementById("btnAbrirAssinatura").disabled = !pronto;
}

function atualizarBotoesPopupAssinatura() {
  document.getElementById("btnLimparAssinatura").disabled = !romHasStroke || romSalvando;
  document.getElementById("btnConfirmarAssinatura").disabled = !romHasStroke || romSalvando;
  document.getElementById("btnPopupCancelarAssinatura").disabled = romSalvando;
}

function abrirPopupAssinatura() {
  const r = coletaRomaneioAtual();
  const e = r && state.entregas.find(x => x.id === r.entregaId);
  if (!r || !e || r.assinadoEm) return;
  if (romCamposFaltando().length) {
    atualizarBlocoAssinatura();
    toast("Preencha motorista, documento, placa e data antes de assinar.");
    return;
  }
  const motorista = document.getElementById("romMotorista").value.trim();
  const documento = document.getElementById("romDocumento").value.trim();
  const placa = document.getElementById("romPlaca").value.trim();
  document.getElementById("romPopupNome").textContent = motorista;
  document.getElementById("romPopupMeta").innerHTML =
    `NF <span class="mono">${escapeHtml(e.numeroNF || "—")}</span> · ${escapeHtml(e.cliente || "—")} · ${escapeHtml(placa)}`;
  document.getElementById("romPopupLegenda").textContent = `${motorista} · Documento ${documento}`;
  document.getElementById("romCanvasBox").style.borderColor = "";
  document.getElementById("romAssinaturaPopup").hidden = false;
  document.body.classList.add("rom-popup-aberto");
  limparCanvasAssinatura(); // já com o popup visível, pra medir o quadro de verdade
}

function fecharPopupAssinatura() {
  document.getElementById("romAssinaturaPopup").hidden = true;
  document.body.classList.remove("rom-popup-aberto");
  romDrawing = false;
}

// "Cancelar" só pergunta se já tem traço no quadro -- quadro em branco fecha direto
async function cancelarPopupAssinatura() {
  if (romSalvando) return;
  if (romHasStroke) {
    const sair = await confirmModal("Sair sem assinar?", "O desenho feito até agora será apagado.", "Sair sem assinar", "Continuar assinando");
    if (!sair) return;
  }
  fecharPopupAssinatura();
}

function initAssinaturaCanvas() {
  const canvas = document.getElementById("assinaturaCanvas");
  window.addEventListener("resize", () => {
    // girar o tablet muda o tamanho do quadro: recomeça do zero (e zera romHasStroke junto, senão o
    // Confirmar ficaria ligado com o quadro em branco). Sai logo se o popup está fechado -- é o caso
    // a quase todo instante da sessão.
    if (document.getElementById("romAssinaturaPopup").hidden || romSalvando) return;
    limparCanvasAssinatura();
  });
  const pos = (e) => { const rect = canvas.getBoundingClientRect(); return { x: e.clientX - rect.left, y: e.clientY - rect.top }; };
  canvas.addEventListener("pointerdown", (e) => {
    if (romSalvando) return;
    // reforço: se o bitmap ficou do tamanho errado (medido com o quadro escondido), conserta antes do 1º traço
    if (canvas.width <= 1) resizeAssinaturaCanvas();
    romDrawing = true; romHasStroke = true; romLast = pos(e);
    // captura o ponteiro pra continuar recebendo pointermove mesmo se o dedo/mouse sair do quadro
    // no meio do traço -- só um reforço, então uma falha aqui não pode travar o desenho
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    document.getElementById("romCanvasHint").style.display = "none";
    atualizarBotoesPopupAssinatura();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!romDrawing) return;
    const p = pos(e);
    romCtx.beginPath(); romCtx.moveTo(romLast.x, romLast.y); romCtx.lineTo(p.x, p.y); romCtx.stroke();
    romLast = p;
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach(ev => canvas.addEventListener(ev, () => { romDrawing = false; }));
}

// A imagem salva é o quadro inteiro do tablet, quase todo vazio -- na tela do romaneio e no PDF ela
// é encolhida pra caber (150 px / 160 px de altura) e o traço vira miniatura. Recorta em volta do
// traço, com margem de 20 px (em px da tela, então escala com o dpr do aparelho). Sem nenhum pixel
// desenhado (ex: só um toque, sem arrastar), ou se a leitura do quadro falhar, devolve o quadro inteiro.
function recortarCanvasAssinatura(canvas) {
  try {
    const w = canvas.width, h = canvas.height;
    const px = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      const linha = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (px[linha + x * 4 + 3] === 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
    if (maxX < 0) return canvas;
    const margem = Math.round(20 * (window.devicePixelRatio || 1));
    const x0 = Math.max(0, minX - margem), y0 = Math.max(0, minY - margem);
    const x1 = Math.min(w, maxX + 1 + margem), y1 = Math.min(h, maxY + 1 + margem);
    const recorte = document.createElement("canvas");
    recorte.width = x1 - x0;
    recorte.height = y1 - y0;
    recorte.getContext("2d").drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
    return recorte;
  } catch (err) {
    console.error("Não deu pra recortar a assinatura, salvando o quadro inteiro:", err);
    return canvas;
  }
}

async function salvarEAssinarRomaneio() {
  const r = coletaRomaneioAtual();
  const e = r && state.entregas.find(x => x.id === r.entregaId);
  if (!r || !e) return;
  // outra aba/pessoa pode ter cancelado esse mesmo romaneio enquanto esta tela ficou aberta (ex:
  // motorista demorou pra assinar) -- sem essa checagem, assinar reviveria um romaneio cancelado
  // (achado em revisão)
  if (r.cancelado) {
    fecharPopupAssinatura();
    toast("Este romaneio foi cancelado nesse meio-tempo -- volte pra lista e gere um novo.");
    voltarColetaLista();
    return;
  }
  const transportadora = document.getElementById("romTransportadora").value.trim();
  const motorista = document.getElementById("romMotorista").value.trim();
  const documento = document.getElementById("romDocumento").value.trim();
  const placa = document.getElementById("romPlaca").value.trim();
  const data = document.getElementById("romData").value;
  if (!motorista || !documento || !placa || !data) {
    // os campos ficam atrás do popup e não dá pra editar com ele aberto -- fecha pra corrigir
    fecharPopupAssinatura();
    atualizarBlocoAssinatura();
    toast("Preencha motorista, documento, placa e data antes de assinar.");
    return;
  }
  if (!romHasStroke) {
    const box = document.getElementById("romCanvasBox");
    box.style.borderColor = "var(--danger-border)";
    setTimeout(() => { box.style.borderColor = ""; }, 900);
    toast("Peça pro motorista assinar antes de confirmar.");
    return;
  }

  const rotulo = document.getElementById("btnConfirmarAssinaturaRotulo");
  const rotuloOriginal = rotulo.textContent;
  romSalvando = true;
  rotulo.textContent = "Salvando…";
  atualizarBotoesPopupAssinatura();
  try {
    const canvas = recortarCanvasAssinatura(document.getElementById("assinaturaCanvas"));
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Não foi possível gerar a imagem da assinatura.");
    const path = `${r.id}/assinatura-${Date.now()}.png`;
    const { error: uploadError } = await sb.storage.from(ROMANEIO_BUCKET).upload(path, blob, { contentType: "image/png" });
    if (uploadError) throw uploadError;
    const { data: rowAtualizada, error } = await sb.from("romaneios").update({
      transportadora, motorista_nome: motorista, motorista_documento: documento,
      veiculo_placa: placa, data_coleta: data, assinatura_path: path, assinado_em: new Date().toISOString()
    }).eq("id", r.id).select().single();
    if (error) throw error;
    Object.assign(r, romaneioFromRow(rowAtualizada));
    await registrarLog("romaneios", r.id, "edicao", "Ação automática",
      `Romaneio assinado — NF ${e.numeroNF || "—"}, motorista ${motorista}`);
    toast("Romaneio assinado.");
    fecharPopupAssinatura();
    await abrirRomaneioDetalhe(r.id);
    renderColeta();
  } catch (err) {
    console.error("Erro ao assinar romaneio:", err);
    toast("Não foi possível assinar o romaneio: " + (err.message || err));
  } finally {
    romSalvando = false;
    rotulo.textContent = rotuloOriginal;
    atualizarBotoesPopupAssinatura();
  }
}

/* ---- PDF do romaneio (mesmo mecanismo do Catálogo/relatórios: #reportPrintArea + window.print()) ---- */

function buildRomaneioPrintHtml(r, e, assinaturaUrl) {
  const campo = (l, v, full) => `<div${full ? ' class="full"' : ""}><span class="l">${escapeHtml(l)}</span><span class="v">${v}</span></div>`;
  return `
    <div class="print-romaneio">
      <div class="pr-topo">
        <img src="assets/logo-light.png" class="pr-logo" alt="Torun Pneus">
        <div>
          <h1>Romaneio de Coleta</h1>
          <div class="pr-sub">Gerado em ${formatDateBR(todayISO())} às ${new Date().toLocaleTimeString("pt-BR")}</div>
        </div>
      </div>
      <div class="pr-campos">
        ${campo("Nota Fiscal", `<span class="mono">${escapeHtml(e.numeroNF || "—")}</span>`)}
        ${campo("Pedido", escapeHtml(e.numeroPedido || "—"))}
        ${campo("Cliente", escapeHtml(e.cliente || "—") + (e.destino ? " — " + escapeHtml(e.destino) : ""), true)}
        ${campo("Transportadora", escapeHtml(r.transportadora || "—"))}
        ${campo("Data da coleta", r.dataColeta ? formatDateBR(r.dataColeta) : "—")}
        ${campo("Motorista", escapeHtml(r.motoristaNome || "—"))}
        ${campo("Documento", escapeHtml(r.motoristaDocumento || "—"))}
        ${campo("Placa do veículo", escapeHtml(r.veiculoPlaca || "—"), true)}
      </div>
      <div class="pr-assinatura">
        <span class="l">Assinatura do motorista</span>
        ${assinaturaUrl ? `<img src="${escapeAttr(assinaturaUrl)}" alt="Assinatura">` : ""}
        <div class="pr-assinatura-meta">Assinado em ${r.assinadoEm ? new Date(r.assinadoEm).toLocaleString("pt-BR") : "—"}</div>
      </div>
    </div>`;
}

function limparImpressaoRomaneio() {
  document.body.classList.remove("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = "";
}

async function gerarRomaneioPdf(romaneioId) {
  const r = state.romaneios.find(x => x.id === romaneioId);
  const e = r && state.entregas.find(x => x.id === r.entregaId);
  if (!r || !e) return;
  const btn = document.getElementById("btnBaixarRomaneioPdf");
  const rotuloOriginal = btn.textContent;
  btn.disabled = true;
  try {
    let assinaturaUrl = null;
    if (r.assinaturaPath) {
      const { data, error } = await sb.storage.from(ROMANEIO_BUCKET).createSignedUrl(r.assinaturaPath, 60);
      if (!error && data) assinaturaUrl = data.signedUrl;
    }
    const area = document.getElementById("reportPrintArea");
    document.body.classList.remove("imprimindo-doc"); // caso a impressão do catálogo/romaneio tenha sido interrompida
    document.body.classList.add("imprimindo-doc");
    area.innerHTML = buildRomaneioPrintHtml(r, e, assinaturaUrl);
    // mesmo teto de 10s do Catálogo: aba em segundo plano pode segurar o decode() indefinidamente,
    // e a impressão não pode ficar presa esperando (achado em revisão -- aqui não tinha teto nenhum)
    const esperaLimite = new Promise(resolve => setTimeout(resolve, 10000));
    await Promise.race([
      Promise.all([...area.querySelectorAll("img")].map(img => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()))),
      esperaLimite
    ]);
    window.addEventListener("afterprint", limparImpressaoRomaneio, { once: true });
    window.print();
  } catch (err) {
    console.error("Erro ao gerar o PDF do romaneio:", err);
    limparImpressaoRomaneio();
    toast("Não foi possível gerar o PDF do romaneio: " + (err.message || err));
  } finally {
    btn.disabled = false;
    btn.textContent = rotuloOriginal;
  }
}

/* ---- flecha "Fretes" -> mostra/esconde "Coleta" aninhada no menu ---- */

const FRETES_COLETA_KEY = "torun_fretes_coleta_recolhido_v1";
const CLIENTES_PRECAD_KEY = "torun_clientes_precadastro_recolhido_v1";
function initNavSubToggle(grupoId, toggleId, chave, nome) {
  const grupo = document.getElementById(grupoId);
  const toggle = document.getElementById(toggleId);
  let recolhidoSalvo = false;
  try { recolhidoSalvo = localStorage.getItem(chave) === "1"; } catch (e) {}
  if (recolhidoSalvo) {
    grupo.classList.add("recolhido");
    toggle.setAttribute("aria-expanded", "false");
    toggle.title = "Mostrar " + nome;
  }
  toggle.addEventListener("click", () => {
    const recolhido = grupo.classList.toggle("recolhido");
    toggle.setAttribute("aria-expanded", String(!recolhido));
    toggle.title = (recolhido ? "Mostrar " : "Ocultar ") + nome;
    try { localStorage.setItem(chave, recolhido ? "1" : "0"); } catch (e) {}
  });
}
function initFretesColetaToggle() {
  initNavSubToggle("navFretesGrupo", "btnToggleColeta", FRETES_COLETA_KEY, "Coleta");
  initNavSubToggle("navClientesGrupo", "btnTogglePrecadastro", CLIENTES_PRECAD_KEY, "Pré-cadastro");
}

/* ---------------- render: ENTREGAS (KANBAN) ---------------- */

const ETAPAS_PEDIDO = [
  "PRE_VENDA", "ENTRADA", "ANALISE_CREDITO", "AUTORIZACAO_GERENCIA", "AGUARDANDO_PAGAMENTO", "VALIDACAO_TRANSPORTE",
  "FATURAMENTO", "SEPARACAO", "AGUARDANDO_COLETA", "COLETA", "RASTREIO", "FINALIZADOS"
];
let editingPedidoId = null;
let editingPedidoUpdatedAt = null;
let editingPedidoCteStatus = "aguardando";

function pedidoCamposFaltando(p) {
  const faltando = [];
  if (!p.numeroNF) faltando.push("Nº NF");
  if (!p.numeroPedido) faltando.push("Nº do pedido");
  if (!p.data) faltando.push("Data do pedido");
  if (!p.cliente) faltando.push("Cliente");
  if (!p.vendedor) faltando.push("Representante");
  if (!p.destino) faltando.push("Destino");
  if (!p.transportadora) faltando.push("Transportadora");
  if (!p.itens || p.itens.length === 0) faltando.push("Medidas do pedido");
  if (!p.dataPrevista) faltando.push("Previsão de entrega");
  if (!p.dataEntrega) faltando.push("Data de entrega");
  return faltando;
}

function iniciaisNome(nome) {
  const p = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

// Só na Pré-venda (a baixa ainda não aconteceu): o que o pedido deixa de saldo em cada medida.
// "zera" = saldo - pedido <= 0 (se ficar negativo, diz quanto falta); "baixo" = sobra abaixo do limite de estoque baixo.
function avisosEstoquePedido(e, saldoDe) {
  const porCodigo = {};
  (e.itens || []).forEach(it => {
    if (it.codigo && getProduto(it.codigo)) porCodigo[it.codigo] = (porCodigo[it.codigo] || 0) + (Number(it.quantidade) || 0);
  });
  const res = {};
  Object.keys(porCodigo).forEach(cod => {
    const restante = saldoDe(cod) - porCodigo[cod];
    if (restante < 0) res[cod] = { nivel: "falta", falta: -restante };
    else if (restante === 0) res[cod] = { nivel: "zera" };
    else if (restante < ESTOQUE_BAIXO_LIMITE) res[cod] = { nivel: "baixo", restam: restante };
  });
  return res;
}

// Valores de um item de pedido (card do Kanban e pedido aberto): unitário da tabela, desconto, valor sugerido
// (o que o representante negociou) e, no pedido aberto, o total do item. Itens sem valor não mostram nada.
function valoresItemEntregaHtml(it, comTotal) {
  if (it.valorUnitario == null) return "";
  const qtd = Number(it.quantidade) || 0;
  const sug = it.valorSugerido > 0 ? it.valorSugerido : (qtd > 0 ? (it.valorTotal || 0) / qtd : null);
  const desc = Number(it.desconto) || 0;
  const descTxt = (desc < 0 ? "+" : desc > 0 ? "−" : "") + Math.abs(desc).toFixed(2).replace(".", ",") + "%";
  const campos = [
    ["Unitário", formatMoney(it.valorUnitario)],
    ["Desconto", `<span class="kc-desc">${descTxt}</span>`],
    ["Sugerido", sug != null ? formatMoney(sug) : "—"]
  ];
  if (comTotal) campos.push(["Total", formatMoney(it.valorTotal || 0)]);
  return `<div class="kc-vals kc-vals-${campos.length}">${campos.map(([l, v]) => `<div><small>${l}</small><span>${v}</span></div>`).join("")}</div>`;
}

// selo de crédito no card: pedido em análise (quanto excede), negado (voltou ao representante) ou aprovado
function creditoTagCardHtml(e) {
  if (e.creditoStatus === "em_analise") return `<div class="kc-cred analise">Em análise de crédito${e.creditoExcede ? " · excede " + formatMoney(e.creditoExcede) : ""}</div>`;
  if (e.creditoStatus === "negado") return `<div class="kc-cred ruim">Crédito negado · aguardando o representante</div>`;
  if (e.creditoStatus === "aprovado") return `<div class="kc-cred ok">Crédito aprovado</div>`;
  if (e.creditoStatus === "majorado") return `<div class="kc-cred ok">Limite majorado e aprovado</div>`;
  return "";
}

// CNPJ/CPF do cliente, puxado do cadastro pelo nome; vazio se o cliente não tem documento
function docClienteCardHtml(nome) {
  const c = nome ? getCliente(nome) : null;
  const bruto = c && c.documento ? String(c.documento).trim() : "";
  if (!bruto) return "";
  const d = bruto.replace(/\D/g, "");
  let txt = bruto, rotulo = "";
  if (d.length === 14) { rotulo = "CNPJ"; txt = d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5"); }
  else if (d.length === 11) { rotulo = "CPF"; txt = d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4"); }
  return `<div class="kc-doc">${rotulo ? rotulo + " " : ""}${escapeHtml(txt)}</div>`;
}

function cardEntregaHtml(e, etapa, saldoDe) {
  const itens = e.itens || [];
  const temValores = itens.some(it => it.valorUnitario != null);
  const totalPedido = temValores ? itens.reduce((a, it) => a + (it.valorTotal || 0), 0) : 0;
  const totalPneus = itens.reduce((a, it) => a + (Number(it.quantidade) || 0), 0);
  const ehRep = e.origem === "representante";
  const avisos = etapa === "PRE_VENDA" ? avisosEstoquePedido(e, saldoDe) : {};

  // peso e cubagem: por medida (linha do item) e total do pedido
  const resumoPC = resumoPesoCubagemEntrega(itens);
  const pcPorMedida = {};
  resumoPC.linhas.forEach(l => { pcPorMedida[l.medida] = l; });

  const itensHtml = itens.map(it => {
    const prod = getProduto(it.codigo);
    const av = avisos[it.codigo];
    const pc = pcPorMedida[prod ? prod.medida : it.codigo];
    const pcHtml = !pc ? "" : pc.semDados
      ? `<div class="kc-pc sem">sem peso/cubagem cadastrados</div>`
      : `<div class="kc-pc">${fmtPesoKg(pc.peso)} · ${fmtCubM3(pc.cub)}</div>`;
    return `
      <li class="kc-item">
        <span class="kc-qtd">${fmt(it.quantidade)}×</span>
        <div class="kc-item-desc">
          <div class="kc-medida">${escapeHtml(prod ? prod.medida : "(produto removido)")}</div>
          <div class="kc-item-sub">
            <span>${escapeHtml(it.codigo)}</span>
          </div>
          ${valoresItemEntregaHtml(it, false)}
          ${pcHtml}
          ${av ? (av.nivel === "falta"
            ? `<div class="kc-aviso zera">▲ Estoque insuficiente · faltam ${fmt(av.falta)} un.</div>`
            : av.nivel === "zera"
            ? `<div class="kc-aviso zera">▲ Este pedido zera o estoque da medida</div>`
            : `<div class="kc-aviso baixo">▲ Deixa o estoque baixo · restam ${fmt(av.restam)} un.</div>`) : ""}
        </div>
      </li>
    `;
  }).join("");

  // última alteração do pedido (o sistema não guarda a data em que entrou na etapa)
  let idadeHtml = "";
  if (e.updatedAt && etapa !== "FINALIZADOS") {
    const dias = Math.max(0, Math.floor((Date.now() - new Date(e.updatedAt).getTime()) / 86400000));
    const txt = dias === 0 ? "alterado hoje" : dias === 1 ? "alterado há 1 dia" : `alterado há ${dias} dias`;
    idadeHtml = `<span class="kc-idade${dias >= 5 ? " alerta" : ""}" title="Última alteração: ${escapeHtml(new Date(e.updatedAt).toLocaleString("pt-BR"))}">${txt}</span>`;
  }

  const contaAviso = nivel => Object.values(avisos).filter(a => a.nivel === nivel).length;
  const qtdFalta = contaAviso("falta"), qtdZera = contaAviso("zera"), qtdBaixo = contaAviso("baixo");
  const itensTxt = n => `${n} ${n > 1 ? "itens" : "item"}`;
  const resumoEstoque = [
    qtdFalta ? `${itensTxt(qtdFalta)} sem estoque suficiente` : "",
    qtdZera ? `${itensTxt(qtdZera)} ${qtdZera > 1 ? "zeram" : "zera"} o estoque` : "",
    qtdBaixo ? `${itensTxt(qtdBaixo)} ${qtdBaixo > 1 ? "ficam" : "fica"} com estoque baixo` : ""
  ].filter(Boolean).join(" · ");

  const pagamento = (PagamentoDividido.dividido(e.divisaoPagamento) ? e.divisaoPagamento.map(p => p.forma_pagamento).join(" + ") : e.formaPagamento) || e.condicaoPagamento || e.tabelaPrecoCondicao || "";
  const frete = e.condicaoFrete || "";
  const transportadora = e.transportadora || "";
  const local = e.destino ? `📍 ${escapeHtml(e.destino)}` : "";
  const temTabela = e.tabelaPrecoRegiao || e.tabelaPrecoTipoCliente || e.tabelaPrecoCondicao || e.condicaoParcelamento;
  const tabelaHtml = temTabela ? `
    <div class="kc-tabela">
      <span><small>Tabela</small><b>${escapeHtml([e.tabelaPrecoRegiao, TIPO_CLIENTE_LABEL[e.tabelaPrecoTipoCliente], e.tabelaPrecoCondicao].map(v => v || "—").join(" · "))}</b></span>
      <span>Condição de parcelamento: <b class="mono">${escapeHtml(e.condicaoParcelamento || "—")}</b></span>
    </div>` : "";

  return `
    <div class="kanban-card kc${ehRep ? " kc-rep" : ""}" data-id="${e.id}">
      <div class="kc-topo"><span class="kc-num">${escapeHtml(e.numeroNF || e.numeroPedido || "Sem NF")}</span>${idadeHtml}</div>
      <div class="kc-cliente">${escapeHtml(e.cliente || "(sem cliente)")}</div>
      ${docClienteCardHtml(e.cliente)}
      ${creditoTagCardHtml(e)}
      ${(e.vendedor || e.data || ehRep) ? `
        <div class="kc-quem">
          ${e.vendedor ? `<span class="kc-av">${escapeHtml(iniciaisNome(e.vendedor))}</span><span>${escapeHtml(e.vendedor)}</span>` : ""}
          ${e.data ? `<span class="kc-sep">·</span><span>${formatDateBR(e.data)}</span>` : ""}
          ${ehRep ? `<span class="kc-rep-chip">Representante</span>` : ""}
        </div>` : ""}
      ${itens.length ? `<ul class="kc-itens">${itensHtml}</ul>` : ""}
      ${itens.length ? (resumoPC.parcial
        ? `<div class="kc-pc-total parcial"><span>Parcial: <b>${fmtPesoKg(resumoPC.peso)}</b> · <b>${fmtCubM3(resumoPC.cub)}</b></span><span>falta medida</span></div>`
        : `<div class="kc-pc-total"><span><span class="lbl">Peso total</span> <b>${fmtPesoKg(resumoPC.peso)}</b></span><span><span class="lbl">Cubagem total</span> <b>${fmtCubM3(resumoPC.cub)}</b></span></div>`) : ""}
      ${temValores ? `<div class="kc-total"><span>Total${itens.length > 1 ? ` · ${fmt(totalPneus)} pneus` : ""}</span><b>${formatMoney(totalPedido)}</b></div>` : ""}
      ${(pagamento || frete || transportadora) ? `
        <div class="kc-cond">
          ${pagamento ? `<div><small>Pagamento</small><span>${escapeHtml(pagamento)}</span></div>` : ""}
          ${frete ? `<div><small>Frete</small><span>${escapeHtml(frete)}</span></div>` : ""}
          ${transportadora ? `<div><small>Transportadora</small><span>${escapeHtml(transportadora)}</span></div>` : ""}
        </div>` : ""}
      ${tabelaHtml}
      ${local ? `<div class="kc-local">${local}</div>` : ""}
      <div class="kc-rodape">
        ${e.reserva ? `<span class="kanban-card-tag reserva">RESERVA</span>` : ""}
        <span class="kanban-card-tag cte ${(e.cteStatus || "aguardando").replace("_", "-")}">${CTE_STATUS_LABEL[e.cteStatus] || CTE_STATUS_LABEL.aguardando}</span>
        ${e.dataPrevista ? `<span class="kanban-card-tag">Prev. ${formatDateBR(e.dataPrevista)}</span>` : ""}
        ${e.dataEntrega ? `<span class="kanban-card-tag entregue">Entregue ${formatDateBR(e.dataEntrega)}</span>` : ""}
        ${e.anexos && e.anexos.length ? `<span class="kanban-card-tag">${e.anexos.length} anexo${e.anexos.length > 1 ? "s" : ""}</span>` : ""}
        ${resumoEstoque ? `<span class="kc-resumo-estoque">${resumoEstoque}</span>` : ""}
      </div>
    </div>
  `;
}

// coluna Finalizados: maior número de nota em cima; sem nota vai pro fim
function ordenarPorNota(lista, nota) {
  const num = x => parseInt(String(nota(x) || "").replace(/\D/g, ""), 10) || 0;
  return lista.slice().sort((a, b) => num(b) - num(a));
}

function renderEntregas() {
  const search =(document.getElementById("entregaSearch").value || "").trim().toLowerCase();
  let rows = state.entregas.filter(e => e.reservaStatus !== "pendente" && e.reservaStatus !== "estornada" && !e.cancelado && etapaVisivel(e.etapa));
  if (search) {
    rows = rows.filter(e => [e.numeroNF, e.numeroPedido, e.cliente, e.transportadora].join(" ").toLowerCase().includes(search));
  }

  document.getElementById("entregaEmpty").style.display = state.entregas.length === 0 ? "block" : "none";

  // saldo de cada medida calculado uma vez por desenho do quadro (os avisos de estoque da Pré-venda usam)
  const saldoCache = {};
  const saldoDe = cod => (cod in saldoCache) ? saldoCache[cod] : (saldoCache[cod] = computeProdutoTotais(cod).saldo);

  ETAPAS_PEDIDO.forEach(etapa => {
    const col = document.getElementById("col" + etapa);
    // usuário com etapas restritas: só as liberadas aparecem; a seguinte à última aparece vazia ("só envio"),
    // pra ele conseguir arrastar o pedido pra lá
    const soEnvio = !etapaVisivel(etapa) && etapaDestinoPermitida(etapa);
    const colunaEl = col.closest(".kanban-col");
    colunaEl.style.display = (etapaVisivel(etapa) || soEnvio) ? "" : "none";
    colunaEl.classList.toggle("so-envio", soEnvio);
    let itens = rows.filter(e => e.etapa === etapa);
    if (etapa === "FINALIZADOS") itens = ordenarPorNota(itens, e => e.numeroNF);
    document.getElementById("count" + etapa).textContent = soEnvio ? "→" : itens.length;
    col.innerHTML = itens.map(e => cardEntregaHtml(e, etapa, saldoDe)).join("");
  });

  document.querySelectorAll(".kanban-card").forEach(card => {
    card.addEventListener("click", () => openPedidoModal(card.dataset.id));
  });
}

function podeTirarDeAutorizacaoGerencia() {
  return currentUserIsAdmin || currentUserPodeAutorizarGerencia;
}

// Cobre dois casos: (1) tirar o pedido de "Autorização de Gerência" pra qualquer outra etapa,
// e (2) pular a etapa inteira -- ir direto de antes dela (Pré-venda/Entrada) pra depois
// (Análise de Crédito em diante) sem passar por ela.
function movimentoExigeAutorizacaoGerencia(etapaOrigem, etapaDestino) {
  if (etapaOrigem === etapaDestino) return false;
  if (etapaOrigem === "AUTORIZACAO_GERENCIA") return true;
  const idxAG = ETAPAS_PEDIDO.indexOf("AUTORIZACAO_GERENCIA");
  const idxOrigem = ETAPAS_PEDIDO.indexOf(etapaOrigem);
  const idxDestino = ETAPAS_PEDIDO.indexOf(etapaDestino);
  if (idxAG === -1 || idxOrigem === -1 || idxDestino === -1) return false;
  return idxOrigem < idxAG && idxDestino > idxAG;
}

function initKanbanDrag() {
  ETAPAS_PEDIDO.forEach(etapa => {
    const col = document.getElementById("col" + etapa);
    Sortable.create(col, {
      group: "kanban",
      animation: 150,
      disabled: currentUserRole === "viewer",
      onEnd: async (evt) => {
        const id = evt.item.dataset.id;
        const novaEtapa = evt.to.dataset.etapa;
        const antigaEtapa = evt.from.dataset.etapa;
        if (novaEtapa === antigaEtapa) return;
        const alvo = state.entregas.find(x => x.id === id);
        if (!alvo) return;
        if (!etapaDestinoPermitida(novaEtapa)) {
          toast("Você só pode mover pedidos entre as etapas liberadas pra você.");
          renderEntregas();
          return;
        }
        if (movimentoExigeAutorizacaoGerencia(antigaEtapa, novaEtapa) && !podeTirarDeAutorizacaoGerencia()) {
          toast("Só um usuário autorizado pode mover esse pedido pra depois de Pedido confirmado.");
          renderEntregas();
          return;
        }
        if (novaEtapa === "FINALIZADOS") {
          const faltando = pedidoCamposFaltando(alvo);
          if (faltando.length > 0) {
            toast(`Preencha antes de finalizar (abra o card): ${faltando.join(", ")}.`);
            renderEntregas();
            return;
          }
        }
        const identificacao = alvo.numeroNF || alvo.numeroPedido || "—";
        const ok = await confirmModal(
          "Mudar etapa do pedido?",
          `Tem certeza que deseja mudar o pedido ${identificacao} para "${ETAPA_LABEL[novaEtapa] || novaEtapa}"?`
        );
        if (!ok) { renderEntregas(); return; }

        const etapaAnterior = alvo.etapa;
        alvo.etapa = novaEtapa;
        // .select().single() pra atualizar updatedAt local -- sem isso, editar esse
        // mesmo pedido pelo modal logo em seguida (antes do realtime chegar) achava
        // conflito de edição por engano contra a própria ação do usuário (achado em
        // revisão, mesma causa corrigida nas ações rápidas de Frete).
        const { data: rowAtualizada, error } = await sb.from("entregas").update({ etapa: novaEtapa }).eq("id", id).select().single();
        if (error) {
          alvo.etapa = etapaAnterior;
          toast("Erro ao mover pedido: " + error.message);
          renderEntregas();
          return;
        }
        if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at;
        await registrarLog("entregas", id, "edicao", "Ação automática",
          `Pedido ${alvo.numeroNF || alvo.numeroPedido || "—"} movido de ${ETAPA_LABEL[etapaAnterior] || etapaAnterior} para ${ETAPA_LABEL[novaEtapa] || novaEtapa}`);
        renderEntregas();
      }
    });
  });
}

function renderCteToggle() {
  const btn = document.getElementById("pedCteToggle");
  btn.dataset.cteStatus = editingPedidoCteStatus;
  btn.textContent = CTE_STATUS_LABEL[editingPedidoCteStatus] || CTE_STATUS_LABEL.aguardando;
  btn.classList.remove("recebido", "cliente-retira");
  if (editingPedidoCteStatus === "recebido") btn.classList.add("recebido");
  if (editingPedidoCteStatus === "cliente_retira") btn.classList.add("cliente-retira");
}

// Bloco "Tabela e pagamento" da janela do pedido: mesmas listas do portal do representante.
// Valor já gravado que não está na lista (ex.: região antiga) entra como opção extra pra não ser apagado ao salvar.
function preencherTabelaPagamentoPedido(e) {
  const monta = (id, opcoes, atual) => {
    const sel = document.getElementById(id);
    const lista = [["", "—"], ...opcoes];
    if (atual && !lista.some(([v]) => v === atual)) lista.push([atual, atual]);
    sel.innerHTML = lista.map(([v, t]) => `<option value="${escapeAttr(v)}">${escapeHtml(t)}</option>`).join("");
    sel.value = atual || "";
  };
  monta("pedTabelaRegiao", CATALOGO_REGIOES_FILTRO.map(r => [r, r]), e && e.tabelaPrecoRegiao);
  monta("pedTabelaTipoCliente", TIPO_CLIENTE_OPCOES.map(t => [t, TIPO_CLIENTE_LABEL[t]]), e && e.tabelaPrecoTipoCliente);
  monta("pedTabelaCondicao", CATALOGO_CONDICOES.map(c => [c, c]), e && e.tabelaPrecoCondicao);
}

let pagamentoPedidoModal = null;
function blocoPagamentoPedido() {
  if (!pagamentoPedidoModal) {
    const form = document.getElementById("formPedido");
    pagamentoPedidoModal = PagamentoDividido.criar(document.getElementById("pedPagamento"), {
      titulo: "Condição de pagamento (opcional)", total: totalPedidoModal
    });
    // quantidade ou medida mudou: o total das formas é conferido de novo
    const conferir = ev => { if (ev.target.closest("#pedItens")) pagamentoPedidoModal.atualizar(); };
    form.addEventListener("input", conferir);
    form.addEventListener("change", conferir);
    form.addEventListener("click", ev => { if (ev.target.closest("#pedItens .item-remove")) setTimeout(pagamentoPedidoModal.atualizar, 0); });
  }
  return pagamentoPedidoModal;
}

// total do pedido aberto na janela, com os valores dos itens originais (mesma conta do salvar)
function totalPedidoModal() {
  const originais = editingPedidoId ? [...((state.entregas.find(x => x.id === editingPedidoId) || {}).itens || [])] : [];
  let total = 0;
  document.querySelectorAll("#pedItens .item-row").forEach(row => {
    const codigo = row.querySelector(".item-produto").value;
    const qtd = parseInt(row.querySelector(".item-qtd").value, 10) || 0;
    const i = originais.findIndex(it => it.codigo === codigo);
    if (i === -1) return;
    const [o] = originais.splice(i, 1);
    total += o.valorUnitario != null && qtd !== o.quantidade
      ? qtd * o.valorUnitario * (1 - (o.desconto || 0) / 100)
      : Number(o.valorTotal) || (Number(o.quantidade) * Number(o.valorUnitario)) || 0;
  });
  return Math.round(total * 100) / 100;
}

function openPedidoModal(id) {
  // etapas restritas: só abre pedido de etapa liberada (cobre card, busca do topo e sino) e não cria pedido novo
  if (currentUserVisibleEtapas) {
    if (!id) { toast("Seu acesso não permite criar pedidos."); return; }
    if (!pedidoVisivelPorId(id)) { toast("Você não tem acesso a esse pedido."); return; }
  }
  editingPedidoId = id || null;

  if (id) {
    const e = state.entregas.find(x => x.id === id);
    if (!e) return;
    editingPedidoUpdatedAt = e.updatedAt;
    document.getElementById("pedidoModalTitle").textContent = "Editar pedido";
    document.getElementById("pedNF").value = e.numeroNF || "";
    document.getElementById("pedNumero").value = e.numeroPedido || "";
    document.getElementById("pedData").value = e.data || "";
    document.getElementById("pedCliente").value = e.cliente || "";
    preencherVendedorSelect(document.getElementById("pedVendedor"), e.vendedor || "");
    document.getElementById("pedDestino").value = e.destino || ""; delete document.getElementById("pedDestino").dataset.auto;
    document.getElementById("pedTransportadora").value = e.transportadora || "";
    document.getElementById("pedEtapa").value = e.etapa;
    document.getElementById("pedDataPrevista").value = e.dataPrevista || "";
    document.getElementById("pedDataEntrega").value = e.dataEntrega || "";
    editingPedidoCteStatus = e.cteStatus || "aguardando";
    renderCteToggle();
    document.getElementById("pedObs").value = e.obs || "";

    const container = document.getElementById("pedItens");
    container.innerHTML = "";
    (e.itens || []).forEach(it => {
      const row = createItemRow("pedItens", true);
      container.appendChild(row);
      if (it.codigo) row.querySelector(".item-produto").value = it.codigo;
      if (it.quantidade) row.querySelector(".item-qtd").value = it.quantidade;
      if (it.processo) row.querySelector(".item-processo").value = it.processo;
      if (it.valorUnitario != null) {
        const valores = document.createElement("div");
        valores.className = "ped-item-valores";
        valores.innerHTML = valoresItemEntregaHtml(it, true);
        row.appendChild(valores);
      }
    });
    updateItemRemoveVisibility("pedItens");

    const totalEl = document.getElementById("pedItensTotal");
    const temValores = (e.itens || []).some(it => it.valorUnitario != null);
    if (temValores) {
      const total = (e.itens || []).reduce((a, it) => a + (it.valorTotal || 0), 0);
      totalEl.textContent = `Total do pedido: ${formatMoney(total)}`;
      totalEl.style.display = "block";
    } else {
      totalEl.style.display = "none";
    }

    preencherTabelaPagamentoPedido(e);
    document.getElementById("pedFormaPagamentoBox").style.display = "";
    blocoPagamentoPedido().definir(e.formaPagamento, e.condicaoParcelamento, e.divisaoPagamento);
    document.getElementById("pedCondicaoPagamento").value = e.condicaoPagamento || "";
    document.getElementById("pedPrazoPagamento").value = e.prazoPagamento || "";

    document.getElementById("btnExcluirPedido").style.display = e.etapa === "PRE_VENDA" ? "inline-block" : "none";
    document.getElementById("btnCancelarPedido").style.display = (e.etapa !== "PRE_VENDA" && !e.cancelado) ? "inline-block" : "none";
  } else {
    editingPedidoUpdatedAt = null;
    document.getElementById("pedidoModalTitle").textContent = "Novo pedido";
    document.getElementById("formPedido").reset();
    delete document.getElementById("pedDestino").dataset.auto;
    preencherVendedorSelect(document.getElementById("pedVendedor"), "");
    document.getElementById("pedData").value = todayISO();
    document.getElementById("pedEtapa").value = "ENTRADA";
    document.getElementById("pedItens").innerHTML = "";
    document.getElementById("pedItensTotal").style.display = "none";
    document.getElementById("pedPesoCubagem").innerHTML = "";
    document.getElementById("pedFormaPagamentoBox").style.display = "none";
    preencherTabelaPagamentoPedido(null);
    blocoPagamentoPedido().definir("", "", null);
    editingPedidoCteStatus = "aguardando";
    renderCteToggle();
    document.getElementById("btnExcluirPedido").style.display = "none";
    document.getElementById("btnCancelarPedido").style.display = "none";
  }

  // só as etapas pra onde esse usuário pode mandar o pedido ficam selecionáveis
  document.querySelectorAll("#pedEtapa option").forEach(o => { o.disabled = !etapaDestinoPermitida(o.value); });
  renderCreditoPedidoModal(id ? state.entregas.find(x => x.id === id) : null);
  renderAnexosPedido();
  renderRastreioPedido();
  document.getElementById("pedidoModalOverlay").classList.add("show");
  const obsEl = document.getElementById("pedObs");
  if (!obsEl.dataset.auto) { obsEl.dataset.auto = "1"; obsEl.addEventListener("input", () => ajustarAlturaObsPedido()); }
  ajustarAlturaObsPedido();
}

// a observação do pedido cresce conforme o texto (mínimo de 3 linhas)
function ajustarAlturaObsPedido() {
  const el = document.getElementById("pedObs");
  el.style.height = "auto";
  el.style.height = Math.max(el.scrollHeight + 2, 84) + "px";
}

/* ---------------- análise de crédito do pedido (decisão do financeiro) ---------------- */
// Pedido de boleto do representante acima do disponível cai em ANALISE_CREDITO (trava do banco,
// sql/credito_analise_pedido.sql). Aqui o financeiro aprova, aprova majorando o limite, ou nega com motivo.
// A decisão é uma função do banco (decidir_credito_pedido).

// Motivos de declínio de proposta (portal do representante) e de negação de crédito. O padrão abaixo é o que o código sempre teve e
// vale quando o banco ainda não tem as listas; com as linhas de listas_opcoes (sql/listas_opcoes_motivos.sql), quem manda é a
// tabela, editada em Administração > Listas e opções. "Outro" é fixo e fica sempre no fim. O motivo escolhido é gravado como texto
// na proposta ou no pedido; renomear na lista não muda o que já está gravado (histórico).
const MOTIVOS_DECLINIO_PADRAO = ["Preço acima do mercado", "Cliente desistiu", "Comprou de outro fornecedor", "Prazo de entrega", "Condição de pagamento", "Sem estoque da medida", "Outro"];
const CREDITO_MOTIVOS_NEGA_PADRAO = ["Limite insuficiente para o histórico do cliente", "Títulos em atraso", "Documentação incompleta", "Outro"];
let MOTIVOS_DECLINIO_OPCOES = [];    // a lista completa (com desativados): é o que a Administração edita
let CREDITO_MOTIVOS_NEGA_OPCOES = [];
let CREDITO_MOTIVOS_NEGA = [];       // só os ativos, na ordem da lista: o que o financeiro escolhe ao negar um crédito
// linhas = registros de listas_opcoes (de qualquer lista). Sem o "Outro" fixo da lista, o banco não é confiável (SQL não rodado) e vale o padrão.
function motivosOpcoes(linhas, lista, padrao) {
  const doBanco = (Array.isArray(linhas) ? linhas : []).filter(l => l.lista === lista).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  if (!doBanco.some(l => l.fixo && l.valor === "Outro")) return padrao.map((v, i) => ({ valor: v, ordem: v === "Outro" ? 900 : (i + 1) * 10, ativo: true, fixo: v === "Outro" }));
  return doBanco.map(l => ({ valor: l.valor, ordem: l.ordem || 0, ativo: l.fixo ? true : l.ativo !== false, fixo: !!l.fixo }));
}
function motivosListasAplicar(linhas) {
  MOTIVOS_DECLINIO_OPCOES = motivosOpcoes(linhas, "motivo_declinio", MOTIVOS_DECLINIO_PADRAO);
  CREDITO_MOTIVOS_NEGA_OPCOES = motivosOpcoes(linhas, "motivo_negacao_credito", CREDITO_MOTIVOS_NEGA_PADRAO);
  CREDITO_MOTIVOS_NEGA = CREDITO_MOTIVOS_NEGA_OPCOES.filter(o => o.ativo).map(o => o.valor);
}
motivosListasAplicar(null);
const CREDITO_EVENTO_ROTULO = { enviado: "Enviado para análise", aprovado: "Crédito aprovado", majorado: "Limite majorado e pedido aprovado", negado: "Crédito negado, pedido devolvido" };

function renderCreditoPedidoModal(e) {
  const bloco = document.getElementById("pedCreditoBloco");
  if (!bloco) return;
  if (!e || !e.creditoStatus) { bloco.style.display = "none"; return; }
  bloco.style.display = "flex";
  const selo = document.getElementById("pedCreditoSelo");
  const rotulo = { em_analise: ["Em análise", "analise"], aprovado: ["Aprovado", "ok"], majorado: ["Aprovado com majoração", "ok"], negado: ["Negado", "ruim"] }[e.creditoStatus];
  selo.textContent = rotulo[0]; selo.className = "ped-cred-selo " + rotulo[1];

  const c = getCliente(e.cliente);
  const stats = getClienteStats(e.cliente);
  const limite = c && c.limiteCredito != null ? c.limiteCredito : null;
  const comprometido = stats.saldoEmAberto + stats.pedidosNaoFaturados;
  const pendente = e.creditoStatus === "em_analise";
  document.getElementById("pedCreditoNums").innerHTML = [
    ["Limite atual", limite != null ? formatMoney(limite) : "Não liberado"],
    [pendente ? "Comprometido com este pedido" : "Comprometido hoje", formatMoney(comprometido)],
    [pendente ? "Excede" : "Excedia", formatMoney(pendente && limite != null ? Math.max(0, comprometido - limite) : (e.creditoExcede || 0))],
    ["Análise vale até", c && c.validadeAnaliseCredito ? formatDateBR(c.validadeAnaliseCredito) : "—"]
  ].map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join("");

  const decisao = document.getElementById("pedCreditoDecisao");
  const podeDecidir = pendente && currentUserRole === "editor";
  decisao.style.display = podeDecidir ? "flex" : "none";
  const resumo = document.getElementById("pedCreditoResumo");
  resumo.textContent = pendente
    ? (podeDecidir ? "O representante está aguardando a resposta. Ele é avisado no portal." : "Aguardando a decisão de quem edita pedidos.")
    : (e.creditoDecididoPor ? `Decidido por ${e.creditoDecididoPor}${e.creditoDecididoEm ? " em " + new Date(e.creditoDecididoEm).toLocaleString("pt-BR") : ""}.` : "");
  if (podeDecidir) {
    document.querySelector('input[name="pedCredDec"][value="aprovado"]').checked = true;
    document.getElementById("pedCredLimite").value = limite != null ? Math.ceil(Math.max(limite, comprometido)) : Math.ceil(comprometido);
    const ano = new Date(); ano.setFullYear(ano.getFullYear() + 1);
    document.getElementById("pedCredValidade").value = ano.toISOString().slice(0, 10);
    document.getElementById("pedCredMotivo").innerHTML = CREDITO_MOTIVOS_NEGA.map(m => `<option>${escapeHtml(m)}</option>`).join("");
    document.getElementById("pedCredObs").value = "";
    atualizarCamposDecisaoCredito();
  }
  carregarHistoricoCreditoPedido(e.id);
}

function atualizarCamposDecisaoCredito() {
  const dec = (document.querySelector('input[name="pedCredDec"]:checked') || {}).value;
  document.getElementById("pedCredCamposMajorar").style.display = dec === "majorado" ? "grid" : "none";
  document.getElementById("pedCredCamposNegar").style.display = dec === "negado" ? "grid" : "none";
  document.getElementById("pedCredObsLabel").textContent = dec === "negado" ? "Explicação para o representante (obrigatória)" : "Observação (opcional)";
}

async function carregarHistoricoCreditoPedido(entregaId) {
  const el = document.getElementById("pedCreditoHist");
  el.innerHTML = "";
  const { data, error } = await sb.from("credito_pedido_eventos").select("*").eq("entrega_id", entregaId).order("created_at");
  if (error || editingPedidoId !== entregaId) return;
  el.innerHTML = (data || []).map(ev => {
    const det = [
      ev.evento === "enviado" && ev.excede ? "excede " + formatMoney(ev.excede) : "",
      ev.evento === "majorado" ? `${ev.limite_anterior != null ? formatMoney(ev.limite_anterior) : "—"} para ${formatMoney(ev.limite_novo)}, validade ${formatDateBR(ev.validade_nova)}` : "",
      ev.motivo || "", ev.observacao || ""
    ].filter(Boolean).join(" · ");
    return `<div><b>${CREDITO_EVENTO_ROTULO[ev.evento] || ev.evento}</b> <span class="muted">${new Date(ev.created_at).toLocaleString("pt-BR")}${ev.user_email ? " · " + escapeHtml(ev.user_email) : ""}</span>${det ? `<div class="muted">${escapeHtml(det)}</div>` : ""}</div>`;
  }).join("");
}

async function confirmarDecisaoCredito() {
  const e = state.entregas.find(x => x.id === editingPedidoId);
  if (!e) return;
  const dec = (document.querySelector('input[name="pedCredDec"]:checked') || {}).value;
  const obs = document.getElementById("pedCredObs").value.trim();
  const args = { p_entrega: e.id, p_decisao: dec, p_motivo: null, p_obs: obs || null, p_limite_novo: null, p_validade_nova: null };
  if (dec === "negado") {
    if (!obs) { toast("Explique o motivo para o representante antes de negar."); return; }
    args.p_motivo = document.getElementById("pedCredMotivo").value;
  }
  if (dec === "majorado") {
    const lim = parseFloat(document.getElementById("pedCredLimite").value);
    const val = document.getElementById("pedCredValidade").value;
    if (!(lim > 0) || !val) { toast("Informe o novo limite e a nova validade."); return; }
    args.p_limite_novo = lim; args.p_validade_nova = val;
  }
  const btn = document.getElementById("btnConfirmarCredito");
  btn.disabled = true;
  const { error } = await sb.rpc("decidir_credito_pedido", args);
  btn.disabled = false;
  if (error) { toast(error.message, 8000); return; }

  // o banco mudou etapa, status e (na majoração) o limite do cliente: traz de volta pro estado local
  const { data: linha } = await sb.from("entregas").select("*").eq("id", e.id).maybeSingle();
  if (linha) guardarNoEstado("entregas", "id", entregaFromRow(linha));
  if (dec === "majorado") {
    const c = getCliente(e.cliente);
    if (c) { c.limiteCredito = args.p_limite_novo; c.validadeAnaliseCredito = args.p_validade_nova; }
  }
  closePedidoModal();
  renderEntregas();
  if (typeof renderLimiteCredito === "function") renderLimiteCredito();
  const texto = { aprovado: "Crédito aprovado. O pedido seguiu para Pedido confirmado.", majorado: "Limite majorado e pedido aprovado.", negado: "Crédito negado. O pedido voltou para o representante." }[dec];

  toast(texto, 5000);
}

function initCreditoPedidoModal() {
  document.querySelectorAll('input[name="pedCredDec"]').forEach(r => r.addEventListener("change", atualizarCamposDecisaoCredito));
  document.getElementById("btnConfirmarCredito").addEventListener("click", confirmarDecisaoCredito);
}

function closePedidoModal() {
  document.getElementById("pedidoModalOverlay").classList.remove("show");
  editingPedidoId = null;
  editingPedidoUpdatedAt = null;
}

/* ---------------- anexos do pedido (Entregas) ---------------- */

const ANEXOS_BUCKET = "entregas-anexos";

function formatFileSize(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}

function renderAnexosPedido() {
  const hint = document.getElementById("pedAnexosHint");
  const btn = document.getElementById("btnAnexarArquivo");
  const list = document.getElementById("pedAnexosList");

  if (!editingPedidoId) {
    hint.style.display = "block";
    btn.style.display = "none";
    list.innerHTML = "";
    return;
  }
  hint.style.display = "none";
  btn.style.display = "";

  const alvo = state.entregas.find(x => x.id === editingPedidoId);
  const anexos = (alvo && alvo.anexos) || [];
  if (anexos.length === 0) {
    list.innerHTML = `<div class="muted" style="font-size:12px;">Nenhum arquivo anexado ainda.</div>`;
    return;
  }
  list.innerHTML = anexos.map(a => `
    <div class="anexo-row">
      <span class="anexo-nome" data-abriranexo="${escapeAttr(a.path)}">${escapeHtml(a.nome)}</span>
      <span class="anexo-tamanho">${formatFileSize(a.tamanho)}</span>
      <button type="button" class="btn small danger write-ui" data-removeranexo="${escapeAttr(a.path)}">✕</button>
    </div>
  `).join("");
  list.querySelectorAll("[data-abriranexo]").forEach(el => {
    el.addEventListener("click", () => abrirAnexoPedido(el.dataset.abriranexo));
  });
  list.querySelectorAll("[data-removeranexo]").forEach(btn2 => {
    btn2.addEventListener("click", () => removerAnexoPedido(btn2.dataset.removeranexo));
  });
}

function sanitizarNomeArquivo(nome) {
  const semAcentos = nome.normalize("NFKD").split("").filter(ch => ch.charCodeAt(0) < 128).join("");
  return semAcentos.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function uploadAnexoPedido(file) {
  if (!editingPedidoId) { toast("Salve o pedido antes de anexar arquivos."); return; }
  if (file.size > 10 * 1024 * 1024) { toast("Arquivo muito grande (máx. 10 MB)."); return; }

  const path = `${editingPedidoId}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(ANEXOS_BUCKET).upload(path, file);
  if (uploadError) { toast("Erro ao enviar arquivo: " + uploadError.message); return; }

  const alvo = state.entregas.find(x => x.id === editingPedidoId);
  const novosAnexos = [...((alvo && alvo.anexos) || []), {
    nome: file.name, path, tamanho: file.size,
    criadoEm: new Date().toISOString(), criadoPor: currentUser ? currentUser.email : null
  }];
  const { data: rowAtualizada, error } = await sb.from("entregas").update({ anexos: novosAnexos }).eq("id", editingPedidoId).select().single();
  if (error) { toast("Erro ao salvar anexo: " + error.message); return; }
  if (alvo) { alvo.anexos = novosAnexos; if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at; }

  await registrarLog("entregas", editingPedidoId, "edicao", "Ação automática",
    `Arquivo anexado ao pedido ${alvo ? (alvo.numeroNF || alvo.numeroPedido || "—") : editingPedidoId}: ${file.name}`);
  renderAnexosPedido();
  renderEntregas();
  toast("Arquivo anexado.");
}

async function removerAnexoPedido(path) {
  const alvo = state.entregas.find(x => x.id === editingPedidoId);
  if (!alvo) return;
  const anexo = (alvo.anexos || []).find(a => a.path === path);
  const motivo = await motivoModal("Remover anexo?", "Informe o motivo da remoção do arquivo.");
  if (!motivo) return;

  const { error: removeError } = await sb.storage.from(ANEXOS_BUCKET).remove([path]);
  if (removeError) { toast("Erro ao remover arquivo: " + removeError.message); return; }

  const novosAnexos = (alvo.anexos || []).filter(a => a.path !== path);
  const { data: rowAtualizada, error } = await sb.from("entregas").update({ anexos: novosAnexos }).eq("id", editingPedidoId).select().single();
  if (error) { toast("Erro ao salvar: " + error.message); return; }
  alvo.anexos = novosAnexos;
  if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at;

  await registrarLog("entregas", editingPedidoId, "exclusao", motivo,
    `Anexo removido do pedido ${alvo.numeroNF || alvo.numeroPedido || "—"}: ${anexo ? anexo.nome : path}`);
  renderAnexosPedido();
  renderEntregas();
  toast("Anexo removido.");
}

async function abrirAnexoPedido(path) {
  const { data, error } = await sb.storage.from(ANEXOS_BUCKET).createSignedUrl(path, 60);
  if (error) { toast("Erro ao abrir arquivo: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
}

/* ---------------- rastreio público (linha do tempo do pedido, Entregas) ---------------- */

const RASTREIO_ANEXOS_BUCKET = "rastreio-anexos";

function rastreioAnexoUrl(path) {
  return sb.storage.from(RASTREIO_ANEXOS_BUCKET).getPublicUrl(path).data.publicUrl;
}

function renderRastreioPedido() {
  const hint = document.getElementById("pedRastreioHint");
  const form = document.getElementById("pedRastreioForm");
  const list = document.getElementById("pedRastreioList");
  const linkBox = document.getElementById("pedRastreioLinkBox");
  const linkTexto = document.getElementById("pedRastreioLinkTexto");

  if (!editingPedidoId) {
    hint.style.display = "block";
    form.style.display = "none";
    linkBox.style.display = "none";
    list.innerHTML = "";
    document.getElementById("pedRastreioAnexoInput").value = "";
    document.getElementById("pedRastreioAnexoNome").style.display = "none";
    return;
  }
  hint.style.display = "none";
  form.style.display = "";

  const alvo = state.entregas.find(x => x.id === editingPedidoId);
  if (alvo && alvo.numeroNF) {
    linkBox.style.display = "";
    linkTexto.textContent = `${location.origin}/rastreio.html?nf=${encodeURIComponent(alvo.numeroNF)}`;
  } else {
    linkBox.style.display = "none";
  }

  const eventos = state.rastreio_eventos
    .filter(x => x.entregaId === editingPedidoId)
    .sort((a, b) => (b.ocorridoEm || "").localeCompare(a.ocorridoEm || ""));
  if (eventos.length === 0) {
    list.innerHTML = `<div class="muted" style="font-size:12px;">Nenhum evento lançado ainda.</div>`;
    return;
  }
  list.innerHTML = eventos.map(ev => `
    <div class="anexo-row">
      <span style="flex:1; min-width:0;">
        ${escapeHtml(ev.texto)}
        ${ev.anexoPath ? `<a href="${escapeAttr(rastreioAnexoUrl(ev.anexoPath))}" target="_blank" rel="noopener" class="nf-anexo-link" style="margin-left:6px;">${escapeHtml(ev.anexoNome || "anexo")}</a>` : ""}
      </span>
      <span class="anexo-tamanho mono">${ev.ocorridoEm ? new Date(ev.ocorridoEm).toLocaleString("pt-BR") : "—"}</span>
      <button type="button" class="btn small danger write-ui" data-removerrastreio="${escapeAttr(ev.id)}">✕</button>
    </div>
  `).join("");
  list.querySelectorAll("[data-removerrastreio]").forEach(btn => {
    btn.addEventListener("click", () => removerRastreioEvento(btn.dataset.removerrastreio));
  });
}

async function adicionarRastreioEvento() {
  if (!editingPedidoId) { toast("Salve o pedido antes de lançar um evento de rastreio."); return; }
  const input = document.getElementById("pedRastreioTexto");
  const dataInput = document.getElementById("pedRastreioData");
  const anexoInput = document.getElementById("pedRastreioAnexoInput");
  const anexoNomeEl = document.getElementById("pedRastreioAnexoNome");
  const texto = input.value.trim();
  if (!texto) { toast("Descreva o evento antes de adicionar."); return; }
  const ocorridoEm = dataInput.value ? new Date(dataInput.value).toISOString() : new Date().toISOString();

  let anexoPath = null, anexoNome = null;
  const file = anexoInput.files[0];
  if (file) {
    if (file.size > 10 * 1024 * 1024) { toast("Arquivo muito grande (máx. 10 MB)."); return; }
    anexoPath = `${editingPedidoId}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
    const { error: uploadError } = await sb.storage.from(RASTREIO_ANEXOS_BUCKET).upload(anexoPath, file);
    if (uploadError) { toast("Erro ao enviar anexo: " + uploadError.message); return; }
    anexoNome = file.name;
  }

  const { data, error } = await sb.from("rastreio_eventos").insert({
    entrega_id: editingPedidoId, texto, ocorrido_em: ocorridoEm,
    created_by: currentUser ? currentUser.id : null,
    anexo_path: anexoPath, anexo_nome: anexoNome
  }).select().single();
  if (error) { toast("Erro ao adicionar evento: " + error.message); return; }

  guardarNoEstado("rastreio_eventos", "id", rastreioEventoFromRow(data));
  const alvo = state.entregas.find(x => x.id === editingPedidoId);
  await registrarLog("rastreio_eventos", data.id, "edicao", "Ação automática",
    `Evento de rastreio adicionado — NF ${alvo ? (alvo.numeroNF || "—") : "—"}: ${texto}${anexoNome ? ` (anexo: ${anexoNome})` : ""}`);
  input.value = "";
  dataInput.value = "";
  anexoInput.value = "";
  anexoNomeEl.style.display = "none";
  toast("Evento adicionado.");
  renderRastreioPedido();
}

async function removerRastreioEvento(eventoId) {
  const ev = state.rastreio_eventos.find(x => x.id === eventoId);
  if (!ev) return;
  const motivo = await motivoModal("Remover evento de rastreio?",
    "Ele some da página pública na hora. Informe o motivo.");
  if (!motivo) return;
  const { error } = await sb.from("rastreio_eventos").delete().eq("id", eventoId);
  if (error) { toast("Erro ao remover: " + error.message); return; }
  if (ev.anexoPath) {
    const { error: removeError } = await sb.storage.from(RASTREIO_ANEXOS_BUCKET).remove([ev.anexoPath]);
    if (removeError) console.error("Erro ao remover anexo do evento de rastreio:", removeError);
  }
  state.rastreio_eventos = state.rastreio_eventos.filter(x => x.id !== eventoId);
  const alvo = state.entregas.find(x => x.id === ev.entregaId);
  await registrarLog("rastreio_eventos", eventoId, "exclusao", motivo,
    `Evento de rastreio removido — NF ${alvo ? (alvo.numeroNF || "—") : "—"}: ${ev.texto}`);
  toast("Evento removido.");
  renderRastreioPedido();
}

function copiarLinkRastreio() {
  const alvo = state.entregas.find(x => x.id === editingPedidoId);
  if (!alvo || !alvo.numeroNF) { toast("Preencha e salve a NF antes de copiar o link."); return; }
  const link = `${location.origin}/rastreio.html?nf=${encodeURIComponent(alvo.numeroNF)}`;
  navigator.clipboard.writeText(link).then(
    () => toast("Link copiado."),
    () => toast("Não foi possível copiar. Link: " + link)
  );
}

function initKanbanBoardDragScroll(boardId = "kanbanBoard") {
  const board = document.getElementById(boardId);
  let arrastando = false;
  let startX = 0;
  let scrollStart = 0;

  board.addEventListener("mousedown", (e) => {
    if (e.target.closest(".kanban-card")) return;
    arrastando = true;
    board.classList.add("dragging-scroll");
    startX = e.pageX;
    scrollStart = board.scrollLeft;
  });
  window.addEventListener("mouseup", () => {
    arrastando = false;
    board.classList.remove("dragging-scroll");
  });
  window.addEventListener("mousemove", (e) => {
    if (!arrastando) return;
    board.scrollLeft = scrollStart - (e.pageX - startX);
  });
}

function initEntregas() {
  document.getElementById("entregaSearch").addEventListener("input", renderEntregas);
  document.getElementById("btnNovoPedido").addEventListener("click", () => openPedidoModal(null));
  document.getElementById("pedidoModalCancel").addEventListener("click", closePedidoModal);
  document.getElementById("pedidoModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "pedidoModalOverlay") closePedidoModal();
  });
  document.getElementById("btnAddItemPedido").addEventListener("click", () => {
    document.getElementById("pedItens").appendChild(createItemRow("pedItens", true));
    updateItemRemoveVisibility("pedItens");
  });

  document.getElementById("btnAnexarArquivo").addEventListener("click", () => {
    document.getElementById("pedAnexoInput").click();
  });
  document.getElementById("pedAnexoInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) await uploadAnexoPedido(file);
  });

  document.getElementById("btnAdicionarRastreio").addEventListener("click", adicionarRastreioEvento);
  document.getElementById("btnAnexarRastreio").addEventListener("click", () => {
    document.getElementById("pedRastreioAnexoInput").click();
  });
  document.getElementById("pedRastreioAnexoInput").addEventListener("change", () => {
    const file = document.getElementById("pedRastreioAnexoInput").files[0];
    const nomeEl = document.getElementById("pedRastreioAnexoNome");
    if (file) { nomeEl.textContent = `Anexo selecionado: ${file.name}`; nomeEl.style.display = "block"; }
    else { nomeEl.style.display = "none"; }
  });
  document.getElementById("btnCopiarLinkRastreio").addEventListener("click", copiarLinkRastreio);

  document.getElementById("pedCteToggle").addEventListener("click", async () => {
    const idxAtual = CTE_STATUS_ORDEM.indexOf(editingPedidoCteStatus);
    const novoValor = CTE_STATUS_ORDEM[(idxAtual + 1) % CTE_STATUS_ORDEM.length];
    const valorAnterior = editingPedidoCteStatus;
    editingPedidoCteStatus = novoValor;
    renderCteToggle();

    if (editingPedidoId) {
      const alvo = state.entregas.find(x => x.id === editingPedidoId);
      const { data: rowAtualizada, error } = await sb.from("entregas").update({ cte_status: novoValor }).eq("id", editingPedidoId).select().single();
      if (error) {
        editingPedidoCteStatus = valorAnterior;
        renderCteToggle();
        toast("Erro ao salvar: " + error.message);
        return;
      }
      if (alvo) { alvo.cteStatus = novoValor; if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at; }
      await registrarLog("entregas", editingPedidoId, "edicao", "Ação automática",
        `CTE do pedido ${alvo ? (alvo.numeroNF || alvo.numeroPedido || "—") : editingPedidoId} marcado como ${CTE_STATUS_LABEL[novoValor]}`);
      renderEntregas();
    }
  });

  document.getElementById("btnExcluirPedido").addEventListener("click", async () => {
    if (!editingPedidoId) return;
    const motivo = await motivoModal("Excluir pedido?", "Essa ação não pode ser desfeita. Informe o motivo da exclusão.");
    if (!motivo) return;
    const alvo = state.entregas.find(x => x.id === editingPedidoId);
    const { error } = await sb.from("entregas").delete().eq("id", editingPedidoId);
    if (error) { toast("Erro ao excluir: " + error.message); return; }
    await registrarLog("entregas", editingPedidoId, "exclusao", motivo, alvo ? `Pedido NF ${alvo.numeroNF || alvo.numeroPedido || "—"} · ${alvo.cliente || "—"}` : "");
    state.entregas = state.entregas.filter(x => x.id !== editingPedidoId);
    closePedidoModal();
    renderEntregas();
    toast("Pedido excluído.");
  });

  document.getElementById("btnCancelarPedido").addEventListener("click", async () => {
    if (!editingPedidoId) return;
    const alvo = state.entregas.find(x => x.id === editingPedidoId);
    const motivo = await motivoModal(
      "Cancelar pedido?",
      "O pedido sai do quadro Kanban mas fica salvo para consulta. Se o estoque já tinha sido baixado, ele será estornado automaticamente. Informe o motivo do cancelamento."
    );
    if (!motivo) return;
    const { data: rowAtualizada, error } = await sb.from("entregas").update({
      cancelado: true, cancelado_motivo: motivo,
      cancelado_em: new Date().toISOString(),
      cancelado_por: currentUser ? currentUser.id : null
    }).eq("id", editingPedidoId).select().single();
    if (error) { toast("Erro ao cancelar: " + error.message); return; }
    if (alvo) { alvo.cancelado = true; alvo.canceladoMotivo = motivo; if (rowAtualizada) alvo.updatedAt = rowAtualizada.updated_at; }
    await registrarLog("entregas", editingPedidoId, "edicao", motivo,
      `Pedido cancelado: ${alvo ? (alvo.numeroNF || alvo.numeroPedido || "—") : editingPedidoId}${alvo && alvo.cliente ? " · " + alvo.cliente : ""}`);
    closePedidoModal();
    renderEntregas();
    toast("Pedido cancelado.");
  });

  document.getElementById("formPedido").addEventListener("submit", async (e) => {
    e.preventDefault();

    const rows = Array.from(document.querySelectorAll("#pedItens .item-row"));
    // Itens vindos do portal do representante trazem valorUnitario/desconto/valorTotal, mas o
    // formulário aqui só edita código, quantidade e processo. Para não apagar esses valores a cada edição
    // comum (mesmo bug do entregaToRow, só que dentro do array itens), preserva os campos de valor do item
    // original do pedido quando o código bate; só perde quando o item é novo ou o código muda. Casa por
    // código consumindo da lista original (FIFO) pra sobreviver a reordenar/remover linhas sem embaralhar
    // valores entre itens diferentes.
    const itensOriginaisDisponiveis = editingPedidoId
      ? [...((state.entregas.find(x => x.id === editingPedidoId) || {}).itens || [])]
      : [];
    const itens = [];
    for (const row of rows) {
      const codigo = row.querySelector(".item-produto").value;
      const quantidadeRaw = row.querySelector(".item-qtd").value;
      const processoItem = row.querySelector(".item-processo").value.trim();
      if (!codigo && !quantidadeRaw) continue;
      if (!codigo || !quantidadeRaw || parseInt(quantidadeRaw, 10) <= 0) { toast("Preencha produto e quantidade em todas as medidas adicionadas."); return; }
      const item = { codigo, quantidade: parseInt(quantidadeRaw, 10), processo: processoItem || null };
      const idxOriginal = itensOriginaisDisponiveis.findIndex(it => it.codigo === codigo);
      if (idxOriginal !== -1) {
        const [itemOriginal] = itensOriginaisDisponiveis.splice(idxOriginal, 1);
        if (itemOriginal.valorUnitario != null) item.valorUnitario = itemOriginal.valorUnitario;
        if (itemOriginal.desconto != null) item.desconto = itemOriginal.desconto;
        if (itemOriginal.valorSugerido != null) item.valorSugerido = itemOriginal.valorSugerido;
        if (itemOriginal.valorTotal != null) item.valorTotal = itemOriginal.valorTotal;
        // mudou a quantidade: o total acompanha, com a mesma conta do portal do representante
        if (item.valorUnitario != null && item.quantidade !== itemOriginal.quantidade) {
          item.valorTotal = item.quantidade * item.valorUnitario * (1 - (item.desconto || 0) / 100);
        }
      }
      itens.push(item);
    }

    // Trava de pedido NOVO: medida com saldo zerado, ou com quantidade acima do saldo, não passa,
    // pra ninguém. Só na tela -- o banco não barra. Pedido já existente (edição) segue como antes.
    if (!editingPedidoId) {
      const semEstoque = new Set();
      const acimaDoSaldo = new Set();
      const porCodigo = qtdPedidaPorCodigoNovoPedido();
      rows.forEach(row => {
        const info = atualizarAvisoEstoqueLinha(row, porCodigo);
        if (!info) return;
        const nome = row.querySelector(".item-produto").selectedOptions[0].textContent;
        if (info.nivel === "zerado") semEstoque.add(nome);
        else if (info.nivel === "excede") acimaDoSaldo.add(`${nome} (estoque ${info.saldo}, pedido ${info.qtd})`);
      });
      if (semEstoque.size || acimaDoSaldo.size) {
        const partes = [];
        if (semEstoque.size) partes.push(`Remova ${semEstoque.size > 1 ? "as medidas sem estoque" : "a medida sem estoque"}: ${[...semEstoque].join("; ")}.`);
        if (acimaDoSaldo.size) partes.push(`Reduza ${acimaDoSaldo.size > 1 ? "as quantidades que passam" : "a quantidade que passa"} do estoque: ${[...acimaDoSaldo].join("; ")}.`);
        toast(`Pedido não salvo. ${partes.join(" ")}`, 8000);
        return;
      }
    }

    const pag = blocoPagamentoPedido().ler();
    // pedido novo não mostra o bloco de pagamento, então não há o que conferir
    if (editingPedidoId && pag.erro) { toast(pag.erro, 6000); return; }
    const pedidoAtual = editingPedidoId ? state.entregas.find(x => x.id === editingPedidoId) : null;

    const dados = {
      numeroNF: document.getElementById("pedNF").value.trim(),
      numeroPedido: document.getElementById("pedNumero").value.trim(),
      data: document.getElementById("pedData").value || null,
      cliente: document.getElementById("pedCliente").value.trim(),
      vendedor: document.getElementById("pedVendedor").value.trim(),
      destino: document.getElementById("pedDestino").value.trim(),
      transportadora: document.getElementById("pedTransportadora").value.trim(),
      itens,
      etapa: document.getElementById("pedEtapa").value,
      dataPrevista: document.getElementById("pedDataPrevista").value || null,
      dataEntrega: document.getElementById("pedDataEntrega").value || null,
      cteStatus: editingPedidoCteStatus,
      obs: document.getElementById("pedObs").value.trim(),
      formaPagamento: pag.forma_pagamento || "",
      ...(pag.divisao || (pedidoAtual && pedidoAtual.divisaoPagamento) ? { divisaoPagamento: pag.divisao } : {}),
      condicaoPagamento: document.getElementById("pedCondicaoPagamento").value.trim(),
      prazoPagamento: document.getElementById("pedPrazoPagamento").value.trim(),
      tabelaPrecoRegiao: document.getElementById("pedTabelaRegiao").value,
      tabelaPrecoTipoCliente: document.getElementById("pedTabelaTipoCliente").value,
      tabelaPrecoCondicao: document.getElementById("pedTabelaCondicao").value,
      condicaoParcelamento: pag.condicao_parcelamento || ""
    };

    // documento_cliente não tem campo próprio na tela (só o portal do representante preenche
    // direto) -- sem ele o Rastreio nunca acha esse pedido pro cliente. Puxa do cadastro em
    // Clientes pelo nome sempre que houver, sem sobrescrever um valor já existente com vazio
    // se o nome não bater com nenhum cadastro ou o cadastro não tiver documento.
    const clienteCadastro = getCliente(dados.cliente);
    if (clienteCadastro && clienteCadastro.documento) {
      dados.documentoCliente = clienteCadastro.documento;
    }

    if (!etapaDestinoPermitida(dados.etapa)) {
      toast("Você não pode mandar o pedido para essa etapa.");
      return;
    }

    if (dados.etapa === "FINALIZADOS") {
      const faltando = pedidoCamposFaltando(dados);
      if (faltando.length > 0) {
        toast(`Preencha antes de finalizar: ${faltando.join(", ")}.`);
        return;
      }
    }

    if (editingPedidoId) {
      const alvo = state.entregas.find(x => x.id === editingPedidoId);
      if (alvo && movimentoExigeAutorizacaoGerencia(alvo.etapa, dados.etapa) && !podeTirarDeAutorizacaoGerencia()) {
        toast("Só um usuário autorizado pode mover esse pedido pra depois de Pedido confirmado.");
        return;
      }
      // Mescla com o registro original antes de montar a linha: o formulário não edita todos
      // os campos (reserva, origem, tabela de preço, dados do representante etc.), então usar só
      // "dados" aqui apagava esses campos silenciosamente a cada edição comum (bug real, achado
      // em revisão — ver commit).
      const { conflict, error, row } = await updateWithConflictCheck(
        "entregas", editingPedidoId, editingPedidoUpdatedAt, entregaToRow({ ...(alvo || {}), ...dados, id: editingPedidoId })
      );
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      if (conflict) {
        closePedidoModal();
        scheduleRefresh();
        toast(CONFLITO_MSG);
        return;
      }
      if (alvo) Object.assign(alvo, entregaFromRow(row));
      closePedidoModal();
      renderEntregas();
      toast("Pedido atualizado.");
      return;
    }

    // achado em revisão de código: só a edição checava autorização de gerência --
    // criar um pedido novo já direto numa etapa depois dela (ex: escolhendo
    // "Faturamento" no seletor) passava batido e disparava a baixa automática
    // de estoque sem revisão nenhuma. Mesma regra de "pular a etapa inteira".
    const idxAGNovo = ETAPAS_PEDIDO.indexOf("AUTORIZACAO_GERENCIA");
    const idxEtapaNovo = ETAPAS_PEDIDO.indexOf(dados.etapa);
    if (idxAGNovo !== -1 && idxEtapaNovo > idxAGNovo && !podeTirarDeAutorizacaoGerencia()) {
      toast("Só um usuário autorizado pode criar um pedido já numa etapa depois de Pedido confirmado.");
      return;
    }

    const novo = { id: uid("ped"), ...dados };
    const { data: inserido, error } = await sb.from("entregas").insert({ ...entregaToRow(novo), created_by: currentUser ? currentUser.id : null }).select();
    if (error) { toast("Erro ao registrar pedido: " + error.message); return; }
    guardarNoEstado("entregas", "id", entregaFromRow(inserido[0]));
    closePedidoModal();
    renderEntregas();
    toast("Pedido registrado.");
  });

  initKanbanDrag();
  initKanbanBoardDragScroll();
}

// cards que têm data-collapse-key lembram se foram deixados abertos/fechados
// (mesmo padrão de localStorage do menu lateral, ver initNavGroups()/NAV_GRUPOS_KEY).
// Cards sem essa chave continuam só alternando em memória, sem persistir -- aditivo,
// não muda nada pras telas que já usam .card-collapsible hoje.
const FAT_CARDS_KEY = "torun_fat_cards_recolhidos_v1";
function initCollapsibleCards() {
  let recolhidos = {};
  try { recolhidos = JSON.parse(localStorage.getItem(FAT_CARDS_KEY)) || {}; } catch (e) { recolhidos = {}; }

  document.querySelectorAll(".card-collapsible[data-collapse-key]").forEach(card => {
    const key = card.dataset.collapseKey;
    if (Object.prototype.hasOwnProperty.call(recolhidos, key)) {
      card.classList.toggle("collapsed", recolhidos[key]);
    }
  });

  document.querySelectorAll(".card-collapsible .card-head").forEach(head => {
    head.addEventListener("click", () => {
      const card = head.closest(".card-collapsible");
      card.classList.toggle("collapsed");
      const key = card.dataset.collapseKey;
      if (key) {
        recolhidos[key] = card.classList.contains("collapsed");
        localStorage.setItem(FAT_CARDS_KEY, JSON.stringify(recolhidos));
      }
    });
  });
}

const NAV_GRUPOS_KEY = "torun_nav_grupos_recolhidos_v1";
function initNavGroups() {
  let recolhidos = [];
  try { recolhidos = JSON.parse(localStorage.getItem(NAV_GRUPOS_KEY)) || []; } catch (e) { recolhidos = []; }
  document.querySelectorAll(".nav-group").forEach(grupo => {
    if (recolhidos.includes(grupo.dataset.group)) grupo.classList.add("collapsed");
  });
  document.querySelectorAll(".nav-label").forEach(label => {
    label.addEventListener("click", () => {
      const grupo = label.closest(".nav-group");
      grupo.classList.toggle("collapsed");
      let atuais = [];
      try { atuais = JSON.parse(localStorage.getItem(NAV_GRUPOS_KEY)) || []; } catch (e) { atuais = []; }
      if (grupo.classList.contains("collapsed")) {
        if (!atuais.includes(grupo.dataset.group)) atuais.push(grupo.dataset.group);
      } else {
        atuais = atuais.filter(g => g !== grupo.dataset.group);
      }
      localStorage.setItem(NAV_GRUPOS_KEY, JSON.stringify(atuais));
    });
  });
}

// mesmo padrão de localStorage do menu lateral (ver NAV_GRUPOS_KEY acima) --
// aqui é a sidebar inteira que recolhe pra uma barra só de ícones, recurso
// só de tela larga (o botão some no celular, ver media query em styles.css).
const SIDEBAR_COLAPSADA_KEY = "torun_sidebar_recolhida_v1";
function initSidebarCollapse() {
  const sidebar = document.getElementById("sidebar");
  const btn = document.getElementById("btnSidebarCollapse");
  if (!sidebar || !btn) return;
  const aplicarEstado = (recolhida) => {
    sidebar.classList.toggle("collapsed", recolhida);
    // a classe vai no botão também (em vez de um seletor irmão tipo
    // ".sidebar.collapsed ~ .sidebar-collapse-btn" no CSS) -- mais direto
    // e evita depender de invalidação de seletor irmão entre elementos.
    btn.classList.toggle("collapsed", recolhida);
    btn.title = recolhida ? "Expandir menu" : "Recolher menu";
  };
  aplicarEstado(localStorage.getItem(SIDEBAR_COLAPSADA_KEY) === "1");
  btn.addEventListener("click", () => {
    const recolhida = !sidebar.classList.contains("collapsed");
    aplicarEstado(recolhida);
    localStorage.setItem(SIDEBAR_COLAPSADA_KEY, recolhida ? "1" : "0");
  });
}

function initKanbanColumnsCollapse() {
  document.querySelectorAll(".kanban-col").forEach(col => {
    if (currentUserKanbanColapsadas.includes(col.dataset.etapa)) {
      col.classList.add("collapsed");
    }
  });
  document.querySelectorAll(".kanban-col-head").forEach(head => {
    head.addEventListener("click", async () => {
      const col = head.closest(".kanban-col");
      const etapa = col.dataset.etapa;
      col.classList.toggle("collapsed");
      const agoraColapsada = col.classList.contains("collapsed");
      currentUserKanbanColapsadas = agoraColapsada
        ? [...currentUserKanbanColapsadas.filter(e => e !== etapa), etapa]
        : currentUserKanbanColapsadas.filter(e => e !== etapa);
      const { error } = await sb.from("user_preferences")
        .upsert({ user_id: currentUser.id, kanban_colunas_recolhidas: currentUserKanbanColapsadas }, { onConflict: "user_id" });
      if (error) console.error("Erro ao salvar preferência de colunas recolhidas:", error);
    });
  });
}

/* ---------------- render: FATURAMENTO / CLIENTES ---------------- */

function getCliente(nome) {
  return state.clientes.find(c => c.nome === nome);
}

// Destino do pedido acompanha a cidade/UF do cadastro do cliente. Só sobrescreve se estiver vazio ou se o valor
// ainda for o que o próprio sistema preencheu (dataset.auto); o que a pessoa digitou à mão é respeitado.
(function ligarDestinoAutomatico() {
  const cli = document.getElementById("pedCliente"), dest = document.getElementById("pedDestino");
  if (!cli || !dest) return;
  cli.addEventListener("change", () => {
    const c = getCliente(cli.value.trim());
    if (!c) return;
    const cidadeUf = [c.cidade, c.estado].filter(Boolean).join("/");
    if (!cidadeUf) return;
    if (dest.value.trim() && dest.value !== dest.dataset.auto) return;
    dest.value = cidadeUf;
    dest.dataset.auto = cidadeUf;
  });
})();

// Regra única de duplicidade (cliente novo, edição e aprovação de pré-cadastro): mesmo nome, sem diferenciar
// maiúscula/minúscula nem espaços nas pontas, ou mesmo CNPJ/CPF (só os dígitos). "ignorarNome" é o próprio cliente,
// na edição. Devolve { cliente, motivo } do primeiro que bater, ou null.
function clienteDuplicado(nome, documento, ignorarNome) {
  const nomeNorm = (nome || "").trim().toLowerCase();
  const docNorm = (documento || "").replace(/\D/g, "");
  for (const c of state.clientes) {
    if (c.nome === ignorarNome) continue;
    if (nomeNorm && c.nome.trim().toLowerCase() === nomeNorm) return { cliente: c, motivo: "nome" };
    if (docNorm && (c.documento || "").replace(/\D/g, "") === docNorm) return { cliente: c, motivo: "documento" };
  }
  return null;
}

function mensagemClienteDuplicado(dup) {
  return dup.motivo === "nome"
    ? `Já existe um cliente com esse nome ("${dup.cliente.nome}").`
    : `Já existe um cliente cadastrado com esse CNPJ/CPF ("${dup.cliente.nome}").`;
}

function populateEstadoSelect() {
  const opts = UF_LIST.map(uf => `<option value="${uf}">${uf}</option>`).join("");
}

function populateTipoClienteSelects() {
  const opts = `<option value="">Selecione…</option>` + TIPO_CLIENTE_OPCOES.map(t => `<option value="${t}">${escapeHtml(TIPO_CLIENTE_LABEL[t])}</option>`).join("");
  document.getElementById("cliTipoCliente").innerHTML = opts;
  document.getElementById("clienteEditTipoCliente").innerHTML = opts;
  document.getElementById("cliTipoImovel").innerHTML = opcoesTipoImovelHtml();
  document.getElementById("clienteEditTipoImovel").innerHTML = opcoesTipoImovelHtml();
}

function renderClienteSelect() {
  const opts = state.clientes
    .slice()
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map(c => `<option value="${escapeAttr(c.nome)}">`)
    .join("");
  document.getElementById("listCliente").innerHTML = opts;
}

// Vendedor (Faturamento e Pedido) é seleção, não digitação: as opções são os nomes que já aparecem nas vendas mais
// os vendedores cadastrados (state.representantes: quem tem papel Representante ou a permissão do portal), pra um
// vendedor novo poder ser escolhido antes de ter a primeira venda.
function vendedoresDasVendas() {
  const nomes = [...state.vendas.flatMap(v => participantesVenda(v).map(p => p.nome)), ...(state.representantes || [])]
    .map(n => (n || "").trim()).filter(Boolean);
  return nomesSemDuplicados(nomes, state.representantes || []);
}

// Apelidos que são a mesma pessoa com outro nome (chave já sem maiúscula e sem acento -> chave do nome principal)
const APELIDOS_VENDEDOR = { "fran": "franciane" };
function chaveNomeVendedor(n) {
  const k = n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  return APELIDOS_VENDEDOR[k] || k;
}

// "Caetano" e "CAETANO" (ou "Rogério" e "ROGÉRIO") são a mesma pessoa: a lista mostra um nome só. Fica a grafia do
// cadastro de representantes; se nenhuma estiver lá, a que mais aparece nas vendas. As vendas gravadas não mudam.
function nomesSemDuplicados(nomes, preferidos) {
  const chave = chaveNomeVendedor;
  const grupos = new Map();
  nomes.forEach(n => {
    const k = chave(n);
    if (!grupos.has(k)) grupos.set(k, new Map());
    grupos.get(k).set(n, (grupos.get(k).get(n) || 0) + 1);
  });
  const pref = new Set(preferidos.map(n => (n || "").trim()));
  return Array.from(grupos.values()).map(g => {
    const grafias = Array.from(g.entries());
    return (grafias.find(([n]) => pref.has(n)) || grafias.sort((a, b) => b[1] - a[1])[0])[0];
  }).sort((a, b) => a.localeCompare(b));
}

// Devolve uma função que leva qualquer grafia ("CAETANO", "Caetano", "Fran") à grafia única da lista. As telas que
// SOMAM por representante (Comissões, Faturamento, Dashboard) usam isso como chave, senão o mesmo nome aparece 2 vezes.
function criarCanonicoVendedor() {
  const mapa = new Map(vendedoresDasVendas().map(n => [chaveNomeVendedor(n), n]));
  return n => (n && mapa.get(chaveNomeVendedor(n))) || n;
}

// Texto de um vendedor/representante em QUALQUER seletor do sistema: quem tem login cadastrado aparece como está no
// cadastro; os demais, com a primeira letra de cada nome maiúscula. Só o texto muda: o valor gravado/filtrado continua
// o original, pros relatórios não separarem "AGNALDO" de "Agnaldo".
function rotuloVendedor(n) {
  const comLogin = new Set((state.representantes || []).map(x => chaveNomeVendedor((x || "").trim())));
  if (comLogin.has(chaveNomeVendedor(n))) return n;
  const particulas = new Set(["de", "da", "do", "das", "dos", "e"]);
  return n.toLowerCase().split(" ").map((p, i) => (i > 0 && particulas.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
}
// <option>s de um filtro de vendedor: sem duplicados (caixa, acento, apelido) e com o texto padronizado
function opcoesVendedorHtml(nomes) {
  return nomesSemDuplicados(nomes.filter(Boolean), state.representantes || [])
    .map(v => `<option value="${escapeAttr(v)}">${escapeHtml(rotuloVendedor(v))}</option>`).join("");
}

// valorAtual (sem ele, mantém o que o select já tem). Um nome que nenhuma venda tem (pedido ou venda antiga)
// entra como opção "(fora da lista)", senão salvar a edição apagaria o vendedor sem ninguém perceber.
function preencherVendedorSelect(sel, valorAtual) {
  const atual = ((valorAtual !== undefined ? valorAtual : sel.value) || "").trim();
  const chave = chaveNomeVendedor;
  // editando uma venda gravada como "CAETANO" com a lista mostrando "Caetano": mantém a grafia gravada, sem "(fora da lista)"
  const nomes = vendedoresDasVendas().map(n => (atual !== "" && chave(n) === chave(atual) ? atual : n));
  const foraDaLista = atual !== "" && !nomes.includes(atual);
  const opcoes = (foraDaLista ? [...nomes, atual] : nomes).sort((a, b) => a.localeCompare(b));
  const rotulo = rotuloVendedor;
  sel.innerHTML = `<option value="">${opcoes.length ? "Selecione…" : "Nenhum representante ainda"}</option>` +
    opcoes.map(n => `<option value="${escapeAttr(n)}">${escapeHtml(rotulo(n))}${n === atual && foraDaLista ? " (fora da lista)" : ""}</option>`).join("");
  sel.value = atual;
  sel.disabled = opcoes.length === 0;
}

function renderFaturamentoDatalists() {
  preencherVendedorSelect(document.getElementById("venVendedor"));
  preencherVendedorSelect(document.getElementById("pedVendedor"));
  const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)));
  document.getElementById("listTransportadora").innerHTML =
    uniq(state.vendas.map(v => v.transportadora)).filter(v => v !== "Cliente retira").sort().map(v => `<option value="${escapeAttr(v)}">`).join("");
}

function populateMesFiltro(selectId) {
  const sel = document.getElementById(selectId);
  const prev = sel.value;
  const chaves = Array.from(new Set(state.vendas.map(v => (v.data || "").slice(0, 7)).filter(k => k.length === 7))).sort().reverse();
  const opts = ['<option value="todos">Todos os meses</option>'].concat(
    chaves.map(chave => {
      const [ano, mes] = chave.split("-");
      return `<option value="${chave}">${MES_ABREV[mes] || mes} de ${ano}</option>`;
    })
  );
  sel.innerHTML = opts.join("");
  if (prev && (prev === "todos" || chaves.includes(prev))) {
    sel.value = prev;
  } else if (chaves.length > 0) {
    sel.value = chaves[0];
  } else {
    sel.value = "todos";
  }
}

// Ano exibido no card de Evolução Mensal -- o ano da venda mais recente, não
// necessariamente o ano corrente do relógio (evita mostrar um ano todo zerado se a
// base ainda não tem nenhuma venda nele, ex.: virou o ano e ainda não fechou pedido).
// Cai no ano corrente se não houver venda nenhuma.
function anoEvolucaoMensal() {
  const chaves = Array.from(new Set(state.vendas.map(v => (v.data || "").slice(0, 4)).filter(a => a.length === 4))).sort();
  return chaves.length ? chaves[chaves.length - 1] : String(new Date().getFullYear());
}

// Os 12 meses (chave "YYYY-MM") de um ano, Jan a Dez -- usado pelo card de Evolução
// Mensal, que mostra o ano todo (não um mês só, por isso não usa
// getVendasFiltradasPor/dashMesFiltro), incluindo meses sem venda ainda (zerados).
function mesesDoAno(ano) {
  return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
}

// Seletor de período do Dashboard (seletores-dash.js): um ou vários meses. null até a tela ser iniciada.
let dashPeriodo = null;

// vendas dos meses escolhidos no Dashboard
function getVendasDoPeriodoDash() {
  const meses = new Set(dashPeriodo ? dashPeriodo.meses() : []);
  return state.vendas.filter(v => meses.has((v.data || "").slice(0, 7)));
}

// "2026-01" -> "2025-12" (o construtor Date rola o ano sozinho com mês negativo).
// "todos" ou vazio não tem "mês anterior" -- usado pra decidir se mostra o delta
// da faixa de destaque do Dashboard.
function mesAnterior(mes) {
  if (!mes || mes === "todos") return null;
  const [ano, m] = mes.split("-").map(Number);
  const d = new Date(ano, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// null quando não dá pra calcular (sem mês anterior, ou mês anterior sem nenhuma
// venda pra comparar). invertido=true pra métricas onde subir é ruim (ex. frete).
function dashDeltaHtml(atual, anterior, invertido = false, rotulo = "mês anterior") {
  if (anterior === null || !anterior) return "";
  const delta = (atual - anterior) / anterior * 100;
  if (!isFinite(delta)) return "";
  const positivo = delta >= 0;
  const bom = invertido ? !positivo : positivo;
  const seta = bom ? "▲" : "▼";
  return `<div class="delta ${bom ? "good" : "bad"}">${seta} ${Math.abs(delta).toFixed(1)}% vs. ${rotulo}</div>`;
}

// Único filtro da tela de Faturamento -- antes só olhava o mês (fatMesFiltro) e
// deixava vendedor/forma/período/busca só pra tabela de vendas, então filtrar por
// vendedor ali não refletia nos blocos de análise embaixo. Agora todo mundo lê
// daqui (KPIs, análises e a tabela em renderVendas()).
function getVendasFiltradas() {
  const mes = document.getElementById("fatMesFiltro").value;
  const search = (document.getElementById("venSearch").value || "").trim().toLowerCase();
  const vendedor = document.getElementById("venFiltroVendedor").value;
  const formaPagamento = document.getElementById("venFiltroFormaPagamento").value;
  const de = document.getElementById("venFiltroDe").value;
  const ate = document.getElementById("venFiltroAte").value;

  let rows = state.vendas.slice();
  if (mes && mes !== "todos") rows = rows.filter(v => (v.data || "").slice(0, 7) === mes);
  if (search) {
    rows = rows.filter(v => [v.cliente, v.numeroNFVenda, v.numeroPedido, textoRepresentantes(v)].join(" ").toLowerCase().includes(search));
  }
  if (vendedor) rows = rows.filter(v => vendaTemRepresentante(v, vendedor));
  if (formaPagamento === "DIVIDIDO") rows = rows.filter(v => v.pagamentosDivididos && v.pagamentosDivididos.length > 0);
  else if (formaPagamento === "BOLETO") rows = rows.filter(v => (v.formaPagamento || "").startsWith("BOLETO")); // inclui BOLETO PRÓPRIO e TRADEMASTER das vendas antigas
  else if (formaPagamento) rows = rows.filter(v => v.formaPagamento === formaPagamento);
  if (de) rows = rows.filter(v => v.data >= de);
  if (ate) rows = rows.filter(v => v.data <= ate);
  return rows;
}

// true quando algum filtro além do mês está ativo -- usado pra decidir se o delta
// dos KPIs (vs. mesma época do mês passado) faz sentido de mostrar.
function fatFiltroExtraAtivo() {
  return !!(
    document.getElementById("venFiltroVendedor").value ||
    document.getElementById("venFiltroFormaPagamento").value ||
    (document.getElementById("venSearch").value || "").trim() ||
    document.getElementById("venFiltroDe").value ||
    document.getElementById("venFiltroAte").value
  );
}

function getMovimentosVendaDoPeriodoDash() {
  const meses = new Set(dashPeriodo ? dashPeriodo.meses() : []);
  const vendas = state.movimentos.filter(m => {
    if (m.tipo !== "venda") return false;
    // Venda automática de um pedido que foi cancelado depois: o estorno lança uma
    // entrada nova (pra manter histórico), não apaga a venda original -- então
    // sem essa checagem ela continuaria contando aqui mesmo revertida.
    if (m.entregaId) {
      const pedido = state.entregas.find(e => e.id === m.entregaId);
      if (pedido && pedido.cancelado) return false;
    }
    return true;
  });
  return vendas.filter(m => meses.has((m.data || "").slice(0, 7)));
}

/* ---------------- render: DASHBOARD (gráficos) ---------------- */

const dashCharts = {};
const dashChartSpecs = {};
let dashModalChart = null;

const DASH_CARD_DEFS = [
  { key: "evolucaoMensal", label: "Evolução Mensal do Faturamento" },
  { key: "pneusEstado", label: "Volume de Pneus Vendidos por Estado" },
  { key: "pneusMaisVendidos", label: "Pneus Mais Vendidos (por Medida)" },
  { key: "faturamentoRepresentante", label: "Faturamento por Representante" },
  { key: "nfTransportadora", label: "Quantidade de NFs por Transportadora" },
  { key: "freteTransportadora", label: "Gastos com Frete por Transportadora" },
  { key: "indicadores", label: "Indicadores Gerais" },
  { key: "fretePercEstado", label: "Percentual Médio de Frete por Estado" },
  { key: "faturamentoEstado", label: "Faturamento por Estado" },
  { key: "faturamentoCliente", label: "Faturamento por Cliente" },
  { key: "top5Clientes", label: "Top 5 Clientes" },
  { key: "comissaoRepresentante", label: "Comissão por Representante" },
  { key: "formaPagamento", label: "Distribuição das Formas de Pagamento" }
];
const DASH_VISIBILITY_KEY = "torun_dash_visibilidade_v1";

function loadDashVisibility() {
  try {
    return JSON.parse(localStorage.getItem(DASH_VISIBILITY_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function isDashCardVisible(key, vis) {
  return vis[key] !== false;
}

function applyDashVisibility() {
  const vis = loadDashVisibility();
  DASH_CARD_DEFS.forEach(({ key }) => {
    const el = document.querySelector(`[data-dashcard="${key}"]`);
    if (el) el.style.display = isDashCardVisible(key, vis) ? "" : "none";
  });
}

// Botão "Dashboards" e botão do mês (seletores-dash.js): o mesmo visual do Sem Venda e do CRM
function initDashFiltro() {
  dashPeriodo = sdCriarSeletorPeriodo(document.getElementById("dashPeriodoMount"), {
    disponiveis: () => Array.from(new Set(state.vendas.map(v => (v.data || "").slice(0, 7)).filter(k => k.length === 7))).sort(),
    aoMudar: renderDashboard
  });
  sdCriarSeletorDashboards(document.getElementById("dashEscolherMount"), {
    defs: DASH_CARD_DEFS, chave: DASH_VISIBILITY_KEY, aoMudar: renderDashboard
  });
}

// Estilo de exibição (barra/rosca/tabela) por card -- só os cards que mostram uma
// lista categoria+valor têm essa opção (não "Indicadores" nem "Evolução Mensal",
// que não têm esse formato). Padrão = exatamente o que já estava na tela antes
// desse seletor existir, então quem nunca mexer não percebe diferença nenhuma.
// Fica direto no cabeçalho de cada card (não mais dentro de "Escolher dashboards")
// -- o botão já é a própria escolha, não precisa reabrir outro painel pra trocar.
const DASH_ESTILO_KEY = "torun_dash_estilo_v1";
const DASH_ESTILO_PADRAO = {
  pneusEstado: "barra", pneusMaisVendidos: "barra", faturamentoRepresentante: "tabela",
  nfTransportadora: "rosca", freteTransportadora: "barra", fretePercEstado: "barra",
  faturamentoEstado: "rosca", faturamentoCliente: "barra", top5Clientes: "tabela",
  comissaoRepresentante: "barra", formaPagamento: "barra",
  svFatExecutivo: "barra", svFatRepresentante: "tabela", svFatCliente: "barra", svFatEstado: "rosca",
  svProcStatus: "barra", svProcArmazem: "rosca", svProcMarca: "barra" // Dashboard do Sem Venda
};

function loadDashEstilos() {
  try {
    return JSON.parse(localStorage.getItem(DASH_ESTILO_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function getDashCardEstilo(key) {
  const estilos = loadDashEstilos();
  return estilos[key] || DASH_ESTILO_PADRAO[key] || "barra";
}

function initDashCardEstilos() {
  document.querySelector(".dash-grid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-estilo]");
    if (!btn) return;
    const cardKey = btn.closest("[data-dashestilo-for]").dataset.dashestiloFor;
    const estilos = loadDashEstilos();
    estilos[cardKey] = btn.dataset.estilo;
    localStorage.setItem(DASH_ESTILO_KEY, JSON.stringify(estilos));
    renderDashboard();
  });
}
const DASH_COLORS = {
  bar: "#FF6A13",
  grid: "rgba(255,255,255,.08)",
  text: "rgba(255,255,255,.75)",
  textStrong: "#FFFFFF",
  cardBg: "#000000"
};
// paleta categórica validada (CVD-safe, ordem fixa) para gráficos donut — nunca ciclar
const DASH_CATEGORICAL = ["#EA580C", "#2563EB", "#059669", "#B45309", "#DB2777", "#7C3AED", "#DC2626", "#0D9488"];
let DASH_OUTROS_COLOR = "rgba(255,255,255,.25)";

// .dash-card deixou de ser sempre preto (agora segue o tema) -- essas cores do Chart.js
// precisam acompanhar, senão texto/grade do gráfico ficam ilegíveis no modo claro.
function refreshDashColors() {
  const cs = getComputedStyle(document.documentElement);
  const read = (nome, fallback) => (cs.getPropertyValue(nome) || "").trim() || fallback;
  DASH_COLORS.grid = read("--line", DASH_COLORS.grid);
  DASH_COLORS.text = read("--ink-soft", DASH_COLORS.text);
  DASH_COLORS.textStrong = read("--ink", DASH_COLORS.textStrong);
  DASH_COLORS.cardBg = read("--surface", DASH_COLORS.cardBg);
  DASH_OUTROS_COLOR = read("--line-strong", DASH_OUTROS_COLOR);
}

function foldTopN(labels, data, n = 7, outrosLabel = "Outros") {
  if (labels.length <= n) return { labels, data };
  const outros = data.slice(n).reduce((a, v) => a + v, 0);
  return { labels: [...labels.slice(0, n), outrosLabel], data: [...data.slice(0, n), outros] };
}

// Mesma lógica de cor por categoria que dashDonutConfig() já usa (CVD-safe, ordem
// fixa, "Outros" sempre cinza) -- aplicada também nos gráficos de barra que comparam
// categorias lado a lado, no lugar do laranja sólido único de antes.
function categoricalBarColors(labels) {
  return labels.map((l, i) => l === "Outros" && i === labels.length - 1 ? DASH_OUTROS_COLOR : DASH_CATEGORICAL[i % DASH_CATEGORICAL.length]);
}

function abbrevLabel(label, maxLen) {
  if (!label) return label;
  const s = String(label).trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 1).trimEnd() + "…";
}

// Plugin do Chart.js que escreve o valor de cada barra em cima dela (vertical) ou
// no fim dela (horizontal, indexAxis:"y") -- sem precisar de chartjs-plugin-datalabels
// (não está carregado, e não vale adicionar um CDN novo só pra isso). Ligado direto
// em dashBarConfig(), então todo gráfico de barra ganha o rótulo de uma vez.
const dashBarValueLabelsPlugin = {
  id: "dashBarValueLabels",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const horizontal = chart.options.indexAxis === "y";
    const opts = (chart.options.plugins && chart.options.plugins.dashBarValueLabels) || {};
    const valueIsMoney = opts.valueIsMoney !== false;
    const suffix = opts.suffix || "";
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      const meta = chart.getDatasetMeta(datasetIndex);
      if (meta.hidden) return;
      meta.data.forEach((bar, index) => {
        const value = dataset.data[index];
        if (!value) return;
        const texto = (valueIsMoney ? formatMoney(value) : fmt(value)) + suffix;
        ctx.save();
        ctx.fillStyle = DASH_COLORS.textStrong;
        ctx.font = "700 10px 'Space Mono', monospace";
        if (horizontal) {
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(texto, bar.x + 6, bar.y);
        } else {
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(texto, bar.x, bar.y - 4);
        }
        ctx.restore();
      });
    });
  }
};

function dashChart(canvasId, config, spec) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  if (dashCharts[canvasId]) dashCharts[canvasId].destroy();
  dashCharts[canvasId] = new Chart(ctx, config);
  if (spec) dashChartSpecs[canvasId] = spec;
}

function dashDonutConfig(labels, data, { valueIsMoney = true, abbreviate = true, suffix = "" } = {}) {
  const colors = labels.map((l, i) => l === "Outros" && i === labels.length - 1 ? DASH_OUTROS_COLOR : DASH_CATEGORICAL[i % DASH_CATEGORICAL.length]);
  return {
    type: "doughnut",
    data: { labels, datasets: [{ data, backgroundColor: colors, borderColor: DASH_COLORS.cardBg, borderWidth: 2 }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "62%",
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            color: DASH_COLORS.text, font: { size: 10 }, boxWidth: 10, padding: 8,
            generateLabels: (chart) => {
              const base = Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart);
              return base.map(l => ({ ...l, text: abbreviate ? abbrevLabel(l.text, 14) : l.text }));
            }
          }
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.label}: ${(valueIsMoney ? formatMoney(ctx.parsed) : fmt(ctx.parsed))}${suffix}`
          }
        }
      }
    }
  };
}

function dashLineConfig(labels, data, { valueIsMoney = true } = {}) {
  return {
    type: "line",
    data: {
      labels,
      datasets: [{
        data,
        borderColor: DASH_COLORS.bar,
        backgroundColor: "rgba(255,106,19,.12)",
        fill: true,
        tension: .35,
        borderWidth: 2.5,
        pointRadius: 3.5,
        pointBackgroundColor: DASH_COLORS.cardBg,
        pointBorderColor: DASH_COLORS.bar,
        pointBorderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => valueIsMoney ? formatMoney(ctx.parsed.y) : fmt(ctx.parsed.y)
          }
        }
      },
      scales: {
        x: {
          grid: { color: "transparent" },
          ticks: { color: DASH_COLORS.text, font: { size: 10.5 } }
        },
        y: {
          grid: { color: DASH_COLORS.grid },
          ticks: { color: DASH_COLORS.text, font: { size: 10.5 }, callback: valueIsMoney ? (v) => formatMoney(v) : undefined }
        }
      }
    }
  };
}

// mediaFixa: valor já calculado pra linha "Geral" (ex.: % de frete = frete total ÷ faturamento total), em vez da média simples das linhas
function dashFooterHtml(rows, { money = true, maxRows = 6, suffix = "", totalMode = "sum", mediaFixa = null } = {}) {
  if (!rows.length) return `<div class="dash-footer-row"><span class="lbl">Sem dados no período</span></div>`;

  // "both" mostra as duas linhas juntas (total em cima, média embaixo) -- usado na
  // Evolução Mensal do Faturamento, que antes só mostrava a média geral, a pedido
  // do usuário. "sum"/"avg" continuam mostrando só uma linha, sem mudar as outras
  // telas que já usam essa função.
  let totalHtml = "";
  if (totalMode !== "none") {
    const soma = rows.reduce((a, r) => a + r.value, 0);
    const media = mediaFixa !== null ? mediaFixa : soma / rows.length;
    const linhas = [];
    if (totalMode === "sum" || totalMode === "both") linhas.push(["Total", soma, false]);
    if (totalMode === "avg" || totalMode === "both") linhas.push([mediaFixa !== null ? "Geral (frete ÷ faturamento)" : "Média geral", media, true]);
    totalHtml = linhas.map(([totalLabel, totalValue, ehMedia]) => {
      const totalDisplay = money ? formatMoney(totalValue) : fmt(ehMedia ? +totalValue.toFixed(1) : totalValue);
      return `
        <div class="dash-footer-row dash-footer-total">
          <span class="lbl">${totalLabel}</span>
          <span class="val">${totalDisplay}${suffix}</span>
        </div>
      `;
    }).join("");
  }

  const shown = rows.slice(0, maxRows);
  const rest = rows.length - shown.length;
  const maxValue = Math.max(...shown.map(r => r.value), 0.0001);
  let html = shown.map((r, i) => `
    <div class="dash-footer-row ${i === 0 ? "is-top" : ""}">
      <span class="lbl">${escapeHtml(r.label)}</span>
      <span class="track"><span class="fill" style="width:${Math.max(0, r.value / maxValue * 100)}%"></span></span>
      <span class="val">${money ? formatMoney(r.value) : fmt(r.value)}${suffix}</span>
    </div>
  `).join("");
  if (rest > 0) html += `<div class="dash-footer-more">+ ${rest} outro${rest > 1 ? "s" : ""}</div>`;
  return totalHtml + html;
}

// Tabela com barra embutida numa das colunas -- substitui canvas+dashFooterHtml em
// cards onde faz mais sentido escanear várias colunas de uma vez que ler um gráfico
// (nome + contagem + valor principal com barra + valor extra). columns: array de
// {key, label, type} -- "name" (texto, cresce), "num" (número simples, largura fixa)
// ou "bar" (número com barra proporcional ao maior valor da própria coluna).
function dashTableHtml(rows, columns) {
  if (!rows.length) {
    return `<div class="dash-table"><div class="dash-table-row"><span class="col-name">Sem dados no período</span></div></div>`;
  }
  const barCol = columns.find(c => c.type === "bar");
  const maxValue = barCol ? Math.max(...rows.map(r => r[barCol.key]), 0.0001) : 1;

  const celula = (col, r) => {
    const val = r[col.key];
    if (col.type === "name") return `<span class="col-name">${escapeHtml(val)}</span>`;
    if (col.type === "bar") {
      const pct = Math.max(0, val / maxValue * 100);
      return `<span class="col-bar"><span class="track"><span class="fill" style="width:${pct}%"></span></span><span class="col-bar-val">${col.money ? formatMoney(val) : fmt(val)}${col.suffix || ""}</span></span>`;
    }
    return `<span class="col-num">${col.money ? formatMoney(val) : fmt(val)}${col.suffix || ""}</span>`;
  };

  const headHtml = `<div class="dash-table-head">${columns.map(c => `<span class="col-${c.type}">${escapeHtml(c.label)}</span>`).join("")}</div>`;
  const rowsHtml = rows.map(r => `<div class="dash-table-row">${columns.map(c => celula(c, r)).join("")}</div>`).join("");
  return `<div class="dash-table">${headHtml}${rowsHtml}</div>`;
}

// ---- mapa por estado (4º estilo dos cards "por Estado") ----
// SVG buscado uma vez só (assets/mapa-brasil-estados.svg, contorno real dos
// 27 estados) e reaproveitado -- fica em cache tanto em sucesso quanto em
// falha da promise, então uma rede instável não faz o site tentar nunca mais.
let mapaBrasilSvgPromise = null;
function getMapaBrasilSvg() {
  if (!mapaBrasilSvgPromise) {
    mapaBrasilSvgPromise = fetch("assets/mapa-brasil-estados.svg").then(r => r.text());
  }
  return mapaBrasilSvgPromise;
}

function mixOrangeMapa(t) {
  // interpola entre laranja claro e escuro da marca, com piso de 0.35 na
  // intensidade -- sem isso, o menor valor real ficava quase ilegível, perto
  // demais da cor de "sem dado"
  const tt = 0.35 + t * 0.65;
  const a = [255, 200, 163], b = [198, 79, 12];
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * tt));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// pinta e liga o tooltip do mapa já inserido dentro de `container` -- rows é
// o mesmo [{label, value}] que os outros estilos (barra/rosca/tabela) usam,
// label sendo a sigla do estado (UF) nesses três cards.
function pintarMapaEstados(container, rows, { valueIsMoney = true, suffix = "" } = {}) {
  const svgEl = container.querySelector(".dash-mapa-svg");
  const tooltip = container.querySelector(".dash-mapa-tooltip");
  if (!svgEl || !tooltip) return;
  const dados = {};
  rows.forEach(r => { dados[r.label] = r.value; });
  const max = Math.max(0, ...Object.values(dados));
  svgEl.querySelectorAll(".state[id]").forEach(el => {
    const uf = el.id;
    const valor = dados[uf] || 0;
    const temDado = valor > 0;
    el.style.fill = temDado ? mixOrangeMapa(max > 0 ? valor / max : 0) : "var(--mapa-sem-dado)";
    el.onmousemove = (e) => {
      const rect = container.getBoundingClientRect();
      tooltip.style.left = (e.clientX - rect.left) + "px";
      tooltip.style.top = (e.clientY - rect.top) + "px";
      const valTxt = (valueIsMoney ? formatMoney(valor) : fmt(valor)) + suffix;
      tooltip.innerHTML = temDado ? `${uf} · <b>${valTxt}</b>` : `${uf} · sem dado no período`;
      tooltip.classList.add("show");
    };
    el.onmouseleave = () => tooltip.classList.remove("show");
  });
}

// Despachante genérico: desenha um card de "categoria + valor" (rows: [{label, value}])
// no estilo escolhido pelo usuário no seletor de "Escolher dashboards" (barra/rosca/
// tabela/mapa, ver getDashCardEstilo()) -- monta o miolo do card (#bodyId) do zero a
// cada chamada, então funciona junto com o resto de renderDashboard() rodando de novo
// a cada mudança de filtro/realtime, do jeito que os outros cards já fazem.
function renderDashCardVariavel(cardKey, bodyId, canvasId, rows, { valueIsMoney = true, suffix = "", horizontal = false, totalMode = "sum", maxRows = 6, tabelaRica = null, mediaFixa = null } = {}) {
  const body = document.getElementById(bodyId);
  if (!body) return;
  const estilo = getDashCardEstilo(cardKey);

  const seletor = document.querySelector(`[data-dashestilo-for="${cardKey}"]`);
  if (seletor) {
    seletor.querySelectorAll("[data-estilo]").forEach(b => b.classList.toggle("active", b.dataset.estilo === estilo));
  }

  if (estilo === "tabela") {
    if (tabelaRica) {
      body.innerHTML = dashTableHtml(tabelaRica.rows, tabelaRica.columns);
    } else {
      body.innerHTML = dashTableHtml(
        rows.map(r => ({ nome: r.label, valor: r.value })),
        [
          { key: "nome", label: "Nome", type: "name" },
          { key: "valor", label: "Valor", type: "bar", money: valueIsMoney, suffix }
        ]
      );
    }
    return;
  }

  if (estilo === "mapa") {
    body.innerHTML = `
      <div class="dash-mapa-wrap"><div class="dash-mapa-tooltip"></div></div>
      <div class="dash-mapa-legenda"><span>sem dado</span><span class="dash-mapa-legenda-barra"></span><span>maior valor</span></div>
      <div class="dash-footer" id="${bodyId}Foot"></div>
    `;
    const wrap = body.querySelector(".dash-mapa-wrap");
    getMapaBrasilSvg().then(svgText => {
      // se o usuário já trocou de estilo/tela antes do fetch terminar, `wrap`
      // não está mais no documento -- não faz sentido pintar um mapa órfão
      if (!document.body.contains(wrap)) return;
      wrap.insertAdjacentHTML("afterbegin", svgText);
      pintarMapaEstados(body, rows, { valueIsMoney, suffix });
    });
    document.getElementById(`${bodyId}Foot`).innerHTML = dashFooterHtml(rows, { money: valueIsMoney, suffix, totalMode, maxRows, mediaFixa });
    return;
  }

  const donutClass = estilo === "rosca" ? " dash-canvas-wrap-donut" : "";
  body.innerHTML = `<div class="dash-canvas-wrap${donutClass}"><canvas id="${canvasId}"></canvas></div><div class="dash-footer" id="${bodyId}Foot"></div>`;

  const labels = rows.map(r => r.label);
  const data = rows.map(r => r.value);
  const def = DASH_CARD_DEFS.find(d => d.key === cardKey);

  if (estilo === "rosca") {
    const folded = foldTopN(labels, data);
    dashChart(canvasId,
      dashDonutConfig(folded.labels, folded.data, { valueIsMoney, suffix }),
      { type: "donut", title: def ? def.label : cardKey, labels: folded.labels, data: folded.data, opts: { valueIsMoney, suffix, mediaFixa, totalMode } }
    );
  } else {
    dashChart(canvasId,
      dashBarConfig(labels, data, { horizontal, valueIsMoney, suffix, colors: categoricalBarColors(labels) }),
      { type: "bar", title: def ? def.label : cardKey, labels, data, opts: { horizontal, valueIsMoney, suffix, mediaFixa, totalMode } }
    );
  }
  document.getElementById(`${bodyId}Foot`).innerHTML = dashFooterHtml(rows, { money: valueIsMoney, suffix, totalMode, maxRows, mediaFixa });
}

function dashBarConfig(labels, data, { horizontal = false, valueIsMoney = true, colors = null, abbreviate = true, suffix = "" } = {}) {
  const maxLen = horizontal ? 20 : 11;
  const categoryTick = function (value) {
    const label = this.getLabelForValue(value);
    return abbreviate ? abbrevLabel(label, maxLen) : label;
  };
  const valorTick = (v) => (valueIsMoney ? formatMoney(v) : fmt(v)) + suffix;
  return {
    type: "bar",
    plugins: [dashBarValueLabelsPlugin],
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors || DASH_COLORS.bar,
        borderRadius: 4,
        maxBarThickness: 46
      }]
    },
    options: {
      indexAxis: horizontal ? "y" : "x",
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 18, right: horizontal ? 46 : 8 } },
      plugins: {
        legend: { display: false },
        dashBarValueLabels: { valueIsMoney, suffix },
        tooltip: {
          callbacks: {
            title: (items) => items.length ? labels[items[0].dataIndex] : "",
            label: (ctx) => valorTick(ctx.parsed[horizontal ? "x" : "y"])
          }
        }
      },
      scales: {
        x: {
          grid: { color: horizontal ? DASH_COLORS.grid : "transparent" },
          ticks: {
            color: DASH_COLORS.text, font: { size: 10.5 },
            callback: horizontal ? valorTick : categoryTick,
            maxRotation: horizontal ? 0 : 40, minRotation: horizontal ? 0 : 40
          }
        },
        y: {
          grid: { color: horizontal ? "transparent" : DASH_COLORS.grid },
          ticks: {
            color: DASH_COLORS.text, font: { size: 10.5 },
            callback: !horizontal ? valorTick : categoryTick
          }
        }
      }
    }
  };
}

function renderDashboard() {
  refreshDashColors();
  atualizarAlertaEstoqueBaixo();
  applyDashVisibility();
  if (dashPeriodo) dashPeriodo.atualizar();
  const vendas = getVendasDoPeriodoDash();

  const totalFaturamento = vendas.reduce((a, v) => a + v.valorVenda, 0);
  const totalPneus = vendas.reduce((a, v) => a + v.quantidadePneus, 0);
  const totalComissao = vendas.reduce((a, v) => a + comissaoTotalVenda(v), 0);
  const totalFrete = vendas.reduce((a, v) => a + (v.valorFrete || 0), 0);

  // comparação com o mês anterior, pra faixa de destaque (Indicadores Gerais) --
  // null quando o filtro é "Todos os meses" ou o mês anterior não tem venda nenhuma.
  // com vários meses escolhidos, compara com o período imediatamente anterior do mesmo tamanho
  // (3 meses contra os 3 meses antes deles); com um mês só, é o mês anterior como sempre foi.
  const mesesPeriodo = dashPeriodo ? dashPeriodo.meses() : [];
  // Só compara se o período anterior inteiro cabe dentro da base (começa no primeiro mês com venda ou depois);
  // senão seria 4 meses contra 1 mês de dado e a seta mentiria.
  const primeiroMesDaBase = state.vendas.reduce((m, v) => { const k = (v.data || "").slice(0, 7); return k.length === 7 && (m === "" || k < m) ? k : m; }, "");
  const anterioresDoPeriodo = dashPeriodo ? dashPeriodo.anteriores() : [];
  const mesesAnteriores = new Set(anterioresDoPeriodo.every(k => k >= primeiroMesDaBase) ? anterioresDoPeriodo : []);
  const rotuloAnterior = mesesPeriodo.length > 1 ? "período anterior" : "mês anterior";
  let vendasMesAnt = mesesAnteriores.size ? state.vendas.filter(v => mesesAnteriores.has((v.data || "").slice(0, 7))) : [];
  // Se o mês selecionado é o mês em andamento (hoje), o mês atual só tem dado até
  // hoje -- comparar com o mês anterior INTEIRO não é justo (mês incompleto vs.
  // mês completo sempre parece uma queda enorme). Trunca o mês anterior na mesma
  // "época" (mesmo dia do mês) pra comparar coisa comparável. Mês selecionado no
  // passado (já fechado) continua comparando mês cheio com mês cheio, sem truncar.
  const hoje = new Date();
  const mesRealAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  if (mesesPeriodo.includes(mesRealAtual)) {
    // o mês anterior que corresponde ao mês em andamento: só até o mesmo dia
    const mesCorrespondente = sdMesAdd(mesRealAtual, -mesesPeriodo.length);
    const diaCorte = hoje.getDate();
    vendasMesAnt = vendasMesAnt.filter(v => (v.data || "").slice(0, 7) !== mesCorrespondente || Number((v.data || "").slice(8, 10)) <= diaCorte);
  }
  const totalFaturamentoAnt = vendasMesAnt.length ? vendasMesAnt.reduce((a, v) => a + v.valorVenda, 0) : null;
  const totalPneusAnt = vendasMesAnt.length ? vendasMesAnt.reduce((a, v) => a + v.quantidadePneus, 0) : null;
  const totalComissaoAnt = vendasMesAnt.length ? vendasMesAnt.reduce((a, v) => a + comissaoTotalVenda(v), 0) : null;
  const totalFreteAnt = vendasMesAnt.length ? vendasMesAnt.reduce((a, v) => a + (v.valorFrete || 0), 0) : null;
  const { media: mediaParcelas } = mediaParcelasDe(vendas);
  const { media: mediaParcelasAnt } = vendasMesAnt.length ? mediaParcelasDe(vendasMesAnt) : { media: null };

  // por vendedor / estado / transportadora / forma / cliente
  const porVendedor = {}, porEstado = {}, porTransp = {}, porForma = {}, porCliente = {};
  const canonVend = criarCanonicoVendedor();
  vendas.forEach(v => {
    participantesVenda(v).filter(p => p.principal || p.nome).forEach(p => {
      const vend = canonVend(p.nome) || "(sem representante)";
      if (!porVendedor[vend]) porVendedor[vend] = { faturamento: 0, comissao: 0, qtd: 0 };
      porVendedor[vend].faturamento += v.valorVenda; // a venda conta inteira pra cada representante dela
      porVendedor[vend].comissao += p.comissao;
      porVendedor[vend].qtd += 1;
    });

    const cli = getCliente(v.cliente);
    const uf = (cli && cli.estado) || "—";
    if (!porEstado[uf]) porEstado[uf] = { faturamento: 0, pneus: 0, frete: 0 };
    porEstado[uf].faturamento += v.valorVenda;
    porEstado[uf].pneus += v.quantidadePneus;
    porEstado[uf].frete += v.valorFrete || 0;

    const transp = v.transportadora || "(não informado)";
    if (!porTransp[transp]) porTransp[transp] = { qtd: 0, frete: 0 };
    porTransp[transp].qtd += 1;
    porTransp[transp].frete += v.valorFrete || 0;

    acumularPorFormaPagamento(porForma, v);

    if (!porCliente[v.cliente]) porCliente[v.cliente] = { faturamento: 0, pneus: 0, qtd: 0 };
    porCliente[v.cliente].faturamento += v.valorVenda;
    porCliente[v.cliente].pneus += v.quantidadePneus;
    porCliente[v.cliente].qtd += 1;
  });

  const vendedores = Object.entries(porVendedor).sort((a, b) => b[1].faturamento - a[1].faturamento);
  const estados = Object.entries(porEstado).sort((a, b) => b[1].faturamento - a[1].faturamento);
  const transportadoras = Object.entries(porTransp)
    .filter(([nome]) => nome !== "Cliente retira")
    .sort((a, b) => b[1].frete - a[1].frete);
  const transportadorasPorQtd = Object.entries(porTransp).sort((a, b) => b[1].qtd - a[1].qtd);
  const formas = Object.entries(porForma).sort((a, b) => b[1] - a[1]);
  const clientesRank = Object.entries(porCliente).sort((a, b) => b[1].faturamento - a[1].faturamento);
  // "estados"/"vendedores" acima são ordenados por faturamento -- serve pros cards
  // que MOSTRAM faturamento (Faturamento por Estado, Faturamento por Representante),
  // mas 3 outros cards reaproveitavam essa mesma ordem pra mostrar OUTRA métrica
  // (pneus, comissão, %frete) -- o rodapé/rosca corta e destaca por posição, então
  // o estado/vendedor com o maior valor DAQUELE card podia ficar escondido dentro
  // de "+N outros" só porque não era o maior em faturamento (achado em revisão).
  const estadosPorPneus = Object.entries(porEstado).sort((a, b) => b[1].pneus - a[1].pneus);
  const vendedoresPorComissao = Object.entries(porVendedor).filter(([, d]) => d.comissao > 0).sort((a, b) => b[1].comissao - a[1].comissao);

  // 0. Evolução mensal do faturamento -- independente do dashMesFiltro, sempre o
  // ano todo (Jan a Dez, não "o mês selecionado"), pra mostrar a trajetória do ano.
  const mesesEvolucao = mesesDoAno(anoEvolucaoMensal());
  const labelsEvolucao = mesesEvolucao.map(mes => {
    const [ano, m] = mes.split("-");
    return `${MES_ABREV[m] || m}/${ano.slice(2)}`;
  });
  const faturamentoPorMes = mesesEvolucao.map(mes =>
    state.vendas.filter(v => (v.data || "").slice(0, 7) === mes).reduce((a, v) => a + v.valorVenda, 0)
  );
  dashChart("chartEvolucaoMensal",
    dashLineConfig(labelsEvolucao, faturamentoPorMes, { valueIsMoney: true }),
    { type: "line", title: "Evolução Mensal do Faturamento", labels: labelsEvolucao, data: faturamentoPorMes, opts: { valueIsMoney: true, totalMode: "both" } }
  );
  document.getElementById("footEvolucaoMensal").innerHTML = dashFooterHtml(
    mesesEvolucao.map((mes, i) => ({ label: labelsEvolucao[i], value: faturamentoPorMes[i] })),
    { money: true, totalMode: "both", maxRows: 12 }
  );

  // 1. Volume de pneus vendidos por estado
  renderDashCardVariavel("pneusEstado", "bodyPneusEstado", "chartPneusEstado",
    estadosPorPneus.map(([uf, d]) => ({ label: uf, value: d.pneus })), { valueIsMoney: false, suffix: " un." }
  );

  // 1b. Pneus mais vendidos por medida (soma de todos os códigos daquela medida)
  const movimentosVenda = getMovimentosVendaDoPeriodoDash();
  const porMedidaVendida = {};
  movimentosVenda.forEach(m => {
    const p = getProduto(m.codigo);
    const medidaBase = p ? extractMedidaBase(p.medida) : "OUTRA";
    porMedidaVendida[medidaBase] = (porMedidaVendida[medidaBase] || 0) + m.quantidade;
  });
  const rankingMedida = Object.entries(porMedidaVendida).sort((a, b) => b[1] - a[1]).slice(0, 10);
  renderDashCardVariavel("pneusMaisVendidos", "bodyPneusMaisVendidos", "chartPneusMaisVendidos",
    rankingMedida.map(([medida, qtd]) => ({ label: medida, value: qtd })), { horizontal: true, valueIsMoney: false, suffix: " un." }
  );

  // 2. Faturamento por representante -- tabela rica (Vendas) quando o estilo escolhido for
  // "tabela"; em barra/rosca usa só nome+faturamento como qualquer outro card variável.
  // Comissão saiu daqui a pedido do usuário -- quem quiser ver comissão usa o card
  // dedicado "Comissão por Representante" (key comissaoRepresentante), logo abaixo.
  renderDashCardVariavel("faturamentoRepresentante", "bodyFaturamentoRepresentante", "chartFaturamentoRepresentante",
    vendedores.map(([nome, d]) => ({ label: nome, value: d.faturamento })),
    {
      valueIsMoney: true,
      tabelaRica: {
        rows: vendedores.map(([nome, d]) => ({ nome, qtd: d.qtd, faturamento: d.faturamento })),
        columns: [
          { key: "nome", label: "Representante", type: "name" },
          { key: "qtd", label: "Vendas", type: "num" },
          { key: "faturamento", label: "Faturamento", type: "bar", money: true }
        ]
      }
    }
  );

  // 3. Quantidade de NFs por transportadora
  renderDashCardVariavel("nfTransportadora", "bodyNfTransportadora", "chartNFTransportadora",
    transportadorasPorQtd.map(([nome, d]) => ({ label: nome, value: d.qtd })), { valueIsMoney: false, suffix: " NF(s)" }
  );

  // 4. Gastos com frete por transportadora
  renderDashCardVariavel("freteTransportadora", "bodyFreteTransportadora", "chartFreteTransportadora",
    transportadoras.map(([nome, d]) => ({ label: nome, value: d.frete }))
  );

  // 5. Indicadores gerais — números isolados, escalas diferentes (R$, unidades) não cabem no mesmo eixo.
  // Faixa de destaque no topo do Dashboard (site/styles.css .dash-card-hero) -- ícone + delta
  // vs. mês anterior por tile (null quando "Todos os meses" ou sem venda no mês anterior).
  // "Faturamento anual" é fixo -- não usa dashMesFiltro, sempre o ano da Evolução
  // Mensal (mesmo cálculo de anoEvolucaoMensal()), pra nunca destoar do total do
  // gráfico ao lado só porque alguém trocou o filtro de mês (dúvida real que já
  // apareceu -- pedido do usuário pra deixar essa referência sempre visível).
  const anoIndicadores = anoEvolucaoMensal();
  const faturamentoAnual = state.vendas
    .filter(v => (v.data || "").slice(0, 4) === anoIndicadores)
    .reduce((a, v) => a + v.valorVenda, 0);
  // "Faturamento mensal" só quando o filtro é de fato um mês -- com "Todos os
  // meses" (mesFiltroValue === "todos") o valor é um total geral, não mensal,
  // então o rótulo volta a ser genérico pra não afirmar algo que não é verdade.
  const labelFaturamento = mesesPeriodo.length === 1 ? "Faturamento mensal" : "Faturamento";
  document.getElementById("statsIndicadores").innerHTML = [
    { lbl: labelFaturamento, val: formatMoney(totalFaturamento), icone: "i-invoice", delta: dashDeltaHtml(totalFaturamento, totalFaturamentoAnt, false, rotuloAnterior) },
    { lbl: `Faturamento anual (${anoIndicadores})`, val: formatMoney(faturamentoAnual), icone: "i-calendar", delta: "" },
    { lbl: "Pneus vendidos", val: fmt(totalPneus) + " un.", icone: "i-package", delta: dashDeltaHtml(totalPneus, totalPneusAnt, false, rotuloAnterior) },
    { lbl: "Comissão", val: formatMoney(totalComissao), icone: "i-tag", delta: dashDeltaHtml(totalComissao, totalComissaoAnt, true, rotuloAnterior) },
    { lbl: "Custo de frete", val: formatMoney(totalFrete), icone: "i-truck", delta: dashDeltaHtml(totalFrete, totalFreteAnt, true, rotuloAnterior) },
    // só entre vendas com parcelas informadas -- PIX e campo em branco ficam de
    // fora da conta (mesmo critério de mediaParcelasDe usado no perfil do cliente)
    { lbl: "Média de parcelas", val: mediaParcelas != null ? `${mediaParcelas.toFixed(1).replace(".", ",")}x` : "—", icone: "i-layers",
      delta: mediaParcelas != null ? dashDeltaHtml(mediaParcelas, mediaParcelasAnt, false, rotuloAnterior) : "" }
  ].map(s => `
    <div class="dash-stat-tile">
      <div class="dash-stat-tile-icon"><svg class="ic" viewBox="0 0 20 20"><use href="#${s.icone}"/></svg></div>
      <div class="lbl">${s.lbl}</div>
      <div class="val">${s.val}</div>
      ${s.delta}
    </div>
  `).join("");

  // 6. Percentual médio de frete por estado
  // % de frete = frete total ÷ faturamento total (de todas as vendas do estado, inclusive as sem frete), não a média
  // das % de cada venda: uma venda pequena não pesa igual a uma grande. Estado sem nenhum frete fica de fora.
  const estadosComFrete = estados.filter(([, d]) => d.frete > 0 && d.faturamento > 0);
  const percPorEstado = estadosComFrete.map(([uf, d]) => ({
    uf, pct: +(d.frete / d.faturamento * 100).toFixed(1)
  })).sort((a, b) => b.pct - a.pct); // ordem própria (%), não a herdada de "estados" (faturamento)
  const percFreteGeral = totalFaturamento > 0 ? +(totalFrete / totalFaturamento * 100).toFixed(1) : null;
  renderDashCardVariavel("fretePercEstado", "bodyFretePercEstado", "chartFretePercEstado",
    percPorEstado.map(x => ({ label: x.uf, value: x.pct })),
    { valueIsMoney: false, suffix: "%", totalMode: "avg", mediaFixa: percFreteGeral }
  );

  // 7. Faturamento por estado
  renderDashCardVariavel("faturamentoEstado", "bodyFaturamentoEstado", "chartFaturamentoEstado",
    estados.map(([uf, d]) => ({ label: uf, value: d.faturamento }))
  );

  // 8. Faturamento por cliente (top 10, horizontal — muitos nomes longos)
  const top10Clientes = clientesRank.slice(0, 10);
  renderDashCardVariavel("faturamentoCliente", "bodyFaturamentoCliente", "chartFaturamentoCliente",
    top10Clientes.map(([nome, d]) => ({ label: nome, value: d.faturamento })), { horizontal: true }
  );

  // 9. Top 5 clientes -- tabela rica (Vendas) quando o estilo for "tabela".
  const top5 = clientesRank.slice(0, 5);
  renderDashCardVariavel("top5Clientes", "bodyTop5Clientes", "chartTop5Clientes",
    top5.map(([nome, d]) => ({ label: nome, value: d.faturamento })),
    {
      tabelaRica: {
        rows: top5.map(([nome, d]) => ({ nome, qtd: d.qtd, faturamento: d.faturamento })),
        columns: [
          { key: "nome", label: "Cliente", type: "name" },
          { key: "qtd", label: "Vendas", type: "num" },
          { key: "faturamento", label: "Faturamento", type: "bar", money: true }
        ]
      }
    }
  );

  // 10. Comissão por representante
  renderDashCardVariavel("comissaoRepresentante", "bodyComissaoRepresentante", "chartComissaoRepresentante",
    vendedoresPorComissao.map(([nome, d]) => ({ label: nome, value: d.comissao }))
  );

  // 11. Distribuição das formas de pagamento (horizontal — muitas categorias, nomes longos)
  renderDashCardVariavel("formaPagamento", "bodyFormaPagamento", "chartFormaPagamento",
    formas.map(([nome, valor]) => ({ label: nome, value: valor })), { horizontal: true, maxRows: 8 }
  );

  wireDashCardExpand();
}

function wireDashCardExpand() {
  document.querySelectorAll("#view-dashboard .dash-canvas-wrap").forEach(wrap => {
    const canvas = wrap.querySelector("canvas");
    if (!canvas || !dashChartSpecs[canvas.id]) return;
    wrap.classList.add("is-expandable");
    wrap.onclick = () => openChartModal(canvas.id);
  });
}

function openChartModal(canvasId) {
  const spec = dashChartSpecs[canvasId];
  if (!spec) return;

  document.getElementById("chartModalTitle").textContent = spec.title;

  let config;
  if (spec.type === "donut") {
    config = dashDonutConfig(spec.labels, spec.data, { ...spec.opts, abbreviate: false });
  } else if (spec.type === "pct") {
    config = dashBarConfig(spec.labels, spec.data, { ...spec.opts, valueIsMoney: false, abbreviate: false });
    config.options.plugins.tooltip.callbacks = { label: (ctx) => ctx.parsed.y + "%" };
    config.options.scales.y.ticks.callback = (v) => v + "%";
  } else if (spec.type === "line") {
    // Evolução Mensal é de linha: o pop-up tem que abrir a mesma linha, não virar barras
    config = dashLineConfig(spec.labels, spec.data, { ...spec.opts });
  } else {
    // mesmas cores por categoria do gráfico pequeno (senão as barras abrem todas de uma cor só)
    config = dashBarConfig(spec.labels, spec.data, { ...spec.opts, abbreviate: false, colors: categoricalBarColors(spec.labels) });
  }

  if (dashModalChart) dashModalChart.destroy();
  dashModalChart = new Chart(document.getElementById("chartModalCanvas"), config);

  const money = spec.type !== "pct";
  document.getElementById("chartModalFooter").innerHTML = dashFooterHtml(
    spec.labels.map((label, i) => ({ label, value: spec.data[i] })),
    {
      money: spec.opts && spec.opts.valueIsMoney === false ? false : money, maxRows: 100,
      suffix: (spec.opts && spec.opts.suffix) || (spec.type === "pct" ? "%" : ""),
      // mesmo rodapé do card pequeno (Total, Média, ou os dois; % de frete com o "Geral" calculado)
      totalMode: (spec.opts && spec.opts.totalMode) || "sum",
      mediaFixa: spec.opts && spec.opts.mediaFixa !== undefined ? spec.opts.mediaFixa : null
    }
  );

  document.getElementById("chartModalOverlay").classList.add("show");
}

function closeChartModal() {
  document.getElementById("chartModalOverlay").classList.remove("show");
}

function renderFaturamento() {
  populateMesFiltro("fatMesFiltro");
  const vendas = getVendasFiltradas();

  const totalFaturamento = vendas.reduce((a, v) => a + v.valorVenda, 0);
  const totalPneus = vendas.reduce((a, v) => a + v.quantidadePneus, 0);
  const totalComissao = vendas.reduce((a, v) => a + comissaoTotalVenda(v), 0);
  const totalFrete = vendas.reduce((a, v) => a + (v.valorFrete || 0), 0);
  const vendasTrademaster = vendas.filter(v => v.valorRecebido != null);
  const totalDiferencaTrademaster = vendasTrademaster.reduce((a, v) => a + (v.valorVenda - v.valorRecebido), 0);

  // delta vs. mesma época do mês passado -- mesma lógica do Dashboard (mesAnterior()
  // + truncar o mês anterior no mesmo dia quando o mês selecionado é o corrente).
  // Só faz sentido comparar quando o único filtro ativo é o mês: uma fatia filtrada
  // por vendedor/forma/período/busca não tem um "mês anterior" equivalente pra comparar.
  const filtroExtraAtivo = fatFiltroExtraAtivo();
  let totalFaturamentoAnt = null, totalPneusAnt = null, totalComissaoAnt = null, totalFreteAnt = null;
  if (!filtroExtraAtivo) {
    const mesFiltroValue = document.getElementById("fatMesFiltro").value;
    const mesAnt = mesAnterior(mesFiltroValue);
    let vendasMesAnt = mesAnt ? state.vendas.filter(v => (v.data || "").slice(0, 7) === mesAnt) : [];
    const hoje = new Date();
    const mesRealAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
    if (mesFiltroValue === mesRealAtual) {
      const diaCorte = hoje.getDate();
      vendasMesAnt = vendasMesAnt.filter(v => Number((v.data || "").slice(8, 10)) <= diaCorte);
    }
    if (vendasMesAnt.length) {
      totalFaturamentoAnt = vendasMesAnt.reduce((a, v) => a + v.valorVenda, 0);
      totalPneusAnt = vendasMesAnt.reduce((a, v) => a + v.quantidadePneus, 0);
      totalComissaoAnt = vendasMesAnt.reduce((a, v) => a + comissaoTotalVenda(v), 0);
      totalFreteAnt = vendasMesAnt.reduce((a, v) => a + (v.valorFrete || 0), 0);
    }
  }

  document.getElementById("fatKpis").innerHTML = [
    { lbl: "Faturamento no período", val: formatMoney(totalFaturamento), accent: true, delta: dashDeltaHtml(totalFaturamento, totalFaturamentoAnt) },
    { lbl: "Pneus vendidos", val: fmt(totalPneus), delta: dashDeltaHtml(totalPneus, totalPneusAnt) },
    { lbl: "Total de comissão", val: formatMoney(totalComissao), delta: dashDeltaHtml(totalComissao, totalComissaoAnt, true) },
    { lbl: "Custo de frete", val: formatMoney(totalFrete), delta: dashDeltaHtml(totalFrete, totalFreteAnt, true) },
    { lbl: "Diferença Trademaster", val: formatMoney(totalDiferencaTrademaster),
      delta: `<div class="delta neutral">${vendasTrademaster.length ? `${fmt(vendasTrademaster.length)} boleto(s) no período` : "nenhum boleto Trademaster"}</div>` }
  ].map(k => `
    <div class="kpi ${k.accent ? "accent" : ""}">
      <div class="lbl">${k.lbl}</div>
      <div class="val" style="font-size:19px;">${k.val}</div>
      ${k.delta}
    </div>
  `).join("");

  // por vendedor
  const porVendedor = {};
  const canonVend = criarCanonicoVendedor();
  vendas.forEach(v => {
    participantesVenda(v).filter(p => p.principal || p.nome).forEach(p => {
      const key = canonVend(p.nome) || "(sem representante)";
      if (!porVendedor[key]) porVendedor[key] = { faturamento: 0, comissao: 0 };
      porVendedor[key].faturamento += v.valorVenda;
      porVendedor[key].comissao += p.comissao;
    });
  });
  const vendedores = Object.entries(porVendedor).sort((a, b) => b[1].faturamento - a[1].faturamento);
  const maxVendedor = vendedores.length ? vendedores[0][1].faturamento : 1;
  document.getElementById("fatVendedorTbody").innerHTML = vendedores.length === 0
    ? `<tr><td colspan="3" class="muted">Nenhuma venda no período.</td></tr>`
    : vendedores.map(([nome, d]) => `
      <tr>
        <td>${escapeHtml(nome)}</td>
        <td class="num">${valorBarCellHtml(d.faturamento, maxVendedor)}</td>
        <td class="num mono">${formatMoney(d.comissao)}</td>
      </tr>
    `).join("");

  // por estado
  const porEstado = {};
  vendas.forEach(v => {
    const cli = getCliente(v.cliente);
    const uf = (cli && cli.estado) || "—";
    if (!porEstado[uf]) porEstado[uf] = { faturamento: 0, pneus: 0, frete: 0 };
    porEstado[uf].faturamento += v.valorVenda;
    porEstado[uf].pneus += v.quantidadePneus;
    porEstado[uf].frete += v.valorFrete || 0;
  });
  const estados = Object.entries(porEstado).sort((a, b) => b[1].faturamento - a[1].faturamento);
  const maxEstado = estados.length ? estados[0][1].faturamento : 1;
  document.getElementById("fatEstadoTbody").innerHTML = estados.length === 0
    ? `<tr><td colspan="4" class="muted">Nenhuma venda no período.</td></tr>`
    : estados.map(([uf, d]) => {
      const media = d.frete > 0 && d.faturamento > 0 ? d.frete / d.faturamento * 100 : null;
      return `
        <tr>
          <td class="mono">${escapeHtml(uf)}</td>
          <td class="num">${valorBarCellHtml(d.faturamento, maxEstado)}</td>
          <td class="num mono">${fmt(d.pneus)}</td>
          <td class="num mono">${media !== null ? media.toFixed(1).replace(".", ",") + "%" : "—"}</td>
        </tr>
      `;
    }).join("");

  // por transportadora
  const porTransp = {};
  vendas.forEach(v => {
    const key = v.transportadora || "(não informado)";
    if (!porTransp[key]) porTransp[key] = { qtd: 0, frete: 0 };
    porTransp[key].qtd += 1;
    porTransp[key].frete += v.valorFrete || 0;
  });
  const transportadoras = Object.entries(porTransp).sort((a, b) => b[1].frete - a[1].frete);
  const maxTransp = transportadoras.length ? transportadoras[0][1].frete : 1;
  document.getElementById("fatTransportadoraTbody").innerHTML = transportadoras.length === 0
    ? `<tr><td colspan="3" class="muted">Nenhuma venda no período.</td></tr>`
    : transportadoras.map(([nome, d]) => `
      <tr>
        <td>${escapeHtml(nome)}</td>
        <td class="num mono">${fmt(d.qtd)}</td>
        <td class="num">${valorBarCellHtml(d.frete, maxTransp)}</td>
      </tr>
    `).join("");

  // formas de pagamento
  const porForma = {};
  vendas.forEach(v => acumularPorFormaPagamento(porForma, v));
  const formas = Object.entries(porForma).sort((a, b) => b[1] - a[1]);
  const maxForma = formas.length ? formas[0][1] : 1;
  document.getElementById("fatFormaPagList").innerHTML = formas.length === 0
    ? `<div class="muted" style="font-size:13px;">Nenhuma venda no período.</div>`
    : formas.map(([nome, valor]) => `
      <div class="rank-row">
        <div class="rank-main" style="margin-left:0;">
          <div class="rank-label"><span>${escapeHtml(nome)}</span><span class="n">${formatMoney(valor)}</span></div>
          <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.max(4, (valor / maxForma) * 100)}%"></div></div>
        </div>
      </div>
    `).join("");

  // por cliente
  const porCliente = {};
  vendas.forEach(v => {
    if (!porCliente[v.cliente]) porCliente[v.cliente] = { faturamento: 0, pneus: 0 };
    porCliente[v.cliente].faturamento += v.valorVenda;
    porCliente[v.cliente].pneus += v.quantidadePneus;
  });
  const clientesRank = Object.entries(porCliente).sort((a, b) => b[1].faturamento - a[1].faturamento);
  const maxCliente = clientesRank.length ? clientesRank[0][1].faturamento : 1;
  const tbodyCliente = document.getElementById("fatClienteTbody");
  const emptyCliente = document.getElementById("fatClienteEmpty");
  if (clientesRank.length === 0) {
    tbodyCliente.innerHTML = "";
    emptyCliente.style.display = "block";
  } else {
    emptyCliente.style.display = "none";
    tbodyCliente.innerHTML = clientesRank.map(([nome, d], i) => {
      const cli = getCliente(nome);
      return `
        <tr class="${i < 5 ? "frete-row-contratada" : ""}">
          <td class="mono">${i + 1}</td>
          <td>${escapeHtml(nome)}</td>
          <td class="mono muted">${escapeHtml((cli && cli.estado) || "—")}</td>
          <td class="num">${valorBarCellHtml(d.faturamento, maxCliente)}</td>
          <td class="num mono">${fmt(d.pneus)}</td>
        </tr>
      `;
    }).join("");
  }
}

// célula de valor com uma barra proporcional embaixo, pra bater o olho e comparar
// sem ler número por número -- usado nas tabelas de análise do Faturamento.
function valorBarCellHtml(valor, max) {
  const pct = Math.max(4, (valor / (max || 1)) * 100);
  return `<div class="valor-bar-cell"><span class="mono">${formatMoney(valor)}</span><div class="valor-bar-track"><div class="valor-bar-fill" style="width:${pct}%"></div></div></div>`;
}

let clientesSelecionadosParaMesclar = new Set();

// resumo de vendas por cliente numa passada só (faturamento + última compra) --
// mais leve que chamar getClienteStats() (que também monta histórico/ticket médio,
// coisa que só o painel de detalhe de UM cliente precisa) pra cada linha da lista.
function resumoVendasPorCliente() {
  const porCliente = {};
  state.vendas.forEach(v => {
    if (!porCliente[v.cliente]) porCliente[v.cliente] = { faturamento: 0, ultimaCompra: null };
    porCliente[v.cliente].faturamento += v.valorVenda;
    if (!porCliente[v.cliente].ultimaCompra || v.data > porCliente[v.cliente].ultimaCompra) porCliente[v.cliente].ultimaCompra = v.data;
  });
  return porCliente;
}

// dias desde a última compra decidem o selo -- "novo" (nunca comprou) é diferente
// de "inativo" (comprou antes, mas já faz tempo).
function statusAtividadeCliente(ultimaCompra) {
  if (!ultimaCompra) return "novo";
  const dias = diasDesde(ultimaCompra);
  if (dias <= 60) return "ativo";
  if (dias <= 120) return "atencao";
  return "inativo";
}
const STATUS_ATIVIDADE_LABEL = { ativo: "Ativo", atencao: "Atenção", inativo: "Inativo", novo: "Novo" };
const STATUS_ATIVIDADE_PILL = { ativo: "pill-normal", atencao: "pill-atencao", inativo: "pill-esgotado", novo: "pill-neutro" };

// agrupa clientes pelo documento normalizado -- mesma normalização já usada em
// aprovarPreCadastro() pra bloquear duplicar CNPJ na aprovação; aqui detecta
// duplicados que já existem no cadastro.
function clientesDuplicadosPorDocumento() {
  const porDoc = {};
  state.clientes.forEach(c => {
    const doc = normalizarDocumentoTexto(c.documento);
    if (!doc) return;
    (porDoc[doc] = porDoc[doc] || []).push(c);
  });
  return Object.values(porDoc).filter(g => g.length > 1);
}

// Busca por CNPJ/CPF digitado com ou sem pontuação ("12345678" acha "12.345.678/0001-90"). Exige 3+ dígitos pra não casar à toa.
function documentoBateBusca(documento, busca) {
  const b = String(busca || "").replace(/\D/g, "");
  return b.length >= 3 && String(documento || "").replace(/\D/g, "").includes(b);
}

function renderClientes() {
  const search = (document.getElementById("cliSearch").value || "").trim().toLowerCase();

  const nomesExistentes = new Set(state.clientes.map(c => c.nome));
  clientesSelecionadosParaMesclar.forEach(n => { if (!nomesExistentes.has(n)) clientesSelecionadosParaMesclar.delete(n); });
  // se o cliente que estava aberto no painel sumiu (excluído, ou mesclado pra outro
  // nome), volta o painel pro estado vazio em vez de mostrar dado obsoleto.
  if (currentClienteModalNome && !nomesExistentes.has(currentClienteModalNome)) {
    currentClienteModalNome = null;
    document.getElementById("clienteDetalheConteudo").style.display = "none";
    document.getElementById("clienteDetalheVazio").style.display = "";
  }

  const resumo = resumoVendasPorCliente();

  const tagsUnicas = Array.from(new Set(state.clientes.flatMap(c => c.tags || []))).sort();
  const tagSelect = document.getElementById("cliFiltroTag");
  const tagAnterior = tagSelect.value;
  tagSelect.innerHTML = `<option value="">Todas as tags</option>` + tagsUnicas.map(t => `<option value="${escapeAttr(t)}">${escapeHtml(t)}</option>`).join("");
  tagSelect.value = tagsUnicas.includes(tagAnterior) ? tagAnterior : "";
  const tagFiltro = tagSelect.value;

  let rows = state.clientes.slice();
  if (document.getElementById("cliFiltroNovos").value === "novos") rows = rows.filter(c => clienteEhNovo(c.createdAt));
  if (search) rows = rows.filter(c => [c.nome, c.estado, c.cidade, c.documento].join(" ").toLowerCase().includes(search) || documentoBateBusca(c.documento, search));
  if (tagFiltro) rows = rows.filter(c => (c.tags || []).includes(tagFiltro));
  rows.sort((a, b) => a.nome.localeCompare(b.nome));

  document.getElementById("cliCount").textContent = rows.length === state.clientes.length ? `${state.clientes.length} cliente(s) cadastrado(s)` : `${rows.length} de ${state.clientes.length} cliente(s)`;

  const grupos = clientesDuplicadosPorDocumento();
  const nomesDup = new Set(grupos.flat().map(c => c.nome));

  document.getElementById("cliRows").innerHTML = rows.map(c => {
    const r = resumo[c.nome] || { faturamento: 0, ultimaCompra: null };
    const status = statusAtividadeCliente(r.ultimaCompra);
    return `
      <div class="split-row ${c.nome === currentClienteModalNome ? "active" : ""}" data-cliente="${escapeAttr(c.nome)}">
        <input type="checkbox" class="split-row-check write-ui" data-selcli="${escapeAttr(c.nome)}" ${clientesSelecionadosParaMesclar.has(c.nome) ? "checked" : ""}>
        <div class="split-row-body">
          <div class="split-row-top">
            <span class="split-row-nome">${(c.tags || []).some(t => t.trim().toLowerCase() === "inadimplente") ? `<span class="cliente-flag-inadimplente" title="Inadimplente"></span>` : ""}${escapeHtml(c.nome)}${clienteEhNovo(c.createdAt) ? " " + CLIENTE_NOVO_SELO : ""}</span>
            <span class="status-pill ${STATUS_ATIVIDADE_PILL[status]}">${STATUS_ATIVIDADE_LABEL[status]}</span>
          </div>
          <div class="split-row-meta">
            <span>${escapeHtml(c.cidade || "—")} · ${escapeHtml(c.estado || "—")}</span>
            <span class="fat mono">${formatMoney(r.faturamento)}</span>
          </div>
          ${nomesDup.has(c.nome) ? `<div class="split-row-dupflag">⚠ possível duplicado</div>` : ""}
        </div>
      </div>
    `;
  }).join("");

  document.querySelectorAll(".split-row-body").forEach(body => {
    body.addEventListener("click", () => {
      openClienteModal(body.closest(".split-row").dataset.cliente);
      renderClientes();
    });
  });

  document.querySelectorAll("[data-selcli]").forEach(chk => {
    chk.addEventListener("click", (e) => e.stopPropagation());
    chk.addEventListener("change", () => {
      if (chk.checked) clientesSelecionadosParaMesclar.add(chk.dataset.selcli);
      else clientesSelecionadosParaMesclar.delete(chk.dataset.selcli);
      atualizarBotaoMesclarClientes();
    });
  });

  // kpis
  const totalClientes = state.clientes.length;
  const novosNoMes = state.clientes.filter(c => clienteEhNovo(c.createdAt)).length;
  const inativos = state.clientes.filter(c => statusAtividadeCliente((resumo[c.nome] || {}).ultimaCompra) === "inativo").length;
  const comCompra = state.clientes.filter(c => (resumo[c.nome] || {}).faturamento > 0);
  const faturamentoMedio = comCompra.length
    ? comCompra.reduce((a, c) => a + resumo[c.nome].faturamento, 0) / comCompra.length
    : 0;
  document.getElementById("cliKpis").innerHTML = [
    { lbl: "Total de clientes", val: fmt(totalClientes), accent: true },
    { lbl: `Novos (${CLIENTE_NOVO_HORAS}h)`, val: fmt(novosNoMes) },
    { lbl: "Inativos (120+ dias)", val: fmt(inativos) },
    { lbl: "Faturamento médio / cliente", val: formatMoney(faturamentoMedio) }
  ].map(k => `
    <div class="kpi ${k.accent ? "accent" : ""}">
      <div class="lbl">${k.lbl}</div>
      <div class="val" style="font-size:19px;">${k.val}</div>
    </div>
  `).join("");

  // aviso de possível cadastro duplicado, com atalho pra já marcar pra mesclar
  // (reaproveita clientesSelecionadosParaMesclar/atualizarBotaoMesclarClientes/
  // abrirMesclarClientesModal, que já existiam antes desta tela mudar de layout)
  document.getElementById("cliAlertaDup").innerHTML = grupos.length === 0 ? "" : grupos.map(g => `
    <div class="cliente-alerta-dup">
      <div class="ic-wrap"><svg class="ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 3v8m0 4v.01M3.5 16.5h13a1 1 0 0 0 .87-1.5l-6.5-11a1 1 0 0 0-1.74 0l-6.5 11a1 1 0 0 0 .87 1.5Z"/></svg></div>
      <div class="txt"><b>Possível cadastro duplicado:</b> "${g.map(c => escapeHtml(c.nome)).join('" e "')}" têm o mesmo CNPJ/CPF.</div>
      <button type="button" class="btn small outline write-ui" data-selecionardup="${g.map(c => escapeAttr(c.nome)).join("|")}">Selecionar pra mesclar</button>
    </div>
  `).join("");
  document.querySelectorAll("[data-selecionardup]").forEach(btn => {
    btn.addEventListener("click", () => {
      btn.dataset.selecionardup.split("|").forEach(n => clientesSelecionadosParaMesclar.add(n));
      renderClientes();
    });
  });

  atualizarBotaoMesclarClientes();
}

function atualizarBotaoMesclarClientes() {
  const btn = document.getElementById("btnMesclarClientes");
  const n = clientesSelecionadosParaMesclar.size;
  document.getElementById("cliSelecionadosCount").textContent = n;
  btn.style.display = n >= 2 ? "" : "none";
}

function normalizarDocumentoTexto(doc) {
  return (doc || "").replace(/\D/g, "");
}

let preCadSelId = null;
let preCadAba = "pendente";

// histórico: pré-cadastros rejeitados (ficam em clientes_pendentes com status = 'rejeitado', ver sql/precadastro_historico_rejeitados.sql)
async function carregarPreCadRejeitados() {
  const { data, error } = await sb.from("clientes_pendentes").select("*").eq("status", "rejeitado").order("rejeitado_em", { ascending: false, nullsFirst: false });
  if (error) { console.warn("Não carregou os pré-cadastros rejeitados:", error.message); return; }
  state.clientesRejeitados = data || [];
}

function preCadFonte() {
  return preCadAba === "rejeitado" ? (state.clientesRejeitados || []) : (state.clientesPendentes || []);
}

function preCadFiltrados() {
  const termo = (document.getElementById("preCadBusca").value || "").trim().toLowerCase();
  const termoDoc = normalizarDocumentoTexto(termo);
  const rep = document.getElementById("preCadFiltroRep").value;
  return preCadFonte().filter(p =>
    (!rep || (p.enviado_por || "") === rep) &&
    (!termo || (p.nome || "").toLowerCase().includes(termo) || (termoDoc && normalizarDocumentoTexto(p.documento).includes(termoDoc)))
  );
}

function renderPreCadastrosClientes() {
  const pendentes = state.clientesPendentes || [];
  const rejeitados = state.clientesRejeitados || [];
  const todos = preCadFonte();
  document.querySelectorAll("[data-precadaba]").forEach(b => b.classList.toggle("active", b.dataset.precadaba === preCadAba));
  document.getElementById("preCadAbaCntP").textContent = pendentes.length;
  document.getElementById("preCadAbaCntR").textContent = rejeitados.length;

  // selo do menu (igual ao do Estoque): no Pré-cadastro e, com o grupo recolhido, também em Clientes
  ["navBadgePrecadastro", "navBadgeClientes"].forEach(id => {
    const b = document.getElementById(id);
    if (!b) return;
    b.textContent = pendentes.length;
    b.style.display = pendentes.length ? "" : "none";
  });
  document.getElementById("preCadCount").textContent = `${pendentes.length} pendente${pendentes.length === 1 ? "" : "s"}`;

  // filtro por representante: recarrega as opções mantendo a escolha, se ainda existir
  const selRep = document.getElementById("preCadFiltroRep");
  const atual = selRep.value;
  const reps = [...new Set(todos.map(p => p.enviado_por).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  selRep.innerHTML = `<option value="">Todos os representantes</option>` + reps.map(r => `<option value="${escapeAttr(r)}">${escapeHtml(r)}</option>`).join("");
  selRep.value = reps.includes(atual) ? atual : "";

  const lista = preCadFiltrados();
  if (!lista.some(p => p.id === preCadSelId)) preCadSelId = lista.length ? lista[0].id : null;
  document.getElementById("preCadListaCount").textContent = `${lista.length} de ${todos.length} ${preCadAba === "rejeitado" ? "rejeitado(s)" : "pendente(s)"}`;
  document.getElementById("preCadRows").innerHTML = lista.length ? lista.map(p => {
    const n = (p.anexos || []).length;
    return `
    <div class="split-row${p.id === preCadSelId ? " active" : ""}" data-precadsel="${escapeAttr(p.id)}">
      <div class="split-row-body">
        <div class="split-row-top"><span class="split-row-nome">${escapeHtml(p.nome)}</span></div>
        <div class="split-row-meta"><span class="mono">${escapeHtml(p.documento || "—")}</span><span>${escapeHtml([p.cidade, p.estado].filter(Boolean).join(" / ") || "—")}</span></div>
        <div class="split-row-meta"><span>${escapeHtml(p.enviado_por || "—")} · ${formatDateBR((p.created_at || "").slice(0, 10))}</span><span class="${n && preCadAba !== "rejeitado" ? "" : "split-row-dupflag"}">${preCadAba === "rejeitado" ? "rejeitado" : n ? n + " arquivo" + (n === 1 ? "" : "s") : "sem anexo"}</span></div>
      </div>
    </div>`;
  }).join("") : `<div class="empty-state" style="display:block;">${todos.length ? "Nenhum pré-cadastro encontrado." : preCadAba === "rejeitado" ? "Nenhum pré-cadastro rejeitado." : "Nenhum pré-cadastro pendente."}</div>`;
  document.querySelectorAll("[data-precadsel]").forEach(el => el.addEventListener("click", () => {
    preCadSelId = el.dataset.precadsel;
    renderPreCadastrosClientes();
  }));

  renderDetalhePreCadastro();
}

function renderDetalhePreCadastro() {
  const box = document.getElementById("preCadDetalhe");
  const p = preCadFonte().find(x => x.id === preCadSelId);
  const rejeitado = preCadAba === "rejeitado";
  if (!p) {
    box.innerHTML = `<div class="muted" style="padding:60px 20px; text-align:center;">Selecione um pré-cadastro na lista à esquerda pra ver os dados e os documentos.</div>`;
    return;
  }
  const campo = (k, v) => `<div><div class="note">${k}</div><div style="font-weight:600; word-break:break-word;">${escapeHtml(v || "—")}</div></div>`;
  const anexos = p.anexos || [];
  const total = anexos.reduce((s, a) => s + (a.tamanho || 0), 0);
  box.innerHTML = `
    <div class="card-head">
      <div>
        <h2>${escapeHtml(p.nome)}</h2>
        <div class="note">Enviado por ${escapeHtml(p.enviado_por || "representante")} em ${formatDateBR((p.created_at || "").slice(0, 10))}</div>
      </div>
    </div>
    ${rejeitado ? `<div class="precad-motivo"><b>Motivo da rejeição</b>${escapeHtml(p.motivo_rejeicao || "Motivo não registrado.")}<div class="quem">Rejeitado${p.rejeitado_por ? " por " + escapeHtml(p.rejeitado_por) : ""}${p.rejeitado_em ? " em " + formatDateBR(String(p.rejeitado_em).slice(0, 10)) : ""}</div></div>` : ""}
    ${anexos.length || rejeitado ? "" : `<div class="cli-arq-avisos" style="border-radius:8px; margin:10px 0;"><div>O representante não anexou nenhum documento neste pré-cadastro.</div></div>`}
    <div class="coleta-subtitulo" style="margin-top:14px;">Dados do cadastro</div>
    <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:12px 20px; margin:8px 0 16px;">
      ${campo("CNPJ/CPF", p.documento)}
      ${campo("Razão social", p.razao_social)}
      ${campo("Inscrição estadual", p.inscricao_estadual)}
      ${campo("Tipo de cliente", TIPO_CLIENTE_LABEL[p.tipo_cliente])}
      ${campo("Cidade / UF", [p.cidade, p.estado].filter(Boolean).join(" / "))}
      ${campo("Endereço", enderecoCompletoCliente({ endereco: p.endereco, numeroEndereco: p.numero_endereco }))}
      ${campo("Tipo do imóvel", p.tipo_imovel)}
      ${campo("CEP", p.cep)}
      ${campo("Contato", p.contato)}
      ${campo("Telefone", p.telefone)}
      ${campo("E-mail", p.email)}
      ${campo("Forma de pagamento", p.forma_pagamento)}
    </div>
    <div style="display:grid; gap:12px; margin:0 0 16px;">
      ${[["Referência (comercial)", p.referencia_comercial], ["Parecer do representante", p.parecer_representante]].map(([k, v]) => `<div><div class="note">${k}</div><div class="cli-texto-longo" style="font-weight:600;">${escapeHtml(v || "—")}</div></div>`).join("")}
    </div>
    <div class="coleta-subtitulo">Documentos anexados (${anexos.length})</div>
    <div class="cli-arq-lista" style="margin:6px 0 14px; border:1px solid var(--line); border-radius:10px; min-height:0;">
      ${anexos.length ? anexos.map(a => {
        const d = a.criadoEm ? new Date(a.criadoEm) : null;
        const quando = d && !isNaN(d) ? `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "";
        return `
        <div class="cli-arq-item">
          ${iconeArquivoCliente(a.nome)}
          <div class="cli-arq-corpo">
            <button type="button" class="cli-arq-nome" data-abrirprecadarq="${escapeAttr(a.path)}" title="${escapeAttr(a.nome)}">${escapeHtml(a.nome)}</button>
            <div class="cli-arq-meta">${tamanhoArquivoBR(a.tamanho || 0)}${quando ? ` · ${quando}` : ""}</div>
          </div>
        </div>`;
      }).join("") : `<div class="cli-arq-vazio">Nenhum arquivo.</div>`}
    </div>
    ${anexos.length ? `<div class="note" style="margin-bottom:12px;">${anexos.length} arquivo${anexos.length === 1 ? "" : "s"} · ${tamanhoArquivoBR(total)}</div>` : ""}
    <div class="write-ui" style="display:flex; gap:8px; flex-wrap:wrap; padding-top:12px; border-top:1px solid var(--line);">
      ${rejeitado ? `
      <button class="btn outline" data-reconsiderarprecad="${escapeAttr(p.id)}">Reconsiderar (voltar pra pendentes)</button>
      ${currentUserIsAdmin ? `<button class="btn danger" data-excluirprecad="${escapeAttr(p.id)}">Excluir do histórico</button>` : ""}` : `
      <button class="btn primary" data-aprovarprecad="${escapeAttr(p.id)}">Aprovar e criar cliente</button>
      <button class="btn danger" data-rejeitarprecad="${escapeAttr(p.id)}">Rejeitar</button>`}
    </div>
    <div class="note write-ui" style="margin-top:8px;">${rejeitado ? "Reconsiderar devolve o registro pra aba Pendentes. Excluir apaga de vez o registro e os arquivos (só administrador)." : "Aprovar cria o cliente, vincula ao representante e copia os documentos pro Arquivos do cliente. Rejeitar pede o motivo e guarda o registro na aba Rejeitados."}</div>`;

  box.querySelectorAll("[data-abrirprecadarq]").forEach(el => el.addEventListener("click", () => abrirAnexoPreCadastro(el.dataset.abrirprecadarq)));
  box.querySelectorAll("[data-aprovarprecad]").forEach(btn => btn.addEventListener("click", () => aprovarPreCadastro(btn.dataset.aprovarprecad)));
  box.querySelectorAll("[data-rejeitarprecad]").forEach(btn => btn.addEventListener("click", () => rejeitarPreCadastro(btn.dataset.rejeitarprecad)));
  box.querySelectorAll("[data-reconsiderarprecad]").forEach(btn => btn.addEventListener("click", () => reconsiderarPreCadastro(btn.dataset.reconsiderarprecad)));
  box.querySelectorAll("[data-excluirprecad]").forEach(btn => btn.addEventListener("click", () => excluirPreCadastroRejeitado(btn.dataset.excluirprecad)));
}

// ids em aprovação: segura clique duplo (a função do banco também trava a linha, ver sql/aprovar_precadastro_atomico.sql)
const aprovandoPreCad = new Set();
async function aprovarPreCadastro(id) {
  const p = (state.clientesPendentes || []).find(x => x.id === id);
  if (!p) return;
  if (aprovandoPreCad.has(id)) return;

  const docNormalizado = normalizarDocumentoTexto(p.documento);
  const conflito = state.clientes.find(c =>
    c.nome.toLowerCase() === p.nome.toLowerCase() ||
    (docNormalizado && normalizarDocumentoTexto(c.documento) === docNormalizado)
  );
  if (conflito) {
    toast(`Já existe um cliente cadastrado com esse nome/CNPJ ("${conflito.nome}") — revise manualmente antes de aprovar.`);
    return;
  }

  aprovandoPreCad.add(id);
  document.querySelectorAll("[data-aprovarprecad], [data-rejeitarprecad]").forEach(b => { b.disabled = true; });
  try {
    await aprovarPreCadastroExecutar(p, id);
  } catch (e) {
    fecharJanelaPreCad();
    toast("Erro ao aprovar: " + e.message);
  } finally {
    aprovandoPreCad.delete(id);
    document.querySelectorAll("[data-aprovarprecad], [data-rejeitarprecad]").forEach(b => { b.disabled = false; });
  }
}

async function aprovarPreCadastroExecutar(p, id) {
  // os anexos são lidos agora, antes de aprovar: a lista da tela pode estar velha (o representante sobe os arquivos
  // depois de criar o pré-cadastro) e a aprovação apaga o registro
  const anexos = await anexosAtuaisPreCadastro(p);
  if (!anexos) { toast("Não consegui conferir os anexos do pré-cadastro. Nada foi aprovado, tente de novo."); return; }
  const novoCliente = {
    nome: p.nome, estado: p.estado || "", cidade: p.cidade || "",
    documento: p.documento || "", razaoSocial: p.razao_social || "", inscricaoEstadual: p.inscricao_estadual || "",
    telefone: p.telefone || "", email: p.email || "", endereco: p.endereco || "", cep: p.cep || "", contato: p.contato || "",
    tipoImovel: p.tipo_imovel || "", numeroEndereco: p.numero_endereco || "",
    tipoCliente: p.tipo_cliente || null,
    formaPagamento: p.forma_pagamento || "",
    referenciaComercial: p.referencia_comercial || "", parecerRepresentante: p.parecer_representante || "",
    tipoPessoa: inferirTipoPessoa(p.documento) || null // o pré-cadastro do representante não pergunta; sai do documento
  };
  // os arquivos vão para a pasta do cliente ANTES de aprovar: se a página fechar ou a internet cair no meio, o
  // pré-cadastro continua na lista e é só aprovar de novo
  const comArquivo = anexos.filter(a => a && a.path);
  let itens = [], semCopia = [];
  if (comArquivo.length) {
    const copia = await copiarAnexosAntesDeAprovar(p, comArquivo, novoCliente.nome);
    if (!copia) { toast("Nada foi aprovado. O pré-cadastro continua na lista."); return; }
    ({ itens, semCopia } = copia);
  }

  // cria o cliente E apaga o pré-cadastro numa transação só (função aprovar_pre_cadastro): nunca sobra pré-cadastro
  // "pendente" de um cliente que já foi criado
  const { data: res, error: errAprovar } = await sb.rpc("aprovar_pre_cadastro", { p_id: String(id), p_cliente: clienteToRow(novoCliente) });
  if (errAprovar) { descartarCopiasPreCad(itens); fecharJanelaPreCad(); toast("Erro ao aprovar: " + errAprovar.message); return; }
  if (!res || res.status === "ja_processado") {
    // outra pessoa/aba já aprovou ou rejeitou: só atualiza a tela
    descartarCopiasPreCad(itens);
    fecharJanelaPreCad();
    state.clientesPendentes = state.clientesPendentes.filter(x => x.id !== id);
    renderPreCadastrosClientes();
    toast(`O pré-cadastro de "${p.nome}" já tinha sido tratado por outra pessoa ou aba. Lista atualizada.`);
    return;
  }

  // o cliente novo nasce vinculado a quem fez o pré-cadastro: passa a aparecer na tela de Clientes do portal dele.
  // Se falhar (ex.: SQL clientes_representantes.sql ainda não rodado), o cliente já foi criado: avisa e segue.
  let avisoVinculo = "";
  if (p.created_by) {
    const { data: vinculou, error: errVinculo } = await sb.rpc("vincular_cliente_representante", { p_cliente: novoCliente.nome, p_user_id: p.created_by, p_origem: "pre_cadastro" });
    if (errVinculo) avisoVinculo = ` Mas não consegui vincular o cliente ao representante (${errVinculo.message}).`;
    else if (vinculou === false) avisoVinculo = " Quem fez o pré-cadastro não é representante, então o cliente ficou sem vínculo.";
  }

  guardarNoEstado("clientes", "nome", clienteFromRow(res.cliente));
  state.clientesPendentes = state.clientesPendentes.filter(x => x.id !== id);
  renderPreCadastrosClientes();
  renderClientes();
  renderClienteSelect();

  if (!comArquivo.length) { toast(`Cliente "${p.nome}" aprovado.${avisoVinculo}`, avisoVinculo ? 9000 : undefined); return; }
  await registrarAnexosNoCliente(p, novoCliente.nome, itens, semCopia);
  if (avisoVinculo) toast(`Cliente "${p.nome}" aprovado.${avisoVinculo}`, 9000);
}

/* ---------------- arquivos do pré-cadastro (escritório) ---------------- */
// O representante anexa documentos ao pré-cadastro (bucket privado clientes-pendentes-anexos, lista em
// clientes_pendentes.anexos). O botão "Arquivos" da tabela de pré-cadastros só mostra e abre; ao aprovar, os
// arquivos são copiados para o Arquivos do cliente (cliente_arquivos).
const PRECAD_ANEXOS_BUCKET = "clientes-pendentes-anexos";
async function abrirAnexoPreCadastro(path) {
  const { data, error } = await sb.storage.from(PRECAD_ANEXOS_BUCKET).createSignedUrl(path, 60);
  if (error) { toast("Erro ao abrir o arquivo: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
}

// Lista atual dos anexos: a coluna anexos do banco mais o que estiver na pasta do pré-cadastro e ainda não entrou na
// coluna (ela só é gravada quando o último arquivo termina de subir). null = não deu para conferir.
async function anexosAtuaisPreCadastro(p) {
  const [linha, pasta] = await Promise.all([
    sb.from("clientes_pendentes").select("anexos").eq("id", p.id).maybeSingle(),
    sb.storage.from(PRECAD_ANEXOS_BUCKET).list(String(p.id), { limit: 100 })
  ]);
  if (linha.error || pasta.error) { console.warn("Anexos do pré-cadastro:", (linha.error || pasta.error).message); return null; }
  const anexos = [...((linha.data && linha.data.anexos) || p.anexos || [])];
  const listados = new Set(anexos.map(a => a && a.path));
  for (const f of pasta.data || []) {
    const path = `${p.id}/${f.name}`;
    if (!f.id || listados.has(path)) continue;
    anexos.push({ nome: f.name.replace(/^\d+-/, ""), path, tamanho: f.metadata ? f.metadata.size : null });
  }
  return anexos;
}

/* ---------------- janela "arquivos do pré-cadastro" (progresso da aprovação) ---------------- */
let precadCopiaOcupada = false; // copiando ou gravando: a janela não fecha e sair da página pede confirmação
window.addEventListener("beforeunload", e => { if (precadCopiaOcupada) { e.preventDefault(); e.returnValue = ""; } });
document.addEventListener("keydown", e => { if (e.key === "Escape" && precadCopiaOcupada) e.preventDefault(); }, true);

const PRECAD_COPIA_PRAZO_MS = 120000; // um pedido travado vira "Falhou" em vez de prender a janela para sempre
function comPrazo(promessa, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("demorou demais")), ms);
    Promise.resolve(promessa).then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

function mostrarJanelaPreCad({ titulo, texto, aviso, feitos, total, conta, linhas, concluido }) {
  document.getElementById("precadCopiaTitulo").textContent = titulo;
  const elTexto = document.getElementById("precadCopiaTexto");
  elTexto.textContent = texto || "";
  elTexto.style.display = texto ? "" : "none";
  const elAviso = document.getElementById("precadCopiaAviso");
  elAviso.textContent = aviso || "";
  elAviso.style.display = aviso ? "" : "none";
  const barra = document.getElementById("precadCopiaBarra");
  barra.classList.toggle("ok", !!concluido);
  barra.firstElementChild.style.width = (total ? Math.round(feitos / total * 100) : 0) + "%";
  document.getElementById("precadCopiaConta").textContent = conta || "";
  const lista = document.getElementById("precadCopiaLista");
  const rotulos = { ok: "✓ Copiado", agora: "Copiando…", erro: "Falhou", espera: "Aguardando" };
  lista.innerHTML = (linhas || []).map(l =>
    `<li><span>${escapeHtml(l.nome)}</span><span class="precad-copia-st ${l.st}">${rotulos[l.st]}</span></li>`).join("");
  lista.style.display = linhas && linhas.length ? "" : "none";
  const atual = lista.querySelector(".precad-copia-st.agora");
  if (atual) atual.closest("li").scrollIntoView({ block: "nearest" });
  document.getElementById("precadCopiaBotoes").innerHTML = "";
  document.getElementById("precadCopiaOverlay").classList.add("show");
}

function fecharJanelaPreCad() {
  precadCopiaOcupada = false;
  document.getElementById("precadCopiaOverlay").classList.remove("show");
}

// botões no rodapé da janela; devolve a chave do botão clicado
function perguntarJanelaPreCad(botoes) {
  precadCopiaOcupada = false;
  const box = document.getElementById("precadCopiaBotoes");
  return new Promise(resolve => {
    box.innerHTML = "";
    botoes.forEach(b => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = b.id;
      btn.className = "btn " + b.classe;
      btn.textContent = b.rotulo;
      btn.addEventListener("click", () => { box.innerHTML = ""; resolve(b.chave); });
      box.appendChild(btn);
    });
  });
}

// copia UM anexo do pré-cadastro para o armazenamento do cliente e devolve a linha que vai para cliente_arquivos
async function copiarAnexoPreCad(p, a, nomeCliente) {
  const { data: blob, error: erroBaixar } = await comPrazo(sb.storage.from(PRECAD_ANEXOS_BUCKET).download(a.path), PRECAD_COPIA_PRAZO_MS);
  if (erroBaixar || !blob) throw new Error(erroBaixar ? erroBaixar.message : "arquivo não encontrado");
  const nomeArq = a.nome || "arquivo";
  const pasta = sanitizarNomeArquivo(nomeCliente).slice(0, 60) || "cliente";
  const destino = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizarNomeArquivo(nomeArq)}`;
  const { error: erroUpload } = await comPrazo(sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).upload(destino, blob, { contentType: blob.type || undefined }), PRECAD_COPIA_PRAZO_MS);
  if (erroUpload) throw new Error(erroUpload.message);
  return {
    origem: a.path,
    linha: {
      cliente: nomeCliente, nome: nomeArq, path: destino, tamanho: a.tamanho || blob.size, tipo: blob.type || null,
      criado_por: a.criadoPor || p.enviado_por || (currentUser ? currentUser.email : null)
    }
  };
}

// Copia todos os anexos com a janela de progresso. Se algum falhar: tentar de novo, aprovar sem ele ou cancelar.
// Devolve { itens, semCopia } para seguir com a aprovação, ou null se a pessoa cancelou (as cópias são apagadas).
async function copiarAnexosAntesDeAprovar(p, anexos, nomeCliente) {
  const fila = anexos.map(a => ({ a, nome: a.nome || "arquivo", st: "espera", item: null }));
  const total = fila.length;
  const desenhar = (extra) => {
    const feitos = fila.filter(f => f.st === "ok").length;
    mostrarJanelaPreCad({
      titulo: `Aprovando ${nomeCliente}`, texto: "Não feche nem recarregue a página.",
      feitos, total, linhas: fila, ...extra
    });
  };
  for (;;) {
    precadCopiaOcupada = true;
    for (let i = 0; i < total; i++) {
      const f = fila[i];
      if (f.st === "ok") continue;
      f.st = "agora";
      desenhar({ conta: `Copiando arquivo ${i + 1} de ${total}` });
      try { f.item = await copiarAnexoPreCad(p, f.a, nomeCliente); f.st = "ok"; }
      catch (e) { f.st = "erro"; console.warn("Não copiou o anexo do pré-cadastro:", f.nome, e.message); }
    }
    const itens = fila.filter(f => f.item).map(f => f.item);
    const semCopia = fila.filter(f => !f.item).map(f => f.nome);
    if (!semCopia.length) {
      desenhar({ conta: "Arquivos copiados. Concluindo a aprovação…" });
      return { itens, semCopia };
    }
    const um = semCopia.length === 1;
    desenhar({
      titulo: "Ainda não aprovado", texto: "",
      aviso: `${um ? "1 arquivo não foi copiado" : semCopia.length + " arquivos não foram copiados"}. O pré-cadastro continua na lista.`,
      conta: `${itens.length} de ${total} arquivos copiados`
    });
    const escolha = await perguntarJanelaPreCad([
      { chave: "cancelar", id: "precadCopiaCancelar", classe: "outline", rotulo: "Cancelar" },
      { chave: "sem", id: "precadCopiaSemArquivo", classe: "danger", rotulo: um ? "Aprovar sem este arquivo" : "Aprovar sem estes arquivos" },
      { chave: "denovo", id: "precadCopiaDeNovo", classe: "primary", rotulo: "Tentar de novo" }
    ]);
    if (escolha === "cancelar") { descartarCopiasPreCad(itens); fecharJanelaPreCad(); return null; }
    if (escolha === "sem") {
      precadCopiaOcupada = true;
      desenhar({ conta: "Concluindo a aprovação…" });
      return { itens, semCopia };
    }
  }
}

// cópias de uma aprovação que não aconteceu (melhor esforço; os originais continuam no pré-cadastro)
function descartarCopiasPreCad(itens) {
  if (!itens.length) return;
  sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).remove(itens.map(i => i.linha.path))
    .then(({ error }) => { if (error) console.warn("Cópias ficaram no armazenamento:", error.message); });
}

// cliente já criado: grava as linhas na ficha (um pedido só) e mostra o resultado
async function registrarAnexosNoCliente(p, nomeCliente, itens, semCopia) {
  const total = itens.length + semCopia.length;
  while (itens.length) {
    precadCopiaOcupada = true;
    let erro = null;
    try {
      const { error } = await comPrazo(sb.from("cliente_arquivos").insert(itens.map(i => i.linha)), PRECAD_COPIA_PRAZO_MS);
      if (error && error.code !== "23505") erro = error.message; // 23505 = a tentativa anterior já tinha gravado
    } catch (e) { erro = e.message; }
    if (!erro) break;
    mostrarJanelaPreCad({
      titulo: "Cliente aprovado, faltam os arquivos",
      aviso: `Não consegui colocar os arquivos na ficha: ${erro}`,
      feitos: 0, total, conta: "", linhas: []
    });
    const escolha = await perguntarJanelaPreCad([
      { chave: "fechar", id: "precadCopiaFechar", classe: "outline", rotulo: "Fechar" },
      { chave: "denovo", id: "precadCopiaDeNovo", classe: "primary", rotulo: "Tentar de novo" }
    ]);
    if (escolha === "fechar") {
      fecharJanelaPreCad();
      toast(`Cliente "${p.nome}" aprovado SEM os arquivos. Anexe pelo botão Arquivos do cliente.`, 9000);
      return;
    }
  }

  if (itens.length) {
    // só apaga do armazenamento do pré-cadastro o que já foi copiado (melhor esforço)
    sb.storage.from(PRECAD_ANEXOS_BUCKET).remove(itens.map(i => i.origem)).then(({ error }) => { if (error) console.warn("Anexos do pré-cadastro ficaram no armazenamento:", error.message); });
  }
  const faltou = semCopia.length ? ` · não copiados: ${semCopia.join(", ")}` : "";
  registrarLog("clientes", nomeCliente, "edicao", "Ação automática", `${itens.length} arquivo(s) do pré-cadastro copiado(s) para o cliente ${nomeCliente}${faltou}`);

  mostrarJanelaPreCad({
    titulo: "Cliente aprovado",
    texto: semCopia.length
      ? "Peça ao representante para enviar de novo o que faltou e anexe pelo botão Arquivos do cliente."
      : `${nomeCliente} já está em Clientes, com ${total === 1 ? "o arquivo" : "os " + total + " arquivos"}.`,
    aviso: semCopia.length ? `Não ${semCopia.length === 1 ? "foi copiado" : "foram copiados"}: ${semCopia.join(", ")}` : "",
    feitos: itens.length, total, conta: `${itens.length} de ${total} arquivos copiados`, concluido: !semCopia.length
  });
  const escolha = await perguntarJanelaPreCad([
    { chave: "ver", id: "precadCopiaVer", classe: "outline", rotulo: "Ver arquivos" },
    { chave: "fechar", id: "precadCopiaFechar", classe: "primary", rotulo: "Fechar" }
  ]);
  fecharJanelaPreCad();
  if (escolha === "ver") { currentClienteModalNome = nomeCliente; abrirArquivosCliente(); }
}

async function rejeitarPreCadastro(id) {
  const p = (state.clientesPendentes || []).find(x => x.id === id);
  if (!p) return;
  const motivo = await motivoModal("Rejeitar pré-cadastro?", `Rejeitar o cadastro de "${p.nome}" enviado por ${p.enviado_por || "representante"}? Informe o motivo.`);
  if (!motivo) return;

  // não apaga mais: o registro fica na aba Rejeitados, com o motivo (sql/precadastro_historico_rejeitados.sql)
  const campos = { status: "rejeitado", motivo_rejeicao: motivo, rejeitado_por: currentUser ? currentUser.email : null, rejeitado_em: new Date().toISOString() };
  const { data: atualizado, error } = await sb.from("clientes_pendentes").update(campos).eq("id", id).select();
  if (error) { toast("Erro ao rejeitar: " + error.message); return; }

  await registrarLog("clientes", p.nome, "edicao", motivo, `Pré-cadastro de representante rejeitado: ${p.nome}`);
  state.clientesPendentes = state.clientesPendentes.filter(x => x.id !== id);
  state.clientesRejeitados = [(atualizado && atualizado[0]) || { ...p, ...campos }, ...(state.clientesRejeitados || []).filter(x => x.id !== id)];
  renderPreCadastrosClientes();
  toast("Pré-cadastro rejeitado. Fica guardado na aba Rejeitados.");
}

async function reconsiderarPreCadastro(id) {
  const p = (state.clientesRejeitados || []).find(x => x.id === id);
  if (!p) return;
  // o representante pode já ter mandado um cadastro novo do mesmo cliente
  const docN = normalizarDocumentoTexto(p.documento);
  const dup = (state.clientesPendentes || []).find(x => (x.nome || "").toLowerCase() === (p.nome || "").toLowerCase() || (docN && normalizarDocumentoTexto(x.documento) === docN));
  if (dup) { toast(`Já existe um pré-cadastro pendente desse cliente ("${dup.nome}"). Resolva aquele primeiro.`); return; }
  const ok = await confirmModal("Reconsiderar pré-cadastro?", `"${p.nome}" volta pra lista de pendentes e o motivo da rejeição é apagado.`, "Reconsiderar", "Cancelar");
  if (!ok) return;
  const campos = { status: "pendente", motivo_rejeicao: null, rejeitado_por: null, rejeitado_em: null };
  const { error } = await sb.from("clientes_pendentes").update(campos).eq("id", id);
  if (error) { toast("Erro ao reconsiderar: " + error.message); return; }
  await registrarLog("clientes", p.nome, "edicao", "Reconsiderado", `Pré-cadastro rejeitado voltou pra pendente: ${p.nome} (motivo anterior: ${p.motivo_rejeicao || "—"})`);
  state.clientesRejeitados = state.clientesRejeitados.filter(x => x.id !== id);
  state.clientesPendentes = [...(state.clientesPendentes || []), { ...p, ...campos }].sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
  preCadAba = "pendente";
  preCadSelId = id;
  renderPreCadastrosClientes();
  toast("Pré-cadastro voltou pra pendentes.");
}

async function excluirPreCadastroRejeitado(id) {
  if (!currentUserIsAdmin) { toast("Só administrador exclui do histórico."); return; }
  const p = (state.clientesRejeitados || []).find(x => x.id === id);
  if (!p) return;
  const n = (p.anexos || []).length;
  const ok = await confirmModal("Excluir do histórico?", `Apagar de vez o pré-cadastro rejeitado de "${p.nome}"${n ? ` e ${n === 1 ? "o arquivo anexado" : "os " + n + " arquivos anexados"}` : ""}? Não dá pra desfazer.`, "Excluir", "Cancelar");
  if (!ok) return;
  const { error } = await sb.from("clientes_pendentes").delete().eq("id", id);
  if (error) { toast("Erro ao excluir: " + error.message); return; }
  if (n) sb.storage.from(PRECAD_ANEXOS_BUCKET).remove((p.anexos || []).map(a => a.path).filter(Boolean)).then(({ error: e }) => { if (e) console.warn("Anexos do pré-cadastro ficaram no armazenamento:", e.message); });
  await registrarLog("clientes", p.nome, "exclusao", "Excluído do histórico de rejeitados", `Pré-cadastro rejeitado excluído do histórico: ${p.nome}`);
  state.clientesRejeitados = state.clientesRejeitados.filter(x => x.id !== id);
  renderPreCadastrosClientes();
  toast("Excluído do histórico.");
}

/* ---------------- sino de notificações ---------------- */

const NOTIF_TIPO_PREF = {
  estoque_baixo: "notifEstoqueBaixo",
  proposta_nova: "notifNovaProposta",
  proposta_entrada: "notifMudancaEtapa",
  pedido_parado: "notifPedidoParado",
  previsto_chegando: "notifPrevistoChegando",
  precadastro_novo: "notifPrecadastroNovo"
};
const NOTIF_TIPO_ICONE = {
  estoque_baixo: "⚠",
  proposta_nova: "✉",
  proposta_entrada: "↗",
  pedido_parado: "⏱",
  previsto_chegando: "🚢",
  reserva_processo: "🔒",
  precadastro_novo: "＋"
};
function currentUserAceitaNotifTipo(tipo) {
  const chave = NOTIF_TIPO_PREF[tipo];
  const map = {
    notifEstoqueBaixo: currentUserNotifEstoqueBaixo,
    notifNovaProposta: currentUserNotifNovaProposta,
    notifMudancaEtapa: currentUserNotifMudancaEtapa,
    notifPedidoParado: currentUserNotifPedidoParado,
    notifPrevistoChegando: currentUserNotifPrevistoChegando,
    notifPrecadastroNovo: currentUserNotifPrecadastroNovo
  };
  return chave ? map[chave] !== false : true;
}

function formatTempoRelativo(iso) {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `há ${d}d`;
  return formatDateBR(iso.slice(0, 10));
}

// Quem tem lista de telas restrita só recebe aviso de tela que pode abrir (o sino e o número vermelho
// saem daqui). Aviso sem tela de destino (link_view vazio) vale pra todo mundo.
function notificacoesVisiveis() {
  return (state.notificacoes || []).filter(n => currentUserAceitaNotifTipo(n.tipo) && (!n.linkView || viewPermitida(n.linkView))
    // aviso de pedido: só se o pedido está numa etapa que o usuário enxerga
    && (!currentUserVisibleEtapas || n.linkView !== "entregas" || pedidoVisivelPorId(n.linkId)));
}

function renderSinoNotificacoes() {
  const badge = document.getElementById("sinoBadge");
  const list = document.getElementById("sinoDropdownList");
  const empty = document.getElementById("sinoDropdownEmpty");
  if (!badge || !list) return;

  const visiveis = notificacoesVisiveis();
  const naoLidas = currentUserUltimaNotifVista
    ? visiveis.filter(n => new Date(n.createdAt) > new Date(currentUserUltimaNotifVista)).length
    : visiveis.length;

  badge.textContent = naoLidas > 9 ? "9+" : String(naoLidas);
  badge.style.display = naoLidas > 0 ? "" : "none";

  empty.style.display = visiveis.length ? "none" : "";
  list.innerHTML = visiveis.slice(0, 20).map(n => `
    <div class="sino-item" data-notifid="${escapeAttr(n.id)}" data-notifview="${escapeAttr(n.linkView || "")}" data-notiflinkid="${escapeAttr(n.linkId || "")}">
      <span class="sino-item-icon">${NOTIF_TIPO_ICONE[n.tipo] || "•"}</span>
      <span class="sino-item-body">
        <span class="sino-item-titulo">${escapeHtml(n.titulo)}</span>
        <span class="sino-item-desc">${escapeHtml(n.descricao)}</span>
        <span class="sino-item-tempo">${formatTempoRelativo(n.createdAt)}</span>
      </span>
    </div>
  `).join("");

  list.querySelectorAll("[data-notifid]").forEach(el => {
    el.addEventListener("click", () => {
      const view = el.dataset.notifview;
      const linkId = el.dataset.notiflinkid;
      fecharSinoDropdown();
      if (!view) return;
      setView(view); // fora da lista do usuário o setView recusa e avisa; aí também não abre o pedido
      if (view === "entregas" && linkId && viewPermitida(view)) openPedidoModal(linkId);
    });
  });
}

async function abrirSinoDropdown() {
  document.getElementById("sinoDropdown").classList.add("show");
  currentUserUltimaNotifVista = new Date().toISOString();
  renderSinoNotificacoes();
  const { error } = await sb.rpc("marcar_notificacoes_vistas");
  if (error) console.error("Erro ao marcar notificações como vistas:", error);
}

function fecharSinoDropdown() {
  document.getElementById("sinoDropdown").classList.remove("show");
}

function initSino() {
  const btn = document.getElementById("btnSino");
  if (!btn) return;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const dropdown = document.getElementById("sinoDropdown");
    if (dropdown.classList.contains("show")) fecharSinoDropdown();
    else abrirSinoDropdown();
  });
  document.addEventListener("click", (e) => {
    const wrap = document.querySelector(".bell-wrap");
    if (wrap && !wrap.contains(e.target)) fecharSinoDropdown();
  });
}

/* ---------------- busca geral (topbar) ---------------- */

// mesmo componente visual do dropdown de notificações (ver .sino-dropdown/
// .sino-item em styles.css), só que com resultados agrupados por tipo.
function buscaGeralResultados(query) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return null;
  const produtos = state.produtos
    .filter(p => p.codigo.toLowerCase().includes(q) || p.medida.toLowerCase().includes(q))
    .slice(0, 4);
  const clientes = state.clientes
    .filter(c => c.nome.toLowerCase().includes(q) || (c.documento || "").toLowerCase().includes(q) || documentoBateBusca(c.documento, q))
    .slice(0, 4);
  const entregas = state.entregas
    .filter(e => etapaVisivel(e.etapa)) // etapas restritas: pedido de outra etapa nem aparece na busca
    .filter(e =>
      (e.numeroNF || "").toLowerCase().includes(q) ||
      (e.numeroPedido || "").toLowerCase().includes(q) ||
      (e.cliente || "").toLowerCase().includes(q) ||
      (e.transportadora || "").toLowerCase().includes(q) ||
      (e.vendedor || "").toLowerCase().includes(q))
    .slice(0, 4);
  // NF de venda/entrada mora em vendas (Faturamento), não em entregas --
  // são registros separados, então entram como grupo próprio na busca.
  const vendas = state.vendas
    .filter(v =>
      (v.numeroNFVenda || "").toLowerCase().includes(q) ||
      (v.numeroNFEntrada || "").toLowerCase().includes(q) ||
      (v.numeroPedido || "").toLowerCase().includes(q) ||
      (v.cliente || "").toLowerCase().includes(q) ||
      textoRepresentantes(v).toLowerCase().includes(q))
    .slice(0, 4);
  // romaneio não tem NF/cliente próprios -- eles moram no pedido ligado (entrega_id)
  const romaneios = state.romaneios
    .filter(r => !r.cancelado)
    .map(r => ({ r, e: state.entregas.find(x => x.id === r.entregaId) }))
    .filter(x => x.e && coletaBuscaTexto(x.e, x.r).includes(q))
    .slice(0, 4);
  // só mostra o que o usuário pode abrir: cada grupo leva a uma tela (produtos, clientes, entregas, faturamento, coleta)
  const doUsuario = (view, lista) => viewPermitida(view) ? lista : [];
  return {
    produtos: doUsuario("produtos", produtos), clientes: doUsuario("clientes", clientes),
    entregas: doUsuario("entregas", entregas), vendas: doUsuario("faturamento", vendas),
    romaneios: doUsuario("coleta", romaneios)
  };
}

function marcarTrechoBusca(texto, query) {
  const idx = texto.toLowerCase().indexOf(query.trim().toLowerCase());
  if (idx === -1) return escapeHtml(texto);
  return escapeHtml(texto.slice(0, idx)) + "<mark>" + escapeHtml(texto.slice(idx, idx + query.trim().length)) + "</mark>" + escapeHtml(texto.slice(idx + query.trim().length));
}

function fecharBuscaGeral() {
  document.getElementById("searchDropdown").classList.remove("show");
}

function irParaResultadoBusca(view, id) {
  fecharBuscaGeral();
  document.getElementById("topbarSearch").value = "";
  setView(view);
  if (view === "produtos") abrirProdutoEditDrawer(id);
  if (view === "clientes") openClienteModal(id);
  if (view === "entregas") openPedidoModal(id);
  if (view === "faturamento") startEditVenda(id);
  if (view === "coleta") abrirRomaneioDetalhe(id);
}

function renderBuscaGeral() {
  const input = document.getElementById("topbarSearch");
  const dropdown = document.getElementById("searchDropdown");
  const list = document.getElementById("searchDropdownList");
  const q = input.value;
  const resultados = buscaGeralResultados(q);

  if (resultados === null) {
    list.innerHTML = `<div class="search-empty">Digite pelo menos 2 letras…</div>`;
    dropdown.classList.add("show");
    return;
  }

  const { produtos, clientes, entregas, vendas, romaneios } = resultados;
  if (produtos.length + clientes.length + entregas.length + vendas.length + romaneios.length === 0) {
    list.innerHTML = `<div class="search-empty">Nada encontrado pra "${escapeHtml(q.trim())}".</div>`;
    dropdown.classList.add("show");
    return;
  }

  let html = "";
  if (produtos.length) {
    html += `<div class="search-group-head">Produtos</div>` + produtos.map(p => `
      <div class="search-item" data-buscaview="produtos" data-buscaid="${escapeAttr(p.codigo)}">
        <span class="search-item-icon"><svg class="ic" viewBox="0 0 20 20"><use href="#i-tag"/></svg></span>
        <span class="search-item-body">
          <span class="search-item-titulo">${marcarTrechoBusca(p.codigo, q)}</span>
          <span class="search-item-desc">${escapeHtml(p.medida)}</span>
        </span>
      </div>
    `).join("");
  }
  if (clientes.length) {
    if (produtos.length) html += `<div class="search-divider"></div>`;
    html += `<div class="search-group-head">Clientes</div>` + clientes.map(c => `
      <div class="search-item" data-buscaview="clientes" data-buscaid="${escapeAttr(c.nome)}">
        <span class="search-item-icon"><svg class="ic" viewBox="0 0 20 20"><use href="#i-users"/></svg></span>
        <span class="search-item-body">
          <span class="search-item-titulo">${marcarTrechoBusca(c.nome, q)}</span>
          <span class="search-item-desc">${escapeHtml(c.documento || c.cidade || "")}</span>
        </span>
      </div>
    `).join("");
  }
  if (entregas.length) {
    if (produtos.length || clientes.length) html += `<div class="search-divider"></div>`;
    html += `<div class="search-group-head">Pedidos</div>` + entregas.map(e => {
      const titulo = e.numeroNF ? "NF " + marcarTrechoBusca(e.numeroNF, q)
        : e.numeroPedido ? "Pedido " + marcarTrechoBusca(e.numeroPedido, q)
        : marcarTrechoBusca(e.cliente || "", q);
      const desc = [ETAPA_LABEL[e.etapa] || e.etapa || "", e.vendedor ? marcarTrechoBusca(e.vendedor, q) : ""].filter(Boolean).join(" · ");
      return `
      <div class="search-item" data-buscaview="entregas" data-buscaid="${escapeAttr(e.id)}">
        <span class="search-item-icon"><svg class="ic" viewBox="0 0 20 20"><use href="#i-package"/></svg></span>
        <span class="search-item-body">
          <span class="search-item-titulo">${titulo} · ${escapeHtml(e.cliente || "")}</span>
          <span class="search-item-desc">${desc}</span>
        </span>
      </div>
    `;
    }).join("");
  }
  if (vendas.length) {
    if (produtos.length || clientes.length || entregas.length) html += `<div class="search-divider"></div>`;
    html += `<div class="search-group-head">Faturamento</div>` + vendas.map(v => {
      const titulo = v.numeroNFVenda ? "NF " + marcarTrechoBusca(v.numeroNFVenda, q)
        : v.numeroNFEntrada ? "NF entrada " + marcarTrechoBusca(v.numeroNFEntrada, q)
        : v.numeroPedido ? "Pedido " + marcarTrechoBusca(v.numeroPedido, q)
        : marcarTrechoBusca(v.cliente || "", q);
      const desc = [formatMoney(v.valorVenda || 0), textoRepresentantes(v) ? marcarTrechoBusca(textoRepresentantes(v), q) : "", formatDateBR(v.data)].filter(Boolean).join(" · ");
      return `
      <div class="search-item" data-buscaview="faturamento" data-buscaid="${escapeAttr(v.id)}">
        <span class="search-item-icon"><svg class="ic" viewBox="0 0 20 20"><use href="#i-invoice"/></svg></span>
        <span class="search-item-body">
          <span class="search-item-titulo">${titulo} · ${escapeHtml(v.cliente || "")}</span>
          <span class="search-item-desc">${desc}</span>
        </span>
      </div>
    `;
    }).join("");
  }
  if (romaneios.length) {
    if (produtos.length || clientes.length || entregas.length || vendas.length) html += `<div class="search-divider"></div>`;
    html += `<div class="search-group-head">Coleta</div>` + romaneios.map(({ r, e }) => {
      const titulo = "NF " + marcarTrechoBusca(e.numeroNF || "", q);
      const desc = [r.assinadoEm ? "Assinado" : "Aguardando assinatura", r.motoristaNome ? marcarTrechoBusca(r.motoristaNome, q) : ""].filter(Boolean).join(" · ");
      return `
      <div class="search-item" data-buscaview="coleta" data-buscaid="${escapeAttr(r.id)}">
        <span class="search-item-icon"><svg class="ic" viewBox="0 0 20 20"><use href="#i-clipboard-check"/></svg></span>
        <span class="search-item-body">
          <span class="search-item-titulo">${titulo} · ${escapeHtml(e.cliente || "")}</span>
          <span class="search-item-desc">${desc}</span>
        </span>
      </div>
    `;
    }).join("");
  }

  list.innerHTML = html;
  dropdown.classList.add("show");
  list.querySelectorAll("[data-buscaview]").forEach(el => {
    el.addEventListener("click", () => irParaResultadoBusca(el.dataset.buscaview, el.dataset.buscaid));
  });
}

function initBuscaGeral() {
  const input = document.getElementById("topbarSearch");
  if (!input) return;
  input.addEventListener("input", renderBuscaGeral);
  input.addEventListener("focus", () => { if (input.value.trim()) renderBuscaGeral(); });
  input.addEventListener("keydown", (e) => {
    const list = document.getElementById("searchDropdownList");
    const itens = Array.from(list.querySelectorAll(".search-item"));
    if (e.key === "Escape") { fecharBuscaGeral(); input.blur(); return; }
    if (!itens.length) return;
    let atual = itens.findIndex(el => el.classList.contains("active"));
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (atual >= 0) itens[atual].classList.remove("active");
      atual = (atual + 1) % itens.length;
      itens[atual].classList.add("active");
      itens[atual].scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (atual >= 0) itens[atual].classList.remove("active");
      atual = atual <= 0 ? itens.length - 1 : atual - 1;
      itens[atual].classList.add("active");
      itens[atual].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const alvo = atual >= 0 ? itens[atual] : itens[0];
      irParaResultadoBusca(alvo.dataset.buscaview, alvo.dataset.buscaid);
    }
  });
  document.addEventListener("click", (e) => {
    const wrap = document.querySelector(".topbar-search");
    if (wrap && !wrap.contains(e.target)) fecharBuscaGeral();
  });
}

function abrirMesclarClientesModal() {
  const nomes = Array.from(clientesSelecionadosParaMesclar);
  if (nomes.length < 2) return;

  const CAMPOS_MESCLAGEM = ["documento", "razaoSocial", "telefone", "email", "endereco", "contato", "estado", "cidade", "tipoCliente"];
  const itens = nomes.map(nome => {
    const c = getCliente(nome);
    const vendasCount = state.vendas.filter(v => v.cliente === nome).length;
    const entregasCount = state.entregas.filter(e => e.cliente === nome).length;
    const camposPreenchidos = CAMPOS_MESCLAGEM.filter(f => c[f]).length;
    const score = (vendasCount + entregasCount) * 10 + camposPreenchidos;
    return { nome, c, vendasCount, entregasCount, score };
  });
  const principalSugerido = itens.slice().sort((a, b) => b.score - a.score)[0].nome;

  document.getElementById("mesclarClientesLista").innerHTML = itens.map(it => `
    <label class="mesclar-cliente-item">
      <input type="radio" name="mesclarPrincipal" value="${escapeAttr(it.nome)}" ${it.nome === principalSugerido ? "checked" : ""}>
      <div>
        <div class="nome">${escapeHtml(it.nome)}</div>
        <div class="detalhes">
          <span><b>CNPJ/CPF:</b> ${escapeHtml(it.c.documento || "—")}</span>
          <span><b>Razão social:</b> ${escapeHtml(it.c.razaoSocial || "—")}</span>
          <span><b>Cidade/UF:</b> ${escapeHtml([it.c.cidade, it.c.estado].filter(Boolean).join(" / ") || "—")}</span>
          <span><b>Tags:</b> ${(it.c.tags || []).length}</span>
          <span><b>Vendas:</b> ${it.vendasCount}</span>
          <span><b>Pedidos em Entregas:</b> ${it.entregasCount}</span>
        </div>
      </div>
    </label>
  `).join("");

  document.getElementById("mesclarClientesModalOverlay").classList.add("show");
}

function fecharMesclarClientesModal() {
  document.getElementById("mesclarClientesModalOverlay").classList.remove("show");
}

async function confirmarMesclagemClientes() {
  const radioSelecionado = document.querySelector('input[name="mesclarPrincipal"]:checked');
  if (!radioSelecionado) { toast("Selecione qual cadastro deve ser o principal."); return; }
  const survivorNome = radioSelecionado.value;
  const outros = Array.from(clientesSelecionadosParaMesclar).filter(n => n !== survivorNome);
  if (!outros.length) { toast("Selecione ao menos 2 clientes para mesclar."); return; }

  // só os duplicados (que serão apagados) importam: o principal pode ter reserva sem problema
  const reservasSV = await reservasSemVendaDosClientes(outros);
  const comReservaSV = reservasSV ? outros.filter(n => reservasSV[n]) : [];
  if (comReservaSV.length) {
    const nomesComReserva = comReservaSV.map(n => `"${n}"`).join(", ");
    toast(comReservaSV.length === 1
      ? `Não é possível mesclar: ${nomesComReserva} tem reserva no Sem Venda e não pode ser removido. Escolha esse cadastro como principal ou tire-o da seleção.`
      : `Não é possível mesclar: ${nomesComReserva} têm reserva no Sem Venda e não podem ser removidos. Tire-os da seleção (um deles pode ser o principal).`);
    return;
  }

  const motivo = await motivoModal("Confirmar mesclagem?",
    `"${outros.join('", "')}" será(ão) removido(s), e suas vendas, pedidos, arquivos e análises de crédito passam a apontar para "${survivorNome}". Informe o motivo.`);
  if (!motivo) return;

  const survivor = getCliente(survivorNome);
  const grupo = [survivor, ...outros.map(getCliente)];

  // "cep" faltava aqui -- mesclar descartava o CEP de qualquer duplicata sem
  // levar pro sobrevivente, mesmo quando o principal não tinha CEP nenhum
  // (achado em revisão).
  const CAMPOS_MESCLAGEM = ["documento", "razaoSocial", "telefone", "email", "endereco", "cep", "contato", "estado", "cidade", "tipoCliente", "tipoPessoa", "referenciaComercial", "parecerRepresentante"];
  const camposMesclados = {};
  CAMPOS_MESCLAGEM.forEach(f => {
    camposMesclados[f] = survivor[f] || (grupo.find(c => c[f]) || {})[f] || "";
  });

  const tagsMescladas = [];
  grupo.forEach(c => (c.tags || []).forEach(t => {
    if (!tagsMescladas.some(x => x.toLowerCase() === t.toLowerCase())) tagsMescladas.push(t);
  }));
  const notasMescladas = grupo.flatMap(c => c.notas || []);

  // Limite de crédito: o principal só herda quando NÃO tem nenhum. Vem do duplicado com a análise mais recente
  // (validade mais distante; empate: o maior limite), junto com a validade. Quem já tem limite fica como está.
  let creditoHerdado = null;
  if (survivor.limiteCredito == null) {
    creditoHerdado = outros.map(getCliente).filter(c => c && c.limiteCredito != null)
      .sort((a, b) => (b.validadeAnaliseCredito || "").localeCompare(a.validadeAnaliseCredito || "") || b.limiteCredito - a.limiteCredito)[0] || null;
  }

  const payloadSurvivor = {
    ...(creditoHerdado ? { limite_credito: creditoHerdado.limiteCredito, validade_analise_credito: creditoHerdado.validadeAnaliseCredito || null } : {}),
    documento: camposMesclados.documento || null,
    razao_social: camposMesclados.razaoSocial || null,
    telefone: camposMesclados.telefone || null,
    email: camposMesclados.email || null,
    endereco: camposMesclados.endereco || null,
    cep: camposMesclados.cep || null,
    contato: camposMesclados.contato || null,
    estado: camposMesclados.estado || null,
    cidade: camposMesclados.cidade || null,
    tipo_cliente: camposMesclados.tipoCliente || null,
    tipo_pessoa: camposMesclados.tipoPessoa || null,
    ...(camposMesclados.referenciaComercial ? { referencia_comercial: camposMesclados.referenciaComercial } : {}),
    ...(camposMesclados.parecerRepresentante ? { parecer_representante: camposMesclados.parecerRepresentante } : {}),
    tags: tagsMescladas,
    notas: notasMescladas
  };

  const { error: errSurvivor } = await sb.from("clientes").update(payloadSurvivor).eq("nome", survivorNome);
  if (errSurvivor) { toast("Erro ao atualizar cliente principal: " + errSurvivor.message); return; }

  // Objeto local do sobrevivente ganha TODOS os campos que acabaram de ir pro
  // banco -- antes faltava cep e tipoCliente aqui, então a tela ficava
  // mostrando o valor de antes da mesclagem até um reload (achado em revisão).
  Object.assign(survivor, {
    documento: camposMesclados.documento, razaoSocial: camposMesclados.razaoSocial, telefone: camposMesclados.telefone,
    email: camposMesclados.email, endereco: camposMesclados.endereco, cep: camposMesclados.cep,
    contato: camposMesclados.contato, estado: camposMesclados.estado, cidade: camposMesclados.cidade,
    tipoCliente: camposMesclados.tipoCliente || null, tipoPessoa: camposMesclados.tipoPessoa || "",
    tags: tagsMescladas, notas: notasMescladas
  });
  if (creditoHerdado) Object.assign(survivor, { limiteCredito: creditoHerdado.limiteCredito, validadeAnaliseCredito: creditoHerdado.validadeAnaliseCredito || "" });

  // Cada duplicata é removida do estado local assim que sua própria etapa no
  // banco confirma -- antes só tirava tudo do state.clientes depois do loop
  // inteiro, então se a 2ª duplicata falhasse, a 1ª (já apagada de verdade no
  // banco) continuava aparecendo normal na tela, e clicar nela pra editar
  // dava "sucesso" numa linha que não existe mais (achado em revisão).
  const mescladosComSucesso = [];
  let falhou = null;
  let falhouNasAnalises = false;
  for (const nomeAntigo of outros) {
    // quantas análises de crédito o duplicado tem: o banco filtra em silêncio (0 linhas, sem erro) se faltar a
    // permissão de mover (sql/credito_analises_mesclar.sql), e aí o apagar do duplicado bateria na chave estrangeira
    const { count: qtdAnalises } = await sb.from("credito_analises").select("id", { count: "exact", head: true }).eq("cliente", nomeAntigo);
    const [vendasRes, entregasRes, arquivosRes, analisesRes] = await Promise.all([
      sb.from("vendas").update({ cliente: survivorNome }).eq("cliente", nomeAntigo),
      sb.from("entregas").update({ cliente: survivorNome }).eq("cliente", nomeAntigo),
      sb.from("cliente_arquivos").update({ cliente: survivorNome }).eq("cliente", nomeAntigo), // os arquivos vão pro cliente que fica
      sb.from("credito_analises").update({ cliente: survivorNome }).eq("cliente", nomeAntigo).select("id") // e o histórico de crédito
    ]);
    if (vendasRes.error || entregasRes.error || arquivosRes.error || analisesRes.error) { falhou = nomeAntigo; break; }
    if ((qtdAnalises || 0) > (analisesRes.data || []).length) { falhou = nomeAntigo; falhouNasAnalises = true; break; }

    const { error: errDelete } = await sb.from("clientes").delete().eq("nome", nomeAntigo);
    if (errDelete) { falhou = nomeAntigo; break; }

    state.vendas.forEach(v => { if (v.cliente === nomeAntigo) v.cliente = survivorNome; });
    state.entregas.forEach(e => { if (e.cliente === nomeAntigo) e.cliente = survivorNome; });
    state.clientes = state.clientes.filter(c => c.nome !== nomeAntigo);
    mescladosComSucesso.push(nomeAntigo);
  }

  if (mescladosComSucesso.length) {
    await registrarLog("clientes", survivorNome, "exclusao", motivo,
      `Cadastros mesclados em "${survivorNome}": ${mescladosComSucesso.join(", ")}`
      + (creditoHerdado ? ` · limite de crédito de ${formatMoney(creditoHerdado.limiteCredito)} veio de "${creditoHerdado.nome}"` : ""));
  }

  clientesSelecionadosParaMesclar.clear();
  fecharMesclarClientesModal();
  renderClientes();
  renderClienteSelect();

  if (falhou && falhouNasAnalises) {
    toast(`Não foi possível levar as análises de crédito de "${falhou}" pro cadastro principal (falta rodar sql/credito_analises_mesclar.sql no banco). ${mescladosComSucesso.length ? `"${mescladosComSucesso.join(", ")}" já foi mesclado; repita a mesclagem depois de rodar o SQL.` : "Repita a mesclagem depois de rodar o SQL."}`, 8000);
  } else if (falhou) {
    toast(mescladosComSucesso.length
      ? `Mesclagem parcial: "${mescladosComSucesso.join(", ")}" mesclado(s), mas falhou em "${falhou}" — repita a mesclagem pra terminar.`
      : `Erro ao mesclar "${falhou}" — nada foi alterado.`);
  } else {
    toast("Clientes mesclados com sucesso.");
  }
}

// saldo em aberto de UMA venda -- soma só as parcelas ainda em aberto quando a venda
// tem parcelas_detalhe (parcela por parcela); senão cai no comportamento de sempre
// (venda inteira conta se status_pagamento = "em_aberto"). valorRecebido NÃO serve pra
// isso, só existe pra Boleto Trademaster (deságio da financeira). Ver
// sql/vendas_status_pagamento.sql e sql/vendas_parcelas_detalhe.sql.
function saldoEmAbertoDaVenda(v) {
  return partesEmAbertoDaVenda(v).reduce((a, p) => a + p.valor, 0);
}

// o que ainda está em aberto de UMA venda, em pedaços com vencimento próprio: cada
// parcela em aberto (venda com parcelas_detalhe) ou a venda inteira numa parte só.
// Fonte única -- saldoEmAbertoDaVenda soma isso e Contas a Receber classifica cada
// pedaço pelo vencimento dele, então os dois nunca discordam.
function partesEmAbertoDaVenda(v) {
  if (Array.isArray(v.parcelasDetalhe) && v.parcelasDetalhe.length) {
    return v.parcelasDetalhe
      .map((p, i) => ({ valor: p.valor || 0, vencimento: p.vencimento || null, numero: p.numero || i + 1, status: p.status }))
      .filter(p => p.status === "em_aberto");
  }
  return v.statusPagamento === "em_aberto"
    ? [{ valor: v.valorVenda, vencimento: v.dataVencimento || null, numero: null }]
    : [];
}

// pill de status da tabela de Faturamento -- venda com parcela detalhada mostra
// "N/M pagas" em vez do binário Pago/Em aberto (só bate um dos dois quando todas as
// parcelas estão do mesmo lado).
function statusPagamentoPillHtml(v) {
  if (Array.isArray(v.parcelasDetalhe) && v.parcelasDetalhe.length) {
    const pagas = v.parcelasDetalhe.filter(p => p.status === "pago").length;
    const total = v.parcelasDetalhe.length;
    if (pagas === total) return `<span class="status-pill pill-normal">Pago</span>`;
    if (pagas === 0) return `<span class="status-pill pill-esgotado">Em aberto</span>`;
    return `<span class="status-pill pill-atencao">${pagas}/${total} pagas</span>`;
  }
  return v.statusPagamento === "pago"
    ? `<span class="status-pill pill-normal">Pago</span>`
    : `<span class="status-pill pill-esgotado">Em aberto</span>`;
}

// botão de pagamento da linha de Faturamento: venda parcelada abre a janela das parcelas (a mesma de
// Contas a Receber; vira "Parcelas" quando todas já estão pagas, pra poder desfazer uma); venda
// sem parcelas segue com "Marcar como pago" enquanto não estiver paga
function botaoPagamentoVendaHtml(v) {
  if (Array.isArray(v.parcelasDetalhe) && v.parcelasDetalhe.length) {
    const aberta = v.parcelasDetalhe.some(p => p.status === "em_aberto");
    return `<button class="btn small outline" data-baixaparcelas="${v.id}">${aberta ? "Dar baixa nas parcelas" : "Parcelas"}</button>`;
  }
  return v.statusPagamento === "pago" ? "" : `<button class="btn small outline" data-marcarpago="${v.id}">Marcar como pago</button>`;
}

// Pedidos de BOLETO já lançados (etapa Pedido em diante) que ainda não viraram venda: consomem o limite
// de crédito do cliente desde que são colocados. Mesma regra de sql/credito_boleto_pedido_representante.sql
// (pedidos_boleto_nao_faturados) -- um pedido deixa de contar quando existe venda do mesmo cliente com o
// mesmo nº de NF ou de pedido (só dígitos, sem zeros à esquerda), ou quando está finalizado.
function pedidosBoletoNaoFaturadosDoCliente(vendasDoCliente, entregasDoCliente) {
  const nfs = new Set(vendasDoCliente.map(v => soDigitosSemZeros(v.numeroNFVenda)).filter(Boolean));
  const peds = new Set(vendasDoCliente.map(v => soDigitosSemZeros(v.numeroPedido)).filter(Boolean));
  return entregasDoCliente
    .filter(e => !e.cancelado
      && !["PRE_VENDA", "DECLINADA", "FINALIZADOS", "FINANCEIRO"].includes(e.etapa)
      && e.creditoStatus !== "negado" // crédito negado devolve o valor ao limite (sql/credito_analise_pedido.sql)
      && (/^BOLETO/i.test(String(e.formaPagamento || "").trim()) || PagamentoDividido.dividido(e.divisaoPagamento))
      && !nfs.has(soDigitosSemZeros(e.numeroNF))
      && !peds.has(soDigitosSemZeros(e.numeroPedido)))
    .reduce((a, e) => a + PagamentoDividido.valorBoleto(e.formaPagamento, e.divisaoPagamento, (e.itens || []).reduce((s, it) =>
      s + (Number(it.valorTotal) || (Number(it.quantidade) * Number(it.valorUnitario)) || 0), 0)), 0);
}

function getClienteStats(nome) {
  const vendas = state.vendas.filter(v => v.cliente === nome).sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  const totalFaturado = vendas.reduce((a, v) => a + v.valorVenda, 0);
  const totalPneus = vendas.reduce((a, v) => a + v.quantidadePneus, 0);
  const ticketMedio = vendas.length ? totalFaturado / vendas.length : 0;
  const ultimaCompra = vendas.length ? vendas[0].data : null;
  const saldoEmAberto = vendas.reduce((a, v) => a + saldoEmAbertoDaVenda(v), 0);
  const { media: mediaParcelas, qtd: qtdParcelasInformadas } = mediaParcelasDe(vendas);
  const entregas = state.entregas.filter(e => e.cliente === nome).sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  const pedidosNaoFaturados = pedidosBoletoNaoFaturadosDoCliente(vendas, entregas);
  return { vendas, totalFaturado, totalPneus, ticketMedio, ultimaCompra, saldoEmAberto, pedidosNaoFaturados, mediaParcelas, qtdParcelasInformadas, entregas };
}

let currentClienteModalNome = null;

function renderClienteTags() {
  const c = getCliente(currentClienteModalNome);
  const tags = (c && c.tags) || [];
  document.getElementById("clienteModalTags").innerHTML = tags.map(t => `
    <span class="cliente-tag-pill${t.trim().toLowerCase() === "inadimplente" ? " tag-inadimplente" : ""}">${escapeHtml(t)}<button type="button" class="write-ui" data-removertag="${escapeAttr(t)}">✕</button></span>
  `).join("");
  document.querySelectorAll("[data-removertag]").forEach(btn => {
    btn.addEventListener("click", () => removerTagCliente(currentClienteModalNome, btn.dataset.removertag));
  });
}

function renderClienteNotas() {
  const c = getCliente(currentClienteModalNome);
  const notas = ((c && c.notas) || []).slice().sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  const container = document.getElementById("clienteModalNotas");
  if (notas.length === 0) {
    container.innerHTML = `<div class="muted" style="font-size:12px;">Nenhuma nota registrada ainda.</div>`;
    return;
  }
  container.innerHTML = notas.map(n => `
    <div class="cliente-nota-item">
      <div class="cliente-nota-item-head">
        <span class="cliente-nota-item-meta">${escapeHtml(n.autor || "—")} · ${formatDateBR((n.data || "").slice(0, 10))}</span>
        <button type="button" class="write-ui" data-removernota="${escapeAttr(n.id)}">✕</button>
      </div>
      <div class="cliente-nota-item-texto">${escapeHtml(n.texto)}</div>
    </div>
  `).join("");
  container.querySelectorAll("[data-removernota]").forEach(btn => {
    btn.addEventListener("click", () => removerNotaCliente(currentClienteModalNome, btn.dataset.removernota));
  });
}

// tags/notas são um array JSON inteiro salvo de uma vez (não tem "append"
// atômico na API REST) -- ler de state.clientes (que pode estar desatualizado
// há segundos) e escrever o array inteiro de volta é um lost-update clássico:
// duas ações quase juntas no mesmo cliente (dois cliques, dois usuários, Enter
// duplicado) podiam se basear no mesmo array de partida e uma sobrescrever a
// outra silenciosamente, cada uma mostrando "sucesso" (achado em revisão).
// Mitigação em duas partes: (1) travar por nome de cliente, serializando ações
// na mesma aba -- cobre o caso mais comum (clique duplo); (2) buscar o array
// mais recente do banco bem antes de escrever, não confiar só no state local
// -- encolhe bastante a janela de corrida entre dois usuários também.
const clientesFieldLockAtivo = new Set();
async function withClienteFieldLock(nome, fn) {
  if (clientesFieldLockAtivo.has(nome)) { toast("Aguarde a ação anterior terminar."); return; }
  clientesFieldLockAtivo.add(nome);
  try { await fn(); } finally { clientesFieldLockAtivo.delete(nome); }
}
async function buscarTagsNotasAtuais(nome) {
  const { data, error } = await sb.from("clientes").select("tags, notas").eq("nome", nome).single();
  if (error || !data) return null;
  return { tags: data.tags || [], notas: data.notas || [] };
}

async function adicionarTagCliente(nome, tag) {
  const t = (tag || "").trim();
  if (!t) return;
  await withClienteFieldLock(nome, async () => {
    const c = getCliente(nome);
    if (!c) return;
    const atuais = await buscarTagsNotasAtuais(nome);
    const tagsBase = atuais ? atuais.tags : (c.tags || []);
    if (tagsBase.some(x => x.toLowerCase() === t.toLowerCase())) { toast("Essa tag já existe."); return; }
    const novasTags = [...tagsBase, t];
    const { error } = await sb.from("clientes").update({ tags: novasTags }).eq("nome", nome);
    if (error) { toast("Erro ao salvar tag: " + error.message); return; }
    c.tags = novasTags;
    await registrarLog("clientes", nome, "edicao", "Ação automática", `Tag "${t}" adicionada ao cliente ${nome}`);
    renderClienteTags();
    renderClientes();
  });
}

async function removerTagCliente(nome, tag) {
  await withClienteFieldLock(nome, async () => {
    const c = getCliente(nome);
    if (!c) return;
    const atuais = await buscarTagsNotasAtuais(nome);
    const tagsBase = atuais ? atuais.tags : (c.tags || []);
    const novasTags = tagsBase.filter(t => t !== tag);
    const { error } = await sb.from("clientes").update({ tags: novasTags }).eq("nome", nome);
    if (error) { toast("Erro ao remover tag: " + error.message); return; }
    c.tags = novasTags;
    await registrarLog("clientes", nome, "edicao", "Ação automática", `Tag "${tag}" removida do cliente ${nome}`);
    renderClienteTags();
    renderClientes();
  });
}

async function adicionarNotaCliente(nome, texto) {
  const t = (texto || "").trim();
  if (!t) return;
  await withClienteFieldLock(nome, async () => {
    const c = getCliente(nome);
    if (!c) return;
    const atuais = await buscarTagsNotasAtuais(nome);
    const notasBase = atuais ? atuais.notas : (c.notas || []);
    const novaNota = { id: uid("nota"), texto: t, data: new Date().toISOString(), autor: currentUser ? currentUser.email : null };
    const novasNotas = [...notasBase, novaNota];
    const { error } = await sb.from("clientes").update({ notas: novasNotas }).eq("nome", nome);
    if (error) { toast("Erro ao salvar nota: " + error.message); return; }
    c.notas = novasNotas;
    await registrarLog("clientes", nome, "edicao", "Ação automática", `Nota adicionada ao cliente ${nome}`);
    renderClienteNotas();
    toast("Nota adicionada.");
  });
}

async function removerNotaCliente(nome, notaId) {
  const c = getCliente(nome);
  if (!c) return;
  const motivo = await motivoModal("Remover nota?", "Informe o motivo da remoção desta nota.");
  if (!motivo) return;
  await withClienteFieldLock(nome, async () => {
    const atuais = await buscarTagsNotasAtuais(nome);
    const notasBase = atuais ? atuais.notas : (c.notas || []);
    const novasNotas = notasBase.filter(n => n.id !== notaId);
    const { error } = await sb.from("clientes").update({ notas: novasNotas }).eq("nome", nome);
    if (error) { toast("Erro ao remover nota: " + error.message); return; }
    c.notas = novasNotas;
    await registrarLog("clientes", nome, "exclusao", motivo, `Nota removida do cliente ${nome}`);
    renderClienteNotas();
    toast("Nota removida.");
  });
}

// nome mantido por compatibilidade (ids clienteModal* espalhados pelo HTML/CSS) --
// desde a virada pro layout split, isso preenche o painel de detalhe sempre visível
// à direita, não abre mais um modal flutuante.
function openClienteModal(nome) {
  const c = getCliente(nome);
  if (!c) return;
  currentClienteModalNome = nome;
  document.getElementById("clienteDetalheVazio").style.display = "none";
  document.getElementById("clienteDetalheConteudo").style.display = "";
  cancelarEdicaoCliente();
  const stats = getClienteStats(nome);

  document.getElementById("clienteModalNome").textContent = c.nome;
  const seloTipoPessoa = document.getElementById("clienteModalTipoPessoa");
  seloTipoPessoa.textContent = c.tipoPessoa || "";
  seloTipoPessoa.style.display = c.tipoPessoa ? "" : "none";
  document.getElementById("clienteModalInfo").innerHTML = [
    ["Documento", c.documento], ["Inscrição estadual", c.inscricaoEstadual], ["Tipo de pessoa", TIPO_PESSOA_LABEL[c.tipoPessoa]], ["Razão social", c.razaoSocial], ["Telefone", c.telefone], ["E-mail", c.email],
    ["Endereço", enderecoCompletoCliente(c)], ["Tipo do imóvel", c.tipoImovel], ["Cidade/UF", [c.cidade, c.estado].filter(Boolean).join(" / ")],
    ["Contato responsável", c.contato], ["Tipo de cliente", TIPO_CLIENTE_LABEL[c.tipoCliente] || c.tipoCliente],
    ["Forma de pagamento", c.formaPagamento],
    ["Limite de crédito", c.limiteCredito != null ? formatMoney(c.limiteCredito) : null],
    ["Validade da análise de crédito", c.validadeAnaliseCredito ? formatDateBR(c.validadeAnaliseCredito) : null]
  ].map(([lbl, val]) => `<div><div class="lbl">${lbl}</div><div class="val">${escapeHtml(val || "—")}</div></div>`).join("")
    + [["Referência (comercial)", c.referenciaComercial], ["Parecer do representante", c.parecerRepresentante]]
      .map(([lbl, val]) => `<div class="cli-info-longo"><div class="lbl">${lbl}</div><div class="val">${escapeHtml(val || "—")}</div></div>`).join("");

  const disponivel = c.limiteCredito != null ? c.limiteCredito - stats.saldoEmAberto - stats.pedidosNaoFaturados : null;
  const mediaParcelasVal = stats.mediaParcelas != null
    ? `${stats.mediaParcelas.toFixed(1).replace(".", ",")}x`
    : "—";
  document.getElementById("clienteModalKpis").innerHTML = [
    { lbl: "Faturamento total", val: formatMoney(stats.totalFaturado), accent: true },
    { lbl: "Ticket médio", val: formatMoney(stats.ticketMedio) },
    { lbl: "Pneus comprados", val: fmt(stats.totalPneus) + " un." },
    { lbl: "Última compra", val: stats.ultimaCompra ? formatDateBR(stats.ultimaCompra) : "—" },
    { lbl: "Disponível (limite - em aberto - pedidos de boleto sem venda)", val: disponivel != null ? formatMoney(disponivel) : "—", accent: disponivel != null && disponivel < 0 },
    // só entre as vendas com parcelas informadas -- PIX e campo em branco ficam de
    // fora (não dá pra saber se foi à vista ou esqueceram de preencher)
    { lbl: "Média de parcelas", val: mediaParcelasVal,
      delta: stats.qtdParcelasInformadas ? `<div class="delta neutral">${stats.qtdParcelasInformadas} de ${stats.vendas.length} venda${stats.vendas.length === 1 ? "" : "s"}</div>` : "" }
  ].map(k => `<div class="kpi ${k.accent ? "accent" : ""}"><div class="lbl">${k.lbl}</div><div class="val">${k.val}</div>${k.delta || ""}</div>`).join("");

  document.getElementById("clienteModalVendasTbody").innerHTML = stats.vendas.length
    ? stats.vendas.map(v => `
        <tr>
          <td class="mono">${formatDateBR(v.data)}</td>
          <td class="mono">${nfClienteHtml(v)}</td>
          <td class="num mono">${fmt(v.quantidadePneus)}</td>
          <td class="num mono">${formatMoney(v.valorVenda)}</td>
          <td>${escapeHtml(v.formaPagamento || "—")}</td>
          <td>${escapeHtml(textoRepresentantes(v) || "—")}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="6" class="muted" style="text-align:center;padding:16px;">Nenhuma venda registrada ainda.</td></tr>`;
  // NF com arquivo anexado no pedido ligado à venda: mesmo clique do Faturamento
  document.querySelectorAll("#clienteModalVendasTbody [data-vernf]").forEach(btn => {
    btn.addEventListener("click", () => abrirNfAnexadaDaVenda(btn.dataset.vernf));
  });

  document.getElementById("clienteModalEntregasList").innerHTML = stats.entregas.length
    ? stats.entregas.map(e => `
        <div class="cliente-entrega-row clicavel" data-resumopedido="${escapeAttr(e.id)}" title="Ver resumo do pedido">
          <span>${escapeHtml(e.numeroNF || e.numeroPedido || "Sem NF")} · ${formatDateBR(e.data)}</span>
          <span class="badge">${escapeHtml(ETAPA_LABEL[e.etapa] || e.etapa)}</span>
        </div>
      `).join("")
    : `<div class="muted" style="font-size:12.5px;">Nenhum pedido em Status do Pedido para este cliente.</div>`;
  document.querySelectorAll("#clienteModalEntregasList [data-resumopedido]").forEach(row => {
    row.addEventListener("click", () => abrirResumoPedido(row.dataset.resumopedido));
  });

  renderClienteTags();
  renderClienteNotas();
  atualizarContagemArquivosCliente(nome);
}

// Reservas do Sem Venda (sv_reservas) apontam pro cliente por chave estrangeira "restrict": o banco não
// deixa excluir nem apagar o duplicado de uma mesclagem se o cliente tem reserva, mesmo cancelada (fica no
// histórico). Pergunta por uma função security definer (sql/clientes_com_reserva_sem_venda.sql) porque o
// RLS de sv_reservas esconde as linhas de quem não tem acesso ao Sem Venda -- e esse alguém também pode
// excluir/mesclar clientes. Devolve { nome: quantidade } só dos que têm reserva, ou null se não deu pra
// checar (função ainda não criada, erro de rede): aí o fluxo segue como antes e o banco continua barrando.
async function reservasSemVendaDosClientes(nomes) {
  const { data, error } = await sb.rpc("clientes_com_reserva_sem_venda", { p_nomes: nomes });
  if (error) { console.warn("Não deu pra checar reservas do Sem Venda:", error.message); return null; }
  const porCliente = {};
  (data || []).forEach(r => { porCliente[r.cliente] = Number(r.reservas); });
  return porCliente;
}

/* ---------------- arquivos do cliente (botão "Arquivos" em Clientes) ---------------- */
// Uma linha por arquivo em cliente_arquivos + o arquivo no bucket privado clientes-arquivos (ver
// sql/cliente_arquivos.sql). Editor anexa e remove; representante nem vê. A lista só é
// buscada quando a pasta abre; o número do botão vem de uma contagem leve ao abrir o cliente.

const CLIENTE_ARQUIVOS_BUCKET = "clientes-arquivos";
const CLIENTE_ARQUIVO_MAX_BYTES = 10 * 1024 * 1024;
let clienteArquivosNome = null;   // cliente da pasta aberta
let clienteArquivosLista = [];    // linhas de cliente_arquivos da pasta aberta (mais novo primeiro)
let clienteArquivosEnviando = []; // arquivos em envio agora: { nome, tamanho }

const tamanhoArquivoBR = (bytes) => formatFileSize(bytes).replace(".", ",");

function mostrarContagemArquivosCliente(n) {
  const el = document.getElementById("clienteArquivosCount");
  el.textContent = String(n);
  el.style.display = n > 0 ? "" : "none";
}

async function atualizarContagemArquivosCliente(nome) {
  document.getElementById("clienteArquivosCount").style.display = "none";
  const { count, error } = await sb.from("cliente_arquivos").select("id", { count: "exact", head: true }).eq("cliente", nome);
  if (error) { console.warn("Não deu pra contar os arquivos do cliente:", error.message); return; }
  if (nome !== currentClienteModalNome) return; // abriu outro cliente enquanto a consulta voltava
  mostrarContagemArquivosCliente(count || 0);
}

function iconeArquivoCliente(nomeArquivo) {
  const ext = ((nomeArquivo.match(/\.([A-Za-z0-9]{1,5})$/) || [])[1] || "ARQ").toUpperCase();
  const classe = ext === "PDF" ? "pdf" : ["XLS", "XLSX", "CSV"].includes(ext) ? "xls" : ["DOC", "DOCX"].includes(ext) ? "doc" : "";
  return `<div class="cli-arq-ico ${classe}">${escapeHtml(ext.slice(0, 4))}</div>`;
}

function renderArquivosCliente() {
  const lista = document.getElementById("clienteArquivosLista");
  const enviando = clienteArquivosEnviando.map(a => `
    <div class="cli-arq-item">
      ${iconeArquivoCliente(a.nome)}
      <div class="cli-arq-corpo"><span class="cli-arq-nome" style="cursor:default; text-decoration:none;">${escapeHtml(a.nome)}</span><div class="cli-arq-meta">${tamanhoArquivoBR(a.tamanho)} · enviando…</div></div>
      <span class="cli-arq-estado">Enviando…</span>
    </div>`).join("");
  const itens = clienteArquivosLista.map(a => {
    const d = new Date(a.created_at);
    const quando = `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    return `
    <div class="cli-arq-item">
      ${iconeArquivoCliente(a.nome)}
      <div class="cli-arq-corpo">
        <button type="button" class="cli-arq-nome" data-abrirarq="${escapeAttr(a.id)}" title="${escapeAttr(a.nome)}">${escapeHtml(a.nome)}</button>
        <div class="cli-arq-meta">${tamanhoArquivoBR(a.tamanho)} · ${quando}${a.criado_por ? ` · ${escapeHtml(a.criado_por)}` : ""}</div>
      </div>
      <button type="button" class="btn small danger write-ui" data-removerarq="${escapeAttr(a.id)}" title="Remover arquivo" aria-label="Remover ${escapeAttr(a.nome)}">✕</button>
    </div>`;
  }).join("");
  lista.innerHTML = (enviando + itens) ||
    `<div class="cli-arq-vazio">Nenhum arquivo anexado ainda.<br>Use <b>Anexar arquivos</b> ou arraste os arquivos para esta janela para guardar contrato, análise de crédito, documentos e comprovantes deste cliente.</div>`;
  lista.querySelectorAll("[data-abrirarq]").forEach(el => el.addEventListener("click", () => abrirArquivoCliente(el.dataset.abrirarq)));
  lista.querySelectorAll("[data-removerarq]").forEach(el => el.addEventListener("click", () => removerArquivoCliente(el.dataset.removerarq)));

  const total = clienteArquivosLista.reduce((a, x) => a + (x.tamanho || 0), 0);
  document.getElementById("clienteArquivosResumo").textContent =
    `${clienteArquivosLista.length} arquivo${clienteArquivosLista.length === 1 ? "" : "s"} · ${tamanhoArquivoBR(total)}`;
  if (clienteArquivosNome === currentClienteModalNome) mostrarContagemArquivosCliente(clienteArquivosLista.length);
  const barraBaixar = document.getElementById("clienteArquivosBaixarBarra");
  barraBaixar.style.display = clienteArquivosLista.length ? "" : "none";
  document.getElementById("clienteArquivosBaixarTxt").textContent = `Baixar todos (${clienteArquivosLista.length})`;
}

// baixa cada arquivo da pasta separado (sem zip): link assinado com Content-Disposition de download, um por vez
// com uma pausa, senão o navegador descarta os downloads simultâneos
let clienteArquivosBaixando = false;
async function baixarTodosArquivosCliente() {
  if (clienteArquivosBaixando || !clienteArquivosLista.length) return;
  clienteArquivosBaixando = true;
  const btn = document.getElementById("btnClienteArquivosBaixar");
  btn.disabled = true;
  const lista = clienteArquivosLista.slice();
  let ok = 0;
  const falhas = [];
  const txt = document.getElementById("clienteArquivosBaixarTxt");
  const rotulo = txt.textContent;
  for (let i = 0; i < lista.length; i++) {
    const arq = lista[i];
    txt.textContent = `Baixando ${i + 1} de ${lista.length}…`;
    try {
      // o arquivo vem para a memória primeiro: assim cada um é confirmado e o download sai de um link local,
      // que o navegador trata melhor do que dezenas de links externos seguidos
      const { data, error } = await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).createSignedUrl(arq.path, 120);
      if (error) throw error;
      const resp = await fetch(data.signedUrl);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = arq.nome;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      ok++;
    } catch (e) {
      console.warn("Falha ao baixar", arq.nome, e);
      falhas.push(arq.nome);
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  txt.textContent = rotulo;
  btn.disabled = false;
  clienteArquivosBaixando = false;
  if (falhas.length) toast(`${ok} de ${lista.length} baixado(s). Não foi possível baixar: ${falhas.join(", ")}.`);
  else toast(`${ok} de ${lista.length} arquivo${ok === 1 ? "" : "s"} enviado${ok === 1 ? "" : "s"} para download. Se o Chrome baixou menos, clique no ícone de download na barra de endereço e escolha "Permitir downloads automáticos" para este site.`);
}

// abre o Gmail com a solicitação de análise de crédito pronta, na conta de quem está logado (mesma lógica do CRM)
const EMAIL_CREDITO_DESTINO = "credito@timptrade.com.br";
function abrirEmailCreditoCliente() {
  const nome = currentClienteModalNome;
  if (!nome) return;
  const assunto = `SOLICITAÇÃO DE ANALISE DE CRÉDITO - ${nome}`;
  const corpo = "Prezada, bom dia.\nSegue em anexo as documentações referente à análise de crédito do cliente.\nFico no aguardo de seu retorno. Caso precise de mais alguma informação ou documento, estou à disposição.";
  const gmail = "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(EMAIL_CREDITO_DESTINO) +
    "&su=" + encodeURIComponent(assunto) + "&body=" + encodeURIComponent(corpo);
  const href = currentUser && currentUser.email
    ? "https://accounts.google.com/AccountChooser?Email=" + encodeURIComponent(currentUser.email) + "&continue=" + encodeURIComponent(gmail)
    : gmail;
  window.open(href, "_blank", "noopener");
}

function mostrarAvisosArquivosCliente(avisos) {
  const el = document.getElementById("clienteArquivosAvisos");
  el.innerHTML = avisos.map(a => `<div>${escapeHtml(a)}</div>`).join("");
  el.style.display = avisos.length ? "" : "none";
}

async function abrirArquivosCliente() {
  const nome = currentClienteModalNome;
  if (!nome) return;
  clienteArquivosNome = nome;
  clienteArquivosLista = [];
  clienteArquivosEnviando = [];
  document.getElementById("clienteArquivosSub").textContent = nome;
  mostrarAvisosArquivosCliente([]);
  document.getElementById("clienteArquivosLista").innerHTML = `<div class="cli-arq-vazio">Carregando…</div>`;
  document.getElementById("clienteArquivosResumo").textContent = "";
  document.getElementById("clienteArquivosOverlay").classList.add("show");

  const { data, error } = await sb.from("cliente_arquivos").select("*").eq("cliente", nome).order("created_at", { ascending: false });
  if (nome !== clienteArquivosNome) return; // fechou ou abriu outra pasta enquanto carregava
  if (error) {
    toast("Erro ao carregar os arquivos: " + error.message);
    document.getElementById("clienteArquivosLista").innerHTML = `<div class="cli-arq-vazio">Não foi possível carregar os arquivos.</div>`;
    return;
  }
  clienteArquivosLista = data || [];
  renderArquivosCliente();
}

function fecharArquivosCliente() {
  document.getElementById("clienteArquivosOverlay").classList.remove("show");
  clienteArquivosNome = null;
}

async function anexarArquivosCliente(arquivos) {
  const nome = clienteArquivosNome;
  if (!nome || !arquivos.length) return;
  const avisos = [];
  let enviados = 0;
  for (const file of arquivos) {
    if (file.size === 0) { avisos.push(`${file.name}: arquivo vazio. Não foi enviado.`); continue; }
    if (file.size > CLIENTE_ARQUIVO_MAX_BYTES) { avisos.push(`${file.name}: ${tamanhoArquivoBR(file.size)} passa do limite de 10 MB. Não foi enviado.`); continue; }

    const item = { nome: file.name, tamanho: file.size };
    clienteArquivosEnviando.push(item);
    if (nome === clienteArquivosNome) renderArquivosCliente();
    const sai = () => { clienteArquivosEnviando = clienteArquivosEnviando.filter(x => x !== item); };

    const pasta = sanitizarNomeArquivo(nome).slice(0, 60) || "cliente";
    const path = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizarNomeArquivo(file.name)}`;
    const { error: erroUpload } = await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).upload(path, file, { contentType: file.type || undefined });
    if (erroUpload) { sai(); avisos.push(`${file.name}: erro ao enviar (${erroUpload.message}).`); continue; }

    const { data: linha, error: erroLinha } = await sb.from("cliente_arquivos").insert({
      cliente: nome, nome: file.name, path, tamanho: file.size, tipo: file.type || null,
      criado_por: currentUser ? currentUser.email : null
    }).select().single();
    if (erroLinha) {
      await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).remove([path]); // não deixa arquivo solto no bucket
      sai();
      avisos.push(`${file.name}: erro ao salvar (${erroLinha.message}).`);
      continue;
    }
    sai();
    enviados++;
    if (nome === clienteArquivosNome) clienteArquivosLista.unshift(linha);
    await registrarLog("clientes", nome, "edicao", "Ação automática", `Arquivo anexado ao cliente ${nome}: ${file.name}`);
    if (nome === clienteArquivosNome) renderArquivosCliente();
  }
  if (nome === clienteArquivosNome) { renderArquivosCliente(); mostrarAvisosArquivosCliente(avisos); }
  if (enviados) toast(enviados === 1 ? "Arquivo anexado." : `${enviados} arquivos anexados.`);
  else if (avisos.length) toast("Nenhum arquivo foi anexado.");
}

async function abrirArquivoCliente(id) {
  const arq = clienteArquivosLista.find(a => a.id === id);
  if (!arq) return;
  const { data, error } = await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).createSignedUrl(arq.path, 60);
  if (error) { toast("Erro ao abrir o arquivo: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
}

async function removerArquivoCliente(id) {
  const arq = clienteArquivosLista.find(a => a.id === id);
  const nome = clienteArquivosNome;
  if (!arq || !nome) return;
  const motivo = await motivoModal("Remover arquivo?", `Informe o motivo da remoção de "${arq.nome}". O motivo fica registrado no Histórico.`);
  if (!motivo) return;

  // a linha primeiro: se o arquivo do bucket falhar em sair, sobra só um arquivo solto e escondido, nunca
  // uma linha apontando pra arquivo que não existe
  const { data: apagadas, error } = await sb.from("cliente_arquivos").delete().eq("id", id).select();
  if (error) { toast("Erro ao remover o arquivo: " + error.message); return; }
  if (!apagadas || !apagadas.length) { toast("Sem permissão para remover arquivos."); return; }
  const { error: erroBucket } = await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).remove([arq.path]);
  if (erroBucket) console.warn("Arquivo saiu da lista, mas ficou no armazenamento:", erroBucket.message);

  await registrarLog("clientes", nome, "exclusao", motivo, `Arquivo removido do cliente ${nome}: ${arq.nome}`);
  if (nome === clienteArquivosNome) {
    clienteArquivosLista = clienteArquivosLista.filter(a => a.id !== id);
    renderArquivosCliente();
  }
  toast("Arquivo removido.");
}

async function excluirClienteAtual() {
  const nome = currentClienteModalNome;
  if (!nome) return;
  const temVenda = state.vendas.some(v => v.cliente === nome);
  if (temVenda) {
    toast("Não é possível excluir: esse cliente já tem vendas registradas.");
    return;
  }
  // faltava essa checagem -- pedido em Entregas nasce independente de venda
  // (site/pedido-representante.js insere direto em entregas, muito antes de
  // virar venda), então um cliente com pedido ativo no Kanban mas nenhuma
  // venda concluída ainda passava batido e podia ser excluído, deixando o
  // pedido com um nome de cliente que não existe mais (achado em revisão).
  const temEntrega = state.entregas.some(e => e.cliente === nome);
  if (temEntrega) {
    toast("Não é possível excluir: esse cliente já tem pedido em Status do Pedido.");
    return;
  }
  const reservasSV = await reservasSemVendaDosClientes([nome]);
  if (reservasSV && reservasSV[nome]) {
    toast(`Não é possível excluir: esse cliente tem ${reservasSV[nome]} reserva(s) no Sem Venda (as canceladas também ficam no histórico).`);
    return;
  }
  // análise de crédito também impede excluir (o banco barra com erro cru de chave estrangeira): o histórico de
  // crédito não some com o cliente. Pra juntar com outro cadastro, a mesclagem leva as análises pro principal.
  const { count: qtdAnalises, error: erroAnalises } = await sb.from("credito_analises").select("id", { count: "exact", head: true }).eq("cliente", nome);
  // administrador exclui mesmo assim: as análises são apagadas junto (sql/credito_analises_admin_exclui.sql)
  if (!erroAnalises && qtdAnalises && !currentUserIsAdmin) {
    toast(`Não é possível excluir: esse cliente tem ${qtdAnalises} análise${qtdAnalises === 1 ? "" : "s"} de crédito registrada${qtdAnalises === 1 ? "" : "s"} (fica no Histórico de Crédito).`);
    return;
  }
  // arquivo anexado impede excluir (o banco também barra): só o administrador remove arquivo, então vem antes
  const { count: qtdArquivos, error: erroArquivos } = await sb.from("cliente_arquivos").select("id", { count: "exact", head: true }).eq("cliente", nome);
  if (!erroArquivos && qtdArquivos) {
    toast(`Não é possível excluir: esse cliente tem ${qtdArquivos} arquivo${qtdArquivos === 1 ? "" : "s"} anexado${qtdArquivos === 1 ? "" : "s"}. Peça a um administrador para remover os arquivos antes.`);
    return;
  }
  const apagaAnalises = !!(currentUserIsAdmin && !erroAnalises && qtdAnalises);
  const motivo = await motivoModal("Excluir cliente?", `Remover "${nome}" do cadastro? Informe o motivo da exclusão.${apagaAnalises ? ` As ${qtdAnalises} análise${qtdAnalises === 1 ? "" : "s"} de crédito dele serão apagadas junto.` : ""}`);
  if (!motivo) return;
  if (apagaAnalises) {
    const { error: errAn } = await sb.from("credito_analises").delete().eq("cliente", nome);
    if (errAn) { toast("Não consegui apagar as análises de crédito (falta rodar sql/credito_analises_admin_exclui.sql?): " + errAn.message, 7000); return; }
  }
  const { error } = await sb.from("clientes").delete().eq("nome", nome);
  if (error) { toast("Erro ao excluir: " + error.message); return; }
  await registrarLog("clientes", nome, "exclusao", motivo, nome);
  state.clientes = state.clientes.filter(c => c.nome !== nome);
  currentClienteModalNome = null;
  document.getElementById("clienteDetalheConteudo").style.display = "none";
  document.getElementById("clienteDetalheVazio").style.display = "";
  renderClientes();
  renderClienteSelect();
  toast("Cliente removido.");
}

/* ---- tipo de pessoa do cliente (PF/PJ): duas caixas que funcionam uma de cada vez ---- */

const TIPO_PESSOA_LABEL = { PF: "Pessoa Física (PF)", PJ: "Pessoa Jurídica (PJ)" };

// 11 dígitos (CPF) = PF, 14 (CNPJ) = PJ; qualquer outra coisa não decide ("")
function inferirTipoPessoa(documento) {
  const n = (documento || "").replace(/\D/g, "").length;
  return n === 11 ? "PF" : n === 14 ? "PJ" : "";
}

function tipoPessoaMarcado(containerId) {
  const marcada = document.querySelector(`#${containerId} input:checked`);
  return marcada ? marcada.value : "";
}

function marcarTipoPessoa(containerId, tipo) {
  document.querySelectorAll(`#${containerId} input`).forEach(cb => { cb.checked = cb.value === tipo; });
}

// prefixo: "cli" (Novo cliente) ou "clienteEdit" (Editar dados). Marcar uma caixa desmarca a outra; as duas
// vazias = não informado. Ao digitar um documento de 11 ou 14 dígitos, marca sozinho, até a pessoa mexer
// nas caixas (aí o documento digitado não muda mais a escolha dela).
function initTipoPessoa(prefixo) {
  const cont = document.getElementById(prefixo + "TipoPessoa");
  const doc = document.getElementById(prefixo + "Documento");
  cont.querySelectorAll("input").forEach(cb => cb.addEventListener("change", () => {
    if (cb.checked) cont.querySelectorAll("input").forEach(outra => { if (outra !== cb) outra.checked = false; });
    cont.dataset.manual = "1";
  }));
  doc.addEventListener("input", () => {
    if (cont.dataset.manual === "1") return;
    const tipo = inferirTipoPessoa(doc.value);
    if (tipo) marcarTipoPessoa(prefixo + "TipoPessoa", tipo);
  });
  if (doc.form) doc.form.addEventListener("reset", () => { delete cont.dataset.manual; });
}

function abrirEdicaoCliente() {
  const c = getCliente(currentClienteModalNome);
  if (!c) return;
  document.getElementById("clienteEditNome").value = c.nome || "";
  document.getElementById("clienteEditDocumento").value = c.documento || "";
  marcarTipoPessoa("clienteEditTipoPessoa", c.tipoPessoa || "");
  delete document.getElementById("clienteEditTipoPessoa").dataset.manual;
  document.getElementById("clienteEditRazaoSocial").value = c.razaoSocial || "";
  document.getElementById("clienteEditContato").value = c.contato || "";
  document.getElementById("clienteEditTelefone").value = c.telefone || "";
  document.getElementById("clienteEditEmail").value = c.email || "";
  document.getElementById("clienteEditEstado").value = c.estado || "";
  document.getElementById("clienteEditCidade").value = c.cidade || "";
  document.getElementById("clienteEditEndereco").value = c.endereco || "";
  document.getElementById("clienteEditCep").value = c.cep || "";
  document.getElementById("clienteEditTipoCliente").value = c.tipoCliente || "";
  document.getElementById("clienteEditFormaPagamento").value = c.formaPagamento || "";
  document.getElementById("clienteEditInscricaoEstadual").value = c.inscricaoEstadual || "";
  document.getElementById("clienteEditTipoImovel").value = c.tipoImovel || "";
  document.getElementById("clienteEditNumeroEndereco").value = c.numeroEndereco || "";
  document.getElementById("clienteEditReferencia").value = c.referenciaComercial || "";
  document.getElementById("clienteEditParecerRep").value = c.parecerRepresentante || "";
  sincronizarLocal("clienteEdit");
  document.getElementById("clienteModalInfo").style.display = "none";
  document.getElementById("formEditarCliente").style.display = "block";
}

function cancelarEdicaoCliente() {
  document.getElementById("formEditarCliente").style.display = "none";
  document.getElementById("clienteModalInfo").style.display = "";
}

async function salvarEdicaoCliente() {
  const nomeOriginal = currentClienteModalNome;
  const c = getCliente(nomeOriginal);
  if (!c) return;

  const novoNome = document.getElementById("clienteEditNome").value.trim();
  if (!novoNome) { toast("O nome do cliente é obrigatório."); return; }
  // o nome vale sempre (menos contra o próprio cliente); o documento só quando a pessoa mudou ele, pra um cadastro
  // que já nasceu duplicado (o aviso "possível duplicado" da lista) poder ser editado sem mexer no documento
  const docEditado = document.getElementById("clienteEditDocumento").value.trim();
  const docMudou = docEditado.replace(/\D/g, "") !== (c.documento || "").replace(/\D/g, "");
  const duplicado = clienteDuplicado(novoNome, docMudou ? docEditado : "", nomeOriginal);
  if (duplicado) { toast(mensagemClienteDuplicado(duplicado)); return; }
  // mesma exigência de quando o cliente é criado
  if (!document.getElementById("clienteEditEstado").value) { toast("Escolha o estado do cliente."); return; }
  if (!document.getElementById("clienteEditTipoCliente").value) { toast("Escolha o tipo de cliente."); return; }

  const dados = {
    nome: novoNome,
    documento: document.getElementById("clienteEditDocumento").value.trim(),
    razao_social: document.getElementById("clienteEditRazaoSocial").value.trim(),
    contato: document.getElementById("clienteEditContato").value.trim(),
    telefone: document.getElementById("clienteEditTelefone").value.trim(),
    email: document.getElementById("clienteEditEmail").value.trim(),
    estado: document.getElementById("clienteEditEstado").value,
    cidade: document.getElementById("clienteEditCidade").value.trim(),
    endereco: document.getElementById("clienteEditEndereco").value.trim(),
    cep: document.getElementById("clienteEditCep").value.trim(),
    tipo_cliente: document.getElementById("clienteEditTipoCliente").value || null,
    tipo_pessoa: tipoPessoaMarcado("clienteEditTipoPessoa") || null
  };
  // só envia quando mudou: assim editar outros dados não depende da coluna nova do banco
  const formaPagEditada = document.getElementById("clienteEditFormaPagamento").value;
  if (formaPagEditada !== (c.formaPagamento || "")) dados.forma_pagamento = formaPagEditada || null;
  // idem: só quando mudou (coluna do sql/cliente_inscricao_estadual.sql)
  const ieEditada = document.getElementById("clienteEditInscricaoEstadual").value.trim();
  if (ieEditada !== (c.inscricaoEstadual || "")) dados.inscricao_estadual = ieEditada || null;
  // idem para tipo do imóvel e número do endereço (colunas dos sql/cliente_endereco_numero_tipo.sql e sql/cliente_tipo_imovel.sql)
  const tipoImovelEditado = document.getElementById("clienteEditTipoImovel").value;
  if (tipoImovelEditado !== (c.tipoImovel || "")) dados.tipo_imovel = tipoImovelEditado || null;
  const numEditado = document.getElementById("clienteEditNumeroEndereco").value.trim();
  if (numEditado !== (c.numeroEndereco || "")) dados.numero_endereco = numEditado || null;
  // referência e parecer: opcionais na edição (cliente antigo não tem) e só vão quando mudaram
  const refEditada = document.getElementById("clienteEditReferencia").value.trim();
  if (refEditada !== (c.referenciaComercial || "").trim()) dados.referencia_comercial = refEditada || null;
  const parecerEditado = document.getElementById("clienteEditParecerRep").value.trim();
  if (parecerEditado !== (c.parecerRepresentante || "").trim()) dados.parecer_representante = parecerEditado || null;

  const { error } = await sb.from("clientes").update(dados).eq("nome", nomeOriginal);
  if (error) { toast("Erro ao salvar cliente: " + error.message); return; }

  const renomeou = novoNome !== nomeOriginal;
  if (renomeou) {
    const [vendasRes, entregasRes] = await Promise.all([
      sb.from("vendas").update({ cliente: novoNome }).eq("cliente", nomeOriginal),
      sb.from("entregas").update({ cliente: novoNome }).eq("cliente", nomeOriginal)
    ]);
    if (vendasRes.error || entregasRes.error) {
      toast("Cliente atualizado, mas houve erro ao atualizar vendas/pedidos vinculados ao nome antigo.");
    } else {
      state.vendas.forEach(v => { if (v.cliente === nomeOriginal) v.cliente = novoNome; });
      state.entregas.forEach(e => { if (e.cliente === nomeOriginal) e.cliente = novoNome; });
    }
  }

  c.nome = novoNome;
  c.documento = dados.documento;
  c.razaoSocial = dados.razao_social;
  c.contato = dados.contato;
  c.telefone = dados.telefone;
  c.email = dados.email;
  c.estado = dados.estado;
  c.cidade = dados.cidade;
  c.endereco = dados.endereco;
  c.cep = dados.cep;
  c.tipoCliente = dados.tipo_cliente || "";
  c.tipoPessoa = dados.tipo_pessoa || "";
  c.formaPagamento = formaPagEditada;
  c.inscricaoEstadual = ieEditada;
  c.tipoImovel = tipoImovelEditado;
  c.numeroEndereco = numEditado;
  c.referenciaComercial = refEditada;
  c.parecerRepresentante = parecerEditado;

  await registrarLog("clientes", novoNome, "edicao", "Ação automática",
    `Cadastro do cliente atualizado${renomeou ? ` (renomeado de "${nomeOriginal}")` : ""}`);

  currentClienteModalNome = novoNome;
  cancelarEdicaoCliente();
  openClienteModal(novoNome);
  renderClientes();
  renderClienteSelect();
  toast("Cliente atualizado.");
}

/* ---------------- limite de crédito (Financeiro) ---------------- */

function statusCreditoCliente(limite, validade) {
  if (limite == null || !(limite > 0)) return "sem-limite"; // limite R$ 0,00 = sem crédito, não "ok"
  if (!validade) return "ok"; // tem limite mas sem validade cadastrada -- sem evidência de vencido
  const dias = -diasDesde(validade); // dias que faltam pra validade; análise que vence hoje (0) ainda vale
  if (dias < 0) return "vencida";
  if (dias <= 30) return "vence-em-breve";
  return "ok";
}
const STATUS_CREDITO_LABEL = { ok: "Ok", "vence-em-breve": "Vence em breve", vencida: "Vencida", "sem-limite": "Sem limite definido" };
const STATUS_CREDITO_PILL = { ok: "pill-normal", "vence-em-breve": "pill-atencao", vencida: "pill-esgotado", "sem-limite": "pill-neutro" };

// caminho único de escrita pro limite/validade de crédito -- formulário "Registrar
// análise de crédito" e botões Editar/Excluir da tabela (janelas com observação; excluir
// = limite e validade nulos, com linha no histórico). Deixa rastro em credito_analises (histórico da Fase 5) e mantém
// clientes.limite_credito/validade_analise_credito como "snapshot atual"
// (getClienteStats/openClienteModal/RPC do representante continuam lendo dali).
async function registrarAnaliseCredito(cliente, limite, validade, observacao) {
  const { error: errAnalise } = await sb.from("credito_analises").insert({
    cliente, limite: limite != null ? limite : null, validade: validade || null,
    observacao: observacao || null, user_email: currentUser ? currentUser.email : null
  });
  if (errAnalise) { toast("Erro ao registrar análise de crédito: " + errAnalise.message); return false; }

  const { error: errCliente } = await sb.from("clientes").update({
    limite_credito: limite != null ? limite : null, validade_analise_credito: validade || null
  }).eq("nome", cliente);
  if (errCliente) { toast("Erro ao atualizar o cliente: " + errCliente.message); return false; }

  const c = getCliente(cliente);
  if (c) { c.limiteCredito = limite != null ? limite : null; c.validadeAnaliseCredito = validade || ""; }

  // limite válido gravado: a solicitação aberta foi aprovada no banco (trigger); os documentos vão para os Arquivos do cliente
  const solic = (state.creditoSolicitacoes || []).find(s => s.cliente === cliente);
  if (solic && limite > 0 && (!validade || validade >= todayISO())) {
    state.creditoSolicitacoes = state.creditoSolicitacoes.filter(s => s !== solic);
    guardarDocsCreditoNoCliente(solic);
  }

  await registrarLog("clientes", cliente, "edicao", "Alteração de crédito",
    `Limite: ${limite != null ? formatMoney(limite) : "—"} · Validade: ${validade ? formatDateBR(validade) : "—"}${observacao ? ` · "${observacao}"` : ""}`);

  return true;
}

let limCredEmEdicao = null;

/* solicitações de análise de crédito enviadas pelos representantes (sql/credito_solicitacoes.sql) */
const CREDITO_DOCS_BUCKET = "credito-docs";
let limCredSolicAberta = null;

// tolerante: sem o SQL a tabela não existe e a tela segue sem destaques
async function carregarSolicitacoesCredito() {
  try {
    const { data, error } = await sb.from("credito_solicitacoes").select("*").eq("status", "em_analise").order("created_at");
    state.creditoSolicitacoes = error ? [] : (data || []);
  } catch (_) { state.creditoSolicitacoes = []; }
}

// copia os documentos da análise para os Arquivos do cliente, depois da decisão
async function guardarDocsCreditoNoCliente(solic) {
  const falhas = [];
  for (const d of (Array.isArray(solic.documentos) ? solic.documentos : [])) {
    const nomeArq = `${d.rotulo ? d.rotulo.replace(/[\\/]/g, "-") + " - " : ""}${d.nome || "arquivo"}`;
    try {
      const { data: blob, error: erroBaixar } = await sb.storage.from(CREDITO_DOCS_BUCKET).download(d.path);
      if (erroBaixar || !blob) throw new Error(erroBaixar ? erroBaixar.message : "arquivo não encontrado");
      const pasta = sanitizarNomeArquivo(solic.cliente).slice(0, 60) || "cliente";
      const destino = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizarNomeArquivo(d.nome || "arquivo")}`;
      const { error: erroUpload } = await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).upload(destino, blob, { contentType: blob.type || undefined });
      if (erroUpload) throw new Error(erroUpload.message);
      const { error: erroLinha } = await sb.from("cliente_arquivos").insert({
        cliente: solic.cliente, nome: nomeArq, path: destino, tamanho: d.tamanho || blob.size, tipo: blob.type || null,
        criado_por: solic.solicitante || (currentUser ? currentUser.email : null)
      });
      if (erroLinha) { await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).remove([destino]); throw new Error(erroLinha.message); }
    } catch (e) {
      console.warn("Não copiou o documento da análise de crédito:", nomeArq, e.message);
      falhas.push(nomeArq);
    }
  }
  if (falhas.length) toast(`Não consegui copiar para os Arquivos do cliente: ${falhas.join(", ")}. Os documentos continuam guardados na análise.`, 9000);
}

function abrirAnaliseCredito(nome) {
  const s = (state.creditoSolicitacoes || []).find(x => x.cliente === nome);
  if (!s) { toast("Esta solicitação já foi decidida. Atualize a tela."); return; }
  limCredSolicAberta = s;
  document.getElementById("limCredAnaliseQuem").textContent =
    `${s.cliente} · ${s.tipo_pessoa === "PF" ? "Pessoa física" : "Pessoa jurídica"} · enviado por ${s.solicitante || "representante"} em ${new Date(s.created_at).toLocaleDateString("pt-BR")}`;
  document.getElementById("limCredAnaliseDocs").innerHTML = (s.documentos || []).map(d => `
    <div class="lim-cred-doc">
      <div><b>${escapeHtml(d.rotulo || "Documento")}</b><span>${escapeHtml(d.nome || "arquivo")}</span></div>
      <button type="button" class="btn small outline" data-doc-abrir="${escapeAttr(d.path)}">Abrir</button>
    </div>`).join("");
  const obs = document.getElementById("limCredAnaliseObsRep");
  obs.style.display = s.observacao ? "" : "none";
  obs.textContent = s.observacao ? "Observação do representante: " + s.observacao : "";
  const c = getCliente(nome);
  document.getElementById("limCredAnaliseLimite").value = "";
  const ano = new Date(); ano.setFullYear(ano.getFullYear() + 1);
  document.getElementById("limCredAnaliseValidade").value = c && c.validadeAnaliseCredito >= todayISO() ? c.validadeAnaliseCredito : ano.toISOString().slice(0, 10);
  document.getElementById("limCredAnaliseMotivo").value = "";
  document.getElementById("limCredAnaliseOverlay").classList.add("show");
}

async function liberarAnaliseCredito() {
  const s = limCredSolicAberta;
  if (!s) return;
  const limite = parseFloat(document.getElementById("limCredAnaliseLimite").value);
  const validade = document.getElementById("limCredAnaliseValidade").value || null;
  if (!(limite > 0)) { toast("Informe o limite de crédito."); return; }
  if (validade && validade < todayISO()) { toast("A validade da análise não pode ser uma data que já passou."); return; }
  const btn = document.getElementById("limCredAnaliseLiberar");
  btn.disabled = true;
  const ok = await registrarAnaliseCredito(s.cliente, limite, validade, document.getElementById("limCredAnaliseMotivo").value.trim() || null);
  btn.disabled = false;
  if (!ok) return;
  document.getElementById("limCredAnaliseOverlay").classList.remove("show");
  toast("Limite liberado. O representante já pode confirmar a venda.");
  renderLimiteCredito();
}

async function negarAnaliseCredito() {
  const s = limCredSolicAberta;
  if (!s) return;
  const motivo = document.getElementById("limCredAnaliseMotivo").value.trim();
  if (!motivo) { toast("Explique o motivo para o representante antes de negar."); document.getElementById("limCredAnaliseMotivo").focus(); return; }
  const btn = document.getElementById("limCredAnaliseNegar");
  btn.disabled = true;
  const { error } = await sb.rpc("credito_negar_solicitacao", { p_id: s.id, p_motivo: motivo });
  btn.disabled = false;
  if (error) { toast(error.message, 8000); return; }
  state.creditoSolicitacoes = state.creditoSolicitacoes.filter(x => x.id !== s.id);
  guardarDocsCreditoNoCliente(s);
  await registrarLog("clientes", s.cliente, "edicao", "Alteração de crédito", `Análise de crédito negada · "${motivo}"`);
  document.getElementById("limCredAnaliseOverlay").classList.remove("show");
  toast("Crédito negado. O representante vê o motivo na proposta.");
  renderLimiteCredito();
}

function abrirEditarLimiteCredito(nome) {
  const c = getCliente(nome);
  if (!c) { toast("Cliente não encontrado."); return; }
  limCredEmEdicao = nome;
  document.getElementById("limCredEditNome").textContent = nome;
  document.getElementById("limCredEditLimite").value = c.limiteCredito != null ? c.limiteCredito : "";
  document.getElementById("limCredEditValidade").value = c.validadeAnaliseCredito || "";
  document.getElementById("limCredEditObs").value = "";
  document.getElementById("limCredEditOverlay").classList.add("show");
}

function abrirExcluirLimiteCredito(nome) {
  if (!getCliente(nome)) { toast("Cliente não encontrado."); return; }
  limCredEmEdicao = nome;
  document.getElementById("limCredDelNome").textContent = nome;
  document.getElementById("limCredDelObs").value = "";
  document.getElementById("limCredDelOverlay").classList.add("show");
}

function initLimiteCreditoForm() {
  document.getElementById("limCredSearch").addEventListener("input", renderLimiteCredito);
  document.getElementById("limCredFiltroStatus").addEventListener("change", renderLimiteCredito);
  // clicar no nome abre o perfil do cliente na tela Clientes (mesmo caminho da busca geral)
  document.getElementById("limCredTbody").addEventListener("click", e => {
    const ed = e.target.closest("[data-lim-edit]");
    if (ed) { abrirEditarLimiteCredito(ed.dataset.limEdit); return; }
    const analisar = e.target.closest("[data-lim-analisar]");
    if (analisar) { abrirAnaliseCredito(analisar.dataset.limAnalisar); return; }
    const del = e.target.closest("[data-lim-del]");
    if (del && !del.disabled) { abrirExcluirLimiteCredito(del.dataset.limDel); return; }
    const b = e.target.closest("[data-lim-cliente]");
    if (!b) return;
    setView("clientes");
    openClienteModal(b.dataset.limCliente);
  });

  // editar / excluir limite: os dois passam por registrarAnaliseCredito (deixa rastro no histórico)
  const fechar = id => document.getElementById(id).classList.remove("show");
  document.getElementById("limCredAnaliseFechar").addEventListener("click", () => fechar("limCredAnaliseOverlay"));
  document.getElementById("limCredAnaliseLiberar").addEventListener("click", liberarAnaliseCredito);
  document.getElementById("limCredAnaliseNegar").addEventListener("click", negarAnaliseCredito);
  document.getElementById("limCredAnaliseDocs").addEventListener("click", async e => {
    const b = e.target.closest("[data-doc-abrir]");
    if (!b) return;
    const { data, error } = await sb.storage.from(CREDITO_DOCS_BUCKET).createSignedUrl(b.dataset.docAbrir, 120);
    if (error) { toast("Erro ao abrir o arquivo: " + error.message); return; }
    window.open(data.signedUrl, "_blank");
  });
  document.getElementById("limCredEditCancelar").addEventListener("click", () => fechar("limCredEditOverlay"));
  document.getElementById("limCredDelCancelar").addEventListener("click", () => fechar("limCredDelOverlay"));
  document.getElementById("limCredEditSalvar").addEventListener("click", async () => {
    const cliente = limCredEmEdicao;
    if (!cliente) return;
    const limiteRaw = document.getElementById("limCredEditLimite").value;
    const limite = limiteRaw !== "" ? parseFloat(limiteRaw) : null;
    if (limite != null && !(limite >= 0)) { toast("Informe um limite válido."); return; }
    const validade = document.getElementById("limCredEditValidade").value || null;
    const obs = document.getElementById("limCredEditObs").value.trim();
    const btn = document.getElementById("limCredEditSalvar");
    btn.disabled = true;
    const ok = await registrarAnaliseCredito(cliente, limite, validade, obs || null);
    btn.disabled = false;
    if (ok) { fechar("limCredEditOverlay"); toast("Limite de crédito atualizado."); renderLimiteCredito(); }
  });
  document.getElementById("limCredDelConfirmar").addEventListener("click", async () => {
    const cliente = limCredEmEdicao;
    if (!cliente) return;
    const motivo = document.getElementById("limCredDelObs").value.trim();
    const btn = document.getElementById("limCredDelConfirmar");
    btn.disabled = true;
    const ok = await registrarAnaliseCredito(cliente, null, null, "Limite removido" + (motivo ? ": " + motivo : ""));
    btn.disabled = false;
    if (ok) { fechar("limCredDelOverlay"); toast("Limite de crédito removido."); renderLimiteCredito(); }
  });

  document.getElementById("formAnaliseCredito").addEventListener("submit", async (e) => {
    e.preventDefault();
    const cliente = document.getElementById("credCliente").value.trim();
    if (!cliente) { toast("Informe o cliente."); return; }
    if (!getCliente(cliente)) { toast("Cliente não encontrado."); return; }
    const limiteRaw = document.getElementById("credLimite").value;
    const limite = limiteRaw !== "" ? parseFloat(limiteRaw) : null;
    const validade = document.getElementById("credValidade").value || null;
    const observacao = document.getElementById("credObservacao").value.trim();
    const ok = await registrarAnaliseCredito(cliente, limite, validade, observacao || null);
    if (ok) {
      toast("Análise de crédito registrada.");
      document.getElementById("formAnaliseCredito").reset();
      renderLimiteCredito();
    }
  });
}

function renderLimiteCredito() {
  const search = (document.getElementById("limCredSearch").value || "").trim().toLowerCase();
  const filtroStatus = document.getElementById("limCredFiltroStatus").value;

  const clientesAnalise = state.clientes;
  const solicitacoes = new Map((state.creditoSolicitacoes || []).map(s => [s.cliente, s]));
  let rows = clientesAnalise.map(c => {
    const stats = getClienteStats(c.nome);
    const limite = c.limiteCredito != null ? c.limiteCredito : null;
    return {
      nome: c.nome, cidade: c.cidade, estado: c.estado, limite,
      saldoEmAberto: stats.saldoEmAberto,
      disponivel: limite != null ? limite - stats.saldoEmAberto - stats.pedidosNaoFaturados : null,
      validade: c.validadeAnaliseCredito || null,
      status: statusCreditoCliente(limite, c.validadeAnaliseCredito || null),
      solic: solicitacoes.get(c.nome) || null
    };
  });

  if (search) rows = rows.filter(r => [r.nome, r.cidade, r.estado].join(" ").toLowerCase().includes(search));
  if (filtroStatus) rows = rows.filter(r => r.status === filtroStatus);
  // quem foi enviado para análise fica no topo, do pedido mais antigo para o mais novo
  rows.sort((a, b) => (!!b.solic - !!a.solic) || (a.solic && b.solic ? String(a.solic.created_at).localeCompare(String(b.solic.created_at)) : 0) || a.nome.localeCompare(b.nome));

  document.getElementById("limCredCount").textContent = `${rows.length} de ${clientesAnalise.length} clientes`;
  document.getElementById("limCredEmpty").style.display = rows.length ? "none" : "block";

  document.getElementById("limCredTbody").innerHTML = rows.map(r => `
    <tr${r.solic ? ' class="lim-cred-solic"' : ""}>
      <td><button type="button" class="lim-cred-nome" data-lim-cliente="${escapeAttr(r.nome)}" title="Abrir o perfil do cliente">${escapeHtml(r.nome)}</button>${r.solic
        ? `<span class="badge-mini barata">Análise solicitada</span><div class="muted lim-cred-solic-quem">${escapeHtml(r.solic.solicitante || "Representante")} · ${new Date(r.solic.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div>`
        : r.limite == null ? '<span class="badge-mini novo" title="Cliente novo, ainda sem limite de crédito definido">novo</span>' : ""}</td>
      <td>${escapeHtml([r.cidade, r.estado].filter(Boolean).join("/") || "—")}</td>
      <td class="num mono">${r.limite != null ? formatMoney(r.limite) : "—"}</td>
      <td class="num mono">${formatMoney(r.saldoEmAberto)}</td>
      <td class="num mono"${r.disponivel != null && r.disponivel < 0 ? ` style="color:var(--danger); font-weight:700;"` : ""}>${r.disponivel != null ? formatMoney(r.disponivel) : "—"}</td>
      <td>${r.validade ? formatDateBR(r.validade) : "—"}</td>
      <td><span class="status-pill ${STATUS_CREDITO_PILL[r.status]}">${STATUS_CREDITO_LABEL[r.status]}</span></td>
      <td class="write-ui" style="white-space:nowrap; text-align:right;">${r.solic
        ? `<button type="button" class="btn small primary" data-lim-analisar="${escapeAttr(r.nome)}">Analisar</button>`
        : `<button type="button" class="btn small outline" data-lim-edit="${escapeAttr(r.nome)}">Editar</button>
        <button type="button" class="btn small danger" data-lim-del="${escapeAttr(r.nome)}"${r.limite == null && !r.validade ? ' disabled title="Este cliente já está sem limite"' : ""}>Excluir</button>`}
      </td>
    </tr>
  `).join("");

  document.getElementById("limCredKpis").innerHTML = [
    { lbl: "Total de limite concedido", val: formatMoney(clientesAnalise.reduce((a, c) => a + (c.limiteCredito || 0), 0)), accent: true },
    { lbl: "Total em aberto", val: formatMoney(clientesAnalise.reduce((a, c) => a + getClienteStats(c.nome).saldoEmAberto, 0)) },
    { lbl: "Análise vencida", val: fmt(clientesAnalise.filter(c => statusCreditoCliente(c.limiteCredito, c.validadeAnaliseCredito) === "vencida").length) + " clientes" },
    { lbl: "Sem limite definido", val: fmt(clientesAnalise.filter(c => c.limiteCredito == null).length) + " clientes" }
  ].map(k => `<div class="kpi ${k.accent ? "accent" : ""}"><div class="lbl">${k.lbl}</div><div class="val" style="font-size:19px;">${k.val}</div></div>`).join("");
}

/* ---------------- histórico de crédito (Financeiro) ---------------- */
// Consulta credito_analises direto (mesmo padrão de renderHistorico() pro log geral) --
// cada linha já é uma decisão completa (limite/validade/observação), mais rico que
// filtrar log_alteracoes por motivo. registrarAnaliseCredito() (Limite de Crédito) é o
// único caminho de escrita, então toda análise feita por lá ou pela edição inline já
// aparece aqui sem precisar de nenhum código a mais.

function initHistoricoCredito() {
  document.getElementById("hcFiltroCliente").addEventListener("change", renderHistoricoCredito);
  document.getElementById("hcFiltroDe").addEventListener("change", renderHistoricoCredito);
  document.getElementById("hcFiltroAte").addEventListener("change", renderHistoricoCredito);
}

async function renderHistoricoCredito() {
  const cliente = (document.getElementById("hcFiltroCliente").value || "").trim();
  const de = document.getElementById("hcFiltroDe").value;
  const ate = document.getElementById("hcFiltroAte").value;

  let query = sb.from("credito_analises").select("*").order("created_at", { ascending: false }).limit(300);
  if (cliente) query = query.eq("cliente", cliente);
  if (de) query = query.gte("created_at", de);
  if (ate) query = query.lte("created_at", ate + "T23:59:59");

  const { data, error } = await query;
  if (error) { toast("Erro ao carregar histórico de crédito: " + error.message); return; }
  const rows = data || [];

  document.getElementById("hcAvisoLimite").style.display = rows.length === 300 ? "" : "none";
  document.getElementById("hcEmpty").style.display = rows.length ? "none" : "block";
  document.getElementById("hcTbody").innerHTML = rows.map(r => {
    const hora = new Date(r.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    return `
      <tr>
        <td class="mono">${formatDateBR(r.created_at.slice(0, 10))} ${hora}</td>
        <td>${escapeHtml(r.cliente)}</td>
        <td class="num mono">${r.limite != null ? formatMoney(r.limite) : "—"}</td>
        <td class="mono">${r.validade ? formatDateBR(r.validade) : "—"}</td>
        <td>${escapeHtml(r.observacao || "—")}</td>
        <td class="muted">${escapeHtml(r.user_email || "—")}</td>
      </tr>
    `;
  }).join("");
}

/* ---------------- fluxo de caixa (Financeiro) ---------------- */
// Duas metades que não se misturam:
//  - A RECEBER (o que ainda está em aberto): vem de partesEmAbertoDaVenda(), a MESMA fonte de
//    Contas a Receber, então os dois fecham no mesmo total. Cada pedaço (venda inteira ou
//    parcela) cai numa linha só: Em atraso (vencimento antes de hoje), um dos 4 meses a partir
//    de hoje, Depois deles, ou Sem data. Antes o previsto de meses passados, do mês de hoje e
//    de mais de 3 meses à frente sumia da tela.
//  - RECEBIDO (já confirmado): pela data de pagamento, nos últimos 6 meses (este incluído).

const plural1 = (n, um, varios) => `${fmt(n)} ${n === 1 ? um : varios}`;

// quanto já foi recebido de UMA venda, em pedaços com a data de pagamento de cada um:
// [{ valor, data: "YYYY-MM-DD" ou null }]. Com parcela detalhada (parcelas_detalhe) cada
// parcela paga conta na data dela -- uma venda de 3x pode ter 1 parcela já recebida em agosto
// e 2 em aberto pra meses diferentes.
function recebidosDaVenda(v) {
  if (Array.isArray(v.parcelasDetalhe) && v.parcelasDetalhe.length) {
    const itens = v.parcelasDetalhe
      .filter(p => p.status === "pago")
      .map(p => ({ valor: p.valor || 0, data: p.dataPagamento || null }));
    // a parte de uma venda dividida que fica de fora do parcelamento (o PIX de um
    // PIX+Boleto, por exemplo -- ver valorBaseParcelas) não entra em parcelasDetalhe.
    // Sem isso esse dinheiro nunca apareceria no Fluxo de Caixa. PIX é recebido na
    // hora, então conta como recebido na data da venda.
    if (Array.isArray(v.pagamentosDivididos)) {
      v.pagamentosDivididos.forEach(p => {
        if (p.forma_pagamento === "PIX" || p.forma_pagamento === "DINHEIRO") itens.push({ valor: p.valor || 0, data: v.data || null });
      });
    }
    return itens;
  }
  return v.statusPagamento === "pago" ? [{ valor: v.valorVenda, data: v.dataPagamento || null }] : [];
}

// "YYYY-MM" do mês que fica n meses depois do mês de hoje (0 = este mês, -1 = o anterior)
function chaveMesRelativa(n) {
  const hoje = todayISO();
  const d = new Date(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const rotuloMesAbrev = (chave) => `${MES_ABREV[chave.slice(5)] || chave.slice(5)}/${chave.slice(2, 4)}`;
function ultimoDiaDoMesISO(chave) {
  const d = new Date(Number(chave.slice(0, 4)), Number(chave.slice(5, 7)), 0); // dia 0 do mês seguinte
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function calcularFluxoAReceber() {
  const meses = [0, 1, 2, 3].map(chaveMesRelativa); // este mês + os 3 seguintes
  const fim = meses[3];
  const blocos = {
    atraso: { valor: 0, qtd: 0 }, depois: { valor: 0, qtd: 0 }, semdata: { valor: 0, qtd: 0 },
    meses: Object.fromEntries(meses.map(m => [m, { valor: 0, qtd: 0 }]))
  };
  state.vendas.forEach(v => {
    partesEmAbertoDaVenda(v).forEach(p => {
      const sit = situacaoDaParte(p); // mesma classificação de Contas a Receber
      // "hoje" e "avencer" têm vencimento de hoje em diante, então o mês nunca é anterior ao de hoje
      const alvo = sit === "semdata" ? blocos.semdata
        : sit === "vencido" ? blocos.atraso
        : (blocos.meses[p.vencimento.slice(0, 7)] || blocos.depois);
      alvo.valor += p.valor;
      alvo.qtd++;
    });
  });
  const somaMeses = meses.reduce((a, m) => a + blocos.meses[m].valor, 0);
  return {
    meses, fim, blocos,
    total: blocos.atraso.valor + somaMeses + blocos.depois.valor + blocos.semdata.valor
  };
}

function calcularFluxoRecebido() {
  const meses = [-5, -4, -3, -2, -1, 0].map(chaveMesRelativa);
  const porMes = Object.fromEntries(meses.map(m => [m, 0]));
  let semData = 0;
  let vendasSemData = 0;
  state.vendas.forEach(v => {
    let temSemData = false;
    recebidosDaVenda(v).forEach(r => {
      if (!r.data) { semData += r.valor; temSemData = true; return; }
      const m = r.data.slice(0, 7);
      if (m in porMes) porMes[m] += r.valor;
    });
    if (temSemData) vendasSemData++;
  });
  return { meses, porMes, semData, vendasSemData, total: meses.reduce((a, m) => a + porMes[m], 0) };
}

function renderFluxoCaixa() {
  const r = calcularFluxoAReceber();
  const rec = calcularFluxoRecebido();
  const { blocos, meses } = r;
  const hojeISO = todayISO();
  const mesAtual = meses[0];
  const mesSeguinte = meses[1];
  const rotFim = rotuloMesAbrev(r.fim).toLowerCase();

  // confere com Contas a Receber: o mesmo total, somado venda a venda (sem passar pelas linhas)
  const carTotal = state.vendas.reduce((a, v) => a + saldoEmAbertoDaVenda(v), 0);
  const diferenca = Math.round((carTotal - r.total) * 100) / 100;
  const fecha = diferenca === 0;

  document.getElementById("fcKpis").innerHTML = `
    <div class="kpi accent"><div class="lbl">Recebido em ${MES_NOME[mesAtual.slice(5)] || mesAtual}</div><div class="val" style="font-size:19px;">${formatMoney(rec.porMes[mesAtual])}</div>
      <div class="kpi-sub">até hoje, ${formatDateBR(hojeISO).slice(0, 5)}</div></div>
    <div class="kpi"><div class="lbl">Previsto para ${MES_NOME[mesSeguinte.slice(5)] || mesSeguinte}</div><div class="val" style="font-size:19px;">${formatMoney(blocos.meses[mesSeguinte].valor)}</div>
      <div class="kpi-sub">${blocos.meses[mesSeguinte].qtd === 0 ? "nenhum vencimento" : plural1(blocos.meses[mesSeguinte].qtd, "vencimento", "vencimentos")}</div></div>
    <div class="kpi kpi-atraso"><div class="lbl">Em atraso</div><div class="val" style="font-size:19px;">${formatMoney(blocos.atraso.valor)}</div>
      <div class="kpi-sub">${blocos.atraso.qtd === 0 ? "nada vencido" : blocos.atraso.qtd === 1 ? "1 vencimento já passou da data" : `${fmt(blocos.atraso.qtd)} vencimentos já passaram da data`}</div></div>
    <div class="kpi"><div class="lbl">Total a receber</div><div class="val" style="font-size:19px;">${formatMoney(r.total)}</div>
      <div class="kpi-sub">${fecha ? "igual ao de Contas a Receber" : "diferente de Contas a Receber, veja abaixo"}</div></div>`;

  // as linhas: meses já fechados (recebido), em atraso, este mês (recebido + a receber), próximos
  // meses, depois deles e sem data -- a tabela e o gráfico saem da mesma lista
  const TAG = {
    real: ["real", "Realizado"], atr: ["atr", "Atrasado"], atu: ["atu", "Mês atual"], prev: ["prev", "Previsto"], sd: ["sd", "Sem data"]
  };
  const linhas = [
    ...rec.meses.slice(0, 5).map(m => ({ rotulo: rotuloMesAbrev(m), recebido: rec.porMes[m], aReceber: null, tag: TAG.real })),
    { rotulo: "Em atraso", curto: "Em atraso", sub: `vencidos até ontem (${formatDateBR(dataMaisDias(hojeISO, -1))}) · ${plural1(blocos.atraso.qtd, "vencimento", "vencimentos")}`,
      recebido: null, aReceber: blocos.atraso.valor, tag: TAG.atr, classe: "fc-atraso", cor: "atraso" },
    { rotulo: rotuloMesAbrev(mesAtual), negrito: true, sub: `recebido até hoje · a receber de hoje até ${formatDateBR(ultimoDiaDoMesISO(mesAtual)).slice(0, 5)}`,
      recebido: rec.porMes[mesAtual], aReceber: blocos.meses[mesAtual].valor, tag: TAG.atu, classe: "fc-atual" },
    ...meses.slice(1).map(m => ({ rotulo: rotuloMesAbrev(m), recebido: null, aReceber: blocos.meses[m].valor, tag: TAG.prev })),
    { rotulo: `Depois de ${rotFim}`, curto: "Depois", sub: `de ${formatDateBR(dataMaisDias(ultimoDiaDoMesISO(r.fim), 1))} em diante`,
      recebido: null, aReceber: blocos.depois.valor, tag: TAG.prev, cor: "depois" },
    { rotulo: "Sem data de vencimento", curto: "Sem data", sub: "vendas sem vencimento informado",
      recebido: null, aReceber: blocos.semdata.valor, tag: TAG.sd, cor: "semdata" }
  ];

  refreshDashColors();
  const css = getComputedStyle(document.documentElement);
  const cor = (nome, fallback) => (css.getPropertyValue(nome) || "").trim() || fallback;
  const CORES = {
    recebido: cor("--status-good-border", "#22C55E"), aReceber: DASH_COLORS.bar,
    atraso: cor("--danger-border", "#EF4444"), depois: "rgba(255,106,19,.35)", semdata: "#8A8A8A"
  };
  // barras empilhadas: nos meses só com recebido ou só com a receber a barra é uma só; no mês
  // atual a de cima é o que ainda deve entrar
  dashChart("fcChart", {
    type: "bar",
    data: {
      labels: linhas.map(l => l.curto || l.rotulo),
      datasets: [
        { label: "Recebido", data: linhas.map(l => l.recebido), backgroundColor: CORES.recebido, borderRadius: 4 },
        { label: "A receber", data: linhas.map(l => l.aReceber), backgroundColor: linhas.map(l => CORES[l.cor] || CORES.aReceber), borderRadius: 4 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatMoney(ctx.parsed.y)}` } }
      },
      scales: {
        x: { stacked: true, grid: { color: "transparent" }, ticks: { color: DASH_COLORS.text, font: { size: 10.5 } } },
        y: { stacked: true, grid: { color: DASH_COLORS.grid }, ticks: { color: DASH_COLORS.text, font: { size: 10.5 }, callback: (v) => formatMoney(v) } }
      }
    }
  });

  const dinheiro = (v) => v === null ? `<span class="muted">—</span>` : formatMoney(v);
  document.getElementById("fcTbody").innerHTML = linhas.map(l => `
    <tr${l.classe ? ` class="${l.classe}"` : ""}>
      <td>${l.negrito ? `<b>${l.rotulo}</b>` : l.rotulo}${l.sub ? `<div class="fc-sub">${l.sub}</div>` : ""}</td>
      <td class="num mono">${dinheiro(l.recebido)}</td>
      <td class="num mono">${dinheiro(l.aReceber)}</td>
      <td><span class="fc-tag ${l.tag[0]}">${l.tag[1]}</span></td>
    </tr>`).join("") + `
    <tr class="fc-total">
      <td>Total</td>
      <td class="num mono">${formatMoney(rec.total)}<div class="fc-sub">dos 6 meses acima</div></td>
      <td class="num mono">${formatMoney(r.total)}<div class="fc-sub">total em aberto</div></td>
      <td></td>
    </tr>`;

  const check = `<svg width="10" height="10" viewBox="0 0 20 20" fill="none" stroke="#0b0b0b" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10.5 4 4 8-9"/></svg>`;
  document.getElementById("fcRodape").innerHTML =
    `<div class="fc-ok${fecha ? "" : " erro"}"><i>${fecha ? check : "!"}</i>${fecha
      ? `Confere com Contas a Receber: ${formatMoney(carTotal)}.`
      : `Não confere com Contas a Receber: Contas a Receber ${formatMoney(carTotal)}, Fluxo ${formatMoney(r.total)} (diferença de ${formatMoney(Math.abs(diferenca))}).`}</div>` +
    (rec.semData > 0
      ? `<div class="filtro-nota" style="margin-top:0;">Pago sem data de pagamento: ${formatMoney(rec.semData)} em ${plural1(rec.vendasSemData, "venda", "vendas")}. Esse valor não entra em nenhum mês acima.</div>`
      : "");
}

/* ---------------- contas a receber (Financeiro) ---------------- */

// Situação de cada pedaço em aberto (a venda inteira ou uma parcela), SÓ pelo vencimento dele:
// "vencido" (de ontem pra trás), "hoje", "avencer" (de amanhã em diante) ou "semdata" (sem
// vencimento informado -- não dá pra dizer se está atrasado, então fica fora das faixas).
function situacaoDaParte(parte) {
  if (!parte.vencimento) return "semdata";
  const dias = diasDesde(parte.vencimento); // > 0 já passou, 0 é hoje, < 0 ainda falta
  return dias > 0 ? "vencido" : dias === 0 ? "hoje" : "avencer";
}
// as faixas só existem pro que já venceu
function faixaVencido(diasAtraso) {
  if (diasAtraso <= 30) return "1-30";
  if (diasAtraso <= 60) return "31-60";
  return "60+";
}
const SITUACAO_CAR_ORDEM = { vencido: 0, hoje: 1, avencer: 2, semdata: 3 };
const FAIXA_VENCIDO_PILL = { "1-30": "pill-atencao", "31-60": "pill-baixo", "60+": "pill-esgotado" };
const diasTexto = (n) => `${fmt(n)} ${Math.abs(n) === 1 ? "dia" : "dias"}`;

// uma linha por venda: o que está em aberto dela, separado em vencido (por faixa) / a vencer /
// sem vencimento. Venda parcelada: cada parcela em aberto é classificada pelo PRÓPRIO
// vencimento -- só o valor da parcela vencida entra nas faixas, o resto continua "a vencer".
function resumoContasReceber(v) {
  const partes = partesEmAbertoDaVenda(v).map(p => ({ ...p, sit: situacaoDaParte(p) }));
  const soma = (sit) => partes.filter(p => p.sit === sit).reduce((a, p) => a + p.valor, 0);
  const faixas = { "1-30": 0, "31-60": 0, "60+": 0 };
  partes.filter(p => p.sit === "vencido").forEach(p => { faixas[faixaVencido(diasDesde(p.vencimento))] += p.valor; });
  // a parte que dá nome à linha: a mais atrasada; sem nenhuma vencida, a que vence primeiro
  const ref = partes.slice().sort((a, b) =>
    SITUACAO_CAR_ORDEM[a.sit] - SITUACAO_CAR_ORDEM[b.sit] || (a.vencimento || "").localeCompare(b.vencimento || ""))[0] || null;
  const dias = ref && ref.vencimento ? diasDesde(ref.vencimento) : null; // > 0 atraso, <= 0 falta (ou vence hoje)
  return {
    v, partes, ref, dias,
    // valor de filtro do select: faixa do atraso, "avencer" (inclui o que vence hoje) ou "semdata"
    grupo: !ref ? null : ref.sit === "vencido" ? faixaVencido(dias) : ref.sit === "semdata" ? "semdata" : "avencer",
    faixas,
    total: partes.reduce((a, p) => a + p.valor, 0),
    vencido: soma("vencido"), aVencer: soma("avencer") + soma("hoje"), semData: soma("semdata")
  };
}

function pillSituacaoCar(r) {
  const { ref, dias } = r;
  if (ref.sit === "semdata") return `<span class="status-pill pill-neutro">Sem vencimento</span>`;
  if (ref.sit === "vencido") return `<span class="status-pill ${FAIXA_VENCIDO_PILL[faixaVencido(dias)]}">Vencido há ${diasTexto(dias)}</span>`;
  return `<span class="status-pill pill-normal">${ref.sit === "hoje" ? "Vence hoje" : `Vence em ${diasTexto(-dias)}`}</span>`;
}

function initContasReceberForm() {
  document.getElementById("carSearch").addEventListener("input", renderContasReceber);
  document.getElementById("carFiltroVendedor").addEventListener("change", renderContasReceber);
  document.getElementById("carFiltroFaixa").addEventListener("change", renderContasReceber);
  initBaixaParcelas();
}

function renderContasReceber() {
  // vendas que ainda têm algo em aberto (venda parcelada continua numa linha só)
  const todas = state.vendas.map(resumoContasReceber).filter(r => r.partes.length);

  const vendedorSelect = document.getElementById("carFiltroVendedor");
  const vendedorAnterior = vendedorSelect.value;
  const vendedoresUnicos = nomesSemDuplicados(todas.flatMap(r => participantesVenda(r.v).map(p => p.nome)).filter(Boolean), state.representantes || []);
  vendedorSelect.innerHTML = `<option value="">Todos os representantes</option>` + opcoesVendedorHtml(vendedoresUnicos);
  vendedorSelect.value = vendedoresUnicos.includes(vendedorAnterior) ? vendedorAnterior : "";

  const search = (document.getElementById("carSearch").value || "").trim().toLowerCase();
  const vendedor = vendedorSelect.value;
  const grupoFiltro = document.getElementById("carFiltroFaixa").value;

  // os cartões do topo olham a carteira inteira (só o vendedor escolhido recorta) -- a busca
  // e o filtro de situação mexem só na lista, senão filtrar "60+" zerava os outros cartões e
  // o "Total em aberto" deixava de ser o total
  const carteira = vendedor ? todas.filter(r => vendaTemRepresentante(r.v, vendedor)) : todas;

  let rows = carteira;
  if (search) rows = rows.filter(({ v }) => [v.cliente, v.numeroNFVenda, v.numeroPedido].join(" ").toLowerCase().includes(search));
  if (grupoFiltro) rows = rows.filter(r => r.grupo === grupoFiltro);
  // mais atrasado primeiro, depois quem vence mais perto; sem vencimento por último
  rows = rows.slice().sort((a, b) =>
    SITUACAO_CAR_ORDEM[a.ref.sit] - SITUACAO_CAR_ORDEM[b.ref.sit] ||
    (a.ref.vencimento || "").localeCompare(b.ref.vencimento || "") ||
    (a.v.data || "").localeCompare(b.v.data || "") ||
    a.v.cliente.localeCompare(b.v.cliente));

  const empty = document.getElementById("carEmpty");
  empty.style.display = rows.length ? "none" : "block";
  empty.textContent = todas.length ? "Nenhuma venda encontrada com esses filtros." : "Nenhuma venda em aberto — tudo pago!";

  document.getElementById("carTbody").innerHTML = rows.map(r => {
    const { v, ref } = r;
    const temParcelas = Array.isArray(v.parcelasDetalhe) && v.parcelasDetalhe.length > 0;
    const pagas = temParcelas ? v.parcelasDetalhe.filter(p => p.status === "pago").length : 0;
    const parcial = temParcelas && r.vencido > 0 && r.vencido < r.total; // só parte da venda está vencida
    return `
    <tr>
      <td class="mono">${formatDateBR(v.data)}</td>
      <td>${escapeHtml(v.cliente)}</td>
      <td class="mono">${escapeHtml(v.numeroNFVenda || v.numeroPedido || "—")}</td>
      <td>${escapeHtml(textoRepresentantes(v) || "—")}</td>
      <td class="num mono">
        ${formatMoney(r.total)}
        ${temParcelas ? `<div class="muted" style="font-size:11px;">${pagas} de ${v.parcelasDetalhe.length} parcelas pagas</div>` : ""}
        ${parcial ? `<div style="font-size:11px; color:var(--danger); font-weight:600;">vencido ${formatMoney(r.vencido)}</div>` : ""}
      </td>
      <td class="mono">${ref.vencimento ? formatDateBR(ref.vencimento) : "—"}${temParcelas ? `<div class="muted" style="font-size:11px;">parcela ${ref.numero}</div>` : ""}</td>
      <td>${pillSituacaoCar(r)}</td>
      <td>${temParcelas
        ? `<span class="write-ui"><button class="btn small outline" data-baixaparcelas="${v.id}">Dar baixa nas parcelas</button></span>`
        : `<span class="write-ui"><button class="btn small outline" data-marcarpagocar="${v.id}">Marcar como pago</button></span>`}</td>
    </tr>
  `;
  }).join("");

  const soma = (campo) => carteira.reduce((a, r) => a + r[campo], 0);
  const somaFaixa = (faixa) => carteira.reduce((a, r) => a + r.faixas[faixa], 0);
  document.getElementById("carKpis").innerHTML = [
    // 1ª linha: o total e o que ainda não venceu; 2ª linha: o vencido por faixa de atraso
    { lbl: "Total em aberto", val: formatMoney(soma("total")), accent: true },
    { lbl: "A vencer", val: formatMoney(soma("aVencer")) },
    { lbl: "Sem vencimento", val: formatMoney(soma("semData")) },
    { lbl: "Vencido há 1–30 dias", val: formatMoney(somaFaixa("1-30")) },
    { lbl: "Vencido há 31–60 dias", val: formatMoney(somaFaixa("31-60")) },
    { lbl: "Vencido há 60+ dias", val: formatMoney(somaFaixa("60+")) }
  ].map(k => `<div class="kpi ${k.accent ? "accent" : ""}"><div class="lbl">${k.lbl}</div><div class="val" style="font-size:19px;">${k.val}</div></div>`).join("");

  document.querySelectorAll("[data-marcarpagocar]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const ok = await marcarVendaComoPaga(btn.dataset.marcarpagocar);
      if (ok) { renderContasReceber(); renderVendas(); renderFaturamento(); }
    });
  });
  document.querySelectorAll("[data-baixaparcelas]").forEach(btn => {
    btn.addEventListener("click", () => abrirBaixaParcelas(btn.dataset.baixaparcelas));
  });
}

// caminho único pra confirmar pagamento de uma venda -- usado pelo botão "Marcar como
// pago" tanto no Faturamento quanto em Contas a Receber. Devolve true/false; quem chama
// decide o que re-renderizar.
async function marcarVendaComoPaga(vendaId) {
  const v = state.vendas.find(x => x.id === vendaId);
  if (!v) return false;
  // pergunta a data do pagamento (começa em hoje): o mês do "Recebido" no Fluxo de Caixa é o dessa
  // data, não o do clique
  const dataPagamento = await pagamentoModal("Confirmar pagamento",
    `Venda NF ${v.numeroNFVenda || "—"} · ${v.cliente} · ${formatMoney(v.valorVenda)}. Informe em que dia o cliente pagou.`);
  if (!dataPagamento) return false;
  // .select() devolve o updated_at novo: sem ele, "Editar" nessa mesma venda antes de
  // recarregar a página levava o carimbo velho e dava falso aviso de conflito
  const { data: atualizada, error } = await sb.from("vendas").update({ status_pagamento: "pago", data_pagamento: dataPagamento }).eq("id", v.id).select();
  if (error) { toast("Erro ao confirmar pagamento: " + error.message); return false; }
  v.statusPagamento = "pago";
  v.dataPagamento = dataPagamento;
  if (atualizada && atualizada[0]) v.updatedAt = atualizada[0].updated_at;
  await registrarLog("vendas", v.id, "edicao", "Pagamento confirmado",
    `Venda NF ${v.numeroNFVenda || "—"} · ${v.cliente} marcada como paga em ${formatDateBR(dataPagamento)}`);
  toast("Pagamento confirmado.");
  return true;
}

/* ---------------- baixa de parcelas (Contas a Receber) ---------------- */
// Janela "Dar baixa nas parcelas" das vendas parceladas: marca uma ou várias parcelas como
// pagas de uma vez, com a mesma data de pagamento. Grava os mesmos campos que "Editar venda"
// (parcelas_detalhe + o agregado status/vencimento/pagamento da venda), só que sem abrir o
// formulário inteiro. Pagamento de valor diferente do da parcela segue por Editar em Faturamento.
let baixaVendaId = null;

// o que gravar na venda quando as parcelas mudam (baixa ou desfazer): as próprias parcelas mais o
// agregado da venda, com a mesma regra do formulário de venda (Editar) -- "pago" só quando TODAS
// as parcelas estão pagas; vencimento = o da próxima parcela em aberto (ou o da última, se todas
// pagas); data de pagamento = a mais recente, só quando todas pagas
function agregadoDaVenda(parcelas) {
  const todasPagas = parcelas.every(p => p.status === "pago");
  const proximaAberta = parcelas.find(p => p.status === "em_aberto");
  return {
    parcelas_detalhe: parcelas,
    status_pagamento: todasPagas ? "pago" : "em_aberto",
    data_vencimento: (proximaAberta || parcelas[parcelas.length - 1]).vencimento || null,
    data_pagamento: todasPagas ? ([...parcelas].sort((a, b) => (b.dataPagamento || "").localeCompare(a.dataPagamento || ""))[0].dataPagamento || null) : null
  };
}

function vendaDaBaixa() {
  return state.vendas.find(x => x.id === baixaVendaId) || null;
}

function pillParcelaBaixa(p) {
  const sit = situacaoDaParte(p);
  if (sit === "semdata") return `<span class="status-pill pill-neutro">Sem vencimento</span>`;
  const dias = diasDesde(p.vencimento);
  if (sit === "vencido") return `<span class="status-pill ${FAIXA_VENCIDO_PILL[faixaVencido(dias)]}">Vencida há ${diasTexto(dias)}</span>`;
  return `<span class="status-pill pill-normal">${sit === "hoje" ? "Vence hoje" : `Vence em ${diasTexto(-dias)}`}</span>`;
}

// Aplica os pagamentos nas parcelas. `pagamentos` = Map(índice da parcela -> valor pago). Valor igual ao
// da parcela: ela fica paga por inteiro. Valor MENOR: a parcela é dividida em uma paga (com o valor
// recebido) e outra em aberto (com o que faltou), no mesmo vencimento. As parcelas são renumeradas e
// a soma delas não muda. Devolve { novas, divididas }.
function aplicarPagamentoNasParcelas(parcelas, pagamentos, data) {
  const centavos = (n) => Math.round((n || 0) * 100) / 100;
  const novas = [];
  const divididas = [];
  parcelas.forEach((p, i) => {
    if (!pagamentos.has(i)) { novas.push({ ...p }); return; }
    const cheio = centavos(p.valor);
    const pago = centavos(pagamentos.get(i));
    if (pago >= cheio) { novas.push({ ...p, status: "pago", dataPagamento: data }); return; }
    const resto = centavos(cheio - pago);
    novas.push({ ...p, valor: pago, status: "pago", dataPagamento: data });
    novas.push({ ...p, valor: resto, status: "em_aberto", dataPagamento: null });
    divididas.push({ numero: p.numero || i + 1, cheio, pago, resto });
  });
  novas.forEach((p, i) => { p.numero = i + 1; });
  return { novas, divididas };
}

function abrirBaixaParcelas(vendaId) {
  const v = state.vendas.find(x => x.id === vendaId);
  if (!v || !Array.isArray(v.parcelasDetalhe) || !v.parcelasDetalhe.length) return;
  baixaVendaId = vendaId;
  document.getElementById("baixaParcelasSubtitulo").textContent =
    `${v.cliente} · NF ${v.numeroNFVenda || v.numeroPedido || "—"} · venda de ${formatMoney(v.valorVenda)} em ${formatDateBR(v.data)}${textoRepresentantes(v) ? " · " + textoRepresentantes(v) : ""}`;
  const total = v.parcelasDetalhe.length;
  document.getElementById("baixaParcelasTbody").innerHTML = v.parcelasDetalhe.map((p, i) => {
    const paga = p.status === "pago";
    const numero = p.numero || i + 1;
    return `
      <tr class="${paga ? "paga" : ""}">
        <td><input type="checkbox" class="baixa-check" data-i="${i}" aria-label="Parcela ${numero} de ${total}" ${paga ? "checked disabled" : ""}></td>
        <td>${numero} de ${total}</td>
        <td class="mono">${p.vencimento ? formatDateBR(p.vencimento) : "—"}</td>
        <td class="num mono">${formatMoney(p.valor || 0)}</td>
        <td class="num">${paga
          ? `<span class="muted">—</span>`
          : `<input type="number" class="baixa-valor" data-i="${i}" min="0.01" step="0.01" value="${(p.valor || 0).toFixed(2)}" disabled aria-label="Valor pago da parcela ${numero}">`}</td>
        <td>${paga
          ? `<span class="status-pill pill-neutro">Paga${p.dataPagamento ? " em " + formatDateBR(p.dataPagamento) : ""}</span><button type="button" class="baixa-desfazer" data-desfazer="${i}">Desfazer</button>`
          : pillParcelaBaixa(p)}</td>
      </tr>${paga ? "" : `
      <tr class="baixa-aviso-row" data-aviso="${i}" style="display:none;"><td colspan="6"><div class="baixa-aviso"></div></td></tr>`}`;
  }).join("");
  document.getElementById("baixaDataPagamento").value = todayISO();
  document.getElementById("baixaDataPagamento").max = todayISO(); // pagamento é o que já aconteceu
  document.querySelectorAll("#baixaParcelasTbody .baixa-check").forEach(c => c.addEventListener("change", atualizarResumoBaixa));
  document.querySelectorAll("#baixaParcelasTbody .baixa-valor").forEach(inp => inp.addEventListener("input", atualizarResumoBaixa));
  atualizarResumoBaixa();
  document.getElementById("baixaParcelasOverlay").classList.add("show");
}

function fecharBaixaParcelas() {
  document.getElementById("baixaParcelasOverlay").classList.remove("show");
  baixaVendaId = null;
}

// índices (dentro de parcelasDetalhe) das parcelas marcadas na janela -- as já pagas ficam
// desabilitadas e nunca entram
function parcelasMarcadasBaixa() {
  return Array.from(document.querySelectorAll("#baixaParcelasTbody .baixa-check:not(:disabled):checked")).map(c => Number(c.dataset.i));
}

function valorPagoBaixa(i) {
  const inp = document.querySelector(`#baixaParcelasTbody .baixa-valor[data-i="${i}"]`);
  return inp ? parseFloat(inp.value) : NaN;
}

function atualizarResumoBaixa() {
  const v = vendaDaBaixa();
  if (!v) return;
  const centavos = (n) => Math.round((n || 0) * 100) / 100;
  let pago = 0, parcial = false, invalido = false, marcadas = 0;
  document.querySelectorAll("#baixaParcelasTbody .baixa-check:not(:disabled)").forEach(c => {
    const i = Number(c.dataset.i);
    const p = v.parcelasDetalhe[i];
    const cheio = centavos(p.valor);
    const tr = c.closest("tr");
    const inp = tr.querySelector(".baixa-valor");
    const aviso = document.querySelector(`#baixaParcelasTbody tr[data-aviso="${i}"]`);
    tr.classList.toggle("sel", c.checked);
    // o campo "Valor pago" só liga com a parcela marcada e começa no valor cheio
    if (c.checked) {
      inp.disabled = false;
      if (inp.dataset.ativo !== "1") { inp.value = cheio.toFixed(2); inp.dataset.ativo = "1"; }
    } else {
      inp.disabled = true; inp.value = cheio.toFixed(2); inp.dataset.ativo = "0";
    }
    let msg = "", erro = false;
    if (c.checked) {
      marcadas++;
      const val = centavos(parseFloat(inp.value));
      if (!(val > 0)) { erro = true; msg = "Informe um valor pago maior que zero."; }
      else if (val > cheio) { erro = true; msg = `O valor pago não pode ser maior que o da parcela (${formatMoney(cheio)}).`; }
      else {
        pago += val;
        if (val < cheio) {
          parcial = true;
          const resto = centavos(cheio - val);
          msg = `<b>Faltam ${formatMoney(resto)}.</b> A parcela ${p.numero || i + 1} será dividida: ${formatMoney(val)} ficam como pagos e ${formatMoney(resto)} continuam em aberto, no mesmo vencimento${p.vencimento ? " (" + formatDateBR(p.vencimento) + ")" : ""}.`;
        }
      }
      if (erro) invalido = true;
    }
    aviso.style.display = msg ? "" : "none";
    const caixa = aviso.querySelector(".baixa-aviso");
    caixa.className = "baixa-aviso" + (erro ? " erro" : "");
    caixa.innerHTML = msg;
  });
  pago = centavos(pago);
  document.getElementById("baixaResumo").innerHTML = marcadas
    ? `<div>${marcadas === 1 ? "1 parcela selecionada" : `${marcadas} parcelas selecionadas`}${parcial ? " · paga em parte" : ""}</div>
       <div class="total">${formatMoney(pago)}</div>
       <div class="filtro-nota">Em aberto depois: ${formatMoney(saldoEmAbertoDaVenda(v) - pago)}</div>`
    : (v.parcelasDetalhe.some(p => p.status === "em_aberto")
        ? `<div>Nenhuma parcela selecionada</div><div class="filtro-nota">Marque as parcelas que o cliente pagou.</div>`
        : `<div>Todas as parcelas estão pagas</div><div class="filtro-nota">Pagou uma por engano? Use "Desfazer" na parcela.</div>`);
  document.getElementById("baixaParcelasConfirmar").disabled = marcadas === 0 || invalido;
}

async function confirmarBaixaParcelas() {
  const v = vendaDaBaixa();
  if (!v) return;
  const marcadas = parcelasMarcadasBaixa();
  if (!marcadas.length) { toast("Marque ao menos uma parcela."); return; }
  const data = document.getElementById("baixaDataPagamento").value;
  if (!data) { toast("Informe a data do pagamento."); return; }
  if (data > todayISO()) { toast("A data do pagamento não pode ser no futuro."); return; }

  // mesmo teste da janela, caso o botão seja acionado antes da tela atualizar
  const centavos = (n) => Math.round((n || 0) * 100) / 100;
  const pagamentos = new Map();
  for (const i of marcadas) {
    const p = v.parcelasDetalhe[i];
    const numero = p.numero || i + 1;
    const val = centavos(valorPagoBaixa(i));
    if (!(val > 0)) { toast(`Informe o valor pago da parcela ${numero}.`); return; }
    if (val > centavos(p.valor)) { toast(`O valor pago da parcela ${numero} não pode ser maior que ${formatMoney(centavos(p.valor))}.`); return; }
    pagamentos.set(i, val);
  }
  const numerosAntes = marcadas.map(i => v.parcelasDetalhe[i].numero || i + 1);
  const totalAntes = v.parcelasDetalhe.length;
  const { novas, divididas } = aplicarPagamentoNasParcelas(v.parcelasDetalhe, pagamentos, data);
  const payload = agregadoDaVenda(novas);

  const btn = document.getElementById("baixaParcelasConfirmar");
  btn.disabled = true; // evita clique duplo enquanto grava
  const { conflict, error, row } = await updateWithConflictCheck("vendas", v.id, v.updatedAt, payload);
  if (error) { toast("Erro ao confirmar pagamento: " + error.message); btn.disabled = false; return; }
  if (conflict) {
    fecharBaixaParcelas();
    scheduleRefresh();
    toast(CONFLITO_MSG);
    return;
  }
  Object.assign(v, vendaFromRow(row));
  const valor = centavos(Array.from(pagamentos.values()).reduce((a, n) => a + n, 0));
  const divisoes = divididas.map(d => `parcela ${d.numero}: ${formatMoney(d.pago)} pagos de ${formatMoney(d.cheio)}, faltam ${formatMoney(d.resto)}`);
  await registrarLog("vendas", v.id, "edicao", "Pagamento confirmado",
    `Venda NF ${v.numeroNFVenda || "—"} · ${v.cliente}: ${marcadas.length === 1 ? "parcela" : "parcelas"} ${numerosAntes.join(", ")} de ${totalAntes} paga${marcadas.length === 1 ? "" : "s"} em ${formatDateBR(data)} (${formatMoney(valor)})`
    + (divisoes.length ? `; ${divisoes.join("; ")}; a venda passou de ${totalAntes} para ${novas.length} parcelas` : ""));
  fecharBaixaParcelas();
  toast(divididas.length === 1 && marcadas.length === 1
    ? `Pagamento confirmado: ${formatMoney(valor)} de ${v.cliente} (a parcela ${divididas[0].numero} foi dividida: faltam ${formatMoney(divididas[0].resto)}).`
    : `Pagamento confirmado: ${marcadas.length === 1 ? "1 parcela" : `${marcadas.length} parcelas`} de ${v.cliente} (${formatMoney(valor)})${divididas.length ? `, ${divididas.length === 1 ? "1 dividida" : `${divididas.length} divididas`}` : ""}.`);
  renderContasReceber();
  renderVendas();
  renderFaturamento();
}

// volta UMA parcela paga pra "em aberto" (baixa marcada por engano). Pede o motivo, como as outras
// edições de venda, e deixa o motivo no Histórico.
async function desfazerBaixaParcela(i) {
  const v = vendaDaBaixa();
  if (!v) return;
  const p = v.parcelasDetalhe[i];
  if (!p || p.status !== "pago") return;
  const numero = p.numero || i + 1;
  const total = v.parcelasDetalhe.length;
  const motivo = await motivoModal("Desfazer o pagamento",
    `Parcela ${numero} de ${total} (${formatMoney(p.valor || 0)}${p.dataPagamento ? ", paga em " + formatDateBR(p.dataPagamento) : ""}) volta para "em aberto". Por que está desfazendo?`);
  if (!motivo) return;
  const novas = v.parcelasDetalhe.map((x, j) => j === i ? { ...x, status: "em_aberto", dataPagamento: null } : x);
  const { conflict, error, row } = await updateWithConflictCheck("vendas", v.id, v.updatedAt, agregadoDaVenda(novas));
  if (error) { toast("Erro ao desfazer o pagamento: " + error.message); return; }
  if (conflict) {
    fecharBaixaParcelas();
    scheduleRefresh();
    toast(CONFLITO_MSG);
    return;
  }
  Object.assign(v, vendaFromRow(row));
  await registrarLog("vendas", v.id, "edicao", motivo,
    `Venda NF ${v.numeroNFVenda || "—"} · ${v.cliente}: pagamento da parcela ${numero} de ${total} desfeito (era ${formatMoney(p.valor || 0)}${p.dataPagamento ? ", paga em " + formatDateBR(p.dataPagamento) : ""})`);
  toast(`Pagamento da parcela ${numero} desfeito.`);
  abrirBaixaParcelas(v.id); // redesenha a janela, com a parcela de volta em aberto
  renderContasReceber();
  renderVendas();
  renderFaturamento();
}

function initBaixaParcelas() {
  document.getElementById("baixaParcelasTbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-desfazer]");
    if (btn) desfazerBaixaParcela(Number(btn.dataset.desfazer));
  });
  const marcar = (filtro) => {
    const v = vendaDaBaixa();
    if (!v) return;
    document.querySelectorAll("#baixaParcelasTbody .baixa-check:not(:disabled)").forEach(c => {
      c.checked = filtro(v.parcelasDetalhe[Number(c.dataset.i)]);
    });
    atualizarResumoBaixa();
  };
  document.getElementById("baixaSelVencidas").addEventListener("click", () => marcar(p => situacaoDaParte(p) === "vencido"));
  document.getElementById("baixaSelTodas").addEventListener("click", () => marcar(() => true));
  document.getElementById("baixaSelLimpar").addEventListener("click", () => marcar(() => false));
  document.getElementById("baixaParcelasConfirmar").addEventListener("click", confirmarBaixaParcelas);
  document.getElementById("baixaParcelasClose").addEventListener("click", fecharBaixaParcelas);
  document.getElementById("baixaParcelasCancelar").addEventListener("click", fecharBaixaParcelas);
  document.getElementById("baixaParcelasOverlay").addEventListener("click", (e) => {
    if (e.target.id === "baixaParcelasOverlay") fecharBaixaParcelas();
  });
}

/* ---------------- comissões consolidadas (Financeiro) ---------------- */
// Sem relação com status_pagamento -- comissão sempre conta na data da venda,
// não na data do pagamento (decisão do usuário). Filtro de período próprio
// (comFiltroDe/comFiltroAte), livre, não amarrado ao mês único do Faturamento.
//
// De propósito SEM KPIs/tabela de faturamento-por-vendedor aqui -- isso já existe
// em Faturamento (mesmo filtro de período livre) e no Dashboard ("Comissão por
// Representante"), duplicar seria o tipo de coisa que o pente-fino de código
// inútil já pegou antes nesta base. Essa tela só ordena por comissão pra achar
// quem clicar -- o valor de verdade é o detalhe individual (abrirComissaoVendedorDetalhe).
function initComissoesForm() {
  document.getElementById("comFiltroDe").addEventListener("change", renderComissoes);
  document.getElementById("comFiltroAte").addEventListener("change", renderComissoes);
  document.getElementById("btnComissoesVoltar").addEventListener("click", () => {
    document.getElementById("comissoesDetalheWrap").style.display = "none";
    document.getElementById("comissoesListaWrap").style.display = "";
  });
  document.getElementById("comClienteDetalheClose").addEventListener("click", () => {
    document.getElementById("comClienteDetalheOverlay").classList.remove("show");
  });
  document.getElementById("comClienteDetalheOverlay").addEventListener("click", (e) => {
    if (e.target.id === "comClienteDetalheOverlay") document.getElementById("comClienteDetalheOverlay").classList.remove("show");
  });
}

function getVendasFiltradasComissoes() {
  const de = document.getElementById("comFiltroDe").value;
  const ate = document.getElementById("comFiltroAte").value;
  let rows = state.vendas.slice();
  if (de) rows = rows.filter(v => v.data >= de);
  if (ate) rows = rows.filter(v => v.data <= ate);
  return rows;
}

// mesmo critério de identidade usado em todo o resto do sistema pra ligar um nome
// de vendedor (texto livre) a uma pessoa -- ver minhasVendas() no portal do representante.
function vendasDoVendedor(nome) {
  const alvo = (nome || "").trim().toLowerCase();
  return state.vendas.filter(v => vendaTemRepresentante(v, alvo));
}

function renderComissoes() {
  document.getElementById("comissoesDetalheWrap").style.display = "none";
  document.getElementById("comissoesListaWrap").style.display = "";

  const vendas = getVendasFiltradasComissoes();
  const porVendedor = {};
  const canonVend = criarCanonicoVendedor();
  vendas.forEach(v => {
    participantesVenda(v).filter(p => p.principal || p.nome).forEach(p => {
      const key = canonVend(p.nome) || "(sem representante)";
      if (!porVendedor[key]) porVendedor[key] = { faturamento: 0, comissao: 0 };
      porVendedor[key].faturamento += v.valorVenda;
      porVendedor[key].comissao += p.comissao;
    });
  });
  const vendedores = Object.entries(porVendedor).sort((a, b) => b[1].comissao - a[1].comissao);

  document.getElementById("comVendedorEmpty").style.display = vendedores.length ? "none" : "block";
  document.getElementById("comVendedorLista").innerHTML = vendedores.map(([nome]) => {
    const d = porVendedor[nome];
    return `
      <div class="split-row" data-comvendedor="${escapeAttr(nome)}">
        <div class="split-row-body">
          <div class="split-row-top">
            <span class="split-row-nome" style="font-size:14px;">${escapeHtml(nome)}</span>
            <span class="mono" style="font-weight:800; color:var(--orange-deep);">${formatMoney(d.comissao)}</span>
          </div>
          <div class="split-row-meta"><span>Comissão no período</span><span>›</span></div>
        </div>
      </div>
    `;
  }).join("");

  document.querySelectorAll("#comVendedorLista [data-comvendedor]").forEach(row => {
    row.querySelector(".split-row-body").addEventListener("click", () => abrirComissaoVendedorDetalhe(row.dataset.comvendedor));
  });
}

// posição desse vendedor entre todos os outros, no mesmo período filtrado na lista --
// só faz sentido comparar quando há mais de um vendedor com venda no período.
function rankingVendedorNoPeriodo(vendasPeriodo, nomeVendedor) {
  const porVendedor = {};
  const canonVend = criarCanonicoVendedor();
  vendasPeriodo.forEach(v => {
    participantesVenda(v).filter(p => p.principal || p.nome).forEach(p => {
      const key = canonVend(p.nome) || "(sem representante)";
      if (!porVendedor[key]) porVendedor[key] = { faturamento: 0, comissao: 0 };
      porVendedor[key].faturamento += v.valorVenda;
      porVendedor[key].comissao += p.comissao;
    });
  });
  const porFaturamento = Object.entries(porVendedor).sort((a, b) => b[1].faturamento - a[1].faturamento).map(([n]) => n);
  const porComissao = Object.entries(porVendedor).sort((a, b) => b[1].comissao - a[1].comissao).map(([n]) => n);
  return {
    posFaturamento: porFaturamento.indexOf(canonVend(nomeVendedor)) + 1,
    posComissao: porComissao.indexOf(canonVend(nomeVendedor)) + 1,
    total: porFaturamento.length
  };
}

function abrirComissaoVendedorDetalhe(nomeVendedor) {
  document.getElementById("comissoesListaWrap").style.display = "none";
  document.getElementById("comissoesDetalheWrap").style.display = "";

  const vendasPeriodoTodos = getVendasFiltradasComissoes();
  const vendasPeriodo = vendasPeriodoTodos.filter(v => vendaTemRepresentante(v, nomeVendedor));
  const totalFaturamento = vendasPeriodo.reduce((a, v) => a + v.valorVenda, 0);
  const totalComissao = vendasPeriodo.reduce((a, v) => a + ((participacaoDe(v, nomeVendedor) || {}).comissao || 0), 0);
  const totalPneus = vendasPeriodo.reduce((a, v) => a + v.quantidadePneus, 0);
  // mesmo período da lista (não o total histórico) -- consistente com os outros 3 KPIs.
  // saldoEmAbertoDaVenda soma só a parte em aberto quando a venda tem parcela detalhada.
  const emAberto = vendasPeriodo.reduce((a, v) => a + saldoEmAbertoDaVenda(v), 0);

  document.getElementById("comDetalheNome").textContent = nomeVendedor;

  const ranking = rankingVendedorNoPeriodo(vendasPeriodoTodos, nomeVendedor);
  const chipRanking = (texto) => `<span style="background:var(--orange-pale); color:var(--orange-deep); border:1px solid var(--orange); border-radius:999px; padding:3px 11px; font-size:11.5px; font-weight:700;">${texto}</span>`;
  document.getElementById("comDetalheRanking").innerHTML = ranking.total > 1
    ? chipRanking(`${fmt(ranking.posFaturamento)}º de ${fmt(ranking.total)} em faturamento`) +
      chipRanking(`${fmt(ranking.posComissao)}º de ${fmt(ranking.total)} em comissão`)
    : "";

  document.getElementById("comDetalheKpis").innerHTML = [
    { lbl: "Faturamento no período", val: formatMoney(totalFaturamento) },
    { lbl: "Comissão no período", val: formatMoney(totalComissao), accent: true },
    { lbl: "Pneus vendidos", val: fmt(totalPneus) + " un." },
    { lbl: "Em aberto (inadimplência)", val: formatMoney(emAberto) }
  ].map(k => `<div class="kpi ${k.accent ? "accent" : ""}"><div class="lbl">${k.lbl}</div><div class="val" style="font-size:19px;">${k.val}</div></div>`).join("");

  // evolução mensal -- sempre o ano inteiro, independente do filtro de período da
  // lista (mesma lógica de anoEvolucaoMensal() usada no Dashboard).
  const ano = anoEvolucaoMensal();
  const vendasDoAno = vendasDoVendedor(nomeVendedor).filter(v => (v.data || "").slice(0, 4) === ano);
  const porMes = {};
  vendasDoAno.forEach(v => {
    const mes = (v.data || "").slice(5, 7);
    porMes[mes] = (porMes[mes] || 0) + v.valorVenda;
  });
  const chavesMeses = mesesDoAno(ano);
  const labels = chavesMeses.map(chave => { const [, mes] = chave.split("-"); return MES_ABREV[mes] || mes; });
  const dados = chavesMeses.map(chave => { const [, mes] = chave.split("-"); return porMes[mes] || 0; });
  document.getElementById("comDetalheEvolucaoTitulo").textContent = `Evolução mensal — ${ano}`;
  dashChart("comDetalheEvolucaoChart", dashLineConfig(labels, dados, { valueIsMoney: true }));

  // clientes atendidos no mesmo período filtrado, ordenado por faturamento
  const porCliente = {};
  vendasPeriodo.forEach(v => {
    if (!porCliente[v.cliente]) porCliente[v.cliente] = { qtd: 0, faturamento: 0 };
    porCliente[v.cliente].qtd += 1;
    porCliente[v.cliente].faturamento += v.valorVenda;
  });
  const clientesOrdenados = Object.entries(porCliente).sort((a, b) => b[1].faturamento - a[1].faturamento);
  document.getElementById("comDetalheClientesEmpty").style.display = clientesOrdenados.length ? "none" : "block";
  document.getElementById("comDetalheClientesLista").innerHTML = clientesOrdenados.map(([nome, d]) => `
    <div class="split-row" data-comcliente="${escapeAttr(nome)}">
      <div class="split-row-body">
        <div class="split-row-top">
          <span class="split-row-nome" style="font-size:14px;">${escapeHtml(nome)}</span>
          <span class="mono" style="font-weight:700;">${formatMoney(d.faturamento)}</span>
        </div>
        <div class="split-row-meta"><span>${fmt(d.qtd)} compra${d.qtd === 1 ? "" : "s"}</span><span>›</span></div>
      </div>
    </div>
  `).join("");
  document.querySelectorAll("#comDetalheClientesLista [data-comcliente]").forEach(row => {
    row.querySelector(".split-row-body").addEventListener("click", () => abrirComissaoClienteDetalhe(nomeVendedor, row.dataset.comcliente));
  });
}

// medida mais comprada por um cliente com este vendedor: mesma técnica de
// abrirRepDashClienteDetalhe() no portal do representante -- não dá pra tirar de
// "vendas" (só guarda quantidade total, não por medida), vem de movimentos (baixa
// de estoque real) ligados a uma entrega desse cliente com esse vendedor.
function abrirComissaoClienteDetalhe(nomeVendedor, clienteNome) {
  const vendasDoCliente = vendasDoVendedor(nomeVendedor).filter(v => v.cliente === clienteNome);
  const faturamentoTotal = vendasDoCliente.reduce((a, v) => a + v.valorVenda, 0);

  const alvo = (nomeVendedor || "").trim().toLowerCase();
  const idsEntregasDoCliente = new Set(
    state.entregas.filter(e => e.cliente === clienteNome && (e.vendedor || "").trim().toLowerCase() === alvo).map(e => e.id)
  );
  const porMedida = {};
  state.movimentos.filter(m => m.tipo === "venda" && idsEntregasDoCliente.has(m.entregaId)).forEach(m => {
    const p = getProduto(m.codigo);
    const medida = (p && p.medida) || "—";
    porMedida[medida] = (porMedida[medida] || 0) + Number(m.quantidade || 0);
  });
  const medidasOrdenadas = Object.entries(porMedida).sort((a, b) => b[1] - a[1]);
  const maxMedida = medidasOrdenadas.length ? medidasOrdenadas[0][1] : 1;

  const ultimasCompras = [...vendasDoCliente].sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 5);

  document.getElementById("comClienteDetalheTitulo").textContent = clienteNome;
  document.getElementById("comClienteDetalheConteudo").innerHTML = `
    <div class="muted" style="margin-bottom:14px;">${vendasDoCliente.length} compra${vendasDoCliente.length === 1 ? "" : "s"} · ${formatMoney(faturamentoTotal)} no total</div>
    <div class="card-head"><h2>Medidas que mais compra</h2></div>
    ${medidasOrdenadas.length === 0
      ? `<div class="muted" style="padding:12px 0;">Sem histórico de medida vinculado ainda.</div>`
      : medidasOrdenadas.map(([medida, qtd]) => `
        <div style="margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700; margin-bottom:4px;">
            <span class="mono">${escapeHtml(medida)}</span><span>${fmt(qtd)} un.</span>
          </div>
          <div style="height:8px; background:var(--paper-2); border-radius:6px; overflow:hidden;">
            <div style="height:100%; background:var(--orange); width:${Math.max(4, (qtd / maxMedida) * 100)}%;"></div>
          </div>
        </div>
      `).join("")}
    <div class="card-head" style="margin-top:16px;"><h2>Últimas compras</h2></div>
    ${ultimasCompras.map(v => `
      <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--line); font-size:12.5px;">
        <span class="mono">${formatDateBR(v.data)} · NF ${escapeHtml(v.numeroNFVenda || "—")}</span>
        <span class="mono">${formatMoney(v.valorVenda)}</span>
      </div>
    `).join("")}
  `;
  document.getElementById("comClienteDetalheOverlay").classList.add("show");
}

function renderVendas() {
  const vendedorSelect = document.getElementById("venFiltroVendedor");
  const vendedorAnterior = vendedorSelect.value;
  const vendedoresUnicos = nomesSemDuplicados(state.vendas.flatMap(v => participantesVenda(v).map(p => p.nome)).filter(Boolean), state.representantes || []);
  vendedorSelect.innerHTML = `<option value="">Todos os representantes</option>` + opcoesVendedorHtml(vendedoresUnicos);
  vendedorSelect.value = vendedoresUnicos.includes(vendedorAnterior) ? vendedorAnterior : "";

  // filtro único da tela -- ver getVendasFiltradas()
  let rows = getVendasFiltradas();
  rows.sort((a, b) => (b.data + b.createdAt).localeCompare(a.data + a.createdAt));

  const totalFiltrado = rows.length;
  const mostrarMaisWrap = document.getElementById("venMostrarMaisWrap");
  const btnMostrarMais = document.getElementById("btnVenMostrarMais");
  if (!vendasMostrarTodas && totalFiltrado > VENDAS_LIMITE) {
    rows = rows.slice(0, VENDAS_LIMITE);
    mostrarMaisWrap.style.display = "flex";
    btnMostrarMais.textContent = `Ver todas (${totalFiltrado})`;
  } else if (vendasMostrarTodas && totalFiltrado > VENDAS_LIMITE) {
    mostrarMaisWrap.style.display = "flex";
    btnMostrarMais.textContent = `Mostrar só as últimas ${VENDAS_LIMITE}`;
  } else {
    mostrarMaisWrap.style.display = "none";
  }

  document.getElementById("venCount").textContent = rows.length < totalFiltrado
    ? `Mostrando as ${rows.length} mais recentes de ${totalFiltrado} (${state.vendas.length} no total)`
    : `${totalFiltrado} de ${state.vendas.length} vendas`;

  const tbody = document.getElementById("venTbody");
  const empty = document.getElementById("venEmpty");
  if (rows.length === 0) {
    tbody.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  tbody.innerHTML = rows.map(v => {
    // NF clicável só quando o pedido correspondente em Entregas tem algo anexado (ex: o PDF da NF)
    const entregaAnexos = v.numeroNFVenda || v.numeroPedido ? ((entregaDaVenda(v) || {}).anexos || []) : [];
    const nfHtml = !v.numeroNFVenda ? "—"
      : entregaAnexos.length
        ? `<button type="button" class="nf-anexo-link" data-vernf="${v.id}" title="Abrir anexo do pedido (${entregaAnexos.length > 1 ? entregaAnexos.length + " arquivos" : entregaAnexos[0].nome})">${escapeHtml(v.numeroNFVenda)}<svg class="ic" viewBox="0 0 20 20"><use href="#i-invoice"/></svg></button>`
        : escapeHtml(v.numeroNFVenda);
    return `
    <tr>
      <td class="mono">${formatDateBR(v.data)}</td>
      <td>${escapeHtml(v.cliente)}</td>
      <td class="mono">${nfHtml}${v.numeroPedido ? `<div class="muted" style="font-size:11px;">Ped. ${escapeHtml(v.numeroPedido)}</div>` : ""}</td>
      <td>${escapeHtml(v.vendedor || "—")}${subsDaVenda(v).map(sb => `<div class="muted" style="font-size:11px;">Sub: ${escapeHtml(sb.nome)} · ${Number(sb.pct || 0).toFixed(2).replace(".", ",")}%</div>`).join("")}</td>
      <td class="num mono">${fmt(v.quantidadePneus)}</td>
      <td class="num mono">${formatMoney(v.valorVenda)}${v.pagamentosDivididos && v.pagamentosDivididos.length ? `<div class="muted" style="font-size:11px;">Dividido em ${v.pagamentosDivididos.length} formas</div>` : ""}</td>
      <td class="num mono">${formatMoney(comissaoTotalVenda(v))}${subsDaVenda(v).length ? `<div class="muted" style="font-size:11px;">total (principal + ${subsDaVenda(v).length} sub)</div>` : (v.comissaoPercentual ? `<div class="muted" style="font-size:11px;">${v.comissaoPercentual.toFixed(2).replace(".", ",")}%</div>` : "")}</td>
      <td>${escapeHtml(v.transportadora || "—")}</td>
      <td class="muted">${escapeHtml(v.obs || "—")}</td>
      <td>${statusPagamentoPillHtml(v)}</td>
      <td class="col-acoes" style="white-space:nowrap;">
        <span class="write-ui">
          ${botaoPagamentoVendaHtml(v)}
          <button class="btn small outline" data-editvenda="${v.id}">Editar</button>
          <button class="btn small danger" data-delvenda="${v.id}">Excluir</button>
        </span>
      </td>
    </tr>
  `;
  }).join("");

  document.querySelectorAll("[data-editvenda]").forEach(btn => {
    btn.addEventListener("click", () => startEditVenda(btn.dataset.editvenda));
  });

  document.querySelectorAll("[data-marcarpago]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const ok = await marcarVendaComoPaga(btn.dataset.marcarpago);
      if (!ok) return;
      renderVendas();
      renderFaturamento();
    });
  });
  document.querySelectorAll("[data-baixaparcelas]").forEach(btn => {
    btn.addEventListener("click", () => abrirBaixaParcelas(btn.dataset.baixaparcelas));
  });

  document.querySelectorAll("[data-vernf]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      abrirNfAnexadaDaVenda(btn.dataset.vernf);
    });
  });

  document.querySelectorAll("[data-delvenda]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const motivo = await motivoModal("Excluir venda?", "Essa ação não pode ser desfeita. Informe o motivo da exclusão.");
      if (!motivo) return;
      const alvo = state.vendas.find(v => v.id === btn.dataset.delvenda);
      const { error } = await sb.from("vendas").delete().eq("id", btn.dataset.delvenda);
      if (error) { toast("Erro ao excluir: " + error.message); return; }
      await registrarLog("vendas", btn.dataset.delvenda, "exclusao", motivo,
        alvo ? `Venda NF ${alvo.numeroNFVenda || "—"} · ${alvo.cliente}` : "");
      state.vendas = state.vendas.filter(v => v.id !== btn.dataset.delvenda);
      renderVendas();
      renderFaturamento();
      toast("Venda excluída.");
    });
  });
}

/* ---------------- divisão opcional de pagamento (venda em mais de uma forma) ---------------- */

// soma o valor de uma venda no total "por forma de pagamento" -- respeita a divisão quando ela
// existir (cada parte na sua forma), senão joga o valor inteiro na forma única, como sempre foi.
// Uma função só, usada pelo Dashboard e por Faturamento, pra não desalinhar as duas contas.
function acumularPorFormaPagamento(porForma, v) {
  if (v.pagamentosDivididos && v.pagamentosDivididos.length) {
    v.pagamentosDivididos.forEach(p => {
      const forma = p.forma_pagamento || "(não informado)";
      porForma[forma] = (porForma[forma] || 0) + p.valor;
    });
  } else {
    const forma = v.formaPagamento || "(não informado)";
    porForma[forma] = (porForma[forma] || 0) + v.valorVenda;
  }
}

// Venda antiga gravada como BOLETO PRÓPRIO / BOLETO TRADEMASTER: essas formas não são mais escolhíveis nas vendas novas,
// mas ao editar a venda antiga o select ganha a opção dela (sem isso ficava em branco e salvar apagava a forma).
function garantirOpcaoFormaLegada(sel, forma) {
  sel.querySelectorAll("option[data-legado]").forEach(o => o.remove());
  if (!forma || Array.from(sel.options).some(o => o.value === forma)) return;
  const o = document.createElement("option");
  o.value = forma; o.textContent = forma; o.dataset.legado = "1";
  sel.appendChild(o);
}

function createDivisaoRow(forma, valor) {
  const row = document.createElement("div");
  row.className = "item-row divisao-row";
  row.innerHTML = `
    <select class="divisao-forma" required>
      <option value="">Selecione...</option>
      <option value="PIX">PIX</option>
      <option value="CARTÃO">CARTÃO</option>
      <option value="BOLETO">BOLETO</option>
      <option value="DINHEIRO">DINHEIRO</option>
    </select>
    <input type="number" class="divisao-valor" min="0" step="0.01" placeholder="Valor (R$)" required>
    <button type="button" class="btn small danger item-remove" title="Remover">✕</button>
  `;
  if (forma) { garantirOpcaoFormaLegada(row.querySelector(".divisao-forma"), forma); row.querySelector(".divisao-forma").value = forma; }
  if (valor != null) row.querySelector(".divisao-valor").value = valor;
  row.querySelector(".item-remove").addEventListener("click", () => {
    row.remove();
    atualizarResumoDivisaoPagamento();
    atualizarSomaParcelas();
  });
  row.querySelector(".divisao-valor").addEventListener("input", () => {
    atualizarResumoDivisaoPagamento();
    atualizarSomaParcelas();
  });
  row.querySelector(".divisao-forma").addEventListener("change", () => {
    atualizarResumoDivisaoPagamento();
    atualizarSomaParcelas();
  });
  return row;
}

function atualizarResumoDivisaoPagamento() {
  const resumo = document.getElementById("venDivisaoResumo");
  if (!resumo) return;
  const linhas = Array.from(document.querySelectorAll("#venDivisaoLista .divisao-row"));
  const soma = linhas.reduce((acc, row) => acc + (parseFloat(row.querySelector(".divisao-valor").value) || 0), 0);
  const total = parseFloat(document.getElementById("venValor").value) || 0;
  const diferenca = total - soma;
  const bate = linhas.length > 0 && soma > 0 && Math.abs(diferenca) < 0.01;
  resumo.innerHTML = `
    <div class="divisao-resumo-linha">
      <span>Somado nas formas acima</span>
      <span class="mono">${formatMoney(soma)}</span>
    </div>
    <div class="divisao-resumo-status ${bate ? "ok" : "erro"}">
      ${linhas.length === 0 ? "Adicione ao menos uma forma."
        : bate ? "✓ Confere com o valor da venda"
        : diferenca > 0 ? `Falta ${formatMoney(diferenca)} pra completar o valor da venda.`
        : `Passou ${formatMoney(-diferenca)} do valor da venda.`}
    </div>
  `;
}

function resetDivisaoPagamento() {
  document.getElementById("venDividirPagamento").checked = false;
  document.getElementById("venDivisaoBox").style.display = "none";
  document.getElementById("venDivisaoLista").innerHTML = "";
  document.getElementById("venDivisaoResumo").innerHTML = "";
}

// lê a divisão do formulário pro submit -- devolve null (sem divisão, comportamento de sempre)
// ou a lista validada; toca toast e devolve undefined se algo não bate, pra bloquear o salvar.
function coletarDivisaoPagamento() {
  if (!document.getElementById("venDividirPagamento").checked) return null;
  const linhas = Array.from(document.querySelectorAll("#venDivisaoLista .divisao-row"));
  if (linhas.length === 0) {
    toast("Adicione ao menos uma forma de pagamento na divisão, ou desmarque a opção.");
    return undefined;
  }
  const pagamentos = [];
  for (const row of linhas) {
    const forma = row.querySelector(".divisao-forma").value;
    const valorRaw = row.querySelector(".divisao-valor").value;
    if (!forma || !valorRaw) {
      toast("Preencha forma e valor em todas as linhas da divisão.");
      return undefined;
    }
    pagamentos.push({ forma_pagamento: forma, valor: parseFloat(valorRaw) });
  }
  const soma = pagamentos.reduce((a, p) => a + p.valor, 0);
  const total = parseFloat(document.getElementById("venValor").value) || 0;
  if (Math.abs(soma - total) > 0.01) {
    toast(`A soma da divisão (${formatMoney(soma)}) precisa bater com o valor da venda (${formatMoney(total)}).`);
    return undefined;
  }
  return pagamentos;
}

// limpa a marcação de "frete puxado da cotação" (usada pra não sobrescrever o que foi digitado à mão)
function resetarFretePuxado() {
  const frete = document.getElementById("venValorFrete");
  const transp = document.getElementById("venTransportadora");
  const hint = document.getElementById("venFreteCotacaoHint");
  delete frete.dataset.auto;
  delete transp.dataset.auto;
  if (hint) hint.style.display = "none";
}

/* ---------------- comissão da venda: calculada sozinha, com ajuste à mão ---------------- */
// Enquanto ninguém digita no campo em R$, ele mostra valor da venda x %. Digitou? O valor vale como está
// (dataset.manual = "1"), o % vira valor / venda, e só o botão "Voltar ao cálculo automático" ou mexer no % desfaz.
function comissaoVendaParse(txt) {
  let t = String(txt || "").replace(/[^\d,.-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(t);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function comissaoVendaAuto() {
  const base = parseFloat(document.getElementById("venValor").value) || 0;
  const pct = parseFloat(document.getElementById("venComissaoPct").value) || 0;
  return base * pct / 100;
}
function comissaoVendaManual() {
  return document.getElementById("venComissaoCalc").dataset.manual === "1";
}
function comissaoVendaValorFinal() {
  return comissaoVendaManual()
    ? Number(document.getElementById("venComissaoCalc").dataset.valor) || 0
    : comissaoVendaAuto();
}
function comissaoVendaDesenhar() {
  const campo = document.getElementById("venComissaoCalc");
  const estado = document.getElementById("venComissaoEstado");
  const manual = comissaoVendaManual();
  campo.classList.toggle("comissao-manual", manual);
  if (!manual) campo.value = formatMoney(comissaoVendaAuto());
  estado.innerHTML = manual
    ? `<span class="comissao-tag manual">Ajustado à mão</span><button type="button" class="btn small outline" id="btnComissaoAuto">Voltar ao cálculo automático</button>`
    : `<span class="comissao-tag">Automático</span><span class="muted">valor da venda × %. Clique no valor pra ajustar.</span>`;
}
function comissaoVendaDefinirManual(valor) {
  const campo = document.getElementById("venComissaoCalc");
  const pctEl = document.getElementById("venComissaoPct");
  if (campo.dataset.manual !== "1") pctEl.dataset.original = pctEl.value; // guarda o % digitado pra "Voltar ao automático"
  campo.dataset.manual = "1";
  campo.dataset.valor = String(valor);
  const base = parseFloat(document.getElementById("venValor").value) || 0;
  pctEl.value = base > 0 ? (valor / base * 100).toFixed(2) : "";
}
function comissaoVendaVoltarAuto(restaurarPct = true) {
  const campo = document.getElementById("venComissaoCalc");
  const pctEl = document.getElementById("venComissaoPct");
  if (restaurarPct && pctEl.dataset.original !== undefined) pctEl.value = pctEl.dataset.original;
  delete pctEl.dataset.original;
  delete campo.dataset.manual;
  delete campo.dataset.valor;
  comissaoVendaDesenhar();
}

/* ---------------- sub-representantes da venda ---------------- */
// Marcando "tem sub-representante", abre uma lista: cada linha tem o representante e a % dele. A % é sobre o
// valor TOTAL da venda e o valor em R$ é calculado sozinho. O representante principal fica no campo de cima.
function criarLinhaSub(nome, pct, lider) {
  const row = document.createElement("div");
  row.className = "item-row sub-row";
  if (lider) row.dataset.lider = "1"; // comissão do líder da equipe (equipes_comissao): sai com "lider": true na venda
  row.innerHTML = `
    <select class="sub-nome" aria-label="Pré-posto"></select>
    <input type="number" class="sub-pct" min="0" step="0.01" placeholder="Comissão (%)" aria-label="Comissão do pré-posto em %">
    <input type="text" class="sub-valor" value="R$ 0,00" disabled aria-label="Comissão do pré-posto em R$">
    <button type="button" class="btn small danger item-remove" title="Remover">✕</button>
  `;
  preencherVendedorSelect(row.querySelector(".sub-nome"), nome || "");
  if (pct != null && pct !== "") row.querySelector(".sub-pct").value = pct;
  row.querySelector(".sub-pct").addEventListener("input", atualizarResumoSub);
  row.querySelector(".item-remove").addEventListener("click", () => { row.remove(); atualizarResumoSub(); });
  if (lider) travarLinhaLider(row);
  return row;
}
function linhasSub() {
  return Array.from(document.querySelectorAll("#venSubLista .sub-row"));
}
function valorSubDe(valorVenda, pct) {
  return Math.round((valorVenda * pct / 100) * 100) / 100;
}
function atualizarResumoSub() {
  const resumo = document.getElementById("venSubResumo");
  if (!resumo) return;
  const valorVenda = parseFloat(document.getElementById("venValor").value) || 0;
  let totalSubs = 0;
  linhasSub().forEach(row => {
    const v = valorSubDe(valorVenda, parseFloat(row.querySelector(".sub-pct").value) || 0);
    totalSubs += v;
    row.querySelector(".sub-valor").value = formatMoney(v);
  });
  atualizarNotaEquipeVenda();
  const principal = comissaoVendaValorFinal();
  resumo.innerHTML = `Comissão total da venda: <b>${formatMoney(principal + totalSubs)}</b>` +
    ` <span class="muted">· principal ${formatMoney(principal)} · pré-postos ${formatMoney(totalSubs)}</span>`;
}
/* ---------------- equipes: comissão automática do pré-posto e do líder ---------------- */
// sql/equipes_comissao.sql: equipes_para_venda() devolve uma linha por pré-posto e uma por líder, com os percentuais fixos da
// equipe. Sem o SQL rodado a lista fica vazia e o lançamento funciona como sempre (tudo à mão).
let equipesVenda = [];
async function carregarEquipesVenda() {
  try {
    const { data, error } = await sb.rpc("equipes_para_venda");
    equipesVenda = !error && Array.isArray(data) ? data : [];
  } catch (e) { equipesVenda = []; }
}
// a pessoa (pré-posto ou líder) a que o nome do representante da venda corresponde, ou null
function equipePessoaDaVenda(nome) {
  const k = chaveNomeVendedor((nome || "").trim());
  if (!k) return null;
  return equipesVenda.find(p => (p.pessoa_nomes || []).some(n => chaveNomeVendedor(n) === k)) || null;
}
function travarLinhaLider(row) {
  const aj = document.getElementById("venEquipeAjustar");
  const travar = !(aj && aj.checked);
  row.querySelector(".sub-pct").disabled = travar;
  row.querySelector(".sub-nome").disabled = travar;
}
function atualizarNotaEquipeVenda() {
  const nota = document.getElementById("venEquipeNota");
  if (!nota) return;
  const linhas = linhasSub().filter(r => r.dataset.lider === "1");
  nota.style.display = linhas.length ? "" : "none";
  // venda de pré-posto: só a linha do líder, sem o texto geral nem o botão de adicionar outro pré-posto
  const geral = document.getElementById("venSubTextoGeral"), add = document.getElementById("btnAddSub");
  if (geral) geral.style.display = linhas.length ? "none" : "";
  if (add) add.style.display = linhas.length ? "none" : "";
  linhas.forEach(travarLinhaLider);
}
// ao escolher o representante: pré-posto = a % dele + o líder entra sozinho; líder = a % de venda própria; outro = nada muda
function aplicarEquipeNaVenda() {
  const sel = document.getElementById("venVendedor");
  linhasSub().filter(r => r.dataset.lider === "1").forEach(r => r.remove());
  const p = equipePessoaDaVenda(sel.value);
  const pctEl = document.getElementById("venComissaoPct");
  if (p) {
    if (comissaoVendaManual()) comissaoVendaVoltarAuto(false);
    pctEl.value = String(p.papel === "lider" ? Number(p.pct_lider_proprio) : Number(p.pct_pre_posto));
    comissaoVendaDesenhar();
    if (p.papel === "pre_posto") {
      document.getElementById("venTemSub").checked = true;
      document.getElementById("venSubBox").style.display = "";
      document.getElementById("venSubLista").prepend(criarLinhaSub(p.chefe_nome, Number(p.pct_lider), true));
      toast(`${p.pessoa_nome} é pré-posto da equipe de ${p.chefe_nome}: comissão ${Number(p.pct_pre_posto)}% e ${p.chefe_nome} ${Number(p.pct_lider)}%.`);
    }
  }
  if (!linhasSub().length) { document.getElementById("venTemSub").checked = false; document.getElementById("venSubBox").style.display = "none"; }
  atualizarResumoSub();
}

function resetSubRepresentantes() {
  const aj = document.getElementById("venEquipeAjustar"); if (aj) aj.checked = false;
  document.getElementById("venTemSub").checked = false;
  document.getElementById("venSubBox").style.display = "none";
  document.getElementById("venSubLista").innerHTML = "";
  atualizarResumoSub();
}
function carregarSubRepresentantes(subs) {
  resetSubRepresentantes();
  if (!subs || !subs.length) return;
  document.getElementById("venTemSub").checked = true;
  document.getElementById("venSubBox").style.display = "";
  const lista = document.getElementById("venSubLista");
  subs.forEach(s => lista.appendChild(criarLinhaSub(s.nome, s.pct, !!s.lider)));
  atualizarResumoSub();
}
// devolve [] com a caixa desmarcada, a lista [{nome, pct, valor}] ou undefined (já avisou o erro na tela)
function coletarSubRepresentantes(valorVenda, principal) {
  if (!document.getElementById("venTemSub").checked) return [];
  const linhas = linhasSub();
  if (linhas.length === 0) {
    toast("Adicione ao menos um pré-posto, ou desmarque a opção.");
    return undefined;
  }
  const subs = [];
  const vistos = new Set([(principal || "").trim().toLowerCase()]);
  for (const row of linhas) {
    const nome = row.querySelector(".sub-nome").value.trim();
    const pctRaw = row.querySelector(".sub-pct").value;
    if (!nome || pctRaw === "") {
      toast("Preencha o representante e a comissão (%) em todas as linhas de pré-posto.");
      return undefined;
    }
    const pct = parseFloat(pctRaw);
    if (isNaN(pct) || pct < 0) { toast("A comissão do pré-posto não pode ser negativa."); return undefined; }
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) {
      toast(`${nome} já está nesta venda. Cada representante entra uma vez só.`);
      return undefined;
    }
    vistos.add(chave);
    subs.push({ nome, pct, valor: valorSubDe(valorVenda, pct), ...(row.dataset.lider === "1" ? { lider: true } : {}) });
  }
  return subs;
}

function startEditVenda(vendaId) {
  const v = state.vendas.find(x => x.id === vendaId);
  if (!v) return;
  editingVendaId = vendaId;
  editingVendaUpdatedAt = v.updatedAt;
  resetarFretePuxado();

  document.getElementById("venData").value = v.data;
  document.getElementById("venPedido").value = v.numeroPedido || "";
  document.getElementById("venNF").value = v.numeroNFVenda || "";
  document.getElementById("venCliente").value = v.cliente;
  document.getElementById("venQtd").value = v.quantidadePneus;
  document.getElementById("venValor").value = v.valorVenda;
  garantirOpcaoFormaLegada(document.getElementById("venFormaPagamento"), v.formaPagamento);
  document.getElementById("venFormaPagamento").value = v.formaPagamento || "";
  preencherVendedorSelect(document.getElementById("venVendedor"), v.vendedor || "");
  carregarSubRepresentantes(subsDaVenda(v));
  document.getElementById("venComissaoPct").value = v.comissaoPercentual || "";
  comissaoVendaVoltarAuto();
  // valor salvo diferente de venda x % (mais de 1 centavo) = foi ajustado à mão: mostra o valor salvo, não o recalculado
  if (Math.abs((v.comissao || 0) - comissaoVendaAuto()) > 0.01) {
    comissaoVendaDefinirManual(v.comissao || 0);
    document.getElementById("venComissaoPct").value = v.comissaoPercentual || "";
    document.getElementById("venComissaoCalc").value = formatMoney(v.comissao || 0);
    comissaoVendaDesenhar();
  }

  const isTrademaster = v.formaPagamento === "BOLETO TRADEMASTER";
  const temParcelas = v.formaPagamento !== "" && v.formaPagamento !== "PIX" && v.formaPagamento !== "DINHEIRO";
  document.getElementById("rowParcelas").style.display = temParcelas ? "" : "none";
  document.getElementById("rowTrademaster").style.display = isTrademaster ? "" : "none";
  document.getElementById("venValorRecebido").required = isTrademaster;
  document.getElementById("venValorRecebido").value = v.valorRecebido != null ? v.valorRecebido : "";
  // só liga o select (e o modo parcela-por-parcela) quando a venda JÁ tem parcelasDetalhe
  // salvo -- nunca a partir do texto livre antigo (v.parcelas, tipo "3x"). Venda antiga
  // sem parcelasDetalhe tem que continuar com o campo em branco, senão "Editar" fabrica
  // um cronograma de parcelas que nunca existiu (achado numa auditoria: abrir uma venda
  // antiga de "3x" e salvar sem mexer nessa seção virava 3 parcelas "Em aberto" de
  // mentira, sobrescrevendo o status/data de pagamento reais).
  const temParcelasDetalheSalvo = Array.isArray(v.parcelasDetalhe) && v.parcelasDetalhe.length > 0;
  ajustarOpcoesParcelas(temParcelasDetalheSalvo ? v.parcelasDetalhe.length : 0, v.formaPagamento);
  document.getElementById("venParcelas").value = temParcelasDetalheSalvo ? String(v.parcelasDetalhe.length) : "";
  document.getElementById("venStatusPagamento").value = v.statusPagamento || "em_aberto";
  delete document.getElementById("venStatusPagamento").dataset.autoPix; // editando: vale o que está salvo
  document.getElementById("venDataVencimento").value = v.dataVencimento || "";
  document.getElementById("venDataPagamento").value = v.dataPagamento || "";
  document.getElementById("rowDataPagamento").style.display = v.statusPagamento === "pago" ? "" : "none";

  // restaura a divisão de pagamento ANTES de regenerar as parcelas -- valorBaseParcelas()
  // lê a divisão atual do DOM, então se isso rodasse depois ainda com a divisão da venda
  // editada anteriormente (ou nenhuma), a base usada pra parcela ficava errada.
  resetDivisaoPagamento();
  if (v.pagamentosDivididos && v.pagamentosDivididos.length) {
    document.getElementById("venDividirPagamento").checked = true;
    document.getElementById("venDivisaoBox").style.display = "";
    const lista = document.getElementById("venDivisaoLista");
    v.pagamentosDivididos.forEach(p => lista.appendChild(createDivisaoRow(p.forma_pagamento, p.valor)));
    atualizarResumoDivisaoPagamento();
  }

  regenerarParcelasDetalhe(v.parcelasDetalhe);
  if (v.valorRecebido != null) {
    const diferenca = v.valorVenda - v.valorRecebido;
    const pct = v.valorVenda > 0 ? (diferenca / v.valorVenda * 100) : 0;
    document.getElementById("venDiferencaCalc").value = `${formatMoney(diferenca)} (${pct.toFixed(2).replace(".", ",")}%)`;
  } else {
    document.getElementById("venDiferencaCalc").value = "R$ 0,00 (0%)";
  }

  const clienteRetira = v.transportadora === "Cliente retira";
  document.getElementById("venClienteRetira").checked = clienteRetira;
  document.getElementById("venTransportadora").disabled = clienteRetira;
  document.getElementById("venValorFrete").disabled = clienteRetira;
  document.getElementById("venTransportadora").value = clienteRetira ? "" : (v.transportadora || "");
  document.getElementById("venValorFrete").value = v.valorFrete != null ? v.valorFrete : "";
  document.getElementById("venObs").value = v.obs || "";

  document.getElementById("venFormTitle").textContent = "Editar venda";
  document.getElementById("venEditBanner").style.display = "block";
  document.getElementById("btnSubmitVenda").textContent = "Salvar alterações";
  document.getElementById("novaVendaCard").classList.remove("collapsed"); // nasce fechada -- abre pra mostrar o formulário preenchido
  document.getElementById("formVenda").scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelEditVenda() {
  editingVendaId = null;
  editingVendaUpdatedAt = null;
  resetarFretePuxado();
  resetDivisaoPagamento();
  document.getElementById("formVenda").reset();
  resetSubRepresentantes();
  preencherVendedorSelect(document.getElementById("venVendedor"), ""); // tira a opção "(fora da lista)" de uma edição anterior
  document.getElementById("venData").value = todayISO();
  document.getElementById("venTransportadora").disabled = false;
  document.getElementById("venValorFrete").disabled = false;
  comissaoVendaVoltarAuto();
  document.getElementById("rowParcelas").style.display = "none";
  document.getElementById("rowTrademaster").style.display = "none";
  document.getElementById("venValorRecebido").required = false;
  document.getElementById("venDiferencaCalc").value = "R$ 0,00 (0%)";
  ajustarOpcoesParcelas(0, ""); // volta o limite de 6 parcelas pra venda nova
  document.getElementById("venStatusPagamento").value = "em_aberto";
  delete document.getElementById("venStatusPagamento").dataset.autoPix;
  document.getElementById("venDataPagamento").value = "";
  document.getElementById("rowDataPagamento").style.display = "none";
  document.getElementById("venDataVencimento").value = dataMaisDias(todayISO(), 30);
  regenerarParcelasDetalhe();
  document.getElementById("venFormTitle").textContent = "Nova venda";
  document.getElementById("venEditBanner").style.display = "none";
  document.getElementById("btnSubmitVenda").textContent = "Registrar venda";
}

/* ---------------- helpers ---------------- */

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, s => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[s]));
}
function escapeAttr(str) { return escapeHtml(str); }

function formatDateBR(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/* ---------------- auto-preenchimento por CNPJ/CEP (cadastro de cliente) ---------------- */
// Usa BrasilAPI (CNPJ) e ViaCEP (endereço) -- as duas gratuitas, públicas, sem chave.
// `prefixo` é "cli" (form "Novo cliente") ou "clienteEdit" (edição) -- os ids dos campos
// nas duas telas seguem o mesmo padrão ({prefixo}Documento, {prefixo}Cep, etc.), então uma
// função só atende as duas, em vez de duplicar a lógica.

function soDigitos(v) { return (v || "").replace(/\D/g, ""); }

function preencherEDestacar(id, valor) {
  if (!valor) return;
  const el = document.getElementById(id);
  if (!el) return;
  el.value = valor;
  el.classList.add("auto-filled");
  setTimeout(() => el.classList.remove("auto-filled"), 900);
}

// Some os campos que só fazem sentido junto de um CNPJ/CEP específico -- usado
// quando um NOVO lookup dá "não encontrado" (não num erro de rede, onde não dá
// pra saber se o CNPJ/CEP em si tá errado). Sem isso, corrigir um CNPJ com
// typo e a nova consulta não achar nada deixava razão social/estado/cidade/
// endereço da consulta ANTERIOR (de outra empresa) preenchidos, fácil de
// mandar sem perceber junto do documento corrigido (achado em revisão).
function limparCamposAutopreenchidos(prefixo, campos) {
  campos.forEach(campo => {
    const el = document.getElementById(prefixo + campo);
    if (el) el.value = "";
  });
}

async function autoPreencherPorCnpj(prefixo) {
  const cap = prefixo.charAt(0).toUpperCase() + prefixo.slice(1);
  const docInput = document.getElementById(prefixo + "Documento");
  const pill = document.getElementById(prefixo + "SituacaoCnpj");
  const cnpj = soDigitos(docInput.value);
  if (pill) pill.style.display = "none";
  if (cnpj.length !== 14) return; // CPF (11 dígitos) não tem API pública equivalente -- só CNPJ dispara a busca
  const spinner = document.getElementById("spinner" + cap + "Documento");
  if (spinner) spinner.classList.add("show");
  try {
    const resp = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
    if (!resp.ok) {
      toast(resp.status === 404 ? "CNPJ não encontrado na Receita Federal." : "CNPJ inválido.");
      limparCamposAutopreenchidos(prefixo, ["RazaoSocial", "Estado", "Cidade", "Endereco"]);
      return;
    }
    const d = await resp.json();
    // o número vai no campo próprio; o endereço fica com "RUA X - BAIRRO"
    const logradouroCompleto = [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(" ");
    const enderecoCompleto = [logradouroCompleto, d.bairro].filter(Boolean).join(" - ");
    preencherEDestacar(prefixo + "NumeroEndereco", d.numero || "");
    preencherEDestacar(prefixo + "RazaoSocial", d.razao_social);
    preencherEDestacar(prefixo + "Estado", d.uf);
    preencherEDestacar(prefixo + "Cidade", d.municipio);
    preencherEDestacar(prefixo + "Endereco", enderecoCompleto);
    const telInput = document.getElementById(prefixo + "Telefone");
    if (telInput && !telInput.value.trim() && d.ddd_telefone_1) preencherEDestacar(prefixo + "Telefone", d.ddd_telefone_1);
    const emailInput = document.getElementById(prefixo + "Email");
    if (emailInput && !emailInput.value.trim() && d.email) preencherEDestacar(prefixo + "Email", d.email);
    if (pill && d.descricao_situacao_cadastral) {
      const ativa = d.descricao_situacao_cadastral.toUpperCase() === "ATIVA";
      pill.innerHTML = `<span class="status-pill ${ativa ? "pill-normal" : "pill-esgotado"}">${ativa ? "CNPJ com situação ativa" : "Atenção: CNPJ " + d.descricao_situacao_cadastral.toLowerCase() + " — confirme antes de prosseguir"}</span>`;
      pill.style.display = "";
    }
  } catch (e) {
    toast("Não foi possível consultar o CNPJ agora.");
  } finally {
    if (spinner) spinner.classList.remove("show");
    sincronizarLocal(prefixo);
  }
}

async function autoPreencherPorCep(prefixo) {
  const cap = prefixo.charAt(0).toUpperCase() + prefixo.slice(1);
  const cepInput = document.getElementById(prefixo + "Cep");
  const cep = soDigitos(cepInput.value);
  if (cep.length !== 8) return;
  const spinner = document.getElementById("spinner" + cap + "Cep");
  if (spinner) spinner.classList.add("show");
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    if (!resp.ok) { toast("CEP inválido."); limparCamposAutopreenchidos(prefixo, ["Estado", "Cidade", "Endereco"]); return; }
    const d = await resp.json();
    if (d.erro) { toast("CEP não encontrado."); limparCamposAutopreenchidos(prefixo, ["Estado", "Cidade", "Endereco"]); return; }
    preencherEDestacar(prefixo + "Estado", d.uf);
    preencherEDestacar(prefixo + "Cidade", d.localidade);
    preencherEDestacar(prefixo + "Endereco", [d.logradouro, d.bairro].filter(Boolean).join(" - "));
  } catch (e) {
    toast("Não foi possível consultar o CEP agora.");
  } finally {
    if (spinner) spinner.classList.remove("show");
    sincronizarLocal(prefixo);
  }
}


/* ---------------- Novo cliente: Estado > Cidade > Endereço (igual ao pré-cadastro do representante) ----------------
   Estado: lista dos 27 (sigla e nome, filtra sem acento). Cidade: municípios do estado (BrasilAPI, com o IBGE de
   reserva). Endereço: sugestões de rua do ViaCEP; escolher uma preenche Endereço e CEP. O valor do estado (sigla) fica
   em #cliEstado (hidden); o campo visível é #cliEstadoBusca. */
const UF_NOMES = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo",
  GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba",
  PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins"
};
const semAcentoLocal = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Tipo do imóvel do endereço do cliente (campo opcional). O endereço em si é guardado em "endereco" (via + bairro) e "numero_endereco".
const TIPOS_IMOVEL = ["Casa", "Apartamento", "Galpão", "Comercial", "Loja", "Sala comercial", "Terreno", "Chácara", "Sítio", "Outro"];
// "Rua Sete de Setembro, 123" a partir do endereço e do número (para ficha, pedidos e CRM)
function enderecoCompletoCliente(c) {
  return [c.endereco, c.numeroEndereco].filter(Boolean).join(", ");
}
function opcoesTipoImovelHtml() {
  return `<option value="">Tipo…</option>` + TIPOS_IMOVEL.map(t => `<option value="${t}">${t}</option>`).join("");
}
const municipiosPorUf = {}; // uf -> Promise<string[] | null>
function nomeMunicipioBonito(n) {
  return String(n || "").toLowerCase()
    .replace(/(^|[\s\-'])([a-zà-ú])/g, (m, p, c) => p + c.toUpperCase())
    .replace(/\s(De|Do|Da|Dos|Das|E)(?=\s)/g, x => x.toLowerCase());
}
async function buscarMunicipiosUmaFonte(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const l = await r.json();
    return Array.isArray(l) && l.length ? l.map(m => nomeMunicipioBonito(m.nome)) : null;
  } catch (_) { return null; }
}
function carregarMunicipios(uf) {
  if (!municipiosPorUf[uf]) {
    municipiosPorUf[uf] = (async () => {
      const lista = await buscarMunicipiosUmaFonte(`https://brasilapi.com.br/api/ibge/municipios/v1/${uf}`)
        || await buscarMunicipiosUmaFonte(`https://servicos.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`);
      if (!lista) { delete municipiosPorUf[uf]; return null; } // falhou: deixa tentar de novo depois
      return lista.sort((x, y) => x.localeCompare(y, "pt-BR"));
    })();
  }
  return municipiosPorUf[uf];
}
// seletor genérico: lista de opções filtrada pelo que se digita
function comboLocal(cfg) {
  const inp = document.getElementById(cfg.input), lista = document.getElementById(cfg.lista);
  let sel = -1, atual = [], seq = 0;
  const fechar = () => { lista.classList.remove("on"); sel = -1; };
  const desenhar = (vazio) => {
    lista.innerHTML = atual.length
      ? atual.map((x, i) => `<div class="end-op${i === sel ? " sel" : ""}" data-i="${i}">${cfg.render(x)}</div>`).join("")
      : `<div class="end-vazio">${vazio || "Nada encontrado — digite à mão."}</div>`;
    lista.classList.add("on");
  };
  const abrir = async () => {
    const t = semAcentoLocal(cfg.termo(inp.value));
    if (t.length < cfg.minimo) { fechar(); return; }
    const meu = ++seq;
    const r = await cfg.itens(t);
    if (meu !== seq) return;
    atual = r.lista.slice(0, cfg.max); sel = -1;
    desenhar(r.vazio);
  };
  const escolher = (i) => { const x = atual[i]; if (!x) return; seq++; fechar(); cfg.escolher(x); };
  inp.addEventListener("input", abrir);
  inp.addEventListener("focus", () => { inp.select(); abrir(); });
  inp.addEventListener("keydown", (e) => {
    if (!lista.classList.contains("on") || !atual.length) return;
    if (e.key === "ArrowDown") sel = Math.min(sel + 1, atual.length - 1);
    else if (e.key === "ArrowUp") sel = Math.max(sel - 1, 0);
    else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); escolher(sel); return; }
    else if (e.key === "Escape") { fechar(); return; }
    else return;
    e.preventDefault(); desenhar();
    const op = lista.querySelector(".end-op.sel"); if (op) op.scrollIntoView({ block: "nearest" });
  });
  lista.addEventListener("mousedown", (e) => { const op = e.target.closest(".end-op"); if (op) { e.preventDefault(); escolher(+op.dataset.i); } });
}

// estado por formulário ("cli" = Novo cliente, "clienteEdit" = Editar cliente)
const localEstadoForm = {};
function estadoLocal(p) {
  return localEstadoForm[p] || (localEstadoForm[p] = { cepSeq: 0, cepAuto: "", sug: [], sugSel: -1, sugTimer: null });
}
const elLocal = (p, sufixo) => document.getElementById(p + sufixo);

function ruaDigitadaLocal(p) {
  // tira número/complemento/bairro: "Rua X, 123 - Centro" -> "Rua X"
  return elLocal(p, "Endereco").value.split(/[,\-–]|\s\d/)[0].trim();
}
function fecharSugestoesEnderecoLocal(p) {
  elLocal(p, "EnderecoLista").classList.remove("on");
  estadoLocal(p).sugSel = -1;
}
function renderSugestoesEnderecoLocal(p, msgVazio) {
  const s = estadoLocal(p);
  const lista = elLocal(p, "EnderecoLista");
  const cidade = elLocal(p, "Cidade").value.trim(), uf = elLocal(p, "Estado").value;
  lista.innerHTML = s.sug.length
    ? s.sug.map((x, i) => `<div class="end-op${i === s.sugSel ? " sel" : ""}" data-i="${i}"><span><b>${escapeHtml(x.logradouro)}</b> <small>${escapeHtml(x.bairro || "")}</small></span><span class="end-cep">${escapeHtml(x.cep)}</span></div>`).join("")
      + `<div class="end-rod">${s.sug.length} resultado(s) · ${escapeHtml(cidade)}/${escapeHtml(uf)}</div>`
    : `<div class="end-vazio">${msgVazio || "Nada encontrado — digite o endereço à mão."}</div>`;
  lista.classList.add("on");
}
async function buscarSugestoesEnderecoLocal(p) {
  const s = estadoLocal(p);
  const uf = elLocal(p, "Estado").value;
  const cidade = elLocal(p, "Cidade").value.trim();
  const rua = ruaDigitadaLocal(p);
  if (rua.length < 3) { fecharSugestoesEnderecoLocal(p); return; }
  if (!uf || cidade.length < 3) { s.sug = []; renderSugestoesEnderecoLocal(p, "Preencha o Estado e a Cidade antes para buscar as ruas."); return; }
  const seq = ++s.cepSeq;
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${uf}/${encodeURIComponent(cidade)}/${encodeURIComponent(rua)}/json/`);
    if (seq !== s.cepSeq) return;
    if (!resp.ok) { s.sug = []; renderSugestoesEnderecoLocal(p); return; }
    const lista = await resp.json();
    if (seq !== s.cepSeq) return;
    s.sug = (Array.isArray(lista) ? lista : []).filter(x => x.cep && x.logradouro).slice(0, 8);
    s.sugSel = -1;
    renderSugestoesEnderecoLocal(p);
  } catch (_) {
    if (seq === s.cepSeq) { s.sug = []; renderSugestoesEnderecoLocal(p, "Não foi possível consultar agora — digite o endereço à mão."); }
  }
}
function escolherSugestaoEnderecoLocal(p, i) {
  const s = estadoLocal(p);
  const x = s.sug[i];
  if (!x) return;
  s.cepSeq++; // descarta busca em andamento
  elLocal(p, "Endereco").value = x.logradouro + (x.bairro ? " - " + x.bairro : "");
  const campoCep = elLocal(p, "Cep");
  campoCep.value = x.cep; s.cepAuto = x.cep;
  campoCep.classList.add("cep-auto");
  fecharSugestoesEnderecoLocal(p);
}
function limparCepAutoLocal(p) {
  const s = estadoLocal(p), campoCep = elLocal(p, "Cep");
  if (s.cepAuto && campoCep.value === s.cepAuto) { campoCep.value = ""; s.cepAuto = ""; campoCep.classList.remove("cep-auto"); }
}
function atualizarBloqueiosLocal(p) {
  const uf = elLocal(p, "Estado").value;
  const cid = elLocal(p, "Cidade"), end = elLocal(p, "Endereco");
  cid.disabled = !uf;
  cid.placeholder = uf ? "Digite a cidade…" : "Escolha o estado primeiro";
  const cidOk = !!uf && cid.value.trim().length >= 3;
  // endereço que já está preenchido (cliente antigo) nunca fica trancado
  end.disabled = !cidOk && !end.value.trim();
  end.placeholder = cidOk ? "Comece a digitar a rua…" : "Escolha a cidade primeiro";
}
// depois que o CNPJ, o CEP ou a abertura da edição preencheram estado/cidade/endereço: o campo visível do estado acompanha
function sincronizarLocal(p) {
  const uf = elLocal(p, "Estado").value;
  elLocal(p, "EstadoBusca").value = uf && UF_NOMES[uf] ? `${uf} · ${UF_NOMES[uf]}` : "";
  atualizarBloqueiosLocal(p);
}
function escolherEstadoLocal(p, uf) {
  elLocal(p, "Estado").value = uf;
  elLocal(p, "Cidade").value = "";
  elLocal(p, "Endereco").value = "";
  elLocal(p, "NumeroEndereco").value = "";
  limparCepAutoLocal(p);
  sincronizarLocal(p);
  elLocal(p, "Cidade").focus();
}
function initSeletoresLocal(p, formId) {
  const s = estadoLocal(p);
  const busca = elLocal(p, "EstadoBusca"), cid = elLocal(p, "Cidade");
  comboLocal({
    input: p + "EstadoBusca", lista: p + "EstadoLista", minimo: 0, max: 27,
    termo: v => v.replace(/ · .*/, "").trim(),
    itens: async t => ({ lista: UF_LIST.filter(u => semAcentoLocal(u).startsWith(t) || semAcentoLocal(UF_NOMES[u]).includes(t)) }),
    render: u => `<span><b>${u}</b> <small>${escapeHtml(UF_NOMES[u])}</small></span>`,
    escolher: uf => escolherEstadoLocal(p, uf)
  });
  comboLocal({
    input: p + "Cidade", lista: p + "CidadeLista", minimo: 1, max: 8,
    termo: v => v.trim(),
    itens: async t => {
      const uf = elLocal(p, "Estado").value;
      if (!uf) return { lista: [], vazio: "Escolha o estado primeiro." };
      const todas = await carregarMunicipios(uf);
      if (!todas) return { lista: [], vazio: "Lista de cidades indisponível agora — digite à mão." };
      const achadas = todas.filter(c => semAcentoLocal(c).includes(t))
        .sort((x, y) => semAcentoLocal(y).startsWith(t) - semAcentoLocal(x).startsWith(t));
      return { lista: achadas };
    },
    render: c => `<span><b>${escapeHtml(c)}</b></span><span class="end-cep">${elLocal(p, "Estado").value}</span>`,
    escolher: c => { cid.value = c; limparCepAutoLocal(p); atualizarBloqueiosLocal(p); elLocal(p, "Endereco").focus(); }
  });
  // digitar no estado invalida o escolhido; ao sair, aceita sigla exata ou nome único digitado
  busca.addEventListener("input", () => { elLocal(p, "Estado").value = ""; atualizarBloqueiosLocal(p); });
  busca.addEventListener("blur", () => {
    if (elLocal(p, "Estado").value) return;
    const t = semAcentoLocal(busca.value.replace(/ · .*/, "").trim());
    if (!t) return;
    const achados = UF_LIST.filter(u => semAcentoLocal(u) === t || semAcentoLocal(UF_NOMES[u]) === t);
    if (achados.length === 1) { elLocal(p, "Estado").value = achados[0]; sincronizarLocal(p); }
  });
  cid.addEventListener("input", () => { limparCepAutoLocal(p); atualizarBloqueiosLocal(p); });

  const campoEnd = elLocal(p, "Endereco"), campoCep = elLocal(p, "Cep");
  campoEnd.addEventListener("input", () => {
    limparCepAutoLocal(p); // o CEP que veio do seletor sai junto quando o endereço muda; o digitado à mão fica
    clearTimeout(s.sugTimer);
    s.sugTimer = setTimeout(() => buscarSugestoesEnderecoLocal(p), 350);
  });
  campoEnd.addEventListener("keydown", (e) => {
    const aberta = elLocal(p, "EnderecoLista").classList.contains("on") && s.sug.length;
    if (!aberta) return;
    if (e.key === "ArrowDown") { s.sugSel = Math.min(s.sugSel + 1, s.sug.length - 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { s.sugSel = Math.max(s.sugSel - 1, 0); e.preventDefault(); }
    else if (e.key === "Enter" && s.sugSel >= 0) { e.preventDefault(); escolherSugestaoEnderecoLocal(p, s.sugSel); return; }
    else if (e.key === "Escape") { fecharSugestoesEnderecoLocal(p); return; }
    else return;
    renderSugestoesEnderecoLocal(p);
  });
  elLocal(p, "EnderecoLista").addEventListener("mousedown", (e) => {
    const op = e.target.closest(".end-op");
    if (op) { e.preventDefault(); escolherSugestaoEnderecoLocal(p, +op.dataset.i); }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#" + p + "EnderecoWrap")) fecharSugestoesEnderecoLocal(p);
    document.querySelectorAll("#" + formId + " .end-lista.on").forEach(l => { if (!l.parentElement.contains(e.target)) l.classList.remove("on"); });
  });
  campoCep.addEventListener("input", (e) => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 8);
    e.target.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
    if (e.target.value !== s.cepAuto) e.target.classList.remove("cep-auto");
  });
  document.getElementById(formId).addEventListener("reset", () => {
    s.cepAuto = ""; campoCep.classList.remove("cep-auto"); fecharSugestoesEnderecoLocal(p);
    setTimeout(() => { elLocal(p, "Estado").value = ""; sincronizarLocal(p); }, 0);
  });
  atualizarBloqueiosLocal(p);
}

/* ---------------- Novo cliente: documentos do cliente ----------------
   Os arquivos ficam na tela até o cliente ser salvo; depois sobem para o bucket clientes-arquivos e viram linhas
   em cliente_arquivos (a pasta "Arquivos" da ficha). Mesmos tipos e limite do pré-cadastro do representante. */
let cliDocsPendentes = [];
const CLI_DOCS_EXT = ["pdf", "jpg", "jpeg", "png", "doc", "docx", "xls", "xlsx"];

function renderCliDocsPendentes() {
  document.getElementById("cliDocsPendentes").innerHTML = cliDocsPendentes.map((f, i) => `
    <div class="anexo-row">
      <span class="anexo-nome" style="cursor:default;">${escapeHtml(f.name)}</span>
      <span class="anexo-tamanho">${escapeHtml(tamanhoArquivoBR(f.size))}</span>
      <button type="button" class="cli-docs-rem" data-rem-cli-doc="${i}" aria-label="Remover ${escapeHtml(f.name)}">×</button>
    </div>`).join("");
}
function adicionarCliDocsPendentes(arquivos) {
  const recusados = [];
  arquivos.forEach(f => {
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (!CLI_DOCS_EXT.includes(ext)) recusados.push(f.name + " (tipo não aceito)");
    else if (f.size === 0) recusados.push(f.name + " (arquivo vazio)");
    else if (f.size > CLIENTE_ARQUIVO_MAX_BYTES) recusados.push(f.name + " (acima de 10MB)");
    else cliDocsPendentes.push(f);
  });
  if (recusados.length) toast("Não anexado: " + recusados.join("; "), 6000);
  renderCliDocsPendentes();
}
// sobe os arquivos do formulário para o cliente recém-criado; devolve os nomes que falharam
async function subirDocsClienteNovo(nome, arquivos) {
  const falhas = [];
  let enviados = 0;
  for (const file of arquivos) {
    const pasta = sanitizarNomeArquivo(nome).slice(0, 60) || "cliente";
    const path = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizarNomeArquivo(file.name)}`;
    const { error: erroUpload } = await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).upload(path, file, { contentType: file.type || undefined });
    if (erroUpload) { falhas.push(file.name); continue; }
    const { error: erroLinha } = await sb.from("cliente_arquivos").insert({
      cliente: nome, nome: file.name, path, tamanho: file.size, tipo: file.type || null,
      criado_por: currentUser ? currentUser.email : null
    });
    if (erroLinha) {
      await sb.storage.from(CLIENTE_ARQUIVOS_BUCKET).remove([path]); // não deixa arquivo solto no bucket
      falhas.push(file.name);
      continue;
    }
    enviados++;
    await registrarLog("clientes", nome, "edicao", "Ação automática", `Arquivo anexado ao cliente ${nome}: ${file.name}`);
  }
  return { falhas, enviados };
}
function initCliDocs() {
  document.getElementById("btnCliDocs").addEventListener("click", () => document.getElementById("cliDocsInput").click());
  document.getElementById("cliDocsInput").addEventListener("change", (ev) => {
    adicionarCliDocsPendentes([...ev.target.files]);
    ev.target.value = "";
  });
  const drop = document.getElementById("cliDocsDrop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.add("sobre"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.remove("sobre"); }));
  drop.addEventListener("drop", (ev) => adicionarCliDocsPendentes([...ev.dataTransfer.files]));
  document.getElementById("cliDocsPendentes").addEventListener("click", (ev) => {
    const x = ev.target.closest("[data-rem-cli-doc]");
    if (!x) return;
    cliDocsPendentes.splice(Number(x.dataset.remCliDoc), 1);
    renderCliDocsPendentes();
  });
  document.getElementById("formCliente").addEventListener("reset", () => { cliDocsPendentes = []; renderCliDocsPendentes(); });
}

function initAutofillCnpjCep() {
  ["cli", "clienteEdit"].forEach(prefixo => {
    const docInput = document.getElementById(prefixo + "Documento");
    const cepInput = document.getElementById(prefixo + "Cep");
    if (docInput) docInput.addEventListener("blur", () => autoPreencherPorCnpj(prefixo));
    if (cepInput) cepInput.addEventListener("blur", () => autoPreencherPorCep(prefixo));
  });
}

/* ---------------- form handlers ---------------- */

function initForms() {
  document.getElementById("entData").value = todayISO();
  document.getElementById("saiData").value = todayISO();
  document.getElementById("venData").value = todayISO();
  // mesma sugestão de vencimento (venda + 30 dias) que "cancelar edição" já aplica --
  // sem isso a primeira venda da página saía sem vencimento se ninguém mexesse na data
  document.getElementById("venDataVencimento").value = dataMaisDias(todayISO(), 30);
  // período padrão dos últimos 45 dias -- lista não nasce mais mostrando tudo
  // desde o início (plano de capacidade, camada "fazer em breve"); "Até" fica
  // em aberto (sem limite superior = até hoje) e dá pra ampliar/limpar à vontade.
  document.getElementById("movFiltroDe").value = diasAtrasISO(45);
  populateEstadoSelect();
  populateTipoClienteSelects();
  populatePrevistoStatusSelects();

  document.getElementById("btnAddItemPrevisto").addEventListener("click", () => {
    document.getElementById("prevItens").appendChild(createItemRow("prevItens"));
    updateItemRemoveVisibility("prevItens");
  });
  resetItens("prevItens");

  document.getElementById("prevCancelEdit").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    cancelEditPrevisto();
  });

  initPrevRepresentantes();
  initPrevContainers();
  initPrevDetalhe();
  initTransferirEstoque(); // janela "Transferir estoque" (transferir-estoque.js)
  initTransferirProcesso(); // botão "Transferir para o Sem Venda/Varejo" das janelas de processo (transferir-processo.js)
  document.getElementById("formPrevisto").addEventListener("submit", async (e) => {
    e.preventDefault();
    const numeroProcesso = document.getElementById("prevNumeroProcesso").value.trim();
    const dataChegada = document.getElementById("prevDataChegada").value;
    const status = document.getElementById("prevStatus").value;
    const dtc = document.getElementById("prevDtc").checked;
    const obs = document.getElementById("prevObs").value.trim();
    const representantes = prevRepSelecionados();
    if (!numeroProcesso) { toast("Informe o número do processo."); return; }
    // Number() e não parseInt: "2.5" tem que ser barrado, não virar 2 em silêncio (o campo já bloqueia
    // pelo navegador; isto cobre quem burla)
    const quantidadeContainers = Number(document.getElementById("prevContainers").value);
    if (!Number.isInteger(quantidadeContainers) || quantidadeContainers < 1) {
      toast("Informe a quantidade de contêineres (mínimo 1).");
      return;
    }

    const rows = Array.from(document.querySelectorAll("#prevItens .item-row"));
    const itens = [];
    for (const row of rows) {
      const codigo = row.querySelector(".item-produto").value;
      const quantidadeRaw = row.querySelector(".item-qtd").value;
      if (!codigo && !quantidadeRaw) continue;
      if (!codigo || !quantidadeRaw || parseInt(quantidadeRaw, 10) <= 0) { toast("Preencha produto e quantidade em todas as medidas adicionadas."); return; }
      itens.push({ codigo, quantidade: parseInt(quantidadeRaw, 10) });
    }

    if (editingPrevistoId) {
      const p = state.previsoes.find(x => x.id === editingPrevistoId);
      const { conflict, error, row } = await updateWithConflictCheck(
        "previsoes", editingPrevistoId, editingPrevistoUpdatedAt,
        previstoToRow({ id: editingPrevistoId, numeroProcesso, itens, dataChegada, status, obs, representantes, quantidadeContainers, dtc })
      );
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      if (conflict) {
        cancelEditPrevisto();
        scheduleRefresh();
        toast(CONFLITO_MSG);
        return;
      }
      await registrarLog("previsoes", editingPrevistoId, "edicao", "Ação automática", `Processo ${numeroProcesso}`);
      if (p) Object.assign(p, previstoFromRow(row));
      cancelEditPrevisto();
      renderPrevistos();
      toast("Processo previsto atualizado.");
      return;
    }

    const novo = { id: uid("prev"), numeroProcesso, itens, dataChegada, status, obs, representantes, quantidadeContainers, dtc };
    const { data: inserido, error } = await sb.from("previsoes").insert({ ...previstoToRow(novo), created_by: currentUser ? currentUser.id : null }).select();
    if (error) { toast("Erro ao adicionar processo: " + error.message); return; }
    guardarNoEstado("previsoes", "id", previstoFromRow(inserido[0]));
    e.target.reset();
    populatePrevistoStatusSelects();
    document.getElementById("prevStatus").value = previstoStatusParaNovo()[0];
    renderPrevRepLista([]);
    resetItens("prevItens");
    renderPrevistos();
    toast("Processo previsto adicionado.");
  });

  document.getElementById("saiTipo").addEventListener("change", (e) => {
    const label = document.getElementById("saiNumeroLabel");
    const input = document.getElementById("saiNumero");
    const map = {
      venda: ["Nº NF de venda", "Ex: 4180"],
      reserva: ["Nº do pedido", "Ex: PED. 148"],
      transferencia: ["Referência / destino", "Ex: transferência p/ filial"],
      avariado: ["Referência (opcional)", "Ex: laudo, NF de origem"]
    };
    const [lbl, ph] = map[e.target.value];
    label.textContent = lbl;
    input.placeholder = ph;
    input.required = e.target.value !== "avariado";
  });

  document.getElementById("btnAddItemEntrada").addEventListener("click", () => {
    document.getElementById("entItens").appendChild(createItemRow("entItens"));
    updateItemRemoveVisibility("entItens");
  });
  resetItens("entItens");

  document.getElementById("btnAbrirEntrada").addEventListener("click", () => {
    cancelEditMovimento("entrada");
    openEntradaModal();
  });
  document.getElementById("entradaModalCancel").addEventListener("click", () => cancelEditMovimento("entrada"));
  document.getElementById("entradaModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "entradaModalOverlay") cancelEditMovimento("entrada");
  });

  const entProcessoInput = document.getElementById("entProcesso");
  entProcessoInput.addEventListener("change", puxarMedidasDoProcessoEntrada);
  // Enter no campo Processo (entrada nova) consulta o processo em vez de registrar de uma vez,
  // pra pessoa ver as medidas antes; se o processo já foi consultado, o Enter envia normalmente
  entProcessoInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || editingMovimentoId) return;
    if (normalizarProcesso(entProcessoInput.value) === entProcessoUltimoBuscado) return;
    e.preventDefault();
    puxarMedidasDoProcessoEntrada();
  });

  document.getElementById("formEntrada").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editingMovimentoId && Date.now() - entMedidasPuxadasEm < 1000) {
      toast("Medidas puxadas do processo. Confira e clique em Registrar entrada de novo.");
      return;
    }
    const data = document.getElementById("entData").value || todayISO();
    const numero = document.getElementById("entNumero").value.trim();
    const pedido = document.getElementById("entPedido").value.trim();
    const processo = document.getElementById("entProcesso").value.trim();
    const obs = document.getElementById("entObs").value.trim();

    const rows = Array.from(document.querySelectorAll("#entItens .item-row"));
    const itens = [];
    for (const row of rows) {
      const codigo = row.querySelector(".item-produto").value;
      const quantidade = parseInt(row.querySelector(".item-qtd").value, 10);
      if (!codigo) { toast("Escolha o produto em todas as medidas adicionadas."); return; }
      if (!quantidade || quantidade <= 0) { toast("Informe a quantidade de todas as medidas adicionadas."); return; }
      itens.push({ codigo, quantidade });
    }
    if (itens.length === 0) { toast("Adicione ao menos uma medida."); return; }

    if (editingMovimentoId) {
      const motivo = await motivoModal("Motivo da edição", "Descreva o motivo da alteração desta entrada.");
      if (!motivo) return;
      const { conflict, error, row } = await updateWithConflictCheck("movimentos", editingMovimentoId, editingMovimentoUpdatedAt, {
        data, numero: numero || null, pedido: pedido || null, processo: processo || null, obs: obs || null,
        codigo: itens[0].codigo, quantidade: itens[0].quantidade
      });
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      if (conflict) {
        cancelEditMovimento("entrada");
        scheduleRefresh();
        toast(CONFLITO_MSG);
        return;
      }
      const m = state.movimentos.find(x => x.id === editingMovimentoId);
      if (m) Object.assign(m, movimentoFromRow(row));
      await registrarLog("movimentos", editingMovimentoId, "edicao", motivo,
        `Entrada NF ${numero || "—"} · ${itens[0].codigo} · ${itens[0].quantidade} un.`);
      cancelEditMovimento("entrada");
      renderMovimentos();
      toast("Entrada atualizada.");
      return;
    }

    const duplicado = encontrarMovimentoDuplicado("entrada", data, numero, itens);
    if (duplicado) {
      toast(`Já existe uma entrada idêntica: NF ${numero}, produto ${duplicado.codigo}, quantidade ${duplicado.quantidade}, em ${formatDateBR(data)}. Verifique se não é duplicada.`);
      return;
    }

    for (const it of itens) {
      const { data: inseridos, error } = await sb.from("movimentos").insert({
        id: uid("mov"), data, tipo: "entrada", codigo: it.codigo, quantidade: it.quantidade,
        numero: numero || null, pedido: pedido || null, processo: processo || null, obs: obs || null,
        created_by: currentUser ? currentUser.id : null
      }).select();
      if (error) { renderMovimentos(); toast("Erro ao registrar entrada: " + error.message); return; }
      guardarNoEstado("movimentos", "id", movimentoFromRow(inseridos[0]));
    }
    e.target.reset();
    document.getElementById("entData").value = todayISO();
    resetItens("entItens");
    limparProcessoEntrada();
    closeEntradaModal();
    renderMovimentos();
    toast(itens.length > 1 ? `${itens.length} entradas registradas.` : "Entrada registrada.");
  });

  document.getElementById("btnAddItemSaida").addEventListener("click", () => {
    document.getElementById("saiItens").appendChild(createItemRow("saiItens"));
    updateItemRemoveVisibility("saiItens");
  });
  resetItens("saiItens");

  document.getElementById("btnAbrirSaida").addEventListener("click", () => {
    cancelEditMovimento("saida");
    openSaidaModal();
  });
  document.getElementById("saidaModalCancel").addEventListener("click", () => cancelEditMovimento("saida"));
  document.getElementById("saidaModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "saidaModalOverlay") cancelEditMovimento("saida");
  });

  document.getElementById("formSaida").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tipo = document.getElementById("saiTipo").value;
    const data = document.getElementById("saiData").value || todayISO();
    const numero = document.getElementById("saiNumero").value.trim();
    const pedido = document.getElementById("saiPedido").value.trim();
    const processo = document.getElementById("saiProcesso").value.trim();
    const obs = document.getElementById("saiObs").value.trim();

    const rows = Array.from(document.querySelectorAll("#saiItens .item-row"));
    const itens = [];
    for (const row of rows) {
      const codigo = row.querySelector(".item-produto").value;
      const quantidade = parseInt(row.querySelector(".item-qtd").value, 10);
      if (!codigo) { toast("Escolha o produto em todas as medidas adicionadas."); return; }
      if (!quantidade || quantidade <= 0) { toast("Informe a quantidade de todas as medidas adicionadas."); return; }
      itens.push({ codigo, quantidade });
    }

    const movimentoOriginal = editingMovimentoId ? state.movimentos.find(x => x.id === editingMovimentoId) : null;
    const insuficientes = itens
      .map(it => {
        let saldo = computeProdutoTotais(it.codigo).saldo;
        if (movimentoOriginal && movimentoOriginal.codigo === it.codigo) {
          saldo += movimentoOriginal.quantidade;
        }
        return { ...it, saldo };
      })
      .filter(it => it.quantidade > it.saldo);

    if (insuficientes.length > 0) {
      const detalhe = insuficientes
        .map(it => `${it.codigo} (saldo ${fmt(it.saldo)}, lançando ${fmt(it.quantidade)})`)
        .join("; ");
      const ok = await confirmModal(
        "Saldo insuficiente",
        `Estas medidas ficarão com saldo negativo: ${detalhe}. Confirmar mesmo assim?`
      );
      if (!ok) return;
    }

    if (editingMovimentoId) {
      const motivo = await motivoModal("Motivo da edição", "Descreva o motivo da alteração desta saída.");
      if (!motivo) return;
      const { conflict, error, row } = await updateWithConflictCheck("movimentos", editingMovimentoId, editingMovimentoUpdatedAt, {
        tipo, data, numero: numero || null, pedido: pedido || null, processo: processo || null, obs: obs || null,
        codigo: itens[0].codigo, quantidade: itens[0].quantidade
      });
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      if (conflict) {
        cancelEditMovimento("saida");
        scheduleRefresh();
        toast(CONFLITO_MSG);
        return;
      }
      const m = state.movimentos.find(x => x.id === editingMovimentoId);
      if (m) Object.assign(m, movimentoFromRow(row));
      await registrarLog("movimentos", editingMovimentoId, "edicao", motivo,
        `Saída NF ${numero || "—"} · ${itens[0].codigo} · ${itens[0].quantidade} un.`);
      cancelEditMovimento("saida");
      renderMovimentos();
      toast("Saída atualizada.");
      return;
    }

    const duplicado = encontrarMovimentoDuplicado(tipo, data, numero, itens);
    if (duplicado) {
      toast(`Já existe uma saída idêntica: NF/pedido ${numero}, produto ${duplicado.codigo}, quantidade ${duplicado.quantidade}, em ${formatDateBR(data)}. Verifique se não é duplicada.`);
      return;
    }

    for (const it of itens) {
      const { data: inseridos, error } = await sb.from("movimentos").insert({
        id: uid("mov"), data, tipo, codigo: it.codigo, quantidade: it.quantidade,
        numero: numero || null, pedido: pedido || null, processo: processo || null, obs: obs || null,
        created_by: currentUser ? currentUser.id : null
      }).select();
      if (error) { renderMovimentos(); toast("Erro ao registrar saída: " + error.message); return; }
      guardarNoEstado("movimentos", "id", movimentoFromRow(inseridos[0]));
    }
    e.target.reset();
    document.getElementById("saiData").value = todayISO();
    document.getElementById("saiNumeroLabel").textContent = "Nº NF de venda";
    resetItens("saiItens");
    closeSaidaModal();
    renderMovimentos();
    toast(itens.length > 1 ? `${itens.length} saídas registradas.` : "Saída registrada.");
  });

  document.getElementById("freteData").value = todayISO();
  document.getElementById("btnAddItemFrete").addEventListener("click", () => {
    document.getElementById("freteItens").appendChild(createFreteItemRow());
    updateFreteItemRemoveVisibility();
  });
  resetFreteItens();

  document.getElementById("freteCep").addEventListener("input", (e) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
    e.target.value = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
  });

  document.getElementById("freteCep").addEventListener("blur", async (e) => {
    const digits = e.target.value.replace(/\D/g, "");
    if (digits.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await res.json();
      if (data.erro) { toast("CEP não encontrado."); return; }
      document.getElementById("freteLocalidade").value = `${data.localidade}/${data.uf}`;
    } catch (err) {
      toast("Não foi possível consultar o CEP agora.");
    }
  });

  document.getElementById("freteCancelEdit").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation(); // fica dentro do card-head do "Nova cotação" -- sem isso também alterna o colapso do card
    cancelEditFrete();
  });

  document.getElementById("formFrete").addEventListener("submit", async (e) => {
    e.preventDefault();
    const referencia = document.getElementById("freteRef").value.trim();
    const cep = document.getElementById("freteCep").value.trim();
    const localidade = document.getElementById("freteLocalidade").value.trim();
    const valorNFraw = document.getElementById("freteValorNF").value;
    const valorNF = valorNFraw ? parseFloat(valorNFraw) : null;
    const data = document.getElementById("freteData").value || todayISO();
    const obs = document.getElementById("freteObs").value.trim();

    if (!referencia) { toast("Informe o número do pedido."); return; }

    const rows = Array.from(document.querySelectorAll("#freteItens .item-row"));
    const cotacoes = [];
    for (const row of rows) {
      const transportadora = row.querySelector(".frete-transportadora").value.trim();
      const valorRaw = row.querySelector(".frete-valor").value;
      if (!transportadora && !valorRaw) continue;
      if (!transportadora || !valorRaw) { toast("Preencha transportadora e valor do frete em todas as linhas adicionadas."); return; }
      // id vem do dataset (linha de cotação já existente, marcado em startEditFrete) --
      // não mais comparando pelo texto da transportadora, que quebrava ao corrigir
      // um nome (ver comentário em createFreteItemRow).
      cotacoes.push({ id: row.dataset.cotacaoId || uid("cot"), transportadora, valorFrete: parseFloat(valorRaw) });
    }
    if (cotacoes.length === 0) { toast("Adicione ao menos uma transportadora cotada."); return; }

    if (editingFreteId) {
      const f = state.fretes.find(x => x.id === editingFreteId);
      const contratadaAindaExiste = cotacoes.some(c => c.id === (f ? f.contratadaId : null));
      const novaContratadaId = contratadaAindaExiste ? f.contratadaId : null;
      const { conflict, error, row } = await updateWithConflictCheck(
        "fretes", editingFreteId, editingFreteUpdatedAt,
        freteToRow({ id: editingFreteId, referencia, cep, localidade, valorNF, data, obs, cotacoes, contratadaId: novaContratadaId })
      );
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      if (conflict) {
        cancelEditFrete();
        scheduleRefresh();
        toast(CONFLITO_MSG);
        return;
      }
      if (f) Object.assign(f, freteFromRow(row));
      cancelEditFrete();
      renderFretes();
      toast("Cotação de frete atualizada.");
      return;
    }

    const novo = { id: uid("frete"), referencia, cep, localidade, valorNF, data, obs, cotacoes, contratadaId: null };
    const { data: inserido, error } = await sb.from("fretes").insert({ ...freteToRow(novo), created_by: currentUser ? currentUser.id : null }).select();
    if (error) { toast("Erro ao registrar cotação: " + error.message); return; }
    guardarNoEstado("fretes", "id", freteFromRow(inserido[0]));
    e.target.reset();
    document.getElementById("freteData").value = todayISO();
    resetFreteItens();
    renderFretes();
    toast("Cotação de frete registrada.");
  });

  populateCatalogoTipoCliente();
  const prodPrecoEditor = document.getElementById("prodPrecoEditor");
  prodPrecoEditor.innerHTML = buildPrecoEditorHtml([]);
  wirePrecoEditor(prodPrecoEditor);
  aplicarCategoriaPrecoEditor(prodPrecoEditor, document.getElementById("prodCategoria").value);
  document.getElementById("prodCategoria").addEventListener("change", () => {
    aplicarCategoriaPrecoEditor(prodPrecoEditor, document.getElementById("prodCategoria").value);
  });
  document.getElementById("btnProdFoto1").addEventListener("click", () => document.getElementById("prodFotoInput1").click());
  document.getElementById("btnProdFoto2").addEventListener("click", () => document.getElementById("prodFotoInput2").click());
  document.getElementById("prodFotoInput1").addEventListener("change", (e) => stageFotoProdutoNovo(1, e.target.files[0]));
  document.getElementById("prodFotoInput2").addEventListener("change", (e) => stageFotoProdutoNovo(2, e.target.files[0]));
  document.getElementById("btnProdRemoverFoto1").addEventListener("click", () => limparFotoProdutoNovo(1));
  document.getElementById("btnProdRemoverFoto2").addEventListener("click", () => limparFotoProdutoNovo(2));

  document.getElementById("formProduto").addEventListener("submit", async (e) => {
    e.preventDefault();
    const codigo = document.getElementById("prodCodigo").value.trim();
    const medida = document.getElementById("prodMedida").value.trim();
    if (!codigo || !medida) return;
    if (getProduto(codigo)) { toast("Já existe um produto com esse código."); return; }

    const marca = document.getElementById("prodMarca").value.trim();
    const modelo = document.getElementById("prodModelo").value.trim();
    const categoria = document.getElementById("prodCategoria").value.trim();
    const carcaca = document.getElementById("prodCarcaca").value.trim() || null;
    const situacao = document.getElementById("prodSituacao").value.trim() || "ATIVO";
    const icIv = document.getElementById("prodIcIv").value.trim();
    const pr = document.getElementById("prodPr").value.trim();
    const cintas = document.getElementById("prodCintas").value.trim();
    const capCarga = document.getElementById("prodCapCarga").value.trim();
    const psi = document.getElementById("prodPsi").value.trim();
    const sulcoMm = document.getElementById("prodSulco").value.trim();
    const largBandaMm = document.getElementById("prodLargBanda").value.trim();
    const pesoKg = document.getElementById("prodPeso").value.trim();
    const cubagemM3 = lerNumeroPositivoBR(document.getElementById("prodCubagem").value);
    if (lerNumeroPositivoBR(pesoKg) === null) { toast("Informe o peso unitário (kg), maior que zero."); document.getElementById("prodPeso").focus(); return; }
    if (cubagemM3 === null) { toast("Informe a cubagem unitária (m³), maior que zero."); document.getElementById("prodCubagem").focus(); return; }
    const ncm = document.getElementById("prodNcm").value.trim();

    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    const labelOriginal = btn.textContent;
    btn.textContent = "Salvando...";

    const { error } = await sb.from("produtos").insert({
      codigo, medida, marca, modelo, categoria, carcaca, situacao,
      ic_iv: icIv, pr, cintas, cap_carga: capCarga, psi,
      sulco_mm: sulcoMm, larg_banda_mm: largBandaMm, peso_kg: pesoKg, cubagem_m3: cubagemM3, ncm
    });
    if (error) { toast("Erro ao adicionar produto: " + error.message); btn.disabled = false; btn.textContent = labelOriginal; return; }

    let fotoPath = null, fotoPath2 = null;
    if (prodFotoFile1) fotoPath = await persistirFotoProdutoNovo(codigo, 1, prodFotoFile1);
    if (prodFotoFile2) fotoPath2 = await persistirFotoProdutoNovo(codigo, 2, prodFotoFile2);
    // preços das 3 grades (salvarPrecosProduto já atualiza state.produtos_precos)
    const resPreco = await salvarPrecosProduto(document.getElementById("prodPrecoEditor"), codigo);

    guardarNoEstado("produtos", "codigo", {
      codigo, medida, createdAt: new Date().toISOString(),
      categoria, modelo, icIv, pr, cintas, capCarga, psi,
      sulcoMm, largBandaMm, pesoKg, cubagemM3, fotoPath, fotoPath2,
      marca, carcaca: carcaca || "", ncm, situacao
    });

    e.target.reset();
    document.getElementById("prodSituacao").value = "ATIVO";
    resetFotosProdutoNovo();
    const prodPrecoEditor = document.getElementById("prodPrecoEditor");
    prodPrecoEditor.innerHTML = buildPrecoEditorHtml([]);
    wirePrecoEditor(prodPrecoEditor);
    aplicarCategoriaPrecoEditor(prodPrecoEditor, document.getElementById("prodCategoria").value);
    btn.disabled = false;
    btn.textContent = labelOriginal;
    renderProdutos();
    renderProdutoSelects();
    // se resPreco.ok for false, salvarPrecosProduto já mostrou o toast do erro --
    // não sobrescreve com "Produto adicionado." (achado na revisão de código: antes
    // isso rodava sempre, mesmo quando preço nenhum tinha sido salvo de verdade)
    if (resPreco.ok) {
      toast(resPreco.invalidos.length
        ? `Produto adicionado, mas preço inválido não foi salvo em: ${resPreco.invalidos.join(", ")}.`
        : "Produto adicionado.");
    }
  });

  document.getElementById("venCancelEdit").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation(); // fica dentro do card-head do "Nova venda" -- sem isso também alterna o colapso do card
    cancelEditVenda();
  });

  document.getElementById("venClienteRetira").addEventListener("change", (e) => {
    const transp = document.getElementById("venTransportadora");
    const frete = document.getElementById("venValorFrete");
    const disabled = e.target.checked;
    transp.disabled = disabled;
    frete.disabled = disabled;
    if (disabled) { transp.value = ""; frete.value = ""; resetarFretePuxado(); }
  });

  // Frete puxado da cotação contratada: a cotação é lançada primeiro, com o nº do pedido; ao
  // informar esse pedido (ou NF) na venda, valor do frete e transportadora vêm sozinhos.
  // Nunca sobrescreve valor digitado à mão (dataset.auto marca o que foi preenchido daqui).
  const freteInput = document.getElementById("venValorFrete");
  const transpInput = document.getElementById("venTransportadora");
  const freteHint = document.getElementById("venFreteCotacaoHint");
  const mostrarHintFrete = (msg) => { freteHint.textContent = msg; freteHint.style.display = msg ? "" : "none"; };
  const puxarFretePelaCotacao = () => {
    if (document.getElementById("venClienteRetira").checked) return;
    if (freteInput.value && freteInput.dataset.auto !== "1") return;
    const achada = cotacaoContratadaParaVenda(document.getElementById("venPedido").value, document.getElementById("venNF").value);
    if (!achada) {
      if (freteInput.dataset.auto === "1") { freteInput.value = ""; if (transpInput.dataset.auto === "1") transpInput.value = ""; }
      resetarFretePuxado();
      return;
    }
    const { frete, cotacao } = achada;
    const refAlvo = refDocCanonica(frete.referencia);
    // outra venda do mesmo pedido/NF já carrega esse frete (ex: pedido faturado em 2 NFs) --
    // preencher de novo contaria a cotação duas vezes
    const jaTemFrete = state.vendas.some(v => v.id !== editingVendaId && v.valorFrete > 0 &&
      [refDocCanonica(v.numeroPedido), refDocCanonica(v.numeroNFVenda)].includes(refAlvo));
    if (jaTemFrete) {
      if (freteInput.dataset.auto === "1") freteInput.value = "";
      resetarFretePuxado();
      mostrarHintFrete(`Já existe venda do pedido ${frete.referencia} com frete lançado — não preenchi o frete pra não contar a cotação duas vezes.`);
      return;
    }
    freteInput.value = cotacao.valorFrete;
    freteInput.dataset.auto = "1";
    if (!transpInput.value.trim() || transpInput.dataset.auto === "1") {
      transpInput.value = cotacao.transportadora || "";
      transpInput.dataset.auto = "1";
    }
    mostrarHintFrete(`Frete puxado da cotação contratada do pedido ${frete.referencia}: ${formatMoney(cotacao.valorFrete)}${cotacao.transportadora ? ` · ${cotacao.transportadora}` : ""}. Dá pra ajustar se o valor real for outro.`);
  };
  document.getElementById("venPedido").addEventListener("change", puxarFretePelaCotacao);
  document.getElementById("venNF").addEventListener("change", puxarFretePelaCotacao);
  freteInput.addEventListener("input", () => { delete freteInput.dataset.auto; mostrarHintFrete(""); });
  transpInput.addEventListener("input", () => { delete transpInput.dataset.auto; });

  // Dados do pedido puxados pela NF de venda: o pedido (card de Entregas) que tem essa mesma NF
  // preenche pedido, cliente, vendedor, quantidade, valor e forma de pagamento da venda.
  // Só preenche campo VAZIO -- nunca sobrescreve o que foi digitado à mão.
  const puxarDadosDoPedidoPelaNF = () => {
    const nfRef = refDocCanonica(document.getElementById("venNF").value);
    if (!nfRef) return;
    const candidatos = state.entregas.filter(en => en.numeroNF && refDocCanonica(en.numeroNF) === nfRef);
    const ped = candidatos.find(en => !en.cancelado) || candidatos[0];
    if (!ped) return;
    const vazio = (id) => !String(document.getElementById(id).value || "").trim();
    const preenchidos = [];
    if (vazio("venPedido") && ped.numeroPedido) {
      document.getElementById("venPedido").value = ped.numeroPedido;
      preenchidos.push("pedido");
    }
    if (vazio("venCliente") && ped.cliente) {
      document.getElementById("venCliente").value = ped.cliente;
      preenchidos.push("cliente");
    }
    if (vazio("venVendedor") && ped.vendedor) {
      const sel = document.getElementById("venVendedor");
      preencherVendedorSelect(sel, ped.vendedor);
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      preenchidos.push("vendedor");
    }
    const itens = ped.itens || [];
    const qtd = itens.reduce((a, it) => a + (Number(it.quantidade) || 0), 0);
    if (vazio("venQtd") && qtd > 0) {
      document.getElementById("venQtd").value = qtd;
      preenchidos.push("quantidade");
    }
    const temPreco = itens.some(it => it.valorUnitario != null);
    const total = itens.reduce((a, it) => a + (Number(it.valorTotal) || 0), 0);
    if (vazio("venValor") && temPreco && total > 0) {
      const campo = document.getElementById("venValor");
      campo.value = Math.round(total * 100) / 100;
      campo.dispatchEvent(new Event("input", { bubbles: true })); // recalcula a comissão
      preenchidos.push("valor");
    }
    const selForma = document.getElementById("venFormaPagamento");
    // pedido com mais de uma forma: a venda já abre a divisão preenchida
    if (PagamentoDividido.dividido(ped.divisaoPagamento) && !selForma.value && !document.getElementById("venDividirPagamento").checked) {
      const caixa = document.getElementById("venDividirPagamento");
      const lista = document.getElementById("venDivisaoLista");
      lista.innerHTML = "";
      ped.divisaoPagamento.forEach(p => lista.appendChild(createDivisaoRow(p.forma_pagamento, p.valor)));
      caixa.checked = true;
      caixa.dispatchEvent(new Event("change", { bubbles: true }));
      preenchidos.push("divisão do pagamento");
    }
    if (!selForma.value && ped.formaPagamento && Array.from(selForma.options).some(o => o.value === ped.formaPagamento)) {
      selForma.value = ped.formaPagamento;
      selForma.dispatchEvent(new Event("change", { bubbles: true })); // abre parcelas etc.
      preenchidos.push("forma de pagamento");
    }
    if (preenchidos.includes("pedido")) puxarFretePelaCotacao(); // o nº do pedido acabou de entrar: tenta o frete cotado por ele
    if (preenchidos.length) toast(`Dados puxados do pedido da NF ${ped.numeroNF}: ${preenchidos.join(", ")}. Confira antes de salvar.`);
  };
  document.getElementById("venNF").addEventListener("change", puxarDadosDoPedidoPelaNF);

  // comissão sempre sai do valor da venda, nunca do valor recebido (Boleto Trademaster inclusive)
  const comissaoCampo = document.getElementById("venComissaoCalc");
  document.getElementById("venComissaoPct").addEventListener("input", () => {
    // mexer no % assume o controle de volta: a comissão passa a ser venda x %
    if (comissaoVendaManual()) comissaoVendaVoltarAuto(false); else comissaoVendaDesenhar();
  });
  document.getElementById("venValor").addEventListener("input", () => {
    if (comissaoVendaManual()) comissaoVendaDefinirManual(comissaoVendaValorFinal()); // valor ajustado fica; só o % acompanha
    else comissaoVendaDesenhar();
  });
  comissaoCampo.addEventListener("focus", () => comissaoCampo.select());
  comissaoCampo.addEventListener("input", () => {
    comissaoVendaDefinirManual(comissaoVendaParse(comissaoCampo.value));
    comissaoCampo.classList.add("comissao-manual");
    document.getElementById("venComissaoEstado").innerHTML = `<span class="comissao-tag manual">Ajustado à mão</span><button type="button" class="btn small outline" id="btnComissaoAuto">Voltar ao cálculo automático</button>`;
  });
  comissaoCampo.addEventListener("blur", () => {
    if (comissaoVendaManual()) comissaoCampo.value = formatMoney(comissaoVendaValorFinal());
  });
  document.getElementById("venComissaoEstado").addEventListener("click", (e) => {
    if (e.target.closest("#btnComissaoAuto")) comissaoVendaVoltarAuto();
  });
  comissaoVendaDesenhar();

  const atualizarDiferencaCalc = () => {
    const valorVenda = parseFloat(document.getElementById("venValor").value) || 0;
    const valorRecebido = parseFloat(document.getElementById("venValorRecebido").value) || 0;
    const diferenca = valorVenda - valorRecebido;
    const pct = valorVenda > 0 ? (diferenca / valorVenda * 100) : 0;
    document.getElementById("venDiferencaCalc").value = `${formatMoney(diferenca)} (${pct.toFixed(2).replace(".", ",")}%)`;
  };
  document.getElementById("venValor").addEventListener("input", atualizarDiferencaCalc);
  document.getElementById("venValorRecebido").addEventListener("input", atualizarDiferencaCalc);

  document.getElementById("venFormaPagamento").addEventListener("change", (e) => {
    const forma = e.target.value;
    const isTrademaster = forma === "BOLETO TRADEMASTER";
    const temParcelas = forma !== "" && forma !== "PIX" && forma !== "DINHEIRO";

    document.getElementById("rowParcelas").style.display = temParcelas ? "" : "none";
    if (!temParcelas) document.getElementById("venParcelas").value = "";
    // troca de forma: refaz as opções (12x só no cartão); se o número escolhido não existe mais, volta pra 1x
    const parcelasAntes = document.getElementById("venParcelas").value;
    ajustarOpcoesParcelas(0, forma);
    document.getElementById("venParcelas").value = parcelasAntes;
    regenerarParcelasDetalhe();

    // PIX é à vista: a venda já vem marcada como paga, com a data da venda como data de
    // pagamento (dá pra mudar no formulário). A marca autoPix deixa trocar a forma de
    // pagamento sem ficar "pago" de sobra; mexer no status à mão solta a marca.
    const statusSel = document.getElementById("venStatusPagamento");
    const dataPagInp = document.getElementById("venDataPagamento");
    if (forma === "PIX" || forma === "DINHEIRO") {
      statusSel.value = "pago";
      statusSel.dataset.autoPix = "1";
      if (!dataPagInp.value) dataPagInp.value = document.getElementById("venData").value || todayISO();
      document.getElementById("rowDataPagamento").style.display = "";
    } else if (statusSel.dataset.autoPix) {
      delete statusSel.dataset.autoPix;
      statusSel.value = "em_aberto";
      dataPagInp.value = "";
      document.getElementById("rowDataPagamento").style.display = "none";
    }

    document.getElementById("rowTrademaster").style.display = isTrademaster ? "" : "none";
    document.getElementById("venValorRecebido").required = isTrademaster;
    if (!isTrademaster) {
      document.getElementById("venValorRecebido").value = "";
      document.getElementById("venDiferencaCalc").value = "R$ 0,00 (0%)";
    } else {
      atualizarDiferencaCalc();
    }
    atualizarComissaoCalc();
  });

  document.getElementById("venParcelas").addEventListener("change", () => regenerarParcelasDetalhe());
  document.getElementById("venValor").addEventListener("input", atualizarSomaParcelas);

  document.getElementById("venStatusPagamento").addEventListener("change", (e) => {
    delete e.target.dataset.autoPix; // escolha manual vale mais que o "PIX já vem pago"
    const pago = e.target.value === "pago";
    document.getElementById("rowDataPagamento").style.display = pago ? "" : "none";
    if (pago && !document.getElementById("venDataPagamento").value) {
      document.getElementById("venDataPagamento").value = todayISO();
    }
  });

  // sugere o vencimento (venda + 30 dias) só se o campo ainda não foi tocado --
  // não sobrescreve um valor que a pessoa já ajustou.
  document.getElementById("venData").addEventListener("change", (e) => {
    // PIX que veio pago sozinho: a data de pagamento acompanha a data da venda
    if (document.getElementById("venStatusPagamento").dataset.autoPix && e.target.value) {
      document.getElementById("venDataPagamento").value = e.target.value;
    }
    if (!document.getElementById("venDataVencimento").value && e.target.value) {
      document.getElementById("venDataVencimento").value = dataMaisDias(e.target.value, 30);
    }
  });

  document.getElementById("venDividirPagamento").addEventListener("change", (e) => {
    document.getElementById("venDivisaoBox").style.display = e.target.checked ? "" : "none";
    const lista = document.getElementById("venDivisaoLista");
    if (e.target.checked && lista.children.length === 0) {
      lista.appendChild(createDivisaoRow());
      lista.appendChild(createDivisaoRow());
    }
    // Com a divisão desligada, as linhas escondidas ficam desabilitadas (e mantêm o que foi digitado, se a pessoa
    // ligar de novo). Antes ficavam habilitadas e obrigatórias dentro da caixa escondida: o navegador validava o
    // formulário, não conseguia focar nesses campos e o "Registrar venda" não fazia nada, sem nenhum aviso
    // ("An invalid form control ... is not focusable").
    lista.querySelectorAll("select, input").forEach(el => { el.disabled = !e.target.checked; });
    atualizarResumoDivisaoPagamento();
    atualizarSomaParcelas();
  });
  document.getElementById("btnAddDivisaoPagamento").addEventListener("click", () => {
    document.getElementById("venDivisaoLista").appendChild(createDivisaoRow());
    atualizarResumoDivisaoPagamento();
  });
  document.getElementById("venValor").addEventListener("input", atualizarResumoDivisaoPagamento);
  document.getElementById("venVendedor").addEventListener("change", aplicarEquipeNaVenda);
  const ajEq = document.getElementById("venEquipeAjustar");
  if (ajEq) ajEq.addEventListener("change", atualizarNotaEquipeVenda);
  document.getElementById("venTemSub").addEventListener("change", (e) => {
    document.getElementById("venSubBox").style.display = e.target.checked ? "" : "none";
    if (e.target.checked && linhasSub().length === 0) document.getElementById("venSubLista").appendChild(criarLinhaSub("", ""));
    atualizarResumoSub();
  });
  document.getElementById("btnAddSub").addEventListener("click", () => {
    document.getElementById("venSubLista").appendChild(criarLinhaSub("", ""));
    atualizarResumoSub();
  });
  ["venValor", "venComissaoPct", "venComissaoCalc"].forEach(id => {
    document.getElementById(id).addEventListener("input", atualizarResumoSub);
    document.getElementById(id).addEventListener("change", atualizarResumoSub);
  });

  document.getElementById("formVenda").addEventListener("submit", async (e) => {
    e.preventDefault();
    // select desabilitado (nenhuma venda ainda, lista vazia) escapa do "required" nativo
    if (!document.getElementById("venVendedor").value) { toast("Escolha o representante."); return; }
    const cliente = document.getElementById("venCliente").value.trim();
    const quantidade = parseInt(document.getElementById("venQtd").value, 10);
    const valorVenda = parseFloat(document.getElementById("venValor").value);
    const nfVenda = document.getElementById("venNF").value.trim();
    if (!cliente) { toast("Informe o cliente."); return; }
    if (!getCliente(cliente)) { toast("Cliente não encontrado. Cadastre-o primeiro em 'Novo cliente' abaixo."); return; }
    if (!quantidade || quantidade <= 0) { toast("Informe a quantidade de pneus vendidos."); return; }
    if (isNaN(valorVenda) || valorVenda < 0) { toast("Informe o valor da venda."); return; }
    if (!nfVenda) { toast("Informe o número da NF de venda."); return; }

    const formaPagamento = document.getElementById("venFormaPagamento").value;
    const isTrademaster = formaPagamento === "BOLETO TRADEMASTER";
    const temParcelas = formaPagamento !== "" && formaPagamento !== "PIX" && formaPagamento !== "DINHEIRO";
    const valorRecebidoRaw = document.getElementById("venValorRecebido").value;
    if (isTrademaster && !valorRecebidoRaw) { toast("Informe o valor recebido para Boleto Trademaster."); return; }
    const parcelasRaw = document.getElementById("venParcelas").value.trim();
    const valorRecebido = isTrademaster && valorRecebidoRaw ? parseFloat(valorRecebidoRaw) : null;

    // com 2+ parcelas, status/vencimento/pagamento da venda viram um agregado calculado
    // a partir de cada parcela (ver saldoEmAbertoDaVenda) -- os campos únicos
    // (venStatusPagamento/venDataVencimento/venDataPagamento) ficam escondidos e não
    // são usados nesse caso.
    const qtdParcelasSelecionada = temParcelas && parcelasRaw ? parseInt(parcelasRaw, 10) : 0;
    let statusPagamento, dataPagamentoFinal, dataVencimentoFinal, parcelasDetalhe = null;

    if (qtdParcelasSelecionada >= 2) {
      parcelasDetalhe = coletarParcelasDetalhe();
      const valorAParcelar = valorBaseParcelas();
      const somaParcelas = parcelasDetalhe.reduce((a, p) => a + p.valor, 0);
      if (Math.abs(somaParcelas - valorAParcelar) > 0.01) {
        toast(`A soma das parcelas (${formatMoney(somaParcelas)}) não bate com o valor a parcelar (${formatMoney(valorAParcelar)}).`);
        return;
      }
      const todasPagas = parcelasDetalhe.every(p => p.status === "pago");
      const proximaAberta = parcelasDetalhe.find(p => p.status === "em_aberto");
      statusPagamento = todasPagas ? "pago" : "em_aberto";
      dataVencimentoFinal = (proximaAberta || parcelasDetalhe[parcelasDetalhe.length - 1]).vencimento;
      dataPagamentoFinal = todasPagas
        ? [...parcelasDetalhe].sort((a, b) => (b.dataPagamento || "").localeCompare(a.dataPagamento || ""))[0].dataPagamento
        : null;
    } else {
      statusPagamento = document.getElementById("venStatusPagamento").value || "em_aberto";
      if (statusPagamento === "pago" && !document.getElementById("venDataPagamento").value) {
        toast("Informe a data de pagamento.");
        return;
      }
      dataPagamentoFinal = statusPagamento === "pago" ? document.getElementById("venDataPagamento").value : null;
      dataVencimentoFinal = document.getElementById("venDataVencimento").value || null;
    }

    const clienteRetira = document.getElementById("venClienteRetira").checked;
    const comissaoPctRaw = document.getElementById("venComissaoPct").value;
    const comissaoPercentual = comissaoPctRaw ? parseFloat(comissaoPctRaw) : 0;
    const comissaoBase = valorVenda; // comissão sempre sai do valor da venda, nunca do valor recebido
    const pagamentosDivididos = coletarDivisaoPagamento();
    if (pagamentosDivididos === undefined) return;
    const subRepresentantes = coletarSubRepresentantes(valorVenda, document.getElementById("venVendedor").value);
    if (subRepresentantes === undefined) return;

    const valorFreteRaw = document.getElementById("venValorFrete").value;
    const dadosVenda = {
      data: document.getElementById("venData").value || todayISO(),
      numeroPedido: document.getElementById("venPedido").value.trim(),
      numeroNFVenda: nfVenda,
      numeroNFEntrada: "",
      cliente,
      quantidadePneus: quantidade,
      valorVenda,
      formaPagamento,
      vendedor: document.getElementById("venVendedor").value.trim(),
      comissaoPercentual,
      comissao: comissaoVendaManual() ? comissaoVendaValorFinal() : comissaoBase * comissaoPercentual / 100,
      subRepresentantes,
      valorFrete: clienteRetira ? null : (valorFreteRaw ? parseFloat(valorFreteRaw) : null),
      transportadora: clienteRetira ? "Cliente retira" : (document.getElementById("venTransportadora").value.trim() || null),
      obs: document.getElementById("venObs").value.trim(),
      valorRecebido,
      parcelas: temParcelas && parcelasRaw ? parcelasRaw : null,
      pagamentosDivididos,
      statusPagamento,
      dataPagamento: dataPagamentoFinal,
      dataVencimento: dataVencimentoFinal,
      parcelasDetalhe
    };

    if (editingVendaId) {
      const motivo = await motivoModal("Motivo da edição", "Descreva o motivo da alteração desta venda.");
      if (!motivo) return;
      const v = state.vendas.find(x => x.id === editingVendaId);
      const { conflict, error, row } = await updateWithConflictCheck(
        "vendas", editingVendaId, editingVendaUpdatedAt,
        vendaToRow({ id: editingVendaId, ...dadosVenda, limparSubRepresentantes: !subsParaColuna(subRepresentantes).length && !!v && Array.isArray(v.subRepresentantes) && v.subRepresentantes.length > 0 })
      );
      if (error) { toast("Erro ao salvar: " + error.message); return; }
      if (conflict) {
        cancelEditVenda();
        scheduleRefresh();
        toast(CONFLITO_MSG);
        return;
      }
      await gravarLiderDaVenda(editingVendaId, subRepresentantes);
      if (v) Object.assign(v, vendaFromRow(row));
      await registrarLog("vendas", editingVendaId, "edicao", motivo, `Venda NF ${nfVenda} · ${cliente}`);
      cancelEditVenda();
      renderFaturamentoDatalists();
      renderFaturamento();
      renderVendas();
      toast("Venda atualizada.");
      return;
    }

    const vendaDuplicada = state.vendas.find(v =>
      v.numeroNFVenda === nfVenda && v.cliente === cliente &&
      v.quantidadePneus === quantidade && v.valorVenda === valorVenda
    );
    if (vendaDuplicada) {
      toast(`Já existe uma venda idêntica: NF ${nfVenda}, cliente ${cliente}. Verifique se não é duplicada.`);
      return;
    }

    const novaVenda = { id: uid("ven"), ...dadosVenda };
    const { data: inserido, error } = await sb.from("vendas").insert({ ...vendaToRow(novaVenda), created_by: currentUser ? currentUser.id : null }).select();
    if (error) { toast("Erro ao registrar venda: " + error.message); return; }
    await gravarLiderDaVenda(novaVenda.id, subRepresentantes);
    guardarNoEstado("vendas", "id", vendaFromRow(inserido[0]));
    // mesmo reset de "cancelar edição" (inclui status, vencimento sugerido e a linha da
    // data de pagamento, que o reset() sozinho deixava vazio/visível por engano)
    cancelEditVenda();
    renderFaturamentoDatalists();
    renderFaturamento();
    renderVendas();
    toast("Venda registrada.");
  });

  document.getElementById("formCliente").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = document.getElementById("cliNome").value.trim();
    const estado = document.getElementById("cliEstado").value;
    const cidade = document.getElementById("cliCidade").value.trim();
    if (!nome) return;
    if (!document.getElementById("cliDocumento").value.trim()) { toast("Informe o CNPJ/CPF do cliente."); return; }
    if (!estado) { toast("Escolha o estado do cliente."); return; }
    const referenciaComercial = document.getElementById("cliReferencia").value.trim();
    const parecerRepresentante = document.getElementById("cliParecerRep").value.trim();
    if (!referenciaComercial) { toast("Preencha a referência do cliente."); return; }
    if (!parecerRepresentante) { toast("Preencha o parecer do representante."); return; }
    const duplicado = clienteDuplicado(nome, document.getElementById("cliDocumento").value, null);
    if (duplicado) { toast(mensagemClienteDuplicado(duplicado)); return; }

    const novoCliente = {
      nome, estado, cidade, referenciaComercial, parecerRepresentante,
      documento: document.getElementById("cliDocumento").value.trim(),
      razaoSocial: document.getElementById("cliRazaoSocial").value.trim(),
      telefone: document.getElementById("cliTelefone").value.trim(),
      email: document.getElementById("cliEmail").value.trim(),
      endereco: document.getElementById("cliEndereco").value.trim(),
      tipoImovel: document.getElementById("cliTipoImovel").value,
      numeroEndereco: document.getElementById("cliNumeroEndereco").value.trim(),
      cep: document.getElementById("cliCep").value.trim(),
      contato: document.getElementById("cliContato").value.trim(),
      inscricaoEstadual: document.getElementById("cliInscricaoEstadual").value.trim(),
      formaPagamento: document.getElementById("cliFormaPagamento").value,
      tipoCliente: document.getElementById("cliTipoCliente").value || null,
      // sem caixas no cadastro manual: o tipo vem do documento (11 dígitos = PF, 14 = PJ; outro tamanho = não informado)
      tipoPessoa: inferirTipoPessoa(document.getElementById("cliDocumento").value) || null
    };
    const { data: inserido, error } = await sb.from("clientes").insert(clienteToRow(novoCliente)).select();
    if (error) { toast("Erro ao adicionar cliente: " + error.message); return; }
    guardarNoEstado("clientes", "nome", clienteFromRow(inserido[0]));
    const docsParaSubir = cliDocsPendentes.slice();
    e.target.reset();
    renderClientes();
    renderClienteSelect();
    toast("Cliente adicionado.");
    if (docsParaSubir.length) {
      const { falhas, enviados } = await subirDocsClienteNovo(nome, docsParaSubir);
      if (falhas.length) toast(`Cliente adicionado, mas não foi possível anexar: ${falhas.join(", ")}. Anexe de novo em Arquivos, na ficha do cliente.`, 8000);
      else if (enviados) toast(enviados === 1 ? "Cliente adicionado com 1 documento." : `Cliente adicionado com ${enviados} documentos.`);
    }
  });
}

/* ---------------- relatórios ---------------- */

function filtrarPorPeriodo(lista, de, ate) {
  return lista.filter(item => {
    if (de && item.data < de) return false;
    if (ate && item.data > ate) return false;
    return true;
  });
}

/* ---------------- Frete: ligação entre cotação contratada e venda ----------------
   O frete "de verdade" é o que está lançado na venda (é o que o Dashboard soma). A cotação
   contratada serve pra achar e preencher esse valor. Padrão novo: `fretes.referencia` = nº do
   pedido, e a venda com o mesmo `numero_pedido` puxa o frete da cotação. Cotações antigas
   (referência = NF, "pedido-NF", "PED. 148"...) continuam sendo achadas pelo NF/pedido dentro
   do texto da referência. */

// "PED. 148" / "ped 148" / "NF 4217" -> "148" / "4217"; número puro perde zeros à esquerda.
function refDocCanonica(s) {
  let t = String(s == null ? "" : s).trim().toUpperCase();
  t = t.replace(/^(PEDIDO|PED|NF-?E|NF)\.?\s*/, "").trim();
  return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, "") : t;
}
function soDigitosSemZeros(s) {
  return String(s == null ? "" : s).replace(/\D/g, "").replace(/^0+/, "");
}
function numerosNaReferencia(ref) {
  return (String(ref || "").match(/\d+/g) || []).map(n => n.replace(/^0+/, "")).filter(Boolean);
}
// venda entre 30 dias antes e 90 dias depois da cotação -- só vale pra ligação por PEDIDO
// (pedido pode repetir/reiniciar; o NF é único e não precisa de janela)
function vendaDentroDaJanela(dataVenda, dataCotacao) {
  if (!dataVenda || !dataCotacao) return false;
  const dias = Math.round((Date.parse(dataVenda) - Date.parse(dataCotacao)) / 86400000);
  return dias >= -30 && dias <= 90;
}
function cotacaoContratada(f) {
  return (f.cotacoes || []).find(c => c.id === f.contratadaId) || null;
}
function vendaLigadaACotacao(v, f) {
  const ref = refDocCanonica(f.referencia);
  const nf = refDocCanonica(v.numeroNFVenda);
  const pedido = refDocCanonica(v.numeroPedido);
  const nums = numerosNaReferencia(f.referencia);
  const nfDig = soDigitosSemZeros(v.numeroNFVenda);
  const pedDig = soDigitosSemZeros(v.numeroPedido);
  if (ref && nf && ref === nf) return true;
  if (nfDig.length >= 3 && nums.includes(nfDig)) return true;
  if (!vendaDentroDaJanela(v.data, f.data)) return false;
  if (ref && pedido && ref === pedido) return true;
  if (pedDig.length >= 3 && nums.includes(pedDig)) return true;
  return false;
}
// Cada cotação contratada -> vendas dela. Uma venda fica com UMA cotação só (a mais antiga):
// se outra cotação contratada aponta pra mesma venda, ela vira `duplicada` (o relatório não
// soma o frete duas vezes).
function ligarCotacoesAVendas() {
  const contratadas = state.fretes.filter(f => cotacaoContratada(f))
    .slice().sort((a, b) => (a.data + (a.createdAt || "")).localeCompare(b.data + (b.createdAt || "")));
  const usadas = new Set();
  const mapa = new Map();
  contratadas.forEach(f => {
    const candidatas = state.vendas.filter(v => vendaLigadaACotacao(v, f));
    const livres = candidatas.filter(v => !usadas.has(v.id));
    livres.forEach(v => usadas.add(v.id));
    mapa.set(f.id, { vendas: livres, duplicada: candidatas.length > 0 && livres.length === 0 });
  });
  return { mapa, usadas };
}
// Pra venda nova: cotação contratada cuja referência é exatamente esse pedido (ou NF).
// Se houver mais de uma, vale a mais recente.
function cotacaoContratadaParaVenda(pedido, nf) {
  const alvos = [refDocCanonica(pedido), refDocCanonica(nf)].filter(Boolean);
  if (!alvos.length) return null;
  const achadas = state.fretes.filter(f => cotacaoContratada(f) && alvos.includes(refDocCanonica(f.referencia)))
    .sort((a, b) => (b.data + (b.createdAt || "")).localeCompare(a.data + (a.createdAt || "")));
  return achadas.length ? { frete: achadas[0], cotacao: cotacaoContratada(achadas[0]) } : null;
}

// Acha o pedido (Entregas) que corresponde a uma venda -- pra abrir, no Faturamento, o que foi
// anexado lá (ex: o PDF da NF). NF é único, então casa direto sem janela de data; pedido pode
// repetir/reiniciar (mesma ressalva da ligação de frete acima), então só casa dentro de uma janela
// de ~3 meses. Se mais de um pedido bater (ex: NF repetida por engano), prioriza o que tem anexo.
// O nº do pedido repete entre clientes, então o fallback por pedido exige o MESMO cliente; a NF só
// descarta pedido de outro cliente quando os dois nomes estão preenchidos e são diferentes.
function entregaDaVenda(v) {
  const nf = refDocCanonica(v.numeroNFVenda);
  const pedido = refDocCanonica(v.numeroPedido);
  const porNF = nf ? state.entregas.filter(e => refDocCanonica(e.numeroNF) === nf && (!e.cliente || !v.cliente || e.cliente === v.cliente)) : [];
  const candidatas = porNF.length ? porNF
    : (pedido ? state.entregas.filter(e => refDocCanonica(e.numeroPedido) === pedido && e.cliente === v.cliente && vendaDentroDaJanela(v.data, e.data)) : []);
  if (!candidatas.length) return null;
  return candidatas.slice().sort((a, b) => {
    const comAnexoA = (a.anexos || []).length > 0, comAnexoB = (b.anexos || []).length > 0;
    if (comAnexoA !== comAnexoB) return comAnexoA ? -1 : 1;
    return (b.data || "").localeCompare(a.data || "");
  })[0];
}

// Clique no número da NF na tabela de Faturamento: com 1 anexo no pedido, abre direto (mesmo caminho
// de abrirAnexoPedido); com mais de 1 (pode não ser só a NF -- boleto, foto etc.), deixa escolher.
async function abrirNfAnexadaDaVenda(vendaId) {
  const v = state.vendas.find(x => x.id === vendaId);
  const entrega = v && entregaDaVenda(v);
  const anexos = (entrega && entrega.anexos) || [];
  if (anexos.length === 0) return; // defensivo: o link só aparece quando há anexo
  if (anexos.length === 1) { await abrirAnexoPedido(anexos[0].path); return; }
  document.getElementById("nfAnexoTitulo").textContent = `Anexos do pedido ${entrega.numeroNF || entrega.numeroPedido || "—"}`;
  const lista = document.getElementById("nfAnexoLista");
  lista.innerHTML = anexos.map(a => `
    <div class="anexo-row">
      <span class="anexo-nome" data-abrirnfanexo="${escapeAttr(a.path)}">${escapeHtml(a.nome)}</span>
      <span class="anexo-tamanho">${formatFileSize(a.tamanho)}</span>
    </div>
  `).join("");
  lista.querySelectorAll("[data-abrirnfanexo]").forEach(el => {
    el.addEventListener("click", () => {
      abrirAnexoPedido(el.dataset.abrirnfanexo);
      document.getElementById("nfAnexoOverlay").classList.remove("show");
    });
  });
  document.getElementById("nfAnexoOverlay").classList.add("show");
}

// NF na tabela do perfil do cliente: vira link quando o pedido ligado à venda tem arquivo anexado
function nfClienteHtml(v) {
  if (!v.numeroNFVenda) return "—";
  const anexos = (entregaDaVenda(v) || {}).anexos || [];
  return anexos.length
    ? `<button type="button" class="nf-anexo-link" data-vernf="${escapeAttr(v.id)}" title="Abrir anexo do pedido (${anexos.length > 1 ? anexos.length + " arquivos" : escapeAttr(anexos[0].nome)})">${escapeHtml(v.numeroNFVenda)}<svg class="ic" viewBox="0 0 20 20"><use href="#i-invoice"/></svg></button>`
    : escapeHtml(v.numeroNFVenda);
}

// Resumo só de leitura de um pedido (aberto pelo perfil do cliente); quem precisa editar usa a tela de Entregas
function abrirResumoPedido(id) {
  if (currentUserVisibleEtapas && !pedidoVisivelPorId(id)) { toast("Você não tem acesso a esse pedido."); return; }
  const e = state.entregas.find(x => x.id === id);
  if (!e) return;
  document.getElementById("pedidoResumoTitulo").textContent = `Pedido ${e.numeroNF || e.numeroPedido || "sem NF"}`;
  document.getElementById("pedidoResumoInfo").innerHTML = [
    ["Cliente", e.cliente], ["Etapa", ETAPA_LABEL[e.etapa] || e.etapa], ["Data", e.data ? formatDateBR(e.data) : null],
    ["Representante", e.vendedor], ["Transportadora", e.transportadora], ["Destino", e.destino],
    ["Nº do pedido", e.numeroPedido], ["NF", e.numeroNF]
  ].map(([lbl, val]) => `<div><div class="lbl">${lbl}</div><div class="val">${escapeHtml(val || "—")}</div></div>`).join("");

  const itens = e.itens || [];
  const temValores = itens.some(it => it.valorUnitario != null);
  document.getElementById("pedidoResumoThead").innerHTML = `<th>Código</th><th>Medida</th><th class="num">Quantidade</th>`
    + (temValores ? `<th class="num">Valor unit.</th><th class="num">Desc.</th><th class="num">Total</th>` : "");
  document.getElementById("pedidoResumoItens").innerHTML = itens.length
    ? itens.map(it => {
        const prod = state.produtos.find(p => p.codigo === it.codigo);
        return `<tr>
          <td class="mono">${escapeHtml(it.codigo)}</td>
          <td>${escapeHtml(prod ? prod.medida : "—")}</td>
          <td class="num mono">${fmt(it.quantidade)}</td>
          ${temValores ? `
            <td class="num mono">${it.valorUnitario != null ? formatMoney(it.valorUnitario) : "—"}</td>
            <td class="num mono">${it.desconto ? it.desconto + "%" : "—"}</td>
            <td class="num mono">${it.valorTotal != null ? formatMoney(it.valorTotal) : "—"}</td>` : ""}
        </tr>`;
      }).join("") + (temValores ? `<tr><td colspan="5" style="text-align:right;font-weight:800;">Total</td><td class="num mono" style="font-weight:800;">${formatMoney(itens.reduce((a, it) => a + (it.valorTotal || 0), 0))}</td></tr>` : "")
    : `<tr><td colspan="6" class="muted" style="text-align:center;padding:12px;">Sem itens registrados.</td></tr>`;

  document.getElementById("pedidoResumoPesoCub").innerHTML = htmlPesoCubagem(resumoPesoCubagemEntrega(itens));
  document.getElementById("pedidoResumoObsWrap").style.display = e.obs ? "" : "none";
  document.getElementById("pedidoResumoObs").textContent = e.obs || "";

  const anexos = e.anexos || [];
  document.getElementById("pedidoResumoAnexosWrap").style.display = anexos.length ? "" : "none";
  const lista = document.getElementById("pedidoResumoAnexos");
  lista.innerHTML = anexos.map(a => `
    <div class="anexo-row">
      <span class="anexo-nome" data-resumoanexo="${escapeAttr(a.path)}">${escapeHtml(a.nome)}</span>
      <span class="anexo-tamanho">${formatFileSize(a.tamanho)}</span>
    </div>`).join("");
  lista.querySelectorAll("[data-resumoanexo]").forEach(el => {
    el.addEventListener("click", () => abrirAnexoPedido(el.dataset.resumoanexo));
  });
  document.getElementById("pedidoResumoOverlay").classList.add("show");
}

function codigosResumo(codigos) {
  if (!Array.isArray(codigos)) return null;
  const total = state.produtos.length;
  if (codigos.length === total) return null; // todos selecionados = sem filtro, não precisa aparecer no resumo
  if (codigos.length === 0) return "Nenhum produto selecionado";
  if (codigos.length <= 6) return codigos.join(", ");
  return `${codigos.length} produtos selecionados`;
}

const CATEGORIA_LABEL = { PASSEIO: "Passeio", CARGAS_TBR: "Cargas/TBR", AGRICOLA_FLORESTAL: "Agrícola/Florestal", OUTRO: "Outro" };
const AGRUPAR_ESTOQUE_LABEL = { medida: "Medida", categoria: "Tipo de pneu", marca: "Marca", carcaca: "Carcaça", pr: "PR (lonas)", capCarga: "Cap. de carga" };

// tira acento/maiúsc./"/"/"_"/espaço pra comparar -- só usado como chave de busca,
// nunca aparece na tela
function normalizarCategoria(s) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
// aceita tanto o valor do select ("CARGAS_TBR") quanto o rótulo já digitado livre
// antes de virar select ("Cargas/TBR", "cargas tbr" etc.) e leva pro mesmo grupo
const CATEGORIA_NORM_LOOKUP = {};
Object.entries(CATEGORIA_LABEL).forEach(([key, label]) => {
  CATEGORIA_NORM_LOOKUP[normalizarCategoria(key)] = label;
  CATEGORIA_NORM_LOOKUP[normalizarCategoria(label)] = label;
});

function agruparChaveEstoque(p, agrupar) {
  if (agrupar === "medida") return extractMedidaBase(p.medida);
  if (agrupar === "categoria") {
    const raw = (p.categoria || "").trim();
    if (!raw) return "Sem categoria";
    return CATEGORIA_NORM_LOOKUP[normalizarCategoria(raw)] || raw;
  }
  if (agrupar === "marca") return (p.marca || "").trim() || "Sem marca";
  if (agrupar === "carcaca") return p.carcaca === "RADIAL" ? "Radial" : p.carcaca === "DIAGONAL" ? "Diagonal" : "Não informado";
  if (agrupar === "pr") return (p.pr || "").trim() || "Não informado";
  if (agrupar === "capCarga") return (p.capCarga || "").trim() || "Não informado";
  return null;
}

function agruparEstoque(produtos, agrupar) {
  const grupos = {};
  produtos.forEach(p => {
    const chave = agruparChaveEstoque(p, agrupar);
    if (!grupos[chave]) grupos[chave] = { grupo: chave, saldo: 0, itens: [] };
    grupos[chave].saldo += p.saldo;
    grupos[chave].itens.push({ codigo: p.codigo, medida: p.medida });
  });
  return Object.values(grupos)
    .sort((a, b) => b.saldo - a.saldo)
    .map(g => ({
      ...g,
      itens: g.itens.sort((a, b) => a.codigo.localeCompare(b.codigo)),
      medidas: g.itens.map(it => `${it.codigo} — ${it.medida}`)
    }));
}

/* ---- relatórios de crédito (vencimento) e de clientes parados (atenção/inativos) ----
   Mesmas regras das telas: statusCreditoCliente (Limite de Crédito) e statusAtividadeCliente
   (Clientes) -- o relatório nunca discorda do que a pessoa vê na tela. */
const CREDITO_SITUACAO_REL = {
  "": { label: "Vencidas e a vencer (30 dias)", status: ["vencida", "vence-em-breve"] },
  vencida: { label: "Só vencidas", status: ["vencida"] },
  "vence-em-breve": { label: "Só a vencer (30 dias)", status: ["vence-em-breve"] },
  ativo: { label: "Crédito ativo (limite com análise em dia)", status: ["ok", "vence-em-breve"] },
  todos: { label: "Todos os clientes", status: ["vencida", "vence-em-breve", "ok", "sem-limite"] }
};
const INATIVOS_SITUACAO_REL = {
  "": { label: "Atenção e inativos", status: ["atencao", "inativo"] },
  atencao: { label: "Só atenção", status: ["atencao"] },
  inativo: { label: "Só inativos", status: ["inativo"] }
};
const INATIVOS_ORDEM_REL = { "": "mais tempo sem comprar", valor: "maior valor comprado", nome: "nome do cliente" };

// texto da coluna Situação: dias contados por dia de calendário (diasDesde), igual à tela
function textoSituacaoCredito(status, validade) {
  if (status === "sem-limite") return "Sem limite definido";
  if (!validade) return "Ok"; // tem limite mas sem validade cadastrada -- sem evidência de vencido
  const faltam = -diasDesde(validade); // negativo = já venceu
  if (faltam < 0) return `Vencida há ${diasTexto(-faltam)}`;
  if (faltam === 0) return "Vence hoje";
  return `Vence em ${diasTexto(faltam)}`;
}

const REPORT_DEFS = {
  credito: {
    title: "Relatório de Vencimento do Crédito",
    hasDateRange: false,
    // filtro = situação ("" = vencidas e a vencer, "vencida", "vence-em-breve", "todos"); filtro2 = estado;
    // filtro3 = só quem tem saldo em aberto (caixa de seleção, vem como true/false)
    build(de, ate, filtro, codigos, agrupar, filtro2, filtro3) {
      const sit = CREDITO_SITUACAO_REL[filtro] || CREDITO_SITUACAO_REL[""];
      let lista = state.clientes.map(c => {
        const limite = c.limiteCredito != null ? c.limiteCredito : null;
        const validade = c.validadeAnaliseCredito || null;
        const stats = getClienteStats(c.nome);
        return { c, limite, validade, saldo: stats.saldoEmAberto, ped: stats.pedidosNaoFaturados, status: statusCreditoCliente(limite, validade) };
      }).filter(r => sit.status.includes(r.status));
      if (filtro2) lista = lista.filter(r => r.c.estado === filtro2);
      if (filtro3) lista = lista.filter(r => r.saldo > 0);
      // análise mais vencida primeiro; com limite mas sem validade e depois sem limite, no fim
      const rank = r => r.status === "sem-limite" ? 2 : r.validade ? 0 : 1;
      lista.sort((a, b) => rank(a) - rank(b) || (a.validade || "").localeCompare(b.validade || "") || a.c.nome.localeCompare(b.c.nome));

      const columns = [
        { key: "cliente", label: "Cliente", width: 160 },
        { key: "local", label: "Cidade/UF", width: 100 },
        { key: "limite", label: "Limite", money: true, width: 86 },
        { key: "aberto", label: "Em aberto", money: true, width: 86 },
        { key: "disponivel", label: "Disponível", money: true, width: 86 },
        { key: "validade", label: "Validade", mono: true, width: 78 }, // data em fonte monoespaçada: 66 quebrava o ano
        { key: "situacao", label: "Situação", width: 108 }
      ];
      const rows = lista.map(r => ({
        cliente: r.c.nome,
        local: [r.c.cidade, r.c.estado].filter(Boolean).join("/") || "—",
        limite: r.limite,
        aberto: r.saldo,
        disponivel: r.limite != null ? r.limite - r.saldo - r.ped : null,
        validade: r.validade ? formatDateBR(r.validade) : "—",
        situacao: textoSituacaoCredito(r.status, r.validade)
      }));

      const somaAberto = arr => arr.reduce((a, r) => a + r.saldo, 0);
      const vencidas = lista.filter(r => r.status === "vencida");
      const aVencer = lista.filter(r => r.status === "vence-em-breve");
      const summaryLines = [
        { label: "Situações incluídas", value: sit.label },
        ...(filtro2 ? [{ label: "Estado", value: filtro2 }] : []),
        ...(filtro3 ? [{ label: "Só com saldo em aberto", value: "Sim" }] : []),
        { label: "Clientes incluídos", value: fmt(lista.length) },
        ...(sit.status.includes("vencida") ? [{ label: "Análises vencidas", value: `${fmt(vencidas.length)} · em aberto ${formatMoney(somaAberto(vencidas))}` }] : []),
        ...(sit.status.includes("vence-em-breve") ? [{ label: "Vencem em até 30 dias", value: `${fmt(aVencer.length)} · em aberto ${formatMoney(somaAberto(aVencer))}` }] : []),
        { label: "Limite concedido (clientes listados)", value: formatMoney(lista.reduce((a, r) => a + (r.limite || 0), 0)) },
        { label: "Total em aberto (listados)", value: formatMoney(somaAberto(lista)), total: true }
      ];
      return { columns, rows, summaryLines, summaryLarga: true, subtitulo: `Situação em ${formatDateBR(todayISO())} · ${sit.label}` };
    }
  },
  inativos: {
    title: "Relatório de Clientes em Atenção e Inativos",
    hasDateRange: false,
    // filtro = situação ("" = atenção e inativos, "atencao", "inativo"); filtro2 = estado; filtro3 = vendedor da
    // última compra; agrupar = ordenar por ("" = mais tempo sem comprar, "valor", "nome") -- aqui o 5º parâmetro
    // não agrupa nada, é só a vaga do select "Ordenar por" do cartão. Cliente que nunca comprou ("novo") fica de fora.
    build(de, ate, filtro, codigos, agrupar, filtro2, filtro3) {
      const sit = INATIVOS_SITUACAO_REL[filtro] || INATIVOS_SITUACAO_REL[""];
      const resumo = resumoVendasPorCliente();
      const ultimaVenda = {};
      state.vendas.forEach(v => { const u = ultimaVenda[v.cliente]; if (!u || v.data > u.data) ultimaVenda[v.cliente] = v; });
      let lista = state.clientes.map(c => {
        const r = resumo[c.nome] || { faturamento: 0, ultimaCompra: null };
        return {
          c, faturamento: r.faturamento, ultimaCompra: r.ultimaCompra,
          dias: r.ultimaCompra ? diasDesde(r.ultimaCompra) : 0,
          vendedor: ultimaVenda[c.nome] ? textoRepresentantes(ultimaVenda[c.nome]) : "",
          reps: ultimaVenda[c.nome] ? participantesVenda(ultimaVenda[c.nome]).map(p => p.nome) : [],
          status: statusAtividadeCliente(r.ultimaCompra)
        };
      }).filter(r => sit.status.includes(r.status));
      if (filtro2) lista = lista.filter(r => r.c.estado === filtro2);
      if (filtro3) lista = lista.filter(r => r.reps.includes(filtro3));
      const porNome = (a, b) => a.c.nome.localeCompare(b.c.nome);
      if (agrupar === "nome") lista.sort(porNome);
      else if (agrupar === "valor") lista.sort((a, b) => b.faturamento - a.faturamento || b.dias - a.dias || porNome(a, b));
      else lista.sort((a, b) => b.dias - a.dias || porNome(a, b));

      const columns = [
        { key: "cliente", label: "Cliente", width: 156 },
        { key: "local", label: "Cidade/UF", width: 108 },
        { key: "telefone", label: "Telefone", width: 84 },
        { key: "ultima", label: "Última compra", mono: true, width: 70 },
        { key: "dias", label: "Dias", numeric: true, width: 38 },
        { key: "situacao", label: "Situação", width: 58 },
        { key: "vendedor", label: "Representante", width: 78 },
        { key: "total", label: "Total comprado", money: true, width: 112 }
      ];
      const rows = lista.map(r => ({
        cliente: r.c.nome,
        local: [r.c.cidade, r.c.estado].filter(Boolean).join("/") || "—",
        telefone: r.c.telefone || "—",
        ultima: formatDateBR(r.ultimaCompra),
        dias: r.dias,
        situacao: STATUS_ATIVIDADE_LABEL[r.status],
        vendedor: r.vendedor || "—",
        total: r.faturamento,
        _negrito: { situacao: r.status === "inativo" } // PDF é P&B: inativo se destaca em negrito
      }));

      const emAtencao = lista.filter(r => r.status === "atencao");
      const inativos = lista.filter(r => r.status === "inativo");
      const somaCompras = arr => formatMoney(arr.reduce((a, r) => a + r.faturamento, 0));
      const summaryLines = [
        { label: "Situações incluídas", value: sit.label },
        ...(filtro2 ? [{ label: "Estado", value: filtro2 }] : []),
        ...(filtro3 ? [{ label: "Representante (da última compra)", value: filtro3 }] : []),
        ...(sit.status.includes("atencao") ? [{ label: "Em atenção (61 a 120 dias)", value: `${fmt(emAtencao.length)} · já compraram ${somaCompras(emAtencao)}` }] : []),
        ...(sit.status.includes("inativo") ? [{ label: "Inativos (mais de 120 dias)", value: `${fmt(inativos.length)} · já compraram ${somaCompras(inativos)}` }] : []),
        { label: "Clientes no relatório", value: fmt(lista.length), total: true }
      ];
      return { columns, rows, summaryLines, summaryLarga: true, subtitulo: `Situação em ${formatDateBR(todayISO())} · Ordenado por ${INATIVOS_ORDEM_REL[agrupar || ""] || INATIVOS_ORDEM_REL[""]}` };
    }
  },
  equipe: {
    title: "Relatório de Comissão por Equipe",
    hasDateRange: true,
    // filtro = id do líder ("" = todas as equipes); filtro2 = nome de um pré-posto ("" = todos; com ele sai a lista das vendas dele)
    build(de, ate, filtro, codigos, agrupar, filtro2) {
      const vendas = filtrarPorPeriodo(state.vendas, de, ate).slice().sort((a, b) => a.data.localeCompare(b.data));
      const periodo = `Período: ${de ? formatDateBR(de) : "início"} até ${ate ? formatDateBR(ate) : "hoje"}`;
      const doNome = (v, nomes) => nomes.some(n => mesmoNomeRep(v.vendedor, n));
      const liderDe = (v, e) => subsDaVenda(v).filter(s => s.lider || mesmoNomeRep(s.nome, e.nome)).reduce((a, s) => a + (Number(s.valor) || 0), 0);
      let equipes = equipesDoRelatorio();
      if (filtro) equipes = equipes.filter(e => e.id === filtro);

      if (filtro2) {
        const pre = equipes.flatMap(e => e.pre).find(p => p.nome === filtro2);
        const minhas = pre ? vendas.filter(v => doNome(v, [pre.nome, ...pre.nomes])) : [];
        const columns = [
          { key: "data", label: "Data" }, { key: "cliente", label: "Cliente" }, { key: "nf", label: "NF" },
          { key: "valor", label: "Valor da venda", money: true }, { key: "pct", label: "Comissão (%)", numeric: true },
          { key: "comissao", label: "Comissão", money: true }
        ];
        const rows = minhas.map(v => ({ data: formatDateBR(v.data), cliente: v.cliente, nf: v.numeroNFVenda || "—", valor: v.valorVenda, pct: v.comissaoPercentual || 0, comissao: v.comissao || 0 }));
        const fat = minhas.reduce((a, v) => a + v.valorVenda, 0), com = minhas.reduce((a, v) => a + (v.comissao || 0), 0);
        return { columns, rows, summaryLines: [
          { label: "Pré-posto", value: filtro2 },
          { label: "Vendas no período", value: fmt(minhas.length) },
          { label: "Comissão do pré-posto", value: formatMoney(com) },
          { label: "Faturamento", value: formatMoney(fat), total: true }
        ], subtitulo: periodo + " · Vendas do pré-posto" };
      }

      const columns = [
        { key: "equipe", label: "Equipe" }, { key: "quem", label: "Quem vendeu" }, { key: "qtd", label: "Vendas", numeric: true },
        { key: "fat", label: "Faturamento", money: true }, { key: "com", label: "Comissão dele", money: true }, { key: "lider", label: "Líder em cima", money: true }
      ];
      const rows = [];
      let tFat = 0, tPre = 0, tLiderSobre = 0, tLiderProp = 0, tVendas = 0;
      equipes.forEach(e => {
        let eFat = 0, eCom = 0, eLider = 0, eQtd = 0;
        e.pre.forEach(p => {
          const vs = vendas.filter(v => doNome(v, [p.nome, ...p.nomes]));
          const fat = vs.reduce((a, v) => a + v.valorVenda, 0), com = vs.reduce((a, v) => a + (v.comissao || 0), 0), lid = vs.reduce((a, v) => a + liderDe(v, e), 0);
          rows.push({ equipe: e.nome, quem: p.nome + " (pré-posto)", qtd: vs.length, fat, com, lider: lid });
          eFat += fat; eCom += com; eLider += lid; eQtd += vs.length;
        });
        const proprias = vendas.filter(v => doNome(v, [e.nome, ...e.nomes]));
        const pFat = proprias.reduce((a, v) => a + v.valorVenda, 0), pCom = proprias.reduce((a, v) => a + (v.comissao || 0), 0);
        rows.push({ equipe: e.nome, quem: e.nome + " (vendas próprias)", qtd: proprias.length, fat: pFat, com: pCom, lider: "" });
        rows.push({ equipe: e.nome, quem: "Total da equipe " + e.nome, qtd: eQtd + proprias.length, fat: eFat + pFat, com: eCom, lider: eLider + pCom,
          _negrito: { equipe: true, quem: true, qtd: true, fat: true, com: true, lider: true } });
        tFat += eFat + pFat; tPre += eCom; tLiderSobre += eLider; tLiderProp += pCom; tVendas += eQtd + proprias.length;
      });
      return { columns, rows, summaryLines: [
        { label: "Equipes", value: filtro ? (equipes[0] ? equipes[0].nome : "—") : "Todas (" + fmt(equipes.length) + ")" },
        { label: "Vendas no período", value: fmt(tVendas) },
        { label: "Comissão dos pré-postos", value: formatMoney(tPre) },
        { label: "Líder sobre os pré-postos", value: formatMoney(tLiderSobre) },
        { label: "Líder, vendas próprias", value: formatMoney(tLiderProp) },
        { label: "Faturamento das equipes", value: formatMoney(tFat), total: true }
      ], subtitulo: periodo + " · No total da equipe, \"Líder em cima\" soma o que o líder ganha sobre os pré-postos e a comissão das vendas próprias dele" };
    }
  },
  faturamento: {
    title: "Relatório de Faturamento",
    hasDateRange: true,
    build(de, ate, filtro, codigos, agrupar, filtro2) {
      let vendas = filtrarPorPeriodo(state.vendas, de, ate).slice().sort((a, b) => a.data.localeCompare(b.data));
      if (filtro) vendas = vendas.filter(v => vendaTemRepresentante(v, filtro));
      // estado não é campo da venda -- vem do cadastro do cliente (mesma lógica de
      // "Faturamento e frete por estado": getCliente(v.cliente).estado).
      if (filtro2) vendas = vendas.filter(v => { const cli = getCliente(v.cliente); return cli && cli.estado === filtro2; });
      const columns = [
        { key: "data", label: "Data" },
        { key: "cliente", label: "Cliente" },
        { key: "estado", label: "Estado" },
        { key: "nf", label: "NF" },
        { key: "vendedor", label: "Representante" },
        { key: "qtd", label: "Qtd. pneus", numeric: true },
        { key: "valor", label: "Valor da venda", money: true },
        { key: "comissao", label: "Comissão", money: true },
        { key: "frete", label: "Frete", money: true },
        { key: "transportadora", label: "Transportadora" }
      ];
      const rows = vendas.map(v => {
        const cli = getCliente(v.cliente);
        return {
          data: formatDateBR(v.data), cliente: v.cliente, estado: (cli && cli.estado) || "—", nf: v.numeroNFVenda || "—", vendedor: textoRepresentantes(v) || "—",
          qtd: v.quantidadePneus, valor: v.valorVenda, comissao: filtro ? ((participacaoDe(v, filtro) || {}).comissao || 0) : comissaoTotalVenda(v), frete: v.valorFrete || 0,
          transportadora: v.transportadora || "—"
        };
      });
      const totalFaturamento = vendas.reduce((a, v) => a + v.valorVenda, 0);
      const totalComissao = vendas.reduce((a, v) => a + (filtro ? ((participacaoDe(v, filtro) || {}).comissao || 0) : comissaoTotalVenda(v)), 0);
      const totalFrete = vendas.reduce((a, v) => a + (v.valorFrete || 0), 0);
      const totalPneus = vendas.reduce((a, v) => a + v.quantidadePneus, 0);
      const summaryLines = [
        ...(filtro ? [{ label: "Representante", value: filtro }] : []),
        ...(filtro2 ? [{ label: "Estado", value: filtro2 }] : []),
        { label: "Vendas no período", value: fmt(vendas.length) },
        { label: "Pneus vendidos", value: fmt(totalPneus) + " un." },
        { label: "Comissão total", value: formatMoney(totalComissao) },
        { label: "Frete total", value: formatMoney(totalFrete) },
        { label: "Faturamento total", value: formatMoney(totalFaturamento), total: true }
      ];
      return { columns, rows, summaryLines };
    }
  },
  estoque: {
    title: "Relatório de Estoque Atual",
    hasDateRange: false,
    // filtro2 = marcas escolhidas no cartão (lista de marcas, "" = sem marca); todas marcadas = sem filtro
    build(de, ate, filtro, codigos, agrupar, filtro2) {
      let produtos = listEstoque().slice().sort((a, b) => a.codigo.localeCompare(b.codigo));
      if (filtro === "disponivel") produtos = produtos.filter(p => p.saldo > 0);
      if (filtro === "zerado") produtos = produtos.filter(p => p.saldo <= 0);
      if (Array.isArray(codigos)) produtos = produtos.filter(p => codigos.includes(p.codigo));
      if (marcasResumo(filtro2)) produtos = produtos.filter(p => filtro2.includes((p.marca || "").trim()));

      const filtroLabel = filtro === "disponivel" ? "Só com saldo disponível" : filtro === "zerado" ? "Só com saldo zerado" : "Todos";
      const totalSaldo = produtos.reduce((a, p) => a + p.saldo, 0);
      const summaryBase = [
        { label: "Filtro aplicado", value: filtroLabel },
        ...(marcasResumo(filtro2) ? [{ label: "Marcas incluídas", value: marcasResumo(filtro2) }] : []),
        ...(codigosResumo(codigos) ? [{ label: "Códigos incluídos", value: codigosResumo(codigos) }] : [])
      ];

      if (agrupar && AGRUPAR_ESTOQUE_LABEL[agrupar]) {
        const grupos = agruparEstoque(produtos, agrupar);
        // por tipo de pneu: cada tipo vira um bloco (célula mesclada no PDF) com o total do tipo
        // e, dentro dele, o total de cada medida
        if (agrupar === "categoria") {
          const rows = grupos.flatMap(g => {
            const porMedida = {};
            produtos.filter(p => agruparChaveEstoque(p, "categoria") === g.grupo).forEach(p => {
              const m = agruparChaveEstoque(p, "medida");
              porMedida[m] = (porMedida[m] || 0) + p.saldo;
            });
            const linhas = Object.entries(porMedida)
              .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
              .map(([medida, saldo]) => ({ grupo: g.grupo, tipo: g.grupo, totalTipo: g.saldo, medida, saldo }));
            // sem célula mesclada (rowspan): um bloco enorme com rowspan o Chromium joga inteiro pra página seguinte
            // e a 1ª página do PDF sai em branco. No PDF cada tipo abre com uma linha-título (nome + total) e as
            // medidas vêm embaixo; no Excel/CSV não há linha-título: o tipo se repete em cada linha (dá pra filtrar)
            // e o total só na 1ª (pra não dobrar a soma).
            return [{ grupo: g.grupo, _soPdf: true, _titulo: g.grupo, _tituloValor: fmt(g.saldo) + " un." }, ...linhas];
          });
          const columns = [
            { key: "tipo", label: "Tipo de pneu", soExcel: true },
            { key: "totalTipo", label: "Total do tipo", numeric: true, soExcel: true, excelFirstOnly: true },
            { key: "medida", label: "Medida", width: 70 },
            { key: "saldo", label: "Saldo da medida", numeric: true, width: 30 }
          ];
          const summaryLines = [
            { label: "Agrupado por", value: "Tipo de pneu e medida" },
            ...summaryBase,
            { label: "Tipos de pneu incluídos", value: fmt(grupos.length) },
            { label: "Saldo total em estoque", value: fmt(totalSaldo) + " un.", total: true }
          ];
          return { columns, rows, summaryLines, grupoBorda: true, grupoLongo: true };
        }
        const columns = [
          { key: "grupo", label: AGRUPAR_ESTOQUE_LABEL[agrupar] },
          { key: "saldo", label: "Saldo disponível", numeric: true },
          { key: "medidas", label: "Medidas incluídas", list: true }
        ];
        const summaryLines = [
          { label: "Agrupado por", value: AGRUPAR_ESTOQUE_LABEL[agrupar] },
          ...summaryBase,
          { label: "Grupos incluídos", value: fmt(grupos.length) },
          { label: "Saldo total em estoque", value: fmt(totalSaldo) + " un.", total: true }
        ];
        return { columns, rows: grupos, summaryLines };
      }

      // organizado por marca: marcas em ordem alfabética ("Sem marca" por último), códigos em ordem dentro de cada uma.
      // "grupo" + "merge": no PDF a marca vira uma célula mesclada nas linhas dela; no Excel ela se repete em cada linha (dá pra filtrar).
      const SEM_MARCA = "Sem marca";
      const marcaDe = p => (p.marca || "").trim() || SEM_MARCA;
      produtos = produtos.slice().sort((a, b) => {
        const ma = marcaDe(a), mb = marcaDe(b);
        if (ma !== mb) {
          if (ma === SEM_MARCA) return 1;
          if (mb === SEM_MARCA) return -1;
          return ma.localeCompare(mb, "pt-BR");
        }
        return a.codigo.localeCompare(b.codigo);
      });
      // sem célula mesclada (rowspan): marca grande faz o Chromium jogar o bloco inteiro pra página seguinte.
      // No PDF cada marca abre com uma linha-título (nome + total); no Excel/CSV a coluna Marca se repete em cada linha.
      const columns = [
        { key: "marca", label: "Marca", soExcel: true },
        { key: "codigo", label: "Código", width: 28 },
        { key: "medida", label: "Medida", width: 47 },
        { key: "saldo", label: "Saldo disponível", numeric: true, width: 25 }
      ];
      const rows = [];
      produtos.forEach((p, i) => {
        const marca = marcaDe(p);
        if (i === 0 || marca !== marcaDe(produtos[i - 1])) {
          const totalMarca = produtos.filter(x => marcaDe(x) === marca).reduce((a, x) => a + x.saldo, 0);
          rows.push({ grupo: marca, _soPdf: true, _titulo: marca, _tituloValor: fmt(totalMarca) + " un." });
        }
        rows.push({ grupo: marca, marca, codigo: p.codigo, medida: p.medida, saldo: p.saldo });
      });
      const nMarcas = new Set(rows.map(r => r.grupo)).size;
      // (rows tem as linhas-título; "Produtos incluídos" continua sendo produtos.length)
      const summaryLines = [
        ...summaryBase,
        { label: "Quantidade de marcas", value: fmt(nMarcas) },
        { label: "Produtos incluídos", value: fmt(produtos.length) },
        { label: "Saldo total em estoque", value: fmt(totalSaldo) + " un.", total: true }
      ];
      return { columns, rows, summaryLines };
    }
  },
  movimentacoes: {
    title: "Relatório de Movimentações",
    hasDateRange: true,
    build(de, ate, filtro, codigos) {
      let movs = filtrarPorPeriodo(state.movimentos, de, ate).slice().sort((a, b) => a.data.localeCompare(b.data));
      if (Array.isArray(codigos)) movs = movs.filter(m => codigos.includes(m.codigo));
      const columns = [
        { key: "data", label: "Data" },
        { key: "tipo", label: "Tipo" },
        { key: "codigo", label: "Produto" },
        { key: "medida", label: "Medida" },
        { key: "quantidade", label: "Quantidade", numeric: true },
        { key: "numero", label: "NF/Pedido" },
        { key: "obs", label: "Obs." }
      ];
      const rows = movs.map(m => {
        const p = getProduto(m.codigo);
        return {
          data: formatDateBR(m.data), tipo: TIPO_LABEL[m.tipo] || m.tipo, codigo: m.codigo,
          medida: p ? p.medida : "(produto removido)", quantidade: m.quantidade,
          numero: m.numero || "—", obs: m.obs || "—"
        };
      });
      const totalEntradas = movs.filter(m => m.tipo === "entrada").reduce((a, m) => a + m.quantidade, 0);
      const totalSaidas = movs.filter(m => m.tipo !== "entrada").reduce((a, m) => a + m.quantidade, 0);
      const summaryLines = [
        ...(codigosResumo(codigos) ? [{ label: "Códigos incluídos", value: codigosResumo(codigos) }] : []),
        { label: "Movimentações no período", value: fmt(movs.length) },
        { label: "Total de entradas", value: fmt(totalEntradas) + " un." },
        { label: "Total de saídas", value: fmt(totalSaidas) + " un.", total: true }
      ];
      return { columns, rows, summaryLines };
    }
  },
  previsto: {
    title: "Relatório de Estoque Previsto",
    // o período aqui é o de CHEGADA: em vez do "Período: ..." padrão, o cabeçalho usa o "subtitulo" devolvido pelo build
    hasDateRange: false,
    // filtro2 = status escolhidos no cartão (lista); agrupar = Visualização ("" = por processo, "medida" = por medida).
    // "grupo" nas linhas + "merge" nas colunas: o PDF mescla a célula nas linhas do mesmo grupo (ver buildReportPrintHtml);
    // "excelFirstOnly": no Excel o valor só aparece na 1ª linha do grupo, pra não dobrar a soma de quem filtra/soma a coluna.
    build(de, ate, filtro, codigos, agrupar, filtro2) {
      const statusEscolhidos = Array.isArray(filtro2) ? filtro2 : PREVISTO_STATUS;
      const temPeriodo = !!(de || ate);
      // mais perto de chegar primeiro, sem data no fim; empate pelo número do processo
      const porChegada = (a, b) => (a.dataChegada ? 0 : 1) - (b.dataChegada ? 0 : 1)
        || a.dataChegada.localeCompare(b.dataChegada)
        || a.numeroProcesso.localeCompare(b.numeroProcesso);
      // com período preenchido, processo sem data de chegada fica de fora (não dá pra saber se cai no intervalo)
      const previsoes = state.previsoes
        .filter(p => statusEscolhidos.includes(p.status))
        .filter(p => !temPeriodo || (p.dataChegada && (!de || p.dataChegada >= de) && (!ate || p.dataChegada <= ate)))
        .sort(porChegada);
      const medidaDe = codigo => { const prod = getProduto(codigo); return prod ? prod.medida : "(produto removido)"; };
      const dataTxt = p => p.dataChegada ? formatDateBR(p.dataChegada) : "";
      const totalPneus = previsoes.reduce((a, p) => a + p.itens.reduce((s, it) => s + (it.quantidade || 0), 0), 0);

      const chegadaTxt = de && ate ? `de ${formatDateBR(de)} até ${formatDateBR(ate)}` : de ? `a partir de ${formatDateBR(de)}` : `até ${formatDateBR(ate)}`;
      const subtitulo = `Situação em ${formatDateBR(todayISO())} · Visualização: ${agrupar === "medida" ? "por medida" : "por processo"}`
        + (temPeriodo ? ` · Chegada ${chegadaTxt}` : "");
      const resumoBase = [{ label: "Status incluídos", value: statusResumo(statusEscolhidos) }];

      if (agrupar === "medida") {
        // 1 grupo por código; dentro dele, 1 linha por processo (mesmo código repetido no processo soma)
        const porCodigo = {};
        previsoes.forEach(p => p.itens.forEach(it => {
          const g = porCodigo[it.codigo] || (porCodigo[it.codigo] = { codigo: it.codigo, total: 0, processos: new Map() });
          const q = it.quantidade || 0;
          g.total += q;
          const ja = g.processos.get(p.id);
          if (ja) ja.qtd += q; else g.processos.set(p.id, { p, qtd: q });
        }));
        const grupos = Object.values(porCodigo).sort((a, b) => a.codigo.localeCompare(b.codigo));
        const columns = [
          { key: "codigo", label: "Código", merge: true, mono: true, width: 48 },
          { key: "medida", label: "Medida", merge: true, width: 190 },
          { key: "total", label: "Total a chegar", numeric: true, merge: true, excelFirstOnly: true, width: 56 },
          { key: "processo", label: "Processo", mono: true, width: 62 },
          { key: "qtd", label: "Qtd.", numeric: true, width: 38 },
          { key: "chegada", label: "Chegada", width: 62 },
          { key: "status", label: "Status", width: 227 }
        ];
        const rows = grupos.flatMap(g => [...g.processos.values()].map(({ p, qtd }) => ({
          grupo: g.codigo, codigo: g.codigo, medida: medidaDe(g.codigo), total: g.total,
          processo: p.numeroProcesso, qtd, chegada: dataTxt(p), status: p.status
        })));
        const processosIncluidos = new Set(grupos.flatMap(g => [...g.processos.keys()])).size;
        const summaryLines = [
          ...resumoBase,
          { label: "Medidas incluídas", value: fmt(grupos.length) },
          { label: "Processos incluídos", value: fmt(processosIncluidos) },
          { label: "Total de pneus a chegar", value: fmt(totalPneus) + " un.", total: true }
        ];
        return { columns, rows, summaryLines, subtitulo, grupoBorda: true };
      }

      // por processo: 1 linha por medida do processo; as colunas do processo são mescladas
      const columns = [
        { key: "processo", label: "Processo", merge: true, mono: true, width: 62 },
        { key: "status", label: "Status", merge: true, width: 84 },
        { key: "dtc", label: "DTC", merge: true, width: 32 },
        { key: "chegada", label: "Chegada", merge: true, width: 62 },
        { key: "containers", label: "Contêineres", labelPdf: "Cont.", numeric: true, merge: true, excelFirstOnly: true, width: 36 },
        { key: "representantes", label: "Representantes", labelPdf: "Repres.", merge: true, width: 52 },
        { key: "codigo", label: "Código", mono: true, width: 48 },
        { key: "medida", label: "Medida", small: true, width: 176 },
        { key: "qtd", label: "Qtd.", numeric: true, width: 38 },
        { key: "obs", label: "Obs.", merge: true, width: 93 }
      ];
      const rows = previsoes.flatMap(p => {
        const base = {
          grupo: p.id, processo: p.numeroProcesso, status: p.status, dtc: p.dtc ? "Sim" : "", chegada: dataTxt(p),
          containers: p.quantidadeContainers, representantes: (p.representantes || []).join(", "), obs: p.obs || ""
        };
        const itens = p.itens.length ? p.itens : [null]; // processo sem medida lançada ainda aparece, com a linha em branco
        return itens.map(it => ({
          ...base,
          codigo: it ? it.codigo : "", medida: it ? medidaDe(it.codigo) : "", qtd: it ? (it.quantidade || 0) : null
        }));
      });
      const summaryLines = [
        ...resumoBase,
        { label: "Processos incluídos", value: fmt(previsoes.length) },
        { label: "Total de pneus a chegar", value: fmt(totalPneus) + " un.", total: true }
      ];
      return { columns, rows, summaryLines, subtitulo };
    }
  },
  frete: {
    title: "Relatório de Frete",
    hasDateRange: true,
    // "agrupar" aqui é a "Visualização" (reaproveita o mesmo mecanismo do
    // <select class="report-agrupar"> que o Estoque já usa) -- "" = visão
    // geral, "pedido" = 1 linha por cotação, "transportadora" = agrupado.
    build(de, ate, filtro, codigos, agrupar) {
      // filtro "Só contratados" (select "Pedidos" do card): vale pra Visão geral e Por pedido.
      // Por transportadora ignora -- restringir só a pedidos contratados inflaria a taxa de contratação.
      const soContratados = filtro === "contratados";
      // Visão geral e Por transportadora: o valor do frete é o LANÇADO NA VENDA (o mesmo que o
      // Dashboard soma). A cotação contratada só vira valor enquanto a venda ainda não existe.
      // A data que vale pro período é a da venda quando há (mesmo critério do Dashboard, que
      // filtra o mês pela venda); sem venda, a da cotação.
      const { mapa: ligacoes, usadas: vendasLigadas } = ligarCotacoesAVendas();
      const itens = state.fretes.map(f => {
        const lig = ligacoes.get(f.id) || { vendas: [], duplicada: false };
        const contratada = cotacaoContratada(f);
        const temVenda = lig.vendas.length > 0;
        const freteVenda = lig.vendas.reduce((a, v) => a + (v.valorFrete || 0), 0);
        const dataRef = temVenda ? lig.vendas.map(v => v.data).sort()[0] : f.data;
        return { f, lig, contratada, temVenda, freteVenda, dataRef };
      }).filter(i => !(de && i.dataRef < de) && !(ate && i.dataRef > ate))
        .sort((a, b) => a.dataRef.localeCompare(b.dataRef));
      const pct = (valor, base) => valor != null && base ? (valor / base * 100).toFixed(1).replace(".", ",") + "%" : "—";

      // Estado: a UF digitada na localidade ("Belo Horizonte/MG"); sem ela, o estado do cliente da venda ligada
      const ufDe = f => {
        const m = (f.localidade || "").toUpperCase().match(/(?:^|[\s\/\-,])([A-Z]{2})\s*$/);
        if (m && UF_LIST.includes(m[1])) return m[1];
        const lig = ligacoes.get(f.id);
        const cli = lig && lig.vendas.length ? getCliente(lig.vendas[0].cliente) : null;
        return (cli && cli.estado) || "";
      };

      if (agrupar === "pedido") {
        const columns = [
          { key: "pedido", label: "Pedido" },
          { key: "data", label: "Data" },
          { key: "estado", label: "Estado" },
          { key: "transportadora", label: "Transportadora" },
          { key: "valor", label: "Valor do frete", money: true },
          { key: "pct", label: "% sobre a NF" }
        ];
        const rows = [];
        // mesmo critério de data das outras visualizações (data da venda; da cotação se ainda sem venda)
        const itensPedido = soContratados ? itens.filter(i => i.contratada) : itens;
        itensPedido.forEach(({ f, dataRef }) => {
          // "Só contratados": só a linha da cotação contratada; "Todos": todas as cotações do pedido
          const cotacoes = soContratados ? (f.cotacoes || []).filter(c => c.id === f.contratadaId) : (f.cotacoes || []);
          const estado = ufDe(f);
          const min = cotacoes.length ? Math.min(...cotacoes.map(c => c.valorFrete)) : null;
          cotacoes.forEach(c => {
            const marcadores = [];
            if (cotacoes.length > 1 && c.valorFrete === min) marcadores.push("mais barata"); // cotação única não é "a mais barata"
            if (c.id === f.contratadaId) marcadores.push("contratada");
            rows.push({
              pedido: f.referencia, data: formatDateBR(dataRef), estado,
              transportadora: c.transportadora + (marcadores.length ? ` (${marcadores.join(", ")})` : ""),
              valor: c.valorFrete,
              pct: f.valorNF ? (c.valorFrete / f.valorNF * 100).toFixed(1).replace(".", ",") + "%" : "—"
            });
          });
        });
        const pedidosUnicos = new Set(itensPedido.map(i => i.f.referencia)).size;
        const totalContratado = itensPedido.reduce((a, { f }) => {
          const c = (f.cotacoes || []).find(x => x.id === f.contratadaId);
          return a + (c ? c.valorFrete : 0);
        }, 0);
        const summaryLines = [
          { label: "Critério de data do período", value: "data da venda (da cotação, se ainda sem venda)" },
          ...(soContratados ? [{ label: "Filtro", value: "só pedidos contratados" }] : []),
          { label: soContratados ? "Cotações contratadas no período" : "Cotações no período", value: fmt(rows.length) },
          { label: "Pedidos únicos", value: fmt(pedidosUnicos) },
          { label: "Valor total cotado (contratadas)", value: formatMoney(totalContratado), total: true }
        ];
        return { columns, rows, summaryLines };
      }

      if (agrupar === "transportadora") {
        const agg = {};
        itens.forEach(({ f, lig, temVenda, freteVenda }) => (f.cotacoes || []).forEach(c => {
          // "Braspress", "BRASPRESS" e "Braspress " são a mesma transportadora; o nome exibido é a 1ª grafia vista
          const nome = (c.transportadora || "").trim().replace(/\s+/g, " ") || "(sem nome)";
          const key = nome.toUpperCase();
          if (!agg[key]) agg[key] = { nome, cotacoes: 0, vitorias: 0, valorTotal: 0 };
          agg[key].cotacoes++;
          if (c.id === f.contratadaId) {
            agg[key].vitorias++;
            // venda quando existe; cotação duplicada não soma (a venda já entrou pela outra)
            agg[key].valorTotal += lig.duplicada ? 0 : (temVenda ? freteVenda : c.valorFrete);
          }
        }));
        const columns = [
          { key: "transportadora", label: "Transportadora" },
          { key: "cotacoes", label: "Cotações recebidas", numeric: true },
          { key: "vitorias", label: "Vezes contratada", numeric: true },
          { key: "taxa", label: "Taxa de contratação" },
          { key: "valorTotal", label: "Valor total do frete", money: true }
        ];
        const rows = Object.entries(agg)
          .sort((a, b) => b[1].vitorias - a[1].vitorias || b[1].cotacoes - a[1].cotacoes)
          .map(([, d]) => ({
            transportadora: d.nome, cotacoes: d.cotacoes, vitorias: d.vitorias,
            taxa: d.cotacoes ? Math.round(d.vitorias / d.cotacoes * 100) + "%" : "0%",
            valorTotal: d.valorTotal
          }));
        const maisCotada = rows.length ? rows.slice().sort((a, b) => b.cotacoes - a.cotacoes)[0] : null;
        const maisContratada = rows.find(r => r.vitorias > 0) || null; // já vem ordenado por vitórias
        const summaryLines = [
          { label: "Critério do valor", value: "frete lançado na venda (cotação, se ainda sem venda)" },
          ...(soContratados ? [{ label: "Filtro 'só contratados'", value: "não se aplica a esta visão (todos os pedidos entram)" }] : []),
          { label: "Transportadoras no período", value: fmt(rows.length) },
          ...(maisCotada ? [{ label: "Mais cotada", value: `${maisCotada.transportadora} (${maisCotada.cotacoes}x)` }] : []),
          ...(maisContratada ? [{ label: "Mais contratada", value: `${maisContratada.transportadora} (${maisContratada.vitorias}x)`, total: true }] : [])
        ];
        return { columns, rows, summaryLines };
      }

      // visão geral -- padrão, 1 linha por pedido
      const columns = [
        { key: "pedido", label: "Pedido" },
        { key: "data", label: "Data" },
        { key: "destino", label: "Destino" },
        { key: "estado", label: "Estado" },
        { key: "valorNF", label: "Valor NF", money: true },
        { key: "transportadora", label: "Transportadora" },
        { key: "cotado", label: "Frete cotado", money: true },
        { key: "valorFrete", label: "Frete na venda", money: true },
        { key: "pct", label: "% sobre a NF" },
        { key: "status", label: "Status" }
      ];
      const itensVisao = soContratados ? itens.filter(i => i.contratada) : itens;
      const rows = itensVisao.map(({ f, lig, contratada, temVenda, freteVenda, dataRef }) => {
        const cotado = contratada ? contratada.valorFrete : null;
        const valor = contratada && temVenda ? freteVenda : null;
        let status = "Aguardando decisão";
        if (contratada) {
          if (lig.duplicada) status = "Cotação duplicada (a venda já está ligada a outra cotação)";
          else if (!temVenda) status = "Contratado — sem venda ainda";
          else status = Math.abs(freteVenda - cotado) > 0.005 ? "Com venda — frete diferente do cotado" : "Com venda";
        }
        return {
          pedido: f.referencia, data: formatDateBR(dataRef),
          destino: [f.localidade, f.cep].filter(Boolean).join(" · ") || "—",
          estado: ufDe(f),
          valorNF: f.valorNF,
          transportadora: contratada ? contratada.transportadora : "—",
          cotado, valorFrete: valor, pct: pct(valor, f.valorNF), status
        };
      });
      const comVenda = itensVisao.filter(i => i.contratada && i.temVenda).length;
      const semVenda = itensVisao.filter(i => i.contratada && !i.temVenda && !i.lig.duplicada);
      const duplicadas = itensVisao.filter(i => i.contratada && i.lig.duplicada).length;
      // Totais calculados direto das vendas do período (data da venda) -- é exatamente a conta
      // do Dashboard ("Custo de frete"), então os dois números batem.
      const vendasPeriodo = filtrarPorPeriodo(state.vendas, de, ate);
      const soma = lista => lista.reduce((a, v) => a + (v.valorFrete || 0), 0);
      const freteComCotacao = soma(vendasPeriodo.filter(v => vendasLigadas.has(v.id)));
      const vendasSemCotacao = vendasPeriodo.filter(v => !vendasLigadas.has(v.id) && (v.valorFrete || 0) > 0);
      const summaryLines = [
        { label: "Critério de data do período", value: "data da venda (da cotação, se ainda sem venda)" },
        ...(soContratados ? [{ label: "Filtro", value: "só pedidos contratados" }] : []),
        { label: "Pedidos no período", value: fmt(itensVisao.length) },
        { label: "Com venda lançada", value: fmt(comVenda) },
        { label: "Contratados, ainda sem venda", value: `${fmt(semVenda.length)} (${formatMoney(semVenda.reduce((a, i) => a + i.contratada.valorFrete, 0))} cotados)` },
        ...(soContratados ? [] : [{ label: "Aguardando decisão", value: fmt(itens.filter(i => !i.contratada).length) }]),
        ...(duplicadas ? [{ label: "Cotações duplicadas", value: fmt(duplicadas) }] : []),
        { label: "Frete de vendas com cotação contratada", value: formatMoney(freteComCotacao) },
        { label: "Frete de vendas sem cotação", value: `${formatMoney(soma(vendasSemCotacao))} (${fmt(vendasSemCotacao.length)} ${vendasSemCotacao.length === 1 ? "venda" : "vendas"})` },
        { label: "Total de frete lançado nas vendas (igual ao Dashboard)", value: formatMoney(freteComCotacao + soma(vendasSemCotacao)), total: true }
      ];
      return { columns, rows, summaryLines };
    }
  },
  precos: {
    title: "Relatório de Preço",
    hasDateRange: false,
    noLogo: true, // pra poder repassar a clientes sem a marca Torun aparecer
    build(de, ate, tipoCliente, codigos, agrupar, condicao, regiao) {
      // o cartão não tem "agrupar": o select .report-agrupar dele é a tabela de frete (CIF/FOB), que chega aqui
      const frete = agrupar === "FOB" ? "FOB" : FRETE_PADRAO;
      const columns = [
        { key: "codigo", label: "Código" },
        { key: "medida", label: "Medida" },
        { key: "saldo", label: "Quantidade", numeric: true },
        { key: "preco", label: "Preço", money: true }
      ];
      const tipo = tipoCliente || "CONSUMO";
      const cond = condicao || "A VISTA";
      if (!regiao) {
        return { columns, rows: [], summaryLines: [{ label: "Atenção", value: "Escolha uma região pra gerar o relatório." }] };
      }
      const produtos = listEstoque().slice().sort((a, b) => a.codigo.localeCompare(b.codigo));
      if (regiao === "TODAS") {
        // uma coluna de preço por região do tipo de cliente; entra quem tem preço em pelo menos uma
        const regioes = regioesDoTipo(tipo);
        const colunas = [
          { key: "codigo", label: "Código", width: 13 },
          { key: "medida", label: "Medida", width: 19 },
          { key: "saldo", label: "Quantidade", labelPdf: "Qtd", numeric: true, width: 7 },
          ...regioes.map((r, i) => ({ key: "preco" + i, label: r, money: true, width: 12.5 }))
        ];
        const linhas = produtos.map(p => {
          const linha = { codigo: p.codigo, medida: p.medida, saldo: p.saldo };
          regioes.forEach((r, i) => { linha["preco" + i] = getPrecoProduto(p.codigo, r, tipo, cond, frete); });
          return linha;
        }).filter(l => regioes.some((r, i) => l["preco" + i] !== null));
        return {
          columns: colunas,
          rows: linhas,
          summaryLines: [
            { label: "Tabela de frete", value: frete },
            { label: "Tipo de cliente", value: TIPO_CLIENTE_LABEL[tipo] || tipo },
            { label: "Condição de pagamento", value: cond },
            { label: "Região", value: "Todas" },
            { label: "Produtos incluídos", value: fmt(linhas.length), total: true }
          ]
        };
      }
      // só entra na lista quem tem preço cadastrado pra essa combinação exata --
      // uma linha sem preço não serve pra uma lista de preços.
      const rows = produtos
        .map(p => ({ codigo: p.codigo, medida: p.medida, saldo: p.saldo, preco: getPrecoProduto(p.codigo, regiao, tipo, cond, frete) }))
        .filter(r => r.preco !== null);
      const summaryLines = [
        { label: "Tabela de frete", value: frete },
        { label: "Tipo de cliente", value: TIPO_CLIENTE_LABEL[tipo] || tipo },
        { label: "Condição de pagamento", value: cond },
        { label: "Região", value: regiao },
        { label: "Produtos incluídos", value: fmt(rows.length), total: true }
      ];
      return { columns, rows, summaryLines };
    }
  }
};

// relatórios do Sem Venda (semvenda-relatorios.js, carregado antes deste arquivo)
if (typeof SV_REPORT_DEFS !== "undefined") Object.assign(REPORT_DEFS, SV_REPORT_DEFS);

function buildReportPrintHtml(def, de, ate, data) {
  const { rows, summaryLines } = data;
  // colunas "soExcel" não entram no PDF (o Excel/CSV usa todas)
  const columns = data.columns.filter(c => !c.soExcel);
  // o relatório pode trazer o próprio subtítulo (ex.: Estoque previsto, cujo período é de chegada)
  const periodoTxt = data.subtitulo || (def.hasDateRange
    ? `Período: ${de ? formatDateBR(de) : "início"} até ${ate ? formatDateBR(ate) : "hoje"}`
    : `Situação em ${formatDateBR(todayISO())}`);

  const theadHtml = columns.map(c => `<th${c.numeric || c.money ? ' style="text-align:right;"' : ""}>${escapeHtml(c.labelPdf || c.label)}</th>`).join("");

  // "width" nas colunas (peso relativo) liga o layout fixo, pra uma tabela larga caber na página A4
  const larguraTotal = columns.reduce((a, c) => a + (c.width || 0), 0);
  const temLargura = columns.every(c => c.width);
  const colgroupHtml = temLargura
    ? `<colgroup>${columns.map(c => `<col style="width:${(c.width / larguraTotal * 100).toFixed(2)}%">`).join("")}</colgroup>`
    : "";

  const celulaHtml = (c, r, rowspan) => {
    let val = r[c.key];
    const span = rowspan > 1 ? ` rowspan="${rowspan}"` : "";
    if (c.list) {
      const conteudo = Array.isArray(val) && val.length ? val.map(escapeHtml).join("<br>") : "—";
      return `<td class="list-cell"${span}>${conteudo}</td>`;
    }
    // o PDF sai P&B: valor negativo (ex.: disponível acima do limite) e célula marcada em _negrito vão em negrito
    const destaque = (c.money && typeof val === "number" && val < 0) || !!(r._negrito && r._negrito[c.key]);
    if (val === undefined || val === null || val === "") val = "—";
    else if (c.money) val = formatMoney(val);
    else if (c.numeric) val = fmt(val);
    const classes = [c.numeric || c.money ? "num" : "", c.mono ? "mono" : "", c.small ? "m" : "", destaque ? "neg" : ""].filter(Boolean).join(" ");
    return `<td class="${classes}"${span}>${escapeHtml(val)}</td>`;
  };

  // linhas com "grupo" + colunas com "merge": a célula mesclada ocupa todas as linhas do mesmo grupo,
  // e cada grupo vira um <tbody> próprio (o navegador não corta um grupo ao meio entre duas páginas)
  const agrupado = columns.some(c => c.merge) && rows.some(r => r.grupo !== undefined);
  let tbodyHtml;
  if (!rows.length) {
    tbodyHtml = `<tbody><tr><td colspan="${columns.length}" style="text-align:center;color:#888;">Nenhum dado encontrado.</td></tr></tbody>`;
  } else if (agrupado) {
    const grupos = [];
    rows.forEach((r, i) => {
      if (i > 0 && r.grupo === rows[i - 1].grupo) grupos[grupos.length - 1].push(r);
      else grupos.push([r]);
    });
    tbodyHtml = grupos.map(g => `<tbody class="grupo${data.grupoLongo ? " longo" : ""}">${g.map((r, i) =>
      `<tr${i === 0 && data.grupoBorda ? ' class="gi"' : ""}>${columns.map(c =>
        c.merge ? (i === 0 ? celulaHtml(c, r, g.length) : "") : celulaHtml(c, r, 1)
      ).join("")}</tr>`
    ).join("")}</tbody>`).join("");
  } else {
    // linha-título de grupo (só no PDF): nome do grupo à esquerda e o total à direita, ocupando a largura toda
    tbodyHtml = `<tbody>${rows.map(r => r._titulo !== undefined
      ? `<tr class="tipo-titulo"><td colspan="${columns.length - 1}">${escapeHtml(r._titulo)}</td><td class="num">${escapeHtml(r._tituloValor || "")}</td></tr>`
      : `<tr>${columns.map(c => celulaHtml(c, r, 1)).join("")}</tr>`).join("")}</tbody>`;
  }

  const summaryHtml = summaryLines.map(s => `
    <div class="print-report-summary-row ${s.total ? "total" : ""}">
      <span>${escapeHtml(s.label)}</span><span>${escapeHtml(s.value)}</span>
    </div>
  `).join("");

  return `
    <div class="print-report">
      <div class="print-report-header">
        ${def.noLogo ? "" : `<img src="assets/logo-light.png" class="print-report-logo" alt="Torun Pneus">`}
        <div class="print-report-meta">
          <h1>${escapeHtml(def.title)}</h1>
          <div class="print-report-sub">${escapeHtml(periodoTxt)}</div>
          <div class="print-report-sub">Gerado em ${formatDateBR(todayISO())} às ${new Date().toLocaleTimeString("pt-BR")}</div>
        </div>
      </div>
      <table class="print-report-table${temLargura ? " fixed" : ""}">
        ${colgroupHtml}
        <thead><tr>${theadHtml}</tr></thead>
        ${tbodyHtml}
      </table>
      <div class="print-report-summary${data.summaryLarga ? " wide" : ""}">${summaryHtml}</div>
    </div>
  `;
}

function limparImpressaoRelatorio() {
  document.body.classList.remove("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = "";
}

// Cada relatório do Varejo segue a permissão da tela de onde vêm os dados: quem não abre a tela também não gera o relatório
// (nem pelo cartão em Relatórios, nem pelos atalhos de dentro das telas).
const RELATORIO_TELA = {
  faturamento: "faturamento", equipe: "faturamento", estoque: "estoque", movimentacoes: "movimentacoes", previsto: "previsto",
  frete: "fretes", precos: "catalogo", credito: "limitecredito", inativos: "clientes",
  svEstoque: "sv-estoque", svPrevisto: "sv-previsto", svReservasVendas: "sv-reserva"
};
const RELATORIO_TELA_NOME = {
  faturamento: "Faturamento", estoque: "Estoque", movimentacoes: "Movimentações", previsto: "Estoque Previsto",
  fretes: "Fretes", catalogo: "Catálogo", limitecredito: "Limite de Crédito", clientes: "Clientes",
  "sv-estoque": "Estoque do Sem Venda", "sv-previsto": "Estoque Previsto do Sem Venda", "sv-reserva": "Reserva do Sem Venda"
};
function relatorioPermitido(reportKey) {
  const tela = RELATORIO_TELA[reportKey];
  if (tela && !viewPermitida(tela)) { toast(`Você não tem acesso a ${RELATORIO_TELA_NOME[tela]}, então não pode gerar este relatório.`); return false; }
  return true;
}

function gerarRelatorioPDF(reportKey, de, ate, filtro, codigo, agrupar, filtro2, filtro3) {
  if (!relatorioPermitido(reportKey)) return;
  const def = REPORT_DEFS[reportKey];
  const data = def.build(de, ate, filtro, codigo, agrupar, filtro2, filtro3);
  // mesma classe do Catálogo/Romaneio -- sem ela o app (escondido só com visibility:hidden)
  // continua ocupando espaço na paginação: sai página em branco extra E o navegador não
  // reconhece o @page relatorio (o cabeçalho com data/título da aba volta a aparecer).
  document.body.classList.add("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = buildReportPrintHtml(def, de, ate, data);
  window.addEventListener("afterprint", limparImpressaoRelatorio, { once: true });
  window.print();
}

function gerarRelatorioExcel(reportKey, de, ate, filtro, codigo, agrupar, filtro2, filtro3) {
  if (!relatorioPermitido(reportKey)) return;
  const def = REPORT_DEFS[reportKey];
  const { columns, rows: todas } = def.build(de, ate, filtro, codigo, agrupar, filtro2, filtro3);
  const rows = todas.filter(r => !r._soPdf); // linhas-título de grupo existem só no PDF

  // A versão livre do SheetJS não escreve estilo de célula (sem isso, "Wrap Text"
  // não dá pra ligar via código -- confirmado testando: o estilo simplesmente não
  // persiste no arquivo gerado). Uma célula só com "\n" no meio de 10 itens fica
  // ilegível até o usuário ligar Wrap Text na mão. Solução mais robusta pro Excel
  // (e mais correta como planilha, dá pra filtrar/ordenar por item): quando a
  // coluna é uma lista, quebra em uma linha por item, repetindo o resto -- em vez
  // de confiar em quebra de linha dentro da célula.
  const colunaLista = columns.find(c => c.list);
  const linhas = colunaLista
    ? rows.flatMap(r => {
        const itens = Array.isArray(r[colunaLista.key]) && r[colunaLista.key].length ? r[colunaLista.key] : [""];
        return itens.map(item => ({ ...r, [colunaLista.key]: item }));
      })
    : rows;

  // coluna "excelFirstOnly" (ex.: contêineres, total a chegar): só a 1ª linha de cada grupo leva o valor,
  // senão quem soma a coluna na planilha conta o mesmo número várias vezes
  const primeiraDoGrupo = (r, i) => i === 0 || r.grupo === undefined || r.grupo !== linhas[i - 1].grupo;
  const wsData = [columns.map(c => c.label)].concat(linhas.map((r, i) => columns.map(c => (c.excelFirstOnly && !primeiraDoGrupo(r, i)) ? "" : (r[c.key] ?? ""))));
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, def.title.replace("Relatório de ", "").slice(0, 31));
  XLSX.writeFile(wb, `${def.title.replace(/\s+/g, "_")}_${todayISO()}.xlsx`);
}

// ";" como separador (não ",") pra abrir certo no Excel em pt-BR, que já usa "," como
// separador decimal -- confunde os dois se o separador de campo também for vírgula.
function csvEscape(val) {
  const s = String(val ?? "");
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function gerarRelatorioCSV(reportKey, de, ate, filtro, codigo, agrupar, filtro2, filtro3) {
  if (!relatorioPermitido(reportKey)) return;
  const def = REPORT_DEFS[reportKey];
  const { columns, rows } = def.build(de, ate, filtro, codigo, agrupar, filtro2, filtro3);
  const linhas = [columns.map(c => csvEscape(c.label)).join(";")];
  rows.filter(r => !r._soPdf).forEach(r => {
    linhas.push(columns.map(c => {
      let val = r[c.key];
      if (c.list) val = Array.isArray(val) ? val.join(" | ") : "";
      else if ((c.money || c.numeric) && val != null) val = String(val).replace(".", ",");
      return csvEscape(val);
    }).join(";"));
  });
  // BOM (﻿) pro Excel reconhecer UTF-8 e não estragar os acentos.
  const blob = new Blob(["﻿" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${def.title.replace(/\s+/g, "_")}_${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Relatório "Comissão por equipe": equipes e pré-postos vêm de equipes_para_venda() (sql/equipes_comissao.sql)
function equipesDoRelatorio() {
  const mapa = new Map();
  equipesVenda.forEach(p => {
    if (!mapa.has(p.chefe_user_id)) mapa.set(p.chefe_user_id, { id: p.chefe_user_id, nome: p.chefe_nome, nomes: [], pre: [] });
    const e = mapa.get(p.chefe_user_id);
    if (p.papel === "lider") e.nomes = p.pessoa_nomes || [];
    else e.pre.push({ nome: p.pessoa_nome, nomes: p.pessoa_nomes || [] });
  });
  return Array.from(mapa.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
function populateReportEquipe() {
  const selE = document.getElementById("reportEqEquipe"), selP = document.getElementById("reportEqPrePosto");
  if (!selE || !selP) return;
  const eq = equipesDoRelatorio();
  const atualE = selE.value, atualP = selP.value;
  selE.innerHTML = '<option value="">Todas as equipes</option>' + eq.map(e => `<option value="${escapeAttr(e.id)}">${escapeHtml(e.nome)}</option>`).join("");
  if (eq.some(e => e.id === atualE)) selE.value = atualE;
  const pre = (selE.value ? eq.filter(e => e.id === selE.value) : eq).flatMap(e => e.pre);
  selP.innerHTML = '<option value="">Todos</option>' + pre.map(p => `<option value="${escapeAttr(p.nome)}">${escapeHtml(p.nome)}</option>`).join("");
  if (pre.some(p => p.nome === atualP)) selP.value = atualP;
}
function populateReportFatVendedor() {
  const sel = document.getElementById("reportFatVendedor");
  const atual = sel.value;
  const vendedores = nomesSemDuplicados(state.vendas.flatMap(v => participantesVenda(v).map(p => p.nome)).filter(Boolean), state.representantes || []);
  sel.innerHTML = `<option value="">Todos os representantes</option>` + opcoesVendedorHtml(vendedores);
  if (vendedores.includes(atual)) sel.value = atual;
}

function populateReportFatEstado() {
  const sel = document.getElementById("reportFatEstado");
  const atual = sel.value;
  // estado não é campo da venda -- vem do cadastro do cliente, mesma lógica já
  // usada em "Faturamento e frete por estado" (getCliente(v.cliente).estado).
  const estados = Array.from(new Set(state.vendas.map(v => {
    const cli = getCliente(v.cliente);
    return cli && cli.estado;
  }).filter(Boolean))).sort();
  sel.innerHTML = `<option value="">Todos os estados</option>` + estados.map(uf => `<option value="${escapeAttr(uf)}">${escapeHtml(uf)}</option>`).join("");
  if (estados.includes(atual)) sel.value = atual;
}

// opções de Estado (cadastro dos clientes) e de Vendedor (nome que aparece nas vendas) dos
// relatórios de crédito e de clientes parados -- repopula a cada geração, pra pegar cliente
// ou venda nova sem precisar recarregar a página
function populateReportCreditoInativos() {
  const preencher = (id, vazio, valores, ehVendedor) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const atual = sel.value;
    sel.innerHTML = `<option value="">${vazio}</option>` + (ehVendedor ? opcoesVendedorHtml(valores)
      : valores.map(v => `<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join(""));
    if (valores.includes(atual)) sel.value = atual;
  };
  const estados = Array.from(new Set(state.clientes.map(c => c.estado).filter(Boolean))).sort();
  const vendedores = nomesSemDuplicados(state.vendas.flatMap(v => participantesVenda(v).map(p => p.nome)).filter(Boolean), state.representantes || []);
  preencher("reportCredEstado", "Todos os estados", estados);
  preencher("reportInatEstado", "Todos os estados", estados);
  preencher("reportInatVendedor", "Todos os representantes", vendedores, true);
}

function initRelatorios() {
  populateReportFatVendedor();
  populateReportEquipe();
  const selEqRel = document.getElementById("reportEqEquipe");
  if (selEqRel) selEqRel.addEventListener("change", () => { document.getElementById("reportEqPrePosto").value = ""; populateReportEquipe(); });
  populateReportFatEstado();
  populateReportCreditoInativos();
  // atalhos dentro das telas Limite de Crédito e Clientes: mesmo relatório, opções padrão
  // (quem não tem a tela Relatórios, como o financeiro, gera de onde já trabalha)
  const atalho = (idBotao, reportKey) => {
    const btn = document.getElementById(idBotao);
    if (btn) btn.addEventListener("click", () => gerarRelatorioPDF(reportKey, null, null, "", null, "", "", reportKey === "credito" ? false : ""));
  };
  atalho("btnRelatorioCredito", "credito");
  atalho("btnRelatorioInativos", "inativos");
  document.querySelectorAll(".report-card").forEach(card => {
    const reportKey = card.dataset.report;
    const deInput = card.querySelector(".report-de");
    const ateInput = card.querySelector(".report-ate");
    const filtroInput = card.querySelector(".report-filtro");
    const filtro2Input = card.querySelector(".report-filtro2");
    const filtro3Input = card.querySelector(".report-filtro3");
    const agruparInput = card.querySelector(".report-agrupar");
    const temCodigos = !!card.querySelector(".report-codigo-lista");
    const temMarcas = !!card.querySelector(".report-marca-lista");
    const temStatus = !!card.querySelector(".report-status-lista");
    // no cartão com filtro de marca (ou de status), o 2º filtro é a lista escolhida; nos outros, o select (ex: Estado)
    const filtro2Valor = () => temMarcas ? relatorioMarcasSelecionadas(card) : (temStatus && !statusNoFiltro3) ? relatorioStatusSelecionados(card) : (filtro2Input ? filtro2Input.value : null);
    // "Relatório de Preço" precisa de uma região escolhida pra saber qual preço
    // mostrar -- sem isso o relatório sairia vazio, então barra antes de gerar.
    const validoPraGerar = () => {
      if (reportKey === "precos" && !filtro3Input.value) { toast("Escolha uma região."); return false; }
      if (temStatus && relatorioStatusSelecionados(card).length === 0) { toast("Escolha ao menos um status."); return false; }      return true;
    };
    // o 3º filtro é um select na maioria dos cartões; no de crédito é uma caixa de seleção (true/false)
    // cartão do Sem Venda: o filtro de status é a lista de caixas e entra como 3º filtro (o 2º é o armazém)
    const statusNoFiltro3 = temStatus && !!card.dataset.statusSv;
    const filtro3Valor = () => statusNoFiltro3 ? relatorioStatusSelecionados(card) : filtro3Input ? (filtro3Input.type === "checkbox" ? filtro3Input.checked : filtro3Input.value) : null;
    const atualizarOpcoes = () => {
      if (reportKey === "equipe") populateReportEquipe();
      if (reportKey === "faturamento") { populateReportFatVendedor(); populateReportFatEstado(); } // pega vendedor/estado novo, se houve venda desde o init
      if (reportKey === "credito" || reportKey === "inativos") populateReportCreditoInativos();
    };
    const btnPdf = card.querySelector(".report-btn-pdf");
    const btnExcel = card.querySelector(".report-btn-excel");
    const btnCsv = card.querySelector(".report-btn-csv");
    if (btnPdf) btnPdf.addEventListener("click", () => {
      atualizarOpcoes();
      if (!validoPraGerar()) return;
      const codigos = temCodigos ? relatorioCodigosSelecionados(card) : null;
      gerarRelatorioPDF(reportKey, deInput ? deInput.value : null, ateInput ? ateInput.value : null, filtroInput ? filtroInput.value : null, codigos, agruparInput ? agruparInput.value : null, filtro2Valor(), filtro3Valor());
    });
    if (btnExcel) btnExcel.addEventListener("click", () => {
      atualizarOpcoes();
      if (!validoPraGerar()) return;
      const codigos = temCodigos ? relatorioCodigosSelecionados(card) : null;
      gerarRelatorioExcel(reportKey, deInput ? deInput.value : null, ateInput ? ateInput.value : null, filtroInput ? filtroInput.value : null, codigos, agruparInput ? agruparInput.value : null, filtro2Valor(), filtro3Valor());
    });
    if (btnCsv) btnCsv.addEventListener("click", () => {
      if (!validoPraGerar()) return;
      const codigos = temCodigos ? relatorioCodigosSelecionados(card) : null;
      gerarRelatorioCSV(reportKey, deInput ? deInput.value : null, ateInput ? ateInput.value : null, filtroInput ? filtroInput.value : null, codigos, agruparInput ? agruparInput.value : null, filtro2Valor(), filtro3Valor());
    });
  });
  initRelatorioCodigoFiltros();
  initRelatorioMarcaFiltros();
  initRelatorioStatusFiltros();
}

function capturarGraficoParaImpressao(chart) {
  function lerCores() {
    const scales = chart.options.scales || {};
    const legend = chart.options.plugins && chart.options.plugins.legend;
    return {
      xTicks: scales.x && scales.x.ticks ? scales.x.ticks.color : undefined,
      xGrid: scales.x && scales.x.grid ? scales.x.grid.color : undefined,
      yTicks: scales.y && scales.y.ticks ? scales.y.ticks.color : undefined,
      yGrid: scales.y && scales.y.grid ? scales.y.grid.color : undefined,
      legend: legend && legend.labels ? legend.labels.color : undefined
    };
  }
  function aplicarCores(cores) {
    const scales = chart.options.scales || {};
    const legend = chart.options.plugins && chart.options.plugins.legend;
    if (scales.x && scales.x.ticks) scales.x.ticks.color = cores.xTicks;
    if (scales.x && scales.x.grid) scales.x.grid.color = cores.xGrid;
    if (scales.y && scales.y.ticks) scales.y.ticks.color = cores.yTicks;
    if (scales.y && scales.y.grid) scales.y.grid.color = cores.yGrid;
    if (legend && legend.labels) legend.labels.color = cores.legend;
  }

  const coresOriginais = lerCores();
  aplicarCores({ xTicks: "#333333", xGrid: "rgba(0,0,0,.15)", yTicks: "#333333", yGrid: "rgba(0,0,0,.15)", legend: "#333333" });
  chart.update("none");
  const imgData = chart.toBase64Image();

  aplicarCores(coresOriginais);
  chart.update("none");

  return imgData;
}

function buildDashPrintHtml(cardKey) {
  const def = DASH_CARD_DEFS.find(d => d.key === cardKey);
  const periodoTxt = dashPeriodo ? dashPeriodo.texto() : "";

  const cardEl = document.querySelector(`[data-dashcard="${cardKey}"]`);
  const canvas = cardEl.querySelector("canvas");
  let conteudoHtml;
  if (canvas && dashCharts[canvas.id]) {
    const imgHtml = `<img src="${capturarGraficoParaImpressao(dashCharts[canvas.id])}" class="print-dash-img">`;
    const spec = dashChartSpecs[canvas.id];
    let tabelaHtml = "";
    if (spec && spec.labels && spec.labels.length) {
      const valueIsMoney = !(spec.opts && spec.opts.valueIsMoney === false);
      const total = spec.data.reduce((a, v) => a + (v || 0), 0);
      const ehPercentual = !!(spec.opts && spec.opts.suffix === "%");
      const fmtPct = (n) => n.toFixed(1).replace(".", ",") + "%";
      const linhasHtml = spec.labels.map((lbl, i) => {
        const val = spec.data[i] || 0;
        // card que já é uma % (frete por estado): mostra a própria %, sem "% do total" (somar % não faz sentido)
        if (ehPercentual) return `<tr><td>${escapeHtml(lbl)}</td><td class="num">${fmtPct(val)}</td></tr>`;
        const pct = total ? (val / total * 100).toFixed(1) : "0.0";
        return `<tr><td>${escapeHtml(lbl)}</td><td class="num">${valueIsMoney ? formatMoney(val) : fmt(val)}</td><td class="num">${pct}%</td></tr>`;
      }).join("");
      const geralPct = spec.opts && spec.opts.mediaFixa !== null && spec.opts.mediaFixa !== undefined ? spec.opts.mediaFixa : null;
      tabelaHtml = ehPercentual ? `
        <table class="print-report-table" style="margin-top:18px;">
          <thead><tr><th>Estado</th><th style="text-align:right;">Frete ÷ faturamento</th></tr></thead>
          <tbody>${linhasHtml}</tbody>
        </table>
        ${geralPct !== null ? `<div class="print-report-summary"><div class="print-report-summary-row total"><span>Geral (frete total ÷ faturamento total)</span><span>${fmtPct(geralPct)}</span></div></div>` : ""}
      ` : `
        <table class="print-report-table" style="margin-top:18px;">
          <thead><tr><th>Categoria</th><th style="text-align:right;">Valor</th><th style="text-align:right;">%</th></tr></thead>
          <tbody>${linhasHtml}</tbody>
        </table>
        <div class="print-report-summary">
          <div class="print-report-summary-row total"><span>Total</span><span>${valueIsMoney ? formatMoney(total) : fmt(total)}</span></div>
        </div>
      `;
    }
    conteudoHtml = imgHtml + tabelaHtml;
  } else if (cardEl.querySelector(".dash-table")) {
    // Tabela com barra embutida (dashTableHtml()) -- sem canvas pra exportar como
    // imagem, então lê as linhas já renderizadas no DOM e monta uma tabela de
    // impressão comum, mesmo espírito do branch de stat-tile logo abaixo.
    const headers = Array.from(cardEl.querySelectorAll(".dash-table-head > *")).map(el => el.textContent);
    const linhasHtml = Array.from(cardEl.querySelectorAll(".dash-table-row")).map(rowEl => {
      const cols = Array.from(rowEl.children).map(colEl => {
        const barVal = colEl.querySelector(".col-bar-val");
        const texto = barVal ? barVal.textContent : colEl.textContent;
        const isNum = !colEl.classList.contains("col-name");
        return `<td${isNum ? ' class="num"' : ""}>${escapeHtml(texto)}</td>`;
      }).join("");
      return `<tr>${cols}</tr>`;
    }).join("");
    const headHtml = headers.map((h, i) => `<th${i > 0 ? ' style="text-align:right;"' : ""}>${escapeHtml(h)}</th>`).join("");
    conteudoHtml = `
      <table class="print-report-table" style="margin-top:8px;">
        <thead><tr>${headHtml}</tr></thead>
        <tbody>${linhasHtml}</tbody>
      </table>
    `;
  } else if (cardEl.querySelector(".dash-mapa-wrap")) {
    // mapa: é SVG puro, imprime direto sem precisar converter pra imagem
    // (mesmo mapa colorido que a pessoa está vendo na tela, clonado como está)
    const mapaHtml = cardEl.querySelector(".dash-mapa-wrap").outerHTML;
    const legendaEl = cardEl.querySelector(".dash-mapa-legenda");
    const footerEl = cardEl.querySelector(".dash-footer");
    conteudoHtml = `<div class="print-dash-mapa">${mapaHtml}${legendaEl ? legendaEl.outerHTML : ""}</div>${footerEl ? footerEl.outerHTML : ""}`;
  } else {
    const tiles = Array.from(cardEl.querySelectorAll(".dash-stat-tile"));
    conteudoHtml = `<div class="print-dash-stats">` + tiles.map(t => `
      <div class="print-dash-stat">
        <div class="lbl">${escapeHtml(t.querySelector(".lbl").textContent)}</div>
        <div class="val">${escapeHtml(t.querySelector(".val").textContent)}</div>
      </div>
    `).join("") + `</div>`;
  }

  return `
    <div class="print-report">
      <div class="print-report-header">
        <img src="assets/logo-light.png" class="print-report-logo" alt="Torun Pneus">
        <div class="print-report-meta">
          <h1>${escapeHtml(def.label)}</h1>
          <div class="print-report-sub">Período: ${escapeHtml(periodoTxt)}</div>
          <div class="print-report-sub">Gerado em ${formatDateBR(todayISO())} às ${new Date().toLocaleTimeString("pt-BR")}</div>
        </div>
      </div>
      ${conteudoHtml}
    </div>
  `;
}

function gerarPdfDashboard(cardKey) {
  const area = document.getElementById("reportPrintArea");
  document.body.classList.remove("imprimindo-doc"); // caso a impressão do catálogo/romaneio tenha sido interrompida
  area.innerHTML = buildDashPrintHtml(cardKey);
  const img = area.querySelector(".print-dash-img");
  if (img && !img.complete) {
    img.addEventListener("load", () => window.print(), { once: true });
    img.addEventListener("error", () => window.print(), { once: true });
  } else {
    window.print();
  }
}

function initDashPdfButtons() {
  document.querySelectorAll(".dash-pdf-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      gerarPdfDashboard(btn.dataset.dashpdf);
    });
  });
}

/* ---------------- histórico de alterações ---------------- */

const LOG_TABELA_LABEL = {
  movimentos: "Movimentações", produtos: "Produtos", fretes: "Fretes",
  clientes: "Clientes", vendas: "Vendas", previsoes: "Estoque previsto", entregas: "Status do Pedido",
  romaneios: "Coleta", rastreio_eventos: "Rastreio"
};
const LOG_ACAO_LABEL = { edicao: "Edição", exclusao: "Exclusão" };

async function renderHistorico() {
  const search = (document.getElementById("logSearch").value || "").trim().toLowerCase();
  const tabela = document.getElementById("logFiltroTabela").value;
  const acao = document.getElementById("logFiltroAcao").value;
  const de = document.getElementById("logDe").value;
  const ate = document.getElementById("logAte").value;
  const motivo = document.getElementById("logFiltroMotivo").value;
  const usuarioAtual = document.getElementById("logFiltroUsuario").value;

  let query = sb.from("log_alteracoes").select("*").order("created_at", { ascending: false }).limit(300);
  if (tabela !== "todos") query = query.eq("tabela", tabela);
  if (acao !== "todos") query = query.eq("acao", acao);
  if (de) query = query.gte("created_at", de);
  if (ate) query = query.lte("created_at", ate + "T23:59:59");
  if (motivo !== "todos") query = query.eq("motivo", motivo);
  // filtro de usuário agora vai pro banco também (antes só filtrava depois do
  // corte de 300 linhas -- se o usuário escolhido só tivesse edição mais
  // antiga que a 300ª linha mais recente, "Nenhum registro encontrado"
  // aparecia mesmo tendo registro de verdade, só que fora desse recorte;
  // achado em revisão). O dropdown continua populado só com quem apareceu
  // no recorte carregado -- limitação que já existia, não piorou.
  if (usuarioAtual !== "todos") query = query.eq("user_email", usuarioAtual);

  const { data, error } = await query;
  if (error) { toast("Erro ao carregar histórico: " + error.message); return; }

  let rows = data || [];
  const atingiuLimite = rows.length === 300;

  const usuarioSelect = document.getElementById("logFiltroUsuario");
  const usuariosUnicos = Array.from(new Set(rows.map(r => r.user_email).filter(Boolean))).sort();
  usuarioSelect.innerHTML = `<option value="todos">Todos os usuários</option>` +
    usuariosUnicos.map(u => `<option value="${escapeAttr(u)}">${escapeHtml(u)}</option>`).join("");
  usuarioSelect.value = usuariosUnicos.includes(usuarioAtual) ? usuarioAtual : "todos";

  const grupoMotivosReais = document.getElementById("logFiltroMotivoReais");
  if (grupoMotivosReais) {
    const motivosReais = Array.from(new Set(rows.map(r => r.motivo).filter(Boolean))).sort();
    grupoMotivosReais.innerHTML = motivosReais.map(m => `<option value="${escapeAttr(m)}">${escapeHtml(m)}</option>`).join("");
  }

  if (search) {
    rows = rows.filter(r => [r.descricao, r.motivo, r.user_email, r.tabela].join(" ").toLowerCase().includes(search));
  }

  const avisoLimite = document.getElementById("logAvisoLimite");
  if (avisoLimite) avisoLimite.style.display = atingiuLimite ? "" : "none";

  const tbody = document.getElementById("logTbody");
  const empty = document.getElementById("logEmpty");
  if (rows.length === 0) {
    tbody.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  tbody.innerHTML = rows.map(r => {
    const dt = new Date(r.created_at);
    const hora = dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    return `
      <tr>
        <td class="mono">${formatDateBR(r.created_at.slice(0, 10))} ${hora}</td>
        <td>${escapeHtml(r.user_email || "—")}</td>
        <td>${escapeHtml(LOG_TABELA_LABEL[r.tabela] || r.tabela)}</td>
        <td><span class="badge ${r.acao === "exclusao" ? "log-exclusao" : "log-edicao"}">${LOG_ACAO_LABEL[r.acao] || r.acao}</span></td>
        <td>${escapeHtml(r.descricao || "—")}</td>
        <td class="muted">${escapeHtml(r.motivo)}</td>
      </tr>
    `;
  }).join("");
}

function initHistorico() {
  // período padrão dos últimos 45 dias -- plano de capacidade, camada "fazer em
  // breve". Aqui o filtro vira parte da query no banco (renderHistorico já usa
  // .gte/.lte em created_at), então o padrão reduz consulta de verdade, não só
  // o que é renderizado na tela. "Até" fica em aberto, dá pra ampliar/limpar.
  document.getElementById("logDe").value = diasAtrasISO(45);

  const motivoSelect = document.getElementById("logFiltroMotivo");
  document.querySelectorAll("#motivoSugestoes optgroup").forEach(og => motivoSelect.appendChild(og.cloneNode(true)));
  // grupo à parte, reconstruído a cada renderHistorico() com os motivos que
  // realmente apareceram no recorte carregado -- as sugestões acima são só um
  // texto-guia pra digitar na hora de agir, então "Ação automática" (o motivo
  // mais comum do sistema, ~15+ lugares) nunca era uma opção selecionável
  // aqui, só achável digitando na busca livre (achado em revisão).
  const grupoReais = document.createElement("optgroup");
  grupoReais.id = "logFiltroMotivoReais";
  grupoReais.label = "Motivos usados";
  motivoSelect.appendChild(grupoReais);

  document.getElementById("logSearch").addEventListener("input", renderHistorico);
  document.getElementById("logFiltroTabela").addEventListener("change", renderHistorico);
  document.getElementById("logFiltroAcao").addEventListener("change", renderHistorico);
  document.getElementById("logFiltroUsuario").addEventListener("change", renderHistorico);
  document.getElementById("logFiltroMotivo").addEventListener("change", renderHistorico);
  document.getElementById("logDe").addEventListener("change", renderHistorico);
  document.getElementById("logAte").addEventListener("change", renderHistorico);
}

/* ---------------- backup / reset ---------------- */

function initBackupControls() {
  document.getElementById("btnExport").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backup-estoque-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Backup exportado.");
  });

  document.getElementById("btnImport").addEventListener("click", () => {
    toast("Importar backup ainda não está disponível — os dados agora ficam no servidor, compartilhados por todos.");
  });

  document.getElementById("btnReset").addEventListener("click", () => {
    toast("Restaurar dados iniciais ainda não está disponível — os dados agora ficam no servidor, compartilhados por todos.");
  });
}

function rerenderViewAtual() {
  const activeBtn = document.querySelector(".nav-item.active");
  // telas do Sem Venda carregam os próprios dados ao abrir e não dependem do estado do varejo;
  // refazer a tela a cada evento do varejo fecharia seletores abertos e repetiria consultas
  if (activeBtn && activeBtn.dataset.view.startsWith("sv-")) return;
  renderProdutoSelects();
  const destino = activeBtn ? activeBtn.dataset.view : primeiraViewPermitida();
  if (!viewPermitida(destino)) return; // quem está sem o Torun (Varejo) não tem tela dele pra refazer
  setView(destino);
}

async function refreshAll() {
  await loadState();
  rerenderViewAtual();
}

/* ---------------- realtime ---------------- */

const REALTIME_TABLES = [
  { table: "produtos", key: "codigo", fromRow: produtoFromRow },
  { table: "produtos_precos", key: "id", fromRow: precoFromRow },
  { table: "movimentos", key: "id", fromRow: movimentoFromRow },
  { table: "fretes", key: "id", fromRow: freteFromRow },
  { table: "clientes", key: "nome", fromRow: clienteFromRow },
  { table: "vendas", key: "id", fromRow: vendaFromRow },
  { table: "previsoes", key: "id", fromRow: previstoFromRow },
  { table: "entregas", key: "id", fromRow: entregaFromRow },
  { table: "romaneios", key: "id", fromRow: romaneioFromRow },
  { table: "rastreio_eventos", key: "id", fromRow: rastreioEventoFromRow },
  { table: "notificacoes", key: "id", fromRow: notificacaoFromRow },
  // pré-cadastros enviados pelos representantes: aparecem na tela Clientes sem F5 (precisa de sql/precadastro_realtime.sql)
  { table: "clientes_pendentes", key: "id", fromRow: r => r, stateKey: "clientesPendentes", soPendente: true }
];

let refreshTimer = null;
// Recarrega tudo do servidor -- usado só quando o state local pode estar
// desatualizado de um jeito que o patch incremental do realtime não cobre
// (ex: conflito de edição concorrente, onde a versão local é a desatualizada).
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshAll, 200);
}

let rerenderTimer = null;
// Só re-renderiza a tela atual com o que já está em state -- usado pelo
// realtime, que já aplica a mudança direto em state[table] antes de chamar
// isso (ver subscribeRealtime() abaixo). Recarregar tudo de novo aqui seria
// jogar fora esse patch incremental e refazer 12 consultas completas no
// banco a cada mudança de QUALQUER usuário, mesmo sem relação com a tela
// que a pessoa está olhando.
function scheduleRerender() {
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(rerenderViewAtual, 200);
}

let realtimeChannels = [];
let realtimeReconnectTimer = null;
let realtimeReconnectTentativas = 0;
const REALTIME_MAX_TENTATIVAS = 6; // depois disso pausa e espera a pessoa voltar pra aba / a internet voltar
const REALTIME_INTERVALO_ENTRE_CANAIS_MS = 250;
let realtimePausado = false;
let realtimeEscalonaTimers = [];

// Rede de segurança: mesmo com o Realtime saudável, se ele ficar minutos sem avisar
// nenhuma mudança (rede instável, aba em segundo plano, etc.) os dados podem ficar
// parados na tela -- então recarrega tudo do servidor periodicamente, independente
// do estado da conexão em tempo real.
const REALTIME_FALLBACK_REFRESH_MS = 5 * 60 * 1000;
let realtimeFallbackTimer = null;
function iniciarFallbackRefresh() {
  clearInterval(realtimeFallbackTimer);
  realtimeFallbackTimer = setInterval(refreshAll, REALTIME_FALLBACK_REFRESH_MS);
}

// Põe um registro RECÉM-CRIADO em state[tabela]. O Realtime pode ter trazido essa mesma linha antes:
// o evento chega enquanto o cadastro ainda espera a resposta do banco ou o upload de foto/preço (no
// cadastro de produto isso levava segundos). Por isso só acrescenta se ainda não está na lista; se já
// está, junta com a versão completa. Antes era um push direto e a linha aparecia duplicada na tela
// até o F5 (bug do produto cadastrado em duplicidade).
function guardarNoEstado(tabela, chave, registro) {
  const lista = state[tabela];
  const i = lista.findIndex(x => x[chave] === registro[chave]);
  if (i === -1) lista.push(registro);
  else lista[i] = { ...lista[i], ...registro };
  return registro;
}

// Aplica uma mudança do Realtime direto em state[table] (patch incremental,
// sem refazer as consultas todas). Chamado pelo handler de cada canal.
function aplicarMudancaRealtime(def, payload) {
  const { table, key, fromRow } = def;
  // tabelas do Sem Venda: não aplicam o payload (reserva de outro executivo vem mascarada só pela função do servidor);
  // avisam o semvenda.js, que recarrega os dados pelo caminho normal
  if (def.sv) { svRealtimeMudou(table); return; }
  const stateKey = def.stateKey || table;
  const list = state[stateKey];
  if (!list) return;
  if (payload.eventType === "DELETE") {
    state[stateKey] = list.filter(x => x[key] !== payload.old[key]);
    if (def.soPendente) state.clientesRejeitados = (state.clientesRejeitados || []).filter(x => x[key] !== payload.old[key]);
  } else if (def.soPendente && payload.new.status !== "pendente") {
    // pré-cadastro que saiu de "pendente" (aprovado/rejeitado em outra aba): some da lista; o rejeitado vai pro histórico
    state[stateKey] = list.filter(x => x[key] !== payload.new[key]);
    const rej = (state.clientesRejeitados || []).filter(x => x[key] !== payload.new[key]);
    state.clientesRejeitados = payload.new.status === "rejeitado" ? [payload.new, ...rej] : rej;
  } else {
    if (def.soPendente) state.clientesRejeitados = (state.clientesRejeitados || []).filter(x => x[key] !== payload.new[key]); // reconsiderado em outra aba
    const row = fromRow(payload.new);
    // acha pelo valor ANTIGO da chave (payload.old), não o novo -- em tabela
    // com chave editável (produtos.codigo, clientes.nome), payload.new já
    // vem com o valor trocado, e procurar por ele nunca acha a linha que já
    // existe local -- duplicava em vez de substituir (achado em revisão).
    const chaveAntiga = payload.old && payload.old[key] !== undefined ? payload.old[key] : row[key];
    const idx = list.findIndex(x => x[key] === chaveAntiga);
    if (idx === -1) list.push(row);
    else list[idx] = row;
  }
  if (def.stateKey === "clientesPendentes") renderPreCadastrosClientes();
  scheduleRerender();
}

// Reconexão de todo o conjunto de canais, agendada UMA vez por "onda" de falha
// -- vários canais caindo juntos (ex: socket derrubado) chamam isto em sequência,
// mas só a primeira chamada agenda; as outras veem o timer já de pé e saem, pra
// não inflar o contador de backoff nem empilhar timeouts.
function agendarReconexaoRealtime(motivo) {
  if (realtimeReconnectTimer || realtimePausado) return;
  // tira os canais JÁ: sem isso a biblioteca do Supabase continua tentando entrar sozinha em cada canal, ao mesmo
  // tempo que a nossa reconexão, e as duas juntas estouram o limite de entradas do servidor (SocketJoinRateLimitReached)
  derrubarCanaisRealtime();
  if (realtimeReconnectTentativas >= REALTIME_MAX_TENTATIVAS) {
    realtimePausado = true;
    console.error(`Realtime pausado depois de ${REALTIME_MAX_TENTATIVAS} tentativas (${motivo}).`);
    toast("Atualização automática pausada. Se as telas não atualizarem sozinhas, recarregue a página.");
    return;
  }
  const espera = Math.min(60000, 5000 * Math.pow(2, realtimeReconnectTentativas));
  realtimeReconnectTentativas++;
  console.error(`Realtime desconectado (${motivo}) — reconectando em ${Math.round(espera / 1000)}s.`);
  realtimeReconnectTimer = setTimeout(() => { realtimeReconnectTimer = null; subscribeRealtime(); }, espera);
}

function derrubarCanaisRealtime() {
  realtimeEscalonaTimers.forEach(clearTimeout);
  realtimeEscalonaTimers = [];
  const antigos = realtimeChannels;
  realtimeChannels = []; // esvazia ANTES: o callback dos canais removidos é ignorado
  antigos.forEach(ch => sb.removeChannel(ch));
}

// Voltou pra aba ou a internet voltou depois da pausa: tenta de novo do zero
function retomarRealtimeSePausado() {
  if (!realtimePausado) return;
  realtimePausado = false;
  realtimeReconnectTentativas = 0;
  subscribeRealtime();
}

function subscribeRealtime() {
  clearTimeout(realtimeReconnectTimer);
  realtimeReconnectTimer = null;
  derrubarCanaisRealtime();

  // UM CANAL POR TABELA -- de propósito, não junte de volta num canal só.
  // O realtime-js tem um bug com vários postgres_changes no mesmo canal: os IDs
  // que o servidor devolve pra cada assinatura desalinham quando são muitas, e
  // os bindings do fim da lista nunca recebem evento nenhum. Sintoma real:
  // Entregas (8ª de 9) e Notificações (9ª) não atualizavam em tempo real -- só
  // no F5 ou no refresh de emergência de 5 min. Um canal com um binding só não
  // tem como desalinhar. (vários issues em github.com/supabase/realtime-js)
  // Os canais entram um de cada vez (REALTIME_INTERVALO_ENTRE_CANAIS_MS), não todos no mesmo instante, pra não
  // bater no limite de entradas por segundo do servidor.
  // as tabelas do Sem Venda só entram pra quem tem acesso a ele (menos canais abertos por pessoa)
  const tabelasRealtime = [...REALTIME_TABLES, ...(temAcessoSemVenda() ? SV_REALTIME_TABLES.map(table => ({ table, sv: true })) : [])];
  let conectados = 0;
  tabelasRealtime.forEach((def, i) => {
    realtimeEscalonaTimers.push(setTimeout(() => {
      const channel = sb.channel(`rt-${def.table}`);
      channel.on("postgres_changes", { event: "*", schema: "public", table: def.table },
        (payload) => aplicarMudancaRealtime(def, payload));
      realtimeChannels.push(channel);
      channel.subscribe((status) => {
        // callback de um canal de assinatura anterior, já substituída numa
        // reconexão -- ignora pra não disparar reconexão em cascata.
        if (!realtimeChannels.includes(channel)) return;
        if (status === "SUBSCRIBED") {
          realtimeReconnectTentativas = 0;
          if (++conectados === tabelasRealtime.length) {
            console.log("Realtime conectado — atualizações automáticas ativas.");
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          agendarReconexaoRealtime(`${def.table}: ${status}`);
        }
      });
    }, i * REALTIME_INTERVALO_ENTRE_CANAIS_MS));
  });
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") retomarRealtimeSePausado(); });
window.addEventListener("online", retomarRealtimeSePausado);

/* ---------------- init ---------------- */

async function init() {
  await loadState();

  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });

  ["estoqueSearch", "estoqueFiltro"].forEach(id =>
    document.getElementById(id).addEventListener("input", renderEstoque)
  );
  document.getElementById("estoqueFiltro").addEventListener("change", renderEstoque);
  ["estoqueFiltroTipo", "estoqueFiltroMarca", "estoqueFiltroCarcaca", "estoqueFiltroSituacao", "estoqueFiltroStatus"].forEach(id => {
    document.getElementById(id).addEventListener("change", renderEstoque);
  });

  ["movSearch", "movFiltroTipo", "movFiltroDe", "movFiltroAte"].forEach(id => {
    document.getElementById(id).addEventListener("input", renderMovimentos);
    document.getElementById(id).addEventListener("change", renderMovimentos);
  });

  document.getElementById("prodSearch").addEventListener("input", renderProdutos);
  ["prodFiltroTipo", "prodFiltroMarca", "prodFiltroCarcaca", "prodFiltroSituacao", "prodFiltroStatus"].forEach(id => {
    document.getElementById(id).addEventListener("change", renderProdutos);
  });
  document.getElementById("freteSearch").addEventListener("input", renderFretes);
  ["freteFiltroStatus", "freteFiltroDe", "freteFiltroAte"].forEach(id => {
    document.getElementById(id).addEventListener("change", renderFretes);
  });

  document.getElementById("coletaBusca").addEventListener("input", renderColeta);
  document.getElementById("btnColetaVoltar").addEventListener("click", voltarColetaLista);
  document.getElementById("btnCancelarRomaneio").addEventListener("click", cancelarRomaneioAtual);
  document.getElementById("btnAbrirAssinatura").addEventListener("click", abrirPopupAssinatura);
  document.getElementById("btnPopupCancelarAssinatura").addEventListener("click", cancelarPopupAssinatura);
  ROM_CAMPOS_MOTORISTA.forEach(c => {
    const el = document.getElementById(c.id);
    el.addEventListener("input", atualizarBlocoAssinatura);
    el.addEventListener("change", atualizarBlocoAssinatura); // campo de data só dispara "change" em alguns navegadores
  });
  document.getElementById("btnLimparAssinatura").addEventListener("click", limparCanvasAssinatura);
  document.getElementById("btnConfirmarAssinatura").addEventListener("click", salvarEAssinarRomaneio);
  document.getElementById("btnBaixarRomaneioPdf").addEventListener("click", () => gerarRomaneioPdf(coletaEditingId));
  initAssinaturaCanvas();
  initFretesColetaToggle();

  document.getElementById("cliSearch").addEventListener("input", renderClientes);
  document.getElementById("cliFiltroTag").addEventListener("change", renderClientes);
  document.getElementById("cliFiltroNovos").addEventListener("change", renderClientes);
  // filtro único da tela de Faturamento (ver getVendasFiltradas()) -- qualquer um
  // desses 6 controles precisa atualizar KPIs, análises E a tabela de vendas juntos.
  const aplicarFiltroFaturamento = () => { vendasMostrarTodas = false; renderFaturamento(); renderVendas(); };
  document.getElementById("venSearch").addEventListener("input", aplicarFiltroFaturamento);
  ["venFiltroVendedor", "venFiltroFormaPagamento", "venFiltroDe", "venFiltroAte", "fatMesFiltro"].forEach(id => {
    document.getElementById(id).addEventListener("change", aplicarFiltroFaturamento);
  });
  document.getElementById("btnVenMostrarMais").addEventListener("click", () => {
    vendasMostrarTodas = !vendasMostrarTodas;
    renderVendas();
  });
  document.getElementById("prevSearch").addEventListener("input", renderPrevistos);
  {
    const selOrdem = document.getElementById("prevOrdem");
    try { const v = localStorage.getItem("prevOrdemChegada_vj"); if (v === "ASC" || v === "DESC") selOrdem.value = v; } catch (e) {}
    selOrdem.addEventListener("change", () => { try { localStorage.setItem("prevOrdemChegada_vj", selOrdem.value); } catch (e) {} renderPrevistos(); });
  }

  document.getElementById("chartModalClose").addEventListener("click", closeChartModal);
  document.getElementById("chartModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "chartModalOverlay") closeChartModal();
  });

  document.getElementById("processoModalClose").addEventListener("click", closeProcessoModal);
  document.getElementById("processoModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "processoModalOverlay") closeProcessoModal();
  });

  document.getElementById("pedidoResumoFechar").addEventListener("click", () => {
    document.getElementById("pedidoResumoOverlay").classList.remove("show");
  });
  document.getElementById("nfAnexoFechar").addEventListener("click", () => {
    document.getElementById("nfAnexoOverlay").classList.remove("show");
  });
  document.getElementById("nfAnexoOverlay").addEventListener("click", (e) => {
    if (e.target.id === "nfAnexoOverlay") document.getElementById("nfAnexoOverlay").classList.remove("show");
  });

  document.getElementById("btnEditarCliente").addEventListener("click", abrirEdicaoCliente);
  document.getElementById("btnExcluirCliente").addEventListener("click", excluirClienteAtual);
  initTipoPessoa("clienteEdit");
  document.getElementById("btnArquivosCliente").addEventListener("click", abrirArquivosCliente);
  document.getElementById("btnEmailCliente").addEventListener("click", abrirEmailCreditoCliente);
  document.getElementById("btnClienteArquivosBaixar").addEventListener("click", baixarTodosArquivosCliente);
  document.querySelectorAll("[data-precadaba]").forEach(b => b.addEventListener("click", () => { preCadAba = b.dataset.precadaba; preCadSelId = null; renderPreCadastrosClientes(); }));
  document.getElementById("preCadBusca").addEventListener("input", renderPreCadastrosClientes);
  document.getElementById("preCadFiltroRep").addEventListener("change", renderPreCadastrosClientes);
  document.getElementById("clienteArquivosClose").addEventListener("click", fecharArquivosCliente);
  document.getElementById("clienteArquivosFechar").addEventListener("click", fecharArquivosCliente);
  document.getElementById("clienteArquivosOverlay").addEventListener("click", (e) => {
    if (e.target.id === "clienteArquivosOverlay") fecharArquivosCliente();
  });
  document.getElementById("btnClienteArquivosAnexar").addEventListener("click", () => document.getElementById("clienteArquivosInput").click());
  document.getElementById("clienteArquivosInput").addEventListener("change", (e) => {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = ""; // permite escolher o mesmo arquivo de novo depois
    anexarArquivosCliente(arquivos);
  });
  // arrastar e soltar na janela Arquivos (mesma regra do botão; quem só visualiza não anexa)
  const modalArq = document.querySelector("#clienteArquivosOverlay .cli-arq-modal");
  const temArquivos = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  const podeAnexar = () => !document.body.classList.contains("is-viewer") && !!clienteArquivosNome;
  let arrastando = 0;
  const fimArrasto = () => { arrastando = 0; modalArq.classList.remove("arrastando"); };
  modalArq.addEventListener("dragenter", (e) => { if (!temArquivos(e) || !podeAnexar()) return; e.preventDefault(); arrastando++; modalArq.classList.add("arrastando"); });
  modalArq.addEventListener("dragover", (e) => { if (!temArquivos(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = podeAnexar() ? "copy" : "none"; });
  modalArq.addEventListener("dragleave", () => { if (arrastando > 0 && --arrastando === 0) fimArrasto(); });
  modalArq.addEventListener("drop", (e) => {
    if (!temArquivos(e)) return;
    e.preventDefault();
    fimArrasto();
    if (podeAnexar()) anexarArquivosCliente(Array.from(e.dataTransfer.files || []));
  });
  // solto fora da janela com ela aberta: o navegador não pode abrir o arquivo no lugar do sistema
  window.addEventListener("dragover", (e) => { if (temArquivos(e) && document.getElementById("clienteArquivosOverlay").classList.contains("show")) e.preventDefault(); });
  window.addEventListener("drop", (e) => { if (temArquivos(e) && document.getElementById("clienteArquivosOverlay").classList.contains("show")) { e.preventDefault(); fimArrasto(); } });
  document.getElementById("btnCancelarEdicaoCliente").addEventListener("click", cancelarEdicaoCliente);
  document.getElementById("formEditarCliente").addEventListener("submit", (e) => {
    e.preventDefault();
    salvarEdicaoCliente();
  });

  document.getElementById("btnMesclarClientes").addEventListener("click", abrirMesclarClientesModal);
  document.getElementById("mesclarClientesModalClose").addEventListener("click", fecharMesclarClientesModal);
  document.getElementById("mesclarClientesCancelar").addEventListener("click", fecharMesclarClientesModal);
  document.getElementById("mesclarClientesConfirmar").addEventListener("click", confirmarMesclagemClientes);
  document.getElementById("mesclarClientesModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "mesclarClientesModalOverlay") fecharMesclarClientesModal();
  });

  document.getElementById("btnAdicionarTag").addEventListener("click", async () => {
    const input = document.getElementById("clienteNovaTag");
    await adicionarTagCliente(currentClienteModalNome, input.value);
    input.value = "";
  });
  document.getElementById("clienteNovaTag").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); document.getElementById("btnAdicionarTag").click(); }
  });
  document.getElementById("btnAdicionarNota").addEventListener("click", async () => {
    const textarea = document.getElementById("clienteNovaNota");
    await adicionarNotaCliente(currentClienteModalNome, textarea.value);
    textarea.value = "";
  });

  initForms();
  initBackupControls();
  initMotivoSugestoes();
  initDashFiltro();
  initDashCardEstilos();
  initProdutoEdit();
  initDashPdfButtons();
  initRelatorios();
  initHistorico();
  initEntregas();
  initCatalogo();
  initLimiteCreditoForm();
  initCreditoPedidoModal();
  initContasReceberForm();
  initComissoesForm();
  initHistoricoCredito();
  initThemeToggle();
  initFontSizeToggle();
  initEstoqueResize();
  initMobileMenu();
  initCollapsibleCards();
  initKanbanColumnsCollapse();
  initNavGroups();
  initSistemas();
  initSidebarCollapse();
  initMinhasConfiguracoes();
  initSino();
  initBuscaGeral();
  initAutofillCnpjCep();
  initSeletoresLocal("cli", "formCliente");
  initSeletoresLocal("clienteEdit", "formEditarCliente");
  initCliDocs();
  initAdministracao();
  const btnCentralAjuda = document.getElementById("btnCentralAjuda");
  if (btnCentralAjuda) btnCentralAjuda.addEventListener("click", () => toast("Central de ajuda ainda não está disponível — fale com o time por enquanto."));

  // quem entra sem o Torun (Varejo) segue pro sistema que tem: não tenta abrir a tela do Varejo nem avisa "sem acesso"
  if (viewPermitida(primeiraViewPermitida())) setView(primeiraViewPermitida());
}

/* ---------------- tema (claro / escuro / sistema) ---------------- */

const THEME_KEY = "torun_theme_v1";

function applyThemeChoice(choice) {
  if (choice === "light" || choice === "dark") {
    document.documentElement.setAttribute("data-theme", choice);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  document.querySelectorAll(".theme-opt").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.themeChoice === choice);
  });
}

function initThemeToggle() {
  const salvo = localStorage.getItem(THEME_KEY) || "system";
  applyThemeChoice(salvo);
  document.querySelectorAll(".theme-opt").forEach(btn => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.themeChoice;
      localStorage.setItem(THEME_KEY, choice);
      applyThemeChoice(choice);
      currentUserTema = choice;
      if (document.getElementById("view-dashboard").classList.contains("active")) {
        renderDashboard();
      }
      if (currentUser) {
        sb.from("user_preferences").upsert({ user_id: currentUser.id, tema: choice }, { onConflict: "user_id" })
          .then(({ error }) => { if (error) console.error("Erro ao salvar tema:", error); });
      }
    });
  });
}

function applyFontSizeChoice(choice) {
  if (choice === "pequeno" || choice === "grande") {
    document.documentElement.setAttribute("data-font-size", choice);
  } else {
    document.documentElement.removeAttribute("data-font-size");
  }
  document.querySelectorAll(".fontsize-opt").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.fontsizeChoice === choice);
  });
}

function initFontSizeToggle() {
  const salvo = localStorage.getItem(FONT_SIZE_KEY) || "medio";
  applyFontSizeChoice(salvo);
  document.querySelectorAll(".fontsize-opt").forEach(btn => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.fontsizeChoice;
      localStorage.setItem(FONT_SIZE_KEY, choice);
      applyFontSizeChoice(choice);
      currentUserTamanhoLetra = choice;
      if (currentUser) {
        sb.from("user_preferences").upsert({ user_id: currentUser.id, tamanho_letra: choice }, { onConflict: "user_id" })
          .then(({ error }) => { if (error) console.error("Erro ao salvar tamanho da letra:", error); });
      }
    });
  });
}

/* ---------------- minhas configurações ---------------- */

function computeUserInitials(nome) {
  if (!nome) return "?";
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return "?";
}

function currentUserRoleLabel() {
  return currentUserIsAdmin ? "Administrador"
    : currentUserRole === "viewer" ? "Somente leitura"
    : currentUserRole === "representante" ? "Representante"
    : "Editor";
}

function updateSidebarUserChip() {
  const nome = currentUserNome || (currentUser && currentUser.email) || "";
  const nameEl = document.getElementById("sidebarUserName");
  const roleEl = document.getElementById("sidebarUserRole");
  const avatarEl = document.getElementById("sidebarUserAvatar");
  if (nameEl) nameEl.textContent = nome;
  if (roleEl) roleEl.textContent = currentUserRoleLabel();
  if (avatarEl) {
    const url = fotoAvatarUsuarioUrl(currentUserAvatarPath);
    avatarEl.innerHTML = url ? `<img src="${escapeAttr(url)}" alt="">` : "";
    if (!url) avatarEl.textContent = computeUserInitials(nome);
  }
}

function renderMinhasConfigAvatarPreview() {
  const el = document.getElementById("minhasConfigAvatarPreview");
  if (!el) return;
  const url = fotoAvatarUsuarioUrl(currentUserAvatarPath);
  el.innerHTML = url ? `<img src="${escapeAttr(url)}" alt="">` : "";
  if (!url) el.textContent = computeUserInitials(currentUserNome || (currentUser && currentUser.email) || "");
}

function abrirMinhasConfiguracoesModal() {
  document.getElementById("minhasConfigNome").value = currentUserNome || "";
  document.getElementById("minhasConfigTelefone").value = currentUserTelefone || "";
  document.getElementById("minhasConfigEmail").textContent = (currentUser && currentUser.email) || "";
  document.getElementById("minhasConfigDrawerNome").textContent = currentUserNome || (currentUser && currentUser.email) || "";
  document.getElementById("minhasConfigDrawerRole").textContent = currentUserRoleLabel();
  document.getElementById("minhasConfigNotifEstoqueBaixo").checked = currentUserNotifEstoqueBaixo;
  document.getElementById("minhasConfigNotifProposta").checked = currentUserNotifNovaProposta;
  document.getElementById("minhasConfigNotifMudancaEtapa").checked = currentUserNotifMudancaEtapa;
  document.getElementById("minhasConfigNotifPedidoParado").checked = currentUserNotifPedidoParado;
  document.getElementById("minhasConfigNotifPrevisto").checked = currentUserNotifPrevistoChegando;
  document.getElementById("minhasConfigNotifPrecadastro").checked = currentUserNotifPrecadastroNovo;
  // as notificações são do Torun (Varejo): quem está com o Torun desligado não vê esse bloco no perfil
  document.getElementById("minhasConfigNotifSecao").style.display = temAcessoVarejo() ? "" : "none";
  renderMinhasConfigAvatarPreview();
  senhaResetar();
  document.getElementById("minhasConfigOverlay").classList.add("show");
}

function closeMinhasConfiguracoesModal() {
  document.getElementById("minhasConfigOverlay").classList.remove("show");
}

async function salvarPerfil() {
  const novoNome = document.getElementById("minhasConfigNome").value.trim();
  const novoTelefone = document.getElementById("minhasConfigTelefone").value.trim();
  if (!novoNome) { toast("O nome não pode ficar em branco."); return false; }
  const { error } = await sb.rpc("atualizar_meu_perfil", { novo_nome: novoNome, novo_telefone: novoTelefone || null });
  if (error) { toast("Erro ao salvar perfil: " + error.message); return false; }
  currentUserNome = novoNome;
  currentUserTelefone = novoTelefone;
  updateSidebarUserChip();
  toast("Perfil atualizado.");
  return true;
}

async function salvarPreferenciasNotificacao(prefs) {
  currentUserNotifEstoqueBaixo = prefs.notif_estoque_baixo;
  currentUserNotifNovaProposta = prefs.notif_nova_proposta;
  currentUserNotifMudancaEtapa = prefs.notif_mudanca_etapa;
  currentUserNotifPedidoParado = prefs.notif_pedido_parado;
  currentUserNotifPrevistoChegando = prefs.notif_previsto_chegando;
  currentUserNotifPrecadastroNovo = prefs.notif_precadastro_novo;
  const { error } = await sb.from("user_preferences").upsert(
    { user_id: currentUser.id, ...prefs }, { onConflict: "user_id" }
  );
  if (error) toast("Erro ao salvar preferências: " + error.message);
  renderSinoNotificacoes();
}

async function uploadAvatar(file) {
  if (!currentUser) return;
  if (file.size > 5 * 1024 * 1024) { toast("Imagem muito grande (máx. 5 MB)."); return; }
  const pathAntigo = currentUserAvatarPath;
  const path = `${currentUser.id}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(AVATAR_BUCKET).upload(path, file);
  if (uploadError) { toast("Erro ao enviar foto: " + uploadError.message); return; }
  const { error } = await sb.rpc("atualizar_meu_avatar", { novo_avatar_path: path });
  if (error) {
    // o arquivo já subiu mas o caminho não foi gravado -- não deixa foto órfã no bucket
    await sb.storage.from(AVATAR_BUCKET).remove([path]);
    toast("Erro ao salvar foto: " + error.message);
    return;
  }
  currentUserAvatarPath = path;
  if (pathAntigo) await sb.storage.from(AVATAR_BUCKET).remove([pathAntigo]);
  renderMinhasConfigAvatarPreview();
  updateSidebarUserChip();
  toast("Foto de perfil atualizada.");
}

function initMinhasConfiguracoes() {
  initMinhaSenha();
  document.getElementById("sidebarUser").addEventListener("click", abrirMinhasConfiguracoesModal);
  document.getElementById("minhasConfigCancelar").addEventListener("click", closeMinhasConfiguracoesModal);
  document.getElementById("minhasConfigCancelarFoot").addEventListener("click", closeMinhasConfiguracoesModal);
  document.getElementById("minhasConfigOverlay").addEventListener("click", (e) => {
    if (e.target.id === "minhasConfigOverlay") closeMinhasConfiguracoesModal();
  });
  document.getElementById("btnMinhasConfigAvatar").addEventListener("click", () => {
    document.getElementById("minhasConfigAvatarInput").click();
  });
  document.getElementById("minhasConfigAvatarInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) await uploadAvatar(file);
  });
  document.getElementById("minhasConfigSalvar").addEventListener("click", async () => {
    const perfilOk = await salvarPerfil();
    await salvarPreferenciasNotificacao({
      notif_estoque_baixo: document.getElementById("minhasConfigNotifEstoqueBaixo").checked,
      notif_nova_proposta: document.getElementById("minhasConfigNotifProposta").checked,
      notif_mudanca_etapa: document.getElementById("minhasConfigNotifMudancaEtapa").checked,
      notif_pedido_parado: document.getElementById("minhasConfigNotifPedidoParado").checked,
      notif_previsto_chegando: document.getElementById("minhasConfigNotifPrevisto").checked,
      notif_precadastro_novo: document.getElementById("minhasConfigNotifPrecadastro").checked
    });
    // se o perfil não salvou, deixa a tela aberta pro erro não passar batido
    if (perfilOk) closeMinhasConfiguracoesModal();
  });
}

/* ---------------- administração (admin) ---------------- */

const ADMIN_VIEW_DEFS = [
  { key: "dashboard", label: "Dashboard" },
  { key: "estoque", label: "Estoque" },
  { key: "previsto", label: "Estoque Previsto" },
  { key: "movimentacoes", label: "Movimentações" },
  { key: "faturamento", label: "Faturamento" },
  { key: "limitecredito", label: "Limite de Crédito" },
  { key: "contasreceber", label: "Contas a Receber" },
  { key: "comissoes", label: "Comissões" },
  { key: "historicocredito", label: "Histórico de Crédito" },
  { key: "fluxocaixa", label: "Fluxo de Caixa" },
  { key: "clientes", label: "Clientes" },
  { key: "produtos", label: "Produtos" },
  { key: "catalogo", label: "Catálogo" },
  { key: "fretes", label: "Fretes" },
  { key: "coleta", label: "Coleta" },
  { key: "entregas", label: "Status do Pedido" },
  { key: "relatorios", label: "Relatórios" },
  { key: "historico", label: "Histórico" }
];

// Põe nas variáveis do sistema o que está em configuracoes_site. Colunas que o banco ainda não tem (SQL não rodado)
// ou valores fora do esperado ficam de fora, e o padrão do código continua valendo.
function aplicarConfiguracoesSite(cfg) {
  ESTOQUE_BAIXO_LIMITE = (cfg && cfg.estoque_baixo_limite) || 20;
  if (!cfg) return;
  if (Number.isInteger(cfg.sv_estoque_baixo_limite)) SV_ESTOQUE_BAIXO_LIMITE = cfg.sv_estoque_baixo_limite;
  if (Number.isInteger(cfg.sv_estoque_atencao_margem) && cfg.sv_estoque_atencao_margem >= 0) SV_ESTOQUE_ATENCAO_MARGEM = cfg.sv_estoque_atencao_margem;
  if (Number.isInteger(cfg.cliente_novo_horas)) clienteNovoAplicar(cfg.cliente_novo_horas);
}

// A lista de usuários, "Novo usuário" e "Acesso de uma pessoa" moram no usuarios.js (usrAoAbrirAdministracao).
function renderAdministracao() {
  if (configuracoesSite) {
    document.getElementById("configEstoqueBaixoLimite").value = configuracoesSite.estoque_baixo_limite;
    document.getElementById("configSvEstoqueBaixoLimite").value = Number.isInteger(configuracoesSite.sv_estoque_baixo_limite) ? configuracoesSite.sv_estoque_baixo_limite : SV_ESTOQUE_BAIXO_LIMITE;
    document.getElementById("configPropostaValidadeDias").value = configuracoesSite.proposta_validade_dias;
    document.getElementById("configSvAtencaoMargem").value = SV_ESTOQUE_ATENCAO_MARGEM;
    document.getElementById("configClienteNovoHoras").value = CLIENTE_NOVO_HORAS;
  }
  usrAoAbrirAdministracao();
}

async function salvarConfiguracoesSite() {
  const limite = parseInt(document.getElementById("configEstoqueBaixoLimite").value, 10);
  const validade = parseInt(document.getElementById("configPropostaValidadeDias").value, 10);
  const svLimite = parseInt(document.getElementById("configSvEstoqueBaixoLimite").value, 10);
  const svMargem = parseInt(document.getElementById("configSvAtencaoMargem").value, 10);
  const novoHoras = parseInt(document.getElementById("configClienteNovoHoras").value, 10);
  if (!(limite >= 0) || !(validade >= 1) || !(svLimite >= 0) || !(svMargem >= 0)) { toast("Valores inválidos."); return; }
  if (!(novoHoras >= 1 && novoHoras <= 720)) { toast("\"Cliente novo\" aceita de 1 a 720 horas."); return; }
  const campos = { estoque_baixo_limite: limite, proposta_validade_dias: validade };
  // os ajustes abaixo só gravam se o banco já tem a coluna (sql/configuracoes_site_sv_limite.sql e sql/configuracoes_site_regras.sql);
  // sem ela, mudar o valor avisa em vez de fingir que salvou
  const temColunaSv = configuracoesSite && Number.isInteger(configuracoesSite.sv_estoque_baixo_limite);
  if (temColunaSv) campos.sv_estoque_baixo_limite = svLimite;
  else if (svLimite !== SV_ESTOQUE_BAIXO_LIMITE) { toast("O banco ainda não guarda o limite do Sem Venda (rode sql/configuracoes_site_sv_limite.sql no Supabase)."); return; }
  const temColunasRegras = configuracoesSite && Number.isInteger(configuracoesSite.sv_estoque_atencao_margem)
    && Number.isInteger(configuracoesSite.cliente_novo_horas);
  const mudouRegras = svMargem !== SV_ESTOQUE_ATENCAO_MARGEM || novoHoras !== CLIENTE_NOVO_HORAS;
  if (temColunasRegras) {
    campos.sv_estoque_atencao_margem = svMargem;
    campos.cliente_novo_horas = novoHoras;
  } else if (mudouRegras) { toast("O banco ainda não guarda estes ajustes (rode sql/configuracoes_site_regras.sql no Supabase)."); return; }
  const { error } = await sb.from("configuracoes_site").update(campos).eq("id", true);
  if (error) { toast("Erro ao salvar configurações: " + error.message); return; }
  configuracoesSite = { ...configuracoesSite, ...campos };
  aplicarConfiguracoesSite(configuracoesSite);
  ESTOQUE_BAIXO_LIMITE = limite; // como antes: na sessão vale o número digitado (o "|| 20" de aplicarConfiguracoesSite só vale ao carregar)
  atualizarAlertaEstoqueBaixo();
  if (typeof cfgHistoricoCarregar === "function") cfgHistoricoCarregar();
  toast("Configurações do site atualizadas.");
}

function initAdministracao() {
  document.getElementById("btnSalvarConfigSite").addEventListener("click", salvarConfiguracoesSite);
  initUsuariosAdmin();
  initListasOpcoes();
  if (typeof initPermissoes === "function") initPermissoes();
}

/* ---------------- menu mobile (gaveta lateral) ---------------- */

function setMobileMenu(open) {
  document.getElementById("sidebar").classList.toggle("open", open);
  document.getElementById("mobileMenuBackdrop").classList.toggle("show", open);
}

function initMobileMenu() {
  document.getElementById("mobileMenuBtn").addEventListener("click", () => setMobileMenu(!document.getElementById("sidebar").classList.contains("open")));
  document.getElementById("mobileMenuBackdrop").addEventListener("click", () => setMobileMenu(false));
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => setMobileMenu(false));
  });
}

/* ---------------- auth / boot ---------------- */

let appInitialized = false;

function showLogin(message) {
  document.getElementById("loginScreen").style.display = "flex";
  document.getElementById("loadingScreen").style.display = "none";
  document.getElementById("appShell").style.display = "none";
  const erro = document.getElementById("loginErro");
  if (message) {
    erro.textContent = message;
    erro.style.display = "block";
  } else {
    erro.style.display = "none";
  }
}

async function showApp() {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("appShell").style.display = "none";
  document.getElementById("loadingScreen").style.display = "flex";
  updateSidebarUserChip();
  if (!appInitialized) {
    appInitialized = true;
    const carregarTudo = async () => { await init(); subscribeRealtime(); iniciarFallbackRefresh(); };
    // quem só vai ao portal ou à tela de escolha não espera o carregamento completo (ver entradaRapida em semvenda.js)
    if (typeof entradaRapida === "function" && await entradaRapida(carregarTudo)) return;
    await carregarTudo();
  }
  document.getElementById("loadingScreen").style.display = "none";
  entrarNoSistema();
}

/* Lembrar a senha neste aparelho (caixa do login, desligada por padrão): guarda e-mail e senha no navegador e preenche na próxima vez.
   Desmarcar a caixa apaga o que foi guardado. É guardado como texto: quem usa o computador consegue ler (a tela avisa). */
const LOGIN_LEMBRADO_KEY = "torun_login_lembrado_v1";

function loginLerLembrado() {
  try {
    const bruto = localStorage.getItem(LOGIN_LEMBRADO_KEY);
    const d = bruto ? JSON.parse(bruto) : null;
    return d && typeof d.email === "string" && typeof d.senha === "string" ? d : null;
  } catch (e) { return null; }
}

function loginGuardarLembrado(email, senha) {
  try { localStorage.setItem(LOGIN_LEMBRADO_KEY, JSON.stringify({ email, senha })); } catch (e) { /* sem armazenamento: só não lembra */ }
}

function loginApagarLembrado() {
  try { localStorage.removeItem(LOGIN_LEMBRADO_KEY); } catch (e) { /* idem */ }
}

function initLoginExtras() {
  const campoSenha = document.getElementById("loginSenha");
  const olho = document.getElementById("loginSenhaOlho");
  const caixa = document.getElementById("loginLembrar");
  const aviso = document.getElementById("loginAviso");
  if (!campoSenha || !olho || !caixa || !aviso) return; // HTML antigo em cache: o login segue como era
  const OLHO = '<path d="M1.8 10S5 4.5 10 4.5 18.2 10 18.2 10 15 15.5 10 15.5 1.8 10 1.8 10Z"/><circle cx="10" cy="10" r="2.6"/>';
  const OLHO_CORTADO = '<path d="M3 3l14 14"/><path d="M8.2 4.8A8.4 8.4 0 0 1 10 4.5c5 0 8.2 5.5 8.2 5.5a14 14 0 0 1-2.6 3.2M5.6 6.3A14 14 0 0 0 1.8 10S5 15.5 10 15.5a8.6 8.6 0 0 0 3.2-.6"/><path d="M8.3 8.4a2.6 2.6 0 0 0 3.3 3.3"/>';
  olho.addEventListener("click", () => {
    const mostrar = campoSenha.type === "password";
    campoSenha.type = mostrar ? "text" : "password";
    document.getElementById("loginSenhaIco").innerHTML = mostrar ? OLHO_CORTADO : OLHO;
    olho.setAttribute("aria-pressed", String(mostrar));
    olho.setAttribute("aria-label", mostrar ? "Esconder a senha" : "Mostrar a senha");
    olho.title = mostrar ? "Esconder a senha" : "Mostrar a senha";
  });
  caixa.addEventListener("change", () => {
    aviso.style.display = caixa.checked ? "" : "none";
    if (!caixa.checked) loginApagarLembrado(); // desmarcou: apaga o que estava guardado
  });
  const lembrado = loginLerLembrado();
  if (lembrado) {
    document.getElementById("loginEmail").value = lembrado.email;
    campoSenha.value = lembrado.senha;
    caixa.checked = true;
    aviso.style.display = "";
  }
}

function initAuthUI() {
  initLoginExtras();
  document.getElementById("formLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const senha = document.getElementById("loginSenha").value;
    const btn = document.getElementById("loginSubmitBtn");
    btn.disabled = true;
    btn.textContent = "Entrando...";
    const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
    btn.disabled = false;
    btn.textContent = "Entrar";
    if (error) {
      showLogin("E-mail ou senha inválidos.");
      return;
    }
    currentUser = data.user;
    // lembrar neste aparelho: guarda (ou apaga) só depois de entrar com sucesso, para não guardar senha errada
    const caixaLembrar = document.getElementById("loginLembrar");
    if (caixaLembrar) { if (caixaLembrar.checked) loginGuardarLembrado(email, senha); else loginApagarLembrado(); }
    esquecerSistema();
    await showApp();
  });

  document.getElementById("btnLogout").addEventListener("click", async () => {
    await sb.auth.signOut();
    esquecerSistema();
    location.reload();
  });
}

async function boot() {
  initAuthUI();
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    currentUser = session.user;
    await showApp();
  } else {
    showLogin();
  }
}

document.addEventListener("DOMContentLoaded", boot);

// Pop-up só fecha pelos botões (X / Cancelar / Fechar): clicar na área escura fora dele não faz nada.
// Captura no document, antes dos "click" que cada overlay tinha pra se fechar, então vale pra todos (inclusive os criados depois).
document.addEventListener("click", (e) => {
  if (e.target.classList && e.target.classList.contains("modal-overlay")) e.stopImmediatePropagation();
}, true);
