/* ==========================================================
   TORUN PNEUS · Pedido de Compra (representantes)
   ========================================================== */

const SUPABASE_URL = "https://ypygfgpqaupnjsjxgjfl.supabase.co";
const SUPABASE_KEY = "sb_publishable_aLmz08KOlT7P7e_Ae4-AEw_aaWpTyKz";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let currentUserNome = "";
// Equipe (sql/equipes_representantes.sql): subs deste representante principal. Só leitura. Sem o SQL rodado fica vazia.
let equipeRep = [];            // [{ user_id, nome, nomes: [minúsculos] }]
let vinculosEquipeRep = [];    // [{ cliente, user_id }] clientes vinculados aos subs
let escopoEquipeRep = "tudo";  // "tudo" | "meu" | "eq" | "sub:<user_id>" (um sub por vez)
// em "sub:<id>": o membro da equipe escolhido (ou null nos outros escopos)
function membroEscopoRep() {
  return escopoEquipeRep.startsWith("sub:") ? (equipeRep.find(m => "sub:" + m.user_id === escopoEquipeRep) || null) : null;
}
let nomesApelidosRep = []; // outras grafias do nome do representante nas vendas (minúsculas)
let produtos = [];
let produtosPrecos = [];
let movimentos = [];
let entregas = [];
let propostasDeclinadas = []; // etapa DECLINADA: ficam fora de "entregas" pra não entrar nas telas de pedido/cliente
let vendas = [];
let clientesRep = [];
let previsoes = [];
// reserva de processo (sql/reserva_processo_representante.sql): só quem tem user_roles.pode_reservar_processos reserva.
// reservaAtualRep != null = o formulário de proposta está preso a uma reserva ({previsaoId, numero, saldos: {codigo: saldo}}).
let podeReservarProcessos = false;
// pagamento em mais de uma forma (sql/pode_dividir_pagamento.sql): só quem tem user_roles.pode_dividir_pagamento
let podeDividirPagamento = false;
let reservaAtualRep = null;
let abrindoReservaRep = false;
let meusPreCadastros = [];
let clienteAtual = null;
let ultimoPedidoSalvo = null;
let itemRowSeq = 0;
let toastTimer;
let currentUserTema = null;
let currentUserNotifMudancaEtapa = true;
let propostaValidadeDias = 14;
let ESTOQUE_BAIXO_LIMITE = 20;
const ESTOQUE_ATENCAO_MARGEM = 5;
function statusEstoque(saldo) {
  if (saldo <= 0) return "esgotado";
  if (saldo < ESTOQUE_BAIXO_LIMITE) return "baixo";
  if (saldo < ESTOQUE_BAIXO_LIMITE + ESTOQUE_ATENCAO_MARGEM) return "atencao";
  return "normal";
}

const UF_LIST = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"
];

// Regiões e condições do Catálogo: padrão do código, trocado pela lista de Administração > Listas e opções quando o banco a tem
// (listas_opcoes_catalogo.sql). Manter igual a catalogoListasAplicar do app.js (este portal não carrega o app.js).
const CATALOGO_REGIOES_PADRAO = [
  { valor: "SC", tabelas: ["NORMAL", "INDUSTRIA"] }, { valor: "RS", tabelas: ["NORMAL", "INDUSTRIA"] }, { valor: "PR", tabelas: ["NORMAL", "INDUSTRIA"] },
  { valor: "SP", tabelas: ["INDUSTRIA"] }, { valor: "MG", tabelas: ["NORMAL", "INDUSTRIA"] }, { valor: "MT", tabelas: ["NORMAL"] }
];
const CATALOGO_CONDICOES_PADRAO = ["A VISTA", "30 DIAS", "2X", "3X", "4X"];
let CATALOGO_REGIOES = [];            // regiões das tabelas Consumo/Frota/Revenda (só as ativas, na ordem da lista)
let CATALOGO_REGIOES_INDUSTRIA = [];  // regiões da tabela Indústria (só pneu Cargas/TBR)
let CATALOGO_REGIOES_FILTRO = [];     // união das duas, para os seletores de região que não dependem de um tipo
let CATALOGO_CONDICOES = [];          // condições ativas, na ordem da lista (A VISTA primeiro)
function catalogoListasAplicar(linhas) {
  const doCatalogo = (lista) => (Array.isArray(linhas) ? linhas : []).filter(l => l.lista === lista).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  let regs = doCatalogo("catalogo_regiao"), conds = doCatalogo("catalogo_condicao");
  if (!conds.some(c => c.valor === "A VISTA") || !regs.length) {
    regs = CATALOGO_REGIOES_PADRAO.map((r, i) => ({ valor: r.valor, ordem: i, ativo: true, extra: { tabelas: r.tabelas } }));
    conds = CATALOGO_CONDICOES_PADRAO.map((c, i) => ({ valor: c, ordem: i, ativo: true, fixo: c === "A VISTA", extra: {} }));
  }
  const regioes = regs.map(r => ({
    valor: r.valor, ativo: r.ativo !== false,
    tabelas: r.extra && Array.isArray(r.extra.tabelas) ? r.extra.tabelas.filter(t => t === "NORMAL" || t === "INDUSTRIA") : ["NORMAL", "INDUSTRIA"]
  }));
  const regioesDa = (tabela) => regioes.filter(r => r.ativo && r.tabelas.includes(tabela)).map(r => r.valor);
  CATALOGO_REGIOES = regioesDa("NORMAL");
  CATALOGO_REGIOES_INDUSTRIA = regioesDa("INDUSTRIA");
  CATALOGO_REGIOES_FILTRO = regioes.filter(r => r.ativo && r.tabelas.length).map(r => r.valor);
  CATALOGO_CONDICOES = conds.filter(c => c.fixo || c.ativo !== false).map(c => c.valor);
}
catalogoListasAplicar(null);
// Cada preço é de uma tabela de frete: CIF (frete incluso) ou FOB (cliente paga o frete).
const FRETE_PADRAO = "CIF";
const CATALOGO_TODOS_TIPOS = "TODOS"; // valor do filtro "Tipo de cliente" que lista todos os pneus
const TIPO_CLIENTE_OPCOES = ["CONSUMO", "FROTA", "REVENDA", "INDUSTRIA"];
const TIPO_CLIENTE_LABEL = { REVENDA: "Revenda c/ ST", FROTA: "Frota/Revenda TTD/Consumo Contribuinte", CONSUMO: "Consumo", INDUSTRIA: "Indústria" };
// A tabela Indústria (só pneu Cargas/TBR) tem as suas regiões; as demais tabelas usam CATALOGO_REGIOES.
function regioesDoTipo(tipo) { return tipo === "INDUSTRIA" ? CATALOGO_REGIOES_INDUSTRIA : CATALOGO_REGIOES; }

// a região com o mesmo nome do estado (UF) do cliente, se estiver na lista (antes era um mapa fixo SC->SC, RS->RS...)
function regiaoDoUF(uf) { return CATALOGO_REGIOES_FILTRO.includes(uf) ? uf : ""; }
const CATEGORIA_LABEL = { PASSEIO: "Passeio", CARGAS_TBR: "Cargas/TBR", AGRICOLA_FLORESTAL: "Agrícola/Florestal", OUTRO: "Outro" };
const MES_ABREV = {
  "01": "Jan", "02": "Fev", "03": "Mar", "04": "Abr", "05": "Mai", "06": "Jun",
  "07": "Jul", "08": "Ago", "09": "Set", "10": "Out", "11": "Nov", "12": "Dez"
};

// tira acento/maiúsc./"/"/"_"/espaço pra comparar -- só usado como chave de busca, nunca aparece na tela
function normalizarCategoria(s) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
const CATEGORIA_NORM_LOOKUP = {};
Object.entries(CATEGORIA_LABEL).forEach(([key, label]) => {
  CATEGORIA_NORM_LOOKUP[normalizarCategoria(key)] = label;
  CATEGORIA_NORM_LOOKUP[normalizarCategoria(label)] = label;
});

const ETAPA_LABEL = {
  PRE_VENDA: "Pré-venda", ENTRADA: "Pedido", AUTORIZACAO_GERENCIA: "Pedido confirmado", ANALISE_CREDITO: "Análise de Crédito",
  AGUARDANDO_PAGAMENTO: "Aguardando Pagamento", VALIDACAO_TRANSPORTE: "Validação de Transporte",
  FATURAMENTO: "Faturamento", SEPARACAO: "Separação",
  AGUARDANDO_COLETA: "Aguardando Coleta", COLETA: "Coletado", RASTREIO: "Rastreio", FINALIZADOS: "Finalizados",
  FINANCEIRO: "Financeiro (etapa antiga)", DECLINADA: "Declinada"
};

// Motivos de declinar uma proposta: padrão do código, trocado pela lista de Administração > Listas e opções quando o banco a tem
// (listas_opcoes_motivos.sql). Manter igual a motivosOpcoes/motivosListasAplicar do app.js (este portal não carrega o app.js).
// "Outro" é fixo e fica sempre no fim. O motivo é gravado como texto na proposta; renomear na lista não muda as antigas.
const MOTIVOS_DECLINIO_PADRAO = [
  "Preço acima do mercado", "Cliente desistiu", "Comprou de outro fornecedor", "Prazo de entrega",
  "Condição de pagamento", "Sem estoque da medida", "Outro"
];
let MOTIVOS_DECLINIO = []; // só os ativos, na ordem da lista
function motivosDeclinioAplicar(linhas) {
  const doBanco = (Array.isArray(linhas) ? linhas : []).filter(l => l.lista === "motivo_declinio").sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  // sem o "Outro" fixo o banco não é confiável (SQL não rodado): vale o padrão
  MOTIVOS_DECLINIO = doBanco.some(l => l.fixo && l.valor === "Outro")
    ? doBanco.filter(l => l.fixo || l.ativo !== false).map(l => l.valor)
    : MOTIVOS_DECLINIO_PADRAO.slice();
}
motivosDeclinioAplicar(null);

// mesmas cores por etapa do quadro Kanban interno (--col-accent/--col-deep/--col-pale em styles.css),
// só que aplicadas direto no card via inline style -- aqui não tem uma coluna .kanban-col por etapa
// pra herdar a variável CSS de.
const ETAPA_COR = {
  PRE_VENDA: { pale: "#EFECEA", deep: "#44403C", accent: "#78716C" },
  ENTRADA: { pale: "#E4EEFD", deep: "#1D4FA8", accent: "#2F80ED" },
  ANALISE_CREDITO: { pale: "#E7E7FE", deep: "#4338CA", accent: "#6366F1" },
  AUTORIZACAO_GERENCIA: { pale: "#F1E7FB", deep: "#6B2FA6", accent: "#9B51E0" },
  AGUARDANDO_PAGAMENTO: { pale: "#FCECC9", deep: "#92400E", accent: "#D97706" },
  VALIDACAO_TRANSPORTE: { pale: "#E9ECEF", deep: "#334155", accent: "#64748B" },
  FATURAMENTO: { pale: "#DEFAF6", deep: "#0D7A6E", accent: "#14B8A6" },
  SEPARACAO: { pale: "#FBF3D5", deep: "#92650A", accent: "#EAB308" },
  AGUARDANDO_COLETA: { pale: "#FFE7D6", deep: "#C64F0C", accent: "#FF6A13" },
  COLETA: { pale: "#E0F4FE", deep: "#0B6E9E", accent: "#0EA5E9" },
  RASTREIO: { pale: "#FDE6F1", deep: "#A6316D", accent: "#EC4899" },
  FINALIZADOS: { pale: "#E1F8E8", deep: "#15803D", accent: "#22C55E" }
};
const CTE_STATUS_LABEL = { aguardando: "CTE aguardando", recebido: "CTE recebido", cliente_retira: "Cliente retira" };

/* ---------------- utils ---------------- */

function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}
function uid(prefix) {
  return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}
function fmt(n) {
  return new Intl.NumberFormat("pt-BR").format(n);
}
function formatMoney(n) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n || 0);
}
function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, s => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[s]));
}
function formatDateBR(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function normalizarDocumento(doc) {
  return (doc || "").replace(/\D/g, "");
}
function toast(msg, ms) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms || 2600);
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
      if (currentUser) {
        sb.from("user_preferences").upsert({ user_id: currentUser.id, tema: choice }, { onConflict: "user_id" })
          .then(({ error }) => { if (error) console.error("Erro ao salvar tema:", error); });
      }
    });
  });
}

/* ---------------- minhas configurações ---------------- */
/* Mesma gaveta de perfil dos outros usuários do sistema: nome, telefone, foto, senha, tema e o aviso de etapa.
   Nome e telefone usam a função atualizar_meu_perfil, a foto atualizar_meu_avatar e a senha o próprio login (nada de SQL novo). */

const AVATAR_BUCKET = "avatares-usuarios";
let currentUserTelefone = "";
let currentUserAvatarPath = null;

function computeUserInitials(nome) {
  if (!nome) return "?";
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return "?";
}

function fotoAvatarUsuarioUrl(avatarPath) {
  if (!avatarPath) return null;
  const { data } = sb.storage.from(AVATAR_BUCKET).getPublicUrl(avatarPath);
  return data ? data.publicUrl : null;
}

// foto (ou iniciais) no rodapé do menu e na gaveta
function renderAvatarRep() {
  const nome = currentUserNome || (currentUser && currentUser.email) || "";
  const url = fotoAvatarUsuarioUrl(currentUserAvatarPath);
  ["repPerfilAvatar", "minhasConfigAvatarPreview"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = "";
    if (url) {
      const img = document.createElement("img");
      img.alt = "";
      img.src = url;
      el.appendChild(img);
    } else {
      el.textContent = computeUserInitials(nome);
    }
  });
}

function abrirMinhasConfiguracoesModal() {
  document.getElementById("minhasConfigNome").value = currentUserNome || "";
  document.getElementById("minhasConfigTelefone").value = currentUserTelefone || "";
  document.getElementById("minhasConfigEmail").textContent = (currentUser && currentUser.email) || "";
  document.getElementById("minhasConfigDrawerNome").textContent = currentUserNome || (currentUser && currentUser.email) || "";
  document.getElementById("minhasConfigNotifEtapa").checked = currentUserNotifMudancaEtapa;
  renderAvatarRep();
  senhaResetar();
  document.getElementById("minhasConfigOverlay").classList.add("show");
}

function closeMinhasConfiguracoesModal() {
  document.getElementById("minhasConfigOverlay").classList.remove("show");
  senhaResetar(); // a senha digitada nunca fica na tela
}

async function salvarPerfilRep() {
  const novoNome = document.getElementById("minhasConfigNome").value.trim();
  const novoTelefone = document.getElementById("minhasConfigTelefone").value.trim();
  if (!novoNome) { toast("O nome não pode ficar em branco."); return false; }
  const { error } = await sb.rpc("atualizar_meu_perfil", { novo_nome: novoNome, novo_telefone: novoTelefone || null });
  if (error) { toast("Erro ao salvar perfil: " + error.message); return false; }
  currentUserNome = novoNome;
  currentUserTelefone = novoTelefone;
  document.getElementById("repNomeVendedor").textContent = currentUserNome;
  document.getElementById("minhasConfigDrawerNome").textContent = currentUserNome;
  renderAvatarRep();
  return true;
}

async function salvarNotificacaoEtapaPreferencia(checked) {
  currentUserNotifMudancaEtapa = checked;
  const { error } = await sb.from("user_preferences").upsert(
    { user_id: currentUser.id, notif_mudanca_etapa: checked }, { onConflict: "user_id" }
  );
  if (error) toast("Erro ao salvar preferência: " + error.message);
}

async function uploadAvatarRep(file) {
  if (!currentUser) return;
  if (file.size > 5 * 1024 * 1024) { toast("Imagem muito grande (máx. 5 MB)."); return; }
  const pathAntigo = currentUserAvatarPath;
  const path = `${currentUser.id}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(AVATAR_BUCKET).upload(path, file);
  if (uploadError) { toast("Erro ao enviar foto: " + uploadError.message); return; }
  const { error } = await sb.rpc("atualizar_meu_avatar", { novo_avatar_path: path });
  if (error) {
    // o arquivo já subiu mas o caminho não foi gravado: não deixa foto órfã no bucket
    await sb.storage.from(AVATAR_BUCKET).remove([path]);
    toast("Erro ao salvar foto: " + error.message);
    return;
  }
  currentUserAvatarPath = path;
  if (pathAntigo) await sb.storage.from(AVATAR_BUCKET).remove([pathAntigo]);
  renderAvatarRep();
  toast("Foto de perfil atualizada.");
}

/* ---- trocar a própria senha: confere a senha atual entrando de novo com ela e troca com o próprio login (igual ao sistema) ---- */
const senhaUi = { salvando: false };
const SENHA_CAMPOS = ["Atual", "Nova", "Repetir"];
const senhaEl = (id) => document.getElementById(id);

function senhaLimparErros() {
  SENHA_CAMPOS.forEach(k => {
    senhaEl(`minhaSenha${k}Campo`).classList.remove("senha-campo-erro");
    const m = senhaEl(`minhaSenha${k}Msg`);
    m.style.display = "none";
    m.textContent = "";
  });
}

function senhaErro(campo, texto) {
  senhaEl(`minhaSenha${campo}Campo`).classList.add("senha-campo-erro");
  const m = senhaEl(`minhaSenha${campo}Msg`);
  m.textContent = texto;
  m.style.display = "block";
  senhaEl(`minhaSenha${campo}`).focus();
}

function senhaMostrar(visivel) {
  SENHA_CAMPOS.forEach(k => { senhaEl(`minhaSenha${k}`).type = visivel ? "text" : "password"; });
}

function senhaResetar() {
  SENHA_CAMPOS.forEach(k => { senhaEl(`minhaSenha${k}`).value = ""; });
  senhaEl("minhaSenhaMostrar").checked = false;
  senhaMostrar(false);
  senhaLimparErros();
  senhaEl("minhaSenhaOk").style.display = "none";
  senhaEl("minhaSenhaAberta").style.display = "none";
  senhaEl("minhaSenhaFechada").style.display = "";
  senhaEl("minhaSenhaAbrir").textContent = "Trocar senha";
  senhaEl("minhaSenhaFechada").querySelector(".senha-desc").style.display = "";
}

function senhaAbrir() {
  senhaEl("minhaSenhaOk").style.display = "none";
  senhaEl("minhaSenhaFechada").style.display = "none";
  senhaEl("minhaSenhaAberta").style.display = "";
  senhaEl("minhaSenhaAtual").focus();
}

async function senhaSalvar() {
  if (senhaUi.salvando) return;
  senhaLimparErros();
  const atual = senhaEl("minhaSenhaAtual").value;
  const nova = senhaEl("minhaSenhaNova").value;
  const repetir = senhaEl("minhaSenhaRepetir").value;
  if (!atual) { senhaErro("Atual", "Digite a senha atual."); return; }
  if (nova.length < 8) { senhaErro("Nova", "A nova senha precisa ter pelo menos 8 caracteres."); return; }
  if (nova === atual) { senhaErro("Nova", "A nova senha precisa ser diferente da atual."); return; }
  if (repetir !== nova) { senhaErro("Repetir", "As duas senhas novas não são iguais."); return; }
  if (!currentUser || !currentUser.email) { toast("Entre de novo no sistema e tente outra vez."); return; }

  senhaUi.salvando = true;
  const botao = senhaEl("minhaSenhaSalvar");
  botao.disabled = true;
  try {
    const conferencia = await sb.auth.signInWithPassword({ email: currentUser.email, password: atual });
    if (conferencia.error) {
      const msg = String(conferencia.error.message || "");
      senhaErro("Atual", /invalid|credential/i.test(msg)
        ? "A senha atual não confere. Se você esqueceu, peça ao administrador para redefinir."
        : "Não foi possível conferir a senha atual: " + msg);
      return;
    }
    const { error } = await sb.auth.updateUser({ password: nova });
    if (error) {
      const msg = String(error.message || "");
      if (/different from the old|same_password/i.test(msg + (error.code || ""))) senhaErro("Nova", "A nova senha precisa ser diferente da atual.");
      else if (/weak|at least|short|characters/i.test(msg)) senhaErro("Nova", "O sistema não aceitou essa senha (curta ou fraca demais). Escolha outra.");
      else senhaErro("Nova", "Não foi possível trocar a senha: " + msg);
      return;
    }
    senhaResetar();
    senhaEl("minhaSenhaOk").style.display = "";
    senhaEl("minhaSenhaAbrir").textContent = "Trocar senha de novo";
    senhaEl("minhaSenhaFechada").querySelector(".senha-desc").style.display = "none";
  } finally {
    senhaUi.salvando = false;
    botao.disabled = false;
  }
}

function initMinhasConfiguracoes() {
  document.getElementById("repPerfil").addEventListener("click", abrirMinhasConfiguracoesModal);
  document.getElementById("minhasConfigCancelar").addEventListener("click", closeMinhasConfiguracoesModal);
  document.getElementById("minhasConfigCancelarFoot").addEventListener("click", closeMinhasConfiguracoesModal);
  document.getElementById("minhasConfigOverlay").addEventListener("click", (e) => {
    if (e.target.id === "minhasConfigOverlay") closeMinhasConfiguracoesModal();
  });
  document.getElementById("btnMinhasConfigAvatar").addEventListener("click", () => document.getElementById("minhasConfigAvatarInput").click());
  document.getElementById("minhasConfigAvatarInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) await uploadAvatarRep(file);
  });
  document.getElementById("minhasConfigSalvar").addEventListener("click", async () => {
    if (!(await salvarPerfilRep())) return;
    await salvarNotificacaoEtapaPreferencia(document.getElementById("minhasConfigNotifEtapa").checked);
    toast("Perfil atualizado.");
    closeMinhasConfiguracoesModal();
  });
  senhaEl("minhaSenhaAbrir").addEventListener("click", senhaAbrir);
  senhaEl("minhaSenhaCancelar").addEventListener("click", senhaResetar);
  senhaEl("minhaSenhaSalvar").addEventListener("click", senhaSalvar);
  senhaEl("minhaSenhaMostrar").addEventListener("change", (e) => senhaMostrar(e.target.checked));
  SENHA_CAMPOS.forEach(k => senhaEl(`minhaSenha${k}`).addEventListener("keydown", (e) => { if (e.key === "Enter") senhaSalvar(); }));
}

/* ---------------- realtime (produtos / produtos_precos / movimentos / entregas) ---------------- */
/* Mesmo padrão do app.js (subscribeRealtime()): UM CANAL POR TABELA, de
   propósito -- o realtime-js tem um bug com várias assinaturas postgres_changes
   no mesmo canal (os bindings do fim da lista nunca recebem evento). Só as 4
   tabelas que esta tela realmente usa (produtos/produtos_precos/movimentos/
   entregas) -- fretes/clientes/vendas/previsoes/notificacoes não aparecem em
   nenhuma tela do representante, então não precisam de canal aqui. */

const REALTIME_TABLES_REP = [
  { table: "produtos", key: "codigo", getList: () => produtos, setList: (l) => { produtos = l; } },
  { table: "produtos_precos", key: "id", getList: () => produtosPrecos, setList: (l) => { produtosPrecos = l; } },
  { table: "movimentos", key: "id", getList: () => movimentos, setList: (l) => { movimentos = l; } },
  { table: "entregas", key: "id", getList: () => entregas, setList: (l) => { entregas = l; } }
];

let realtimeChannelsRep = [];
let realtimeReconnectTimerRep = null;
let realtimeReconnectTentativasRep = 0;
const REALTIME_MAX_TENTATIVAS = 6; // depois disso pausa e espera a pessoa voltar pra aba / a internet voltar
const REALTIME_INTERVALO_ENTRE_CANAIS_MS = 250;
let realtimePausadoRep = false;
let realtimeEscalonaTimersRep = [];

function agendarReconexaoRealtimeRep(motivo) {
  if (realtimeReconnectTimerRep || realtimePausadoRep) return;
  // tira os canais JÁ: sem isso a biblioteca do Supabase continua tentando entrar sozinha em cada canal, ao mesmo
  // tempo que a nossa reconexão, e as duas juntas estouram o limite de entradas do servidor (SocketJoinRateLimitReached)
  derrubarCanaisRealtimeRep();
  if (realtimeReconnectTentativasRep >= REALTIME_MAX_TENTATIVAS) {
    realtimePausadoRep = true;
    console.error(`Realtime pausado depois de ${REALTIME_MAX_TENTATIVAS} tentativas (${motivo}).`);
    toast("Atualização automática pausada. Se as telas não atualizarem sozinhas, recarregue a página.");
    return;
  }
  const espera = Math.min(60000, 5000 * Math.pow(2, realtimeReconnectTentativasRep));
  realtimeReconnectTentativasRep++;
  console.error(`Realtime desconectado (${motivo}) — reconectando em ${Math.round(espera / 1000)}s.`);
  realtimeReconnectTimerRep = setTimeout(() => { realtimeReconnectTimerRep = null; subscribeRealtimeRep(); }, espera);
}

function derrubarCanaisRealtimeRep() {
  realtimeEscalonaTimersRep.forEach(clearTimeout);
  realtimeEscalonaTimersRep = [];
  const antigos = realtimeChannelsRep;
  realtimeChannelsRep = []; // esvazia ANTES: o callback dos canais removidos é ignorado
  antigos.forEach(ch => sb.removeChannel(ch));
}

// Voltou pra aba ou a internet voltou depois da pausa: tenta de novo do zero
function retomarRealtimeSePausadoRep() {
  if (!realtimePausadoRep) return;
  realtimePausadoRep = false;
  realtimeReconnectTentativasRep = 0;
  subscribeRealtimeRep();
}

function subscribeRealtimeRep() {
  clearTimeout(realtimeReconnectTimerRep);
  realtimeReconnectTimerRep = null;
  derrubarCanaisRealtimeRep();

  // um canal por tabela (ver comentário no app.js), entrando um de cada vez
  let conectados = 0;
  REALTIME_TABLES_REP.forEach((def, i) => {
    realtimeEscalonaTimersRep.push(setTimeout(() => {
      const channel = sb.channel(`rt-rep-${def.table}`);
      channel.on("postgres_changes", { event: "*", schema: "public", table: def.table },
        (payload) => aplicarMudancaRealtimeRep(def, payload));
      realtimeChannelsRep.push(channel);
      channel.subscribe((status) => {
        // callback de um canal de assinatura anterior, já substituída numa
        // reconexão -- ignora pra não disparar reconexão em cascata.
        if (!realtimeChannelsRep.includes(channel)) return;
        if (status === "SUBSCRIBED") {
          realtimeReconnectTentativasRep = 0;
          if (++conectados === REALTIME_TABLES_REP.length) {
            console.log("Realtime conectado — atualizações automáticas ativas.");
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          agendarReconexaoRealtimeRep(`${def.table}: ${status}`);
        }
      });
    }, i * REALTIME_INTERVALO_ENTRE_CANAIS_MS));
  });
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") retomarRealtimeSePausadoRep(); });
window.addEventListener("online", retomarRealtimeSePausadoRep);

// Cancelado some de tudo; DECLINADA vai pra lista própria (arquivo de propostas declinadas).
// Se o mesmo id aparece mais de uma vez, vale a linha que veio por último (quem chama põe a mais nova no fim).
function separarDeclinadasRep(linhas) {
  const porId = new Map();
  linhas.forEach(e => porId.set(e.id, e));
  const todas = Array.from(porId.values()).filter(e => !e.cancelado);
  propostasDeclinadas = todas.filter(e => e.etapa === "DECLINADA");
  entregas = todas.filter(e => e.etapa !== "DECLINADA");
}

let rerenderTimerRep = null;
// Só re-renderiza as telas que já existem no DOM com o que já está em
// produtos/produtosPrecos/movimentos/entregas -- barato o bastante aqui (volume
// bem menor que o app principal) pra não precisar saber qual aba está ativa.
function scheduleRerenderRep() {
  clearTimeout(rerenderTimerRep);
  rerenderTimerRep = setTimeout(() => {
    renderRepCatalogo();
    renderRepEntregas();
    renderRepPropostas();
  }, 200);
}

function aplicarMudancaRealtimeRep(def, payload) {
  const list = def.getList();
  if (payload.eventType === "DELETE") {
    def.setList(list.filter(x => x[def.key] !== payload.old[def.key]));
  } else {
    const row = payload.new;
    // acha pelo valor ANTIGO da chave -- produtos.codigo é editável, então
    // payload.new já vem com o valor novo (mesmo cuidado do app.js).
    const chaveAntiga = payload.old && payload.old[def.key] !== undefined ? payload.old[def.key] : row[def.key];
    const idx = list.findIndex(x => x[def.key] === chaveAntiga);
    if (idx === -1) list.push(row);
    else list[idx] = row;
    def.setList(list);
  }
  // cancelado (UPDATE cancelado=true) sai da lista na hora, igual ao carregamento inicial
  if (def.table === "entregas") separarDeclinadasRep(propostasDeclinadas.concat(entregas));
  // Pedido do próprio representante mudou de etapa -- dispara o popup na hora,
  // não só na próxima visita (a comparação por localStorage abaixo continua
  // existindo como rede de segurança pra quando a aba estava fechada).
  if (def.table === "entregas" && currentUser) atualizarAlertaMudancaEtapa();
  scheduleRerenderRep();
}

/* ---------------- aviso: minha proposta mudou de etapa (só popup, sem card fixo) ---------------- */
/* Com o realtime acima, o popup já dispara na hora quando um pedido do
   representante muda de etapa enquanto a aba está aberta. A comparação por
   localStorage abaixo é a rede de segurança pra quando a aba estava FECHADA --
   assim o aviso também aparece ao reabrir o sistema depois de um tempo. */

const ETAPAS_CONHECIDAS_KEY = "torun_etapas_conhecidas_v1";

function carregarEtapasConhecidas() {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(ETAPAS_CONHECIDAS_KEY)) || {}));
  } catch (e) {
    return new Map();
  }
}

function salvarEtapasConhecidas(mapa) {
  localStorage.setItem(ETAPAS_CONHECIDAS_KEY, JSON.stringify(Object.fromEntries(mapa)));
}

function mostrarAlertaMudancaEtapaPopup(pedido) {
  const container = document.getElementById("propostaAlerts");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "proposta-alert-item";
  el.innerHTML = `
    <div class="titulo">
      <span>Pedido atualizado</span>
      <button type="button" class="fechar">✕</button>
    </div>
    <div>Nº ${escapeHtml(pedido.numero_pedido || "—")} agora está em "${escapeHtml(ETAPA_LABEL[pedido.etapa] || pedido.etapa)}"</div>
  `;
  container.appendChild(el);
  el.querySelector(".fechar").addEventListener("click", () => el.remove());
  setTimeout(() => el.remove(), 8000);
}

function atualizarAlertaMudancaEtapa() {
  avisarDecisoesCreditoRep();
  const meusPedidos = entregas.filter(e => e.created_by === currentUser.id);
  const anteriores = carregarEtapasConhecidas();
  if (anteriores.size > 0 && currentUserNotifMudancaEtapa) {
    meusPedidos.forEach(p => {
      const etapaAnterior = anteriores.get(p.id);
      if (etapaAnterior !== undefined && etapaAnterior !== p.etapa) {
        mostrarAlertaMudancaEtapaPopup(p);
      }
    });
  }
  salvarEtapasConhecidas(new Map(meusPedidos.map(p => [p.id, p.etapa])));
}

/* ---------------- boot / auth ---------------- */

async function boot() {
  initAuthUI();
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    currentUser = session.user;
    await afterLogin();
  } else {
    showLogin();
  }
}
document.addEventListener("DOMContentLoaded", boot);

function showLogin(message) {
  document.getElementById("loginScreen").style.display = "flex";
  document.getElementById("loadingScreen").style.display = "none";
  document.getElementById("repShell").style.display = "none";
  const erro = document.getElementById("loginErro");
  if (message) {
    erro.textContent = message;
    erro.style.display = "block";
  } else {
    erro.style.display = "none";
  }
}

function initAuthUI() {
  document.getElementById("formLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btnEntrar = e.target.querySelector('button[type="submit"]');
    if (btnEntrar && btnEntrar.disabled) return;
    if (btnEntrar) btnEntrar.disabled = true;
    const email = document.getElementById("loginEmail").value.trim();
    const senha = document.getElementById("loginSenha").value;
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) { showLogin("E-mail ou senha inválidos."); return; }
      currentUser = data.user;
      await afterLogin();
    } finally {
      if (btnEntrar) btnEntrar.disabled = false;
    }
  });
  document.getElementById("btnLogoutRep").addEventListener("click", async () => {
    await sb.auth.signOut();
    location.reload();
  });
}

// O servidor devolve no MÁXIMO 1000 linhas por consulta, na ordem física do banco (onde uma linha editada
// vai pro FIM). Com a tabela acima de 1000 linhas, a carga trazia um pedaço qualquer: preços de uma medida
// recém-editada sumiam e o estoque (soma dos movimentos) saía errado. Traz tudo, em páginas de 1000,
// ordenado por uma coluna fixa. Mesma ideia do selectTudoPaginado do app.js do escritório.
async function selectTudoPaginadoRep(tabela, colunas, ordenarPor, tamanhoPagina = 1000) {
  const linhas = [];
  for (let de = 0; ; de += tamanhoPagina) {
    const { data, error } = await sb.from(tabela).select(colunas).order(ordenarPor).range(de, de + tamanhoPagina - 1);
    if (error) return { data: null, error };
    linhas.push(...data);
    if (data.length < tamanhoPagina) return { data: linhas, error: null };
  }
}

// Estoque Previsto do portal. Pela função do banco, que já desconta o que outros reservaram e traz as reservas
// deste representante (cada uma com "usada"). Sem o SQL da reserva a função não existe: cai na leitura antiga.
async function carregarPrevisoesRep() {
  const res = await sb.rpc("previsoes_do_representante");
  if (!res.error && Array.isArray(res.data)) return { data: res.data, error: null };
  return await sb.from("previsoes").select("id, numero_processo, itens, data_chegada, status, representante").order("data_chegada", { ascending: true, nullsFirst: false });
}

async function recarregarPrevisoesRep() {
  const res = await carregarPrevisoesRep();
  if (!res.error) previsoes = res.data || [];
  if (document.getElementById("repTabEstoquePrevisto").style.display !== "none") renderRepEstoquePrevisto();
}

// afterLogin() liga os ouvintes de TODOS os formulários do portal. Se rodasse duas vezes (login enviado em
// duplicidade: Enter + clique, duplo clique), cada clique em "Enviar" disparava dois envios e criava registro em dobro.
let afterLoginIniciado = false;
async function afterLogin() {
  if (afterLoginIniciado) return;
  afterLoginIniciado = true;
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("loadingScreen").style.display = "flex";

  const { data: roleData, error: roleError } = await sb.from("user_roles")
    .select("role, nome, is_admin").eq("user_id", currentUser.id).maybeSingle();

  let acessoPortal = !roleError && !!roleData && (roleData.role === "representante" || !!roleData.is_admin);
  if (!roleError && roleData && !acessoPortal) {
    // login do escritório liberado pro portal por permissão própria (user_roles.pode_acessar_portal_representante,
    // sql/acesso_portal_representante.sql). Consulta à parte e só pra quem não é representante nem admin: o select
    // acima não pode ganhar coluna nova, senão o portal de TODO representante cairia se a coluna ainda não existisse.
    const { data: perm, error: erroPerm } = await sb.from("user_roles")
      .select("pode_acessar_portal_representante").eq("user_id", currentUser.id).maybeSingle();
    acessoPortal = !erroPerm && !!(perm && perm.pode_acessar_portal_representante);
  }

  if (!acessoPortal) {
    afterLoginIniciado = false;
    await sb.auth.signOut();
    showLogin("Este acesso é exclusivo para representantes.");
    return;
  }
  currentUserNome = roleData.nome || currentUser.email;
  document.getElementById("repNomeVendedor").textContent = currentUserNome;
  try {
    const { data: nomesRpc, error: erroNomes } = await sb.rpc("meus_nomes_representante");
    nomesApelidosRep = erroNomes || !Array.isArray(nomesRpc) ? [] : nomesRpc.map(n => String(n).trim().toLowerCase());
  } catch (_) { nomesApelidosRep = []; }
  try {
    const { data: eqRpc, error: erroEq } = await sb.rpc("minha_equipe");
    equipeRep = erroEq || !Array.isArray(eqRpc) ? [] : eqRpc.map(r => ({ user_id: r.user_id, nome: r.nome, nomes: (r.nomes || []).map(n => String(n).trim().toLowerCase()) }));
  } catch (_) { equipeRep = []; }
  // telefone e foto do perfil: consulta à parte e tolerante (se falhar, só fica sem foto)
  const { data: perfilExtra } = await sb.from("user_roles").select("telefone, avatar_path, pode_acessar_sem_venda").eq("user_id", currentUser.id).maybeSingle();
  currentUserTelefone = (perfilExtra && perfilExtra.telefone) || "";
  currentUserAvatarPath = (perfilExtra && perfilExtra.avatar_path) || null;
  renderAvatarRep();
  // permissão de reservar processo: consulta à parte e tolerante (sem o SQL a coluna não existe e o portal segue igual)
  try {
    const { data: permRes } = await sb.from("user_roles").select("pode_reservar_processos").eq("user_id", currentUser.id).maybeSingle();
    podeReservarProcessos = !!(permRes && permRes.pode_reservar_processos);
  } catch (_) { podeReservarProcessos = false; }
  // idem para dividir o pagamento, em consulta própria para uma coluna que falte não derrubar a outra permissão
  try {
    const { data: permDiv } = await sb.from("user_roles").select("pode_dividir_pagamento").eq("user_id", currentUser.id).maybeSingle();
    podeDividirPagamento = !!(permDiv && permDiv.pode_dividir_pagamento);
  } catch (_) { podeDividirPagamento = false; }
  // botão "Trocar de sistema": só para quem tem outro sistema (login do escritório com portal, ou representante com o Sem Venda liberado)
  const temOutroSistema = roleData.role !== "representante" || !!(perfilExtra && perfilExtra.pode_acessar_sem_venda);
  document.getElementById("btnTrocarSistemaRep").style.display = temOutroSistema ? "" : "none";

  const [produtosRes, precosRes, movimentosRes, entregasRes, vendasRes, clientesRes, previsoesRes, preCadastrosRes, prefRes, configRes, vinculosRes, listasRes] = await Promise.all([
    sb.from("produtos").select("codigo, medida, categoria, modelo, marca, carcaca, ic_iv, pr, cintas, cap_carga, psi, sulco_mm, larg_banda_mm, peso_kg, cubagem_m3, ncm, situacao, foto_path, foto_path_2").order("codigo"),
    selectTudoPaginadoRep("produtos_precos", "id, codigo, regiao, tipo_cliente, condicao_pagamento, frete, preco", "id"),
    selectTudoPaginadoRep("movimentos", "id, codigo, tipo, quantidade, data, entrega_id", "id"),
    sb.from("entregas").select("*").order("data", { ascending: false }),
    // view vendas_portal (sql/equipes_comissao_privacidade.sql): igual a vendas, mas sem a comissão do líder para quem não é o líder
    sb.from("vendas_portal").select("id, data, numero_nf_venda, numero_pedido, cliente, quantidade_pneus, valor_venda, valor_recebido, vendedor, comissao, forma_pagamento, obs, sub_representantes").order("data", { ascending: false }),
    sb.from("clientes").select("nome, estado"),
    carregarPrevisoesRep(),
    sb.from("clientes_pendentes").select("*").eq("created_by", currentUser.id).order("created_at", { ascending: false }),
    sb.from("user_preferences").select("tema, notif_mudanca_etapa").eq("user_id", currentUser.id).maybeSingle(),
    sb.from("configuracoes_site").select("proposta_validade_dias, estoque_baixo_limite").maybeSingle(),
    // clientes vinculados a este representante (sql/clientes_representantes.sql); o escritório com portal lê a tabela
    // inteira, por isso o filtro por user_id
    sb.from("clientes_representantes").select("cliente, user_id").in("user_id", [currentUser.id].concat(equipeRep.map(m => m.user_id))),
    // listas editáveis (sql/listas_opcoes.sql e listas_opcoes_catalogo.sql): status do Estoque Previsto, regiões e condições do
    // Catálogo. Sem a tabela ainda, valem as listas padrão do código
    sb.from("listas_opcoes").select("lista, valor, ordem, ativo, cor, fixo, extra").in("lista", ["previsto_status", "catalogo_regiao", "catalogo_condicao", "motivo_declinio"]).then(r => r, () => ({ data: null, error: true }))
  ]);
  // sem a tabela ainda (SQL não rodado): cai no histórico de vendas/pedidos, como era antes
  vinculosClientesRep = vinculosRes.error ? null : (vinculosRes.data || []).filter(r => r.user_id === currentUser.id).map(r => r.cliente);
  vinculosEquipeRep = vinculosRes.error ? [] : (vinculosRes.data || []).filter(r => r.user_id !== currentUser.id).map(r => ({ cliente: r.cliente, user_id: r.user_id }));
  if (produtosRes.error) toast("Erro ao carregar produtos.");
  if (precosRes.error) toast("Erro ao carregar tabela de preços.");
  if (movimentosRes.error) toast("Erro ao carregar movimentações de estoque.");
  if (entregasRes.error) toast("Erro ao carregar entregas.");
  produtos = produtosRes.data || [];
  produtosPrecos = precosRes.data || [];
  movimentos = movimentosRes.data || [];
  // pedido cancelado no admin some do Kanban de lá mas continua na tabela: aqui ele não aparece em lugar nenhum
  separarDeclinadasRep(entregasRes.data || []);
  vendas = vendasRes.data || [];
  if (vendasRes.error) {
    // view vendas_portal ainda não criada (SQL não rodado): lê a tabela como antes
    const daTabela = await sb.from("vendas").select("id, data, numero_nf_venda, numero_pedido, cliente, quantidade_pneus, valor_venda, valor_recebido, vendedor, comissao, forma_pagamento, obs, sub_representantes").order("data", { ascending: false });
    if (!daTabela.error) { vendasRes.error = null; vendasRes.data = daTabela.data; vendas = daTabela.data || []; }
  }
  if (vendasRes.error) {
    // coluna sub_representantes ainda não existe no banco (sql/vendas_sub_representantes.sql): carrega sem ela
    const semSub = await sb.from("vendas").select("id, data, numero_nf_venda, numero_pedido, cliente, quantidade_pneus, valor_venda, valor_recebido, vendedor, comissao, forma_pagamento, obs").order("data", { ascending: false });
    if (!semSub.error) vendas = semSub.data || [];
    else toast("Erro ao carregar vendas (meu desempenho ficará incompleto).");
  }
  // comissão do líder (sql/equipes_comissao_lider_tabela.sql): o banco só entrega a linha ao próprio líder; o pré-posto não recebe nada
  try {
    const { data: lids, error: errLid } = await sb.from("vendas_comissao_lider").select("venda_id, lider_nome, pct, valor");
    if (!errLid && lids && lids.length) {
      const porVenda = new Map(lids.map(r => [r.venda_id, { nome: r.lider_nome, pct: Number(r.pct) || 0, valor: Number(r.valor) || 0, lider: true }]));
      vendas.forEach(v => { const l = porVenda.get(v.id); if (l && !(v.sub_representantes || []).some(s => s.lider)) v.sub_representantes = (Array.isArray(v.sub_representantes) ? v.sub_representantes : []).concat([l]); });
    }
  } catch (_) { /* tabela ainda não criada: vale o que veio dentro da venda */ }
  clientesRep = clientesRes.data || [];
  previsoes = previsoesRes.data || [];
  const listasLinhas = listasRes && !listasRes.error && Array.isArray(listasRes.data) ? listasRes.data : null;
  previstoStatusAplicarRep(listasLinhas ? listasLinhas.filter(l => l.lista === "previsto_status") : null, new Set(previsoes.map(p => p.status)));
  catalogoListasAplicar(listasLinhas);
  motivosDeclinioAplicar(listasLinhas);
  meusPreCadastros = preCadastrosRes.data || [];
  currentUserTema = (prefRes.data && prefRes.data.tema) || null;
  currentUserNotifMudancaEtapa = prefRes.data ? prefRes.data.notif_mudanca_etapa !== false : true;
  propostaValidadeDias = (configRes.data && configRes.data.proposta_validade_dias) || 14;
  ESTOQUE_BAIXO_LIMITE = (configRes.data && configRes.data.estoque_baixo_limite) || 20;
  if (currentUserTema && localStorage.getItem(THEME_KEY) !== currentUserTema) {
    localStorage.setItem(THEME_KEY, currentUserTema);
    applyThemeChoice(currentUserTema);
  }
  atualizarAlertaMudancaEtapa();

  document.getElementById("repDataPedido").textContent = formatDateBR(todayISO());
  document.getElementById("repCatalogoRegiao").innerHTML = `<option value="">Selecione…</option>` + CATALOGO_REGIOES_FILTRO.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
  document.getElementById("repCatalogoCondicao").innerHTML = `<option value="">Selecione…</option>` + CATALOGO_CONDICOES.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  const tipoClienteOpcoesHtml = `<option value="">Selecione…</option>` + TIPO_CLIENTE_OPCOES.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(TIPO_CLIENTE_LABEL[t])}</option>`).join("");
  document.getElementById("repCatalogoTipoCliente").innerHTML = tipoClienteOpcoesHtml;
  document.getElementById("preCadTipoCliente").innerHTML = tipoClienteOpcoesHtml;
  document.getElementById("preCadTipoImovel").innerHTML = `<option value="">Tipo…</option>` + TIPOS_IMOVEL.map(t => `<option value="${t}">${t}</option>`).join("");

  document.getElementById("loadingScreen").style.display = "none";
  document.getElementById("repShell").style.display = "flex";
  initForm();
  initRepTabs();
  initMobileMenuRep();
  initRepCatalogo();
  initRepRelatorioPreco();
  initRepRelatoriosEstoque();
  initRepEntregas();
  initRepEstoquePrevisto();
  initRepClientes();
  initEscopoEquipeRep();
  initPreCadastroForm();
  initThemeToggle();
  initMinhasConfiguracoes();
  initRepDashboard();
  initCreditoRep();
  initRepFaturamento();
  renderRepDashboard();
  renderRepCatalogo();
  renderRepEntregas();
  await carregarClientesDetalhadosRep();
  renderRepClientes();
  renderMeusPreCadastros();
  renderRepFaturamento();
  subscribeRealtimeRep();
}

/* ---------------- cliente ---------------- */

// Lista de clientes pra busca por nome (carrega uma vez e reaproveita; o botão
// "Buscar cliente" sempre consulta de novo).
let clientesBuscaCache = null;
async function carregarClientesBusca(forcar) {
  if (clientesBuscaCache && !forcar) return { data: clientesBuscaCache };
  let { data, error } = await sb.from("clientes")
    .select("nome, razao_social, documento, endereco, estado, cidade, tipo_cliente, numero_endereco");
  // colunas novas ainda não criadas no banco (sql/cliente_endereco_numero_tipo.sql): usa a consulta de antes
  if (error) ({ data, error } = await sb.from("clientes")
    .select("nome, razao_social, documento, endereco, estado, cidade, tipo_cliente"));
  if (!error) clientesBuscaCache = data || [];
  return { data, error };
}

function semAcentoMinusculo(s) {
  return (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
// Digitou letra = busca por nome; só número/pontuação = CNPJ/CPF.
function termoEhNome(termo) {
  return /[a-zA-ZÀ-ÿ]/.test(termo);
}
function filtrarClientesPorNome(lista, termo) {
  const t = semAcentoMinusculo(termo).trim();
  if (!t) return [];
  return lista.filter(c => semAcentoMinusculo(c.nome).includes(t) || semAcentoMinusculo(c.razao_social).includes(t));
}

const CLIENTE_LISTA_LIMITE = 30;
function renderClienteBuscaLista(achados, termo) {
  const lista = document.getElementById("repClienteLista");
  if (achados.length === 0) {
    lista.innerHTML = `<div class="produto-combo-empty">Nenhum cliente encontrado.</div>`;
    lista.classList.add("show");
    return;
  }
  lista.innerHTML = achados.slice(0, CLIENTE_LISTA_LIMITE).map((c, i) => `
    <div class="produto-combo-item" data-idx="${i}">
      <span class="med">${destacarBuscaProduto(c.nome || c.razao_social || "—", termo)}</span>
      <span class="cod">${escapeHtml([c.documento, [c.cidade, c.estado].filter(Boolean).join("/")].filter(Boolean).join(" · "))}</span>
    </div>
  `).join("") + (achados.length > CLIENTE_LISTA_LIMITE ? `<div class="produto-combo-empty">+${achados.length - CLIENTE_LISTA_LIMITE} outros — digite mais pra refinar</div>` : "");
  lista.classList.add("show");
  lista._achados = achados;
}

async function atualizarSugestoesClienteRep() {
  const lista = document.getElementById("repClienteLista");
  const termo = document.getElementById("repDocumento").value;
  if (!termo.trim() || !termoEhNome(termo)) { lista.classList.remove("show"); return; }
  const { data } = await carregarClientesBusca(false);
  // o campo pode ter mudado enquanto carregava
  if (document.getElementById("repDocumento").value !== termo) return;
  renderClienteBuscaLista(filtrarClientesPorNome(data || [], termo), termo.trim());
}

async function buscarClienteRep() {
  const docInput = document.getElementById("repDocumento").value;
  const docNormalizado = normalizarDocumento(docInput);
  const erroEl = document.getElementById("repClienteErro");
  erroEl.style.display = "none";
  document.getElementById("repClienteLista").classList.remove("show");
  document.getElementById("repClienteGrid").style.display = "none";
  document.getElementById("repItensBox").style.display = "none";
  clienteAtual = null;

  const porNome = termoEhNome(docInput);
  if (!docInput.trim() || (!porNome && !docNormalizado)) {
    erroEl.textContent = "Digite o nome, CNPJ ou CPF do cliente.";
    erroEl.style.display = "block";
    return;
  }

  const { data, error } = await carregarClientesBusca(true);

  if (error) {
    erroEl.textContent = "Erro ao consultar cliente. Tente novamente.";
    erroEl.style.display = "block";
    return;
  }

  let encontrado;
  if (porNome) {
    const achados = filtrarClientesPorNome(data || [], docInput);
    if (achados.length > 1) {
      renderClienteBuscaLista(achados, docInput.trim());
      return;
    }
    encontrado = achados[0];
  } else {
    encontrado = (data || []).find(c => normalizarDocumento(c.documento) === docNormalizado);
  }
  if (!encontrado) {
    erroEl.innerHTML = `<span>Cliente não encontrado — solicite o cadastro antes de continuar.</span>
      <button type="button" class="btn primary" id="btnIrPreCadastro">Fazer pré-cadastro →</button>`;
    erroEl.style.display = "flex";
    document.getElementById("btnIrPreCadastro").addEventListener("click", () => irParaPreCadastro(docInput.trim()));
    return;
  }
  selecionarClienteRep(encontrado);
}

// Atalho do novo pedido: abre a aba Pré-cadastro com o que foi digitado.
function irParaPreCadastro(termo) {
  document.getElementById("formPreCadastroCliente").reset();
  const campoNome = document.getElementById("preCadNome");
  const campoDoc = document.getElementById("preCadDocumento");
  if (termo) {
    if (termoEhNome(termo)) campoNome.value = termo;
    else campoDoc.value = termo;
  }
  document.getElementById("repPreCadAviso").style.display = "";
  document.querySelector('#repSidebar [data-reptab="precadastro"]').click();
  (campoNome.value ? document.getElementById("preCadRazaoSocial") : campoNome).focus();
}

function selecionarClienteRep(encontrado) {
  document.getElementById("repDocumento").value = encontrado.nome || encontrado.razao_social || encontrado.documento || "";
  document.getElementById("repClienteLista").classList.remove("show");
  clienteAtual = encontrado;
  document.getElementById("repClienteNome").textContent = encontrado.nome || "—";
  document.getElementById("repRazaoSocial").textContent = encontrado.razao_social || "—";
  document.getElementById("repEndereco").textContent = [enderecoCompletoCliente(encontrado), encontrado.cidade, encontrado.estado].filter(Boolean).join(" — ") || "—";
  document.getElementById("repVendedorDisplay").textContent = currentUserNome;
  document.getElementById("repClienteGrid").style.display = "flex";
  document.getElementById("repItensBox").style.display = "block";

  document.getElementById("repCatalogoRegiao").value = regiaoDoUF(encontrado.estado);
  document.getElementById("repCatalogoTipoCliente").value = encontrado.tipo_cliente || "";
  document.querySelectorAll("#repItens tr").forEach(tr => {
    preencherValorSugerido(tr, tr.querySelector(".rep-item-produto").value);
  });

  if (!document.querySelectorAll("#repItens tr").length) {
    document.getElementById("repItens").appendChild(createItemRowRep());
    updateRemoveVisibilityRep();
  }
  creditoBoletoRep = null; // outro cliente: confere o crédito dele de novo
  atualizarPainelCreditoRep();
}

/* ---------------- itens ---------------- */

// Destaca a parte do texto que bateu com o termo digitado (achado igual em
// vários lugares do app -- busca simples de substring, não regex).
function destacarBuscaProduto(texto, termo) {
  if (!termo) return escapeHtml(texto);
  const i = texto.toLowerCase().indexOf(termo.toLowerCase());
  if (i === -1) return escapeHtml(texto);
  return escapeHtml(texto.slice(0, i)) + "<mark>" + escapeHtml(texto.slice(i, i + termo.length)) + "</mark>" + escapeHtml(texto.slice(i + termo.length));
}

const PRODUTO_COMBO_LIMITE = 50;

function renderProdutoComboLista(lista, termo) {
  const t = termo.trim().toLowerCase();
  let achados = t
    ? produtos.filter(p => p.codigo.toLowerCase().includes(t) || p.medida.toLowerCase().includes(t))
    : produtos;
  if (achados.length === 0) {
    lista.innerHTML = `<div class="produto-combo-empty">Nenhum produto encontrado.</div>`;
    lista.classList.add("show");
    return;
  }
  const cortado = achados.length > PRODUTO_COMBO_LIMITE;
  lista.innerHTML = achados.slice(0, PRODUTO_COMBO_LIMITE).map(p => `
    <div class="produto-combo-item" data-codigo="${escapeHtml(p.codigo)}" data-medida="${escapeHtml(p.medida)}">
      <span class="med">${destacarBuscaProduto(p.medida, termo)}</span>
      <span class="cod">${destacarBuscaProduto(p.codigo, termo)}</span>
    </div>
  `).join("") + (cortado ? `<div class="produto-combo-empty">+${achados.length - PRODUTO_COMBO_LIMITE} outros — digite mais pra refinar</div>` : "");
  lista.classList.add("show");
}

function createItemRowRep() {
  itemRowSeq++;
  const tr = document.createElement("tr");
  tr.dataset.rowId = itemRowSeq;
  tr.innerHTML = `
    <td>
      <div class="produto-combo">
        <input type="text" class="rep-item-produto-busca" placeholder="Digite o código ou a medida..." autocomplete="off">
        <input type="hidden" class="rep-item-produto">
        <div class="produto-combo-lista"></div>
      </div>
    </td>
    <td class="num"><input type="number" class="rep-item-qtd" min="1" step="1" placeholder="Qtd"></td>
    <td class="num"><input type="number" class="rep-item-valor" min="0" step="0.01" placeholder="0,00"></td>
    <td class="num"><input type="number" class="rep-item-sugerido" min="0" step="0.01" placeholder="0,00"><div class="rep-item-desc-calc"></div></td>
    <td class="num rep-item-valor-total">${formatMoney(0)}</td>
    <td><button type="button" class="rep-item-remove" title="Remover item">×</button></td>
  `;
  tr.querySelectorAll(".rep-item-qtd, .rep-item-valor, .rep-item-sugerido").forEach(inp => {
    inp.addEventListener("input", recalcularTotais);
  });
  // quantidade acima do saldo trava o envio: reavalia todas as linhas (a mesma medida pode estar em mais de uma)
  tr.querySelector(".rep-item-qtd").addEventListener("input", atualizarAvisosEstoqueRep);
  // Marca o valor como digitado à mão -- só dispara em digitação de verdade
  // (setar .value por JS, como preencherValorSugerido faz, não dispara "input"),
  // então dá pra distinguir sugestão automática de edição manual sem precisar
  // rastrear estado à parte (achado em revisão de código).
  tr.querySelector(".rep-item-valor").addEventListener("input", (e) => {
    e.target.dataset.manual = "1";
  });

  // Busca de produto: campo de texto (filtra por código OU medida) + lista de
  // sugestões, em vez do <select> nativo com todos os produtos -- pedido do
  // usuário, mais fácil de achar a medida digitando o código. `.rep-item-produto`
  // (hidden) continua guardando só o código, igual antes -- todo o resto do
  // código (preencherValorSugerido, salvarPedidoRep etc.) lê só esse .value,
  // sem precisar saber que por trás agora é um campo de busca.
  const buscaInput = tr.querySelector(".rep-item-produto-busca");
  const codigoInput = tr.querySelector(".rep-item-produto");
  const combolista = tr.querySelector(".produto-combo-lista");

  function selecionarProduto(codigo, medida) {
    buscaInput.value = `${codigo} — ${medida}`;
    codigoInput.value = codigo;
    combolista.classList.remove("show");
    // Trocou de produto na linha -- o valor manual antigo era de OUTRO pneu,
    // não faz sentido continuar "travado" pro produto novo.
    delete tr.querySelector(".rep-item-valor").dataset.manual;
    preencherValorSugerido(tr, codigo);
    atualizarAvisosEstoqueRep();
  }

  buscaInput.addEventListener("input", () => {
    codigoInput.value = "";
    atualizarAvisosEstoqueRep();
    renderProdutoComboLista(combolista, buscaInput.value);
  });
  // Com produto já escolhido o campo mostra "código — medida", que não casa com o filtro:
  // ao clicar, seleciona o texto (digitar substitui) e mostra a lista completa de novo.
  const abrirLista = () => {
    if (codigoInput.value) {
      buscaInput.select();
      renderProdutoComboLista(combolista, "");
    } else {
      renderProdutoComboLista(combolista, buscaInput.value);
    }
  };
  buscaInput.addEventListener("focus", abrirLista);
  buscaInput.addEventListener("click", () => { if (!combolista.classList.contains("show")) abrirLista(); });
  buscaInput.addEventListener("blur", () => {
    // pequeno atraso pra deixar o "mousedown" da lista disparar antes do blur
    // fechar tudo -- clicar numa opção conta como clique, não como "saiu do campo"
    setTimeout(() => combolista.classList.remove("show"), 150);
  });
  buscaInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") combolista.classList.remove("show");
  });
  combolista.addEventListener("mousedown", (e) => {
    const item = e.target.closest(".produto-combo-item");
    if (!item) return;
    selecionarProduto(item.dataset.codigo, item.dataset.medida);
  });

  tr.querySelector(".rep-item-remove").addEventListener("click", () => {
    tr.remove();
    recalcularTotais();
    updateRemoveVisibilityRep();
    atualizarAvisosEstoqueRep();
    atualizarBannerEstoqueRep(false);
  });
  return tr;
}

/* ---------------- aviso e trava de estoque por item (pedido novo) ---------------- */

// "zerado" = saldo <= 0 e "excede" = quantidade pedida (somando as linhas da mesma medida) acima do saldo:
// os dois travam o envio. "baixo" = saldo > 0 e abaixo do limite configurado em Administração (só avisa).
// Mesmo critério de statusEstoque().
function qtdPedidaPorCodigoRep() {
  const porCodigo = {};
  document.querySelectorAll("#repItens tr").forEach(r => {
    const cod = r.querySelector(".rep-item-produto").value;
    if (cod) porCodigo[cod] = (porCodigo[cod] || 0) + (parseFloat(r.querySelector(".rep-item-qtd").value) || 0);
  });
  return porCodigo;
}

function qtdJaBaixadaDoPedidoEditadoRep(codigo) {
  if (!editandoPropostaId) return 0;
  const e = entregas.find(x => x.id === editandoPropostaId);
  if (!e || e.etapa === "PRE_VENDA") return 0;
  return (e.itens || []).filter(it => it.codigo === codigo).reduce((a, it) => a + (Number(it.quantidade) || 0), 0);
}

function atualizarAvisosEstoqueRep() {
  const porCodigo = qtdPedidaPorCodigoRep();
  document.querySelectorAll("#repItens tr").forEach(r => atualizarAvisoEstoqueRep(r, porCodigo));
}

function atualizarAvisoEstoqueRep(tr, porCodigo) {
  const antigo = tr.querySelector(".estoque-aviso-linha");
  if (antigo) antigo.remove();
  tr.classList.remove("estoque-baixo", "estoque-zerado");
  delete tr.dataset.estoqueMotivo;
  const codigo = tr.querySelector(".rep-item-produto").value;
  // proposta presa a uma reserva de processo: o limite é o saldo da reserva (o processo ainda não chegou, não há estoque)
  if (reservaAtualRep) {
    if (codigo) {
      const saldoRes = reservaAtualRep.saldos[codigo] || 0;
      const qtdRes = (porCodigo || qtdPedidaPorCodigoRep())[codigo] || 0;
      if (qtdRes > saldoRes) {
        tr.classList.add("estoque-zerado");
        tr.dataset.estoqueMotivo = "excede";
        const msg = saldoRes > 0
          ? `Sua reserva tem <span class="mono">${saldoRes} un.</span> desta medida e a proposta tem <span class="mono">${qtdRes}</span>. Reduza para no máximo <span class="mono">${saldoRes}</span>.`
          : `Esta medida não está na sua reserva deste processo. Remova este item.`;
        tr.querySelector(".produto-combo").insertAdjacentHTML("afterend", `<div class="estoque-aviso-linha"><div class="estoque-aviso zerado"><span>${msg}</span></div></div>`);
        atualizarBannerEstoqueRep(false);
        return { nivel: "excede", saldo: saldoRes };
      }
    }
    atualizarBannerEstoqueRep(false);
    return null;
  }
  if (codigo) {
    // pedido que voltou com crédito negado já baixou o estoque: o que ele mesmo tem de cada medida volta para o saldo na conta
    const saldo = computeSaldoProduto(codigo) + qtdJaBaixadaDoPedidoEditadoRep(codigo);
    const status = statusEstoque(saldo);
    const qtdTotal = (porCodigo || qtdPedidaPorCodigoRep())[codigo] || 0;
    const nivel = status === "esgotado" ? "zerado" : (qtdTotal > saldo ? "excede" : (status === "baixo" ? "baixo" : null));
    if (nivel) {
      tr.classList.add(nivel === "baixo" ? "estoque-baixo" : "estoque-zerado");
      if (nivel === "excede") tr.dataset.estoqueMotivo = "excede";
      const aviso = nivel === "zerado"
        ? `<div class="estoque-aviso zerado">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6"/><path d="m15 9-6 6"/></svg>
            <span>Medida sem estoque. Remova este item para continuar.</span>
          </div>`
        : nivel === "excede"
        ? `<div class="estoque-aviso zerado">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6"/><path d="m15 9-6 6"/></svg>
            <span>Só há <span class="mono">${saldo} un.</span> em estoque e o pedido tem <span class="mono">${qtdTotal}</span>. Reduza para no máximo <span class="mono">${saldo}</span>.</span>
          </div>`
        : `<div class="estoque-aviso baixo">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5"/><path d="M12 17.6v.1"/></svg>
            <span>Estoque baixo: restam só <span class="mono">${saldo} un.</span> desta medida.</span>
          </div>`;
      tr.querySelector(".produto-combo").insertAdjacentHTML("afterend", `<div class="estoque-aviso-linha">${aviso}</div>`);
      atualizarBannerEstoqueRep(false);
      return { nivel, saldo };
    }
  }
  atualizarBannerEstoqueRep(false);
  return null;
}

// Faixa vermelha acima do botão: só aparece depois de tentar salvar com medida zerada, e
// some sozinha quando a última linha zerada é trocada ou removida.
function atualizarBannerEstoqueRep(forcarMostrar) {
  const banner = document.getElementById("repAvisoEstoque");
  const travadas = Array.from(document.querySelectorAll("#repItens tr.estoque-zerado"));
  const nomes = tr => tr.querySelector(".rep-item-produto-busca").value;
  const zerados = [...new Set(travadas.filter(tr => tr.dataset.estoqueMotivo !== "excede").map(nomes))];
  const acima = [...new Set(travadas.filter(tr => tr.dataset.estoqueMotivo === "excede").map(nomes))];
  if (!zerados.length && !acima.length) { banner.style.display = "none"; return; }
  if (!forcarMostrar && banner.style.display === "none") return;
  const partes = [];
  if (zerados.length) partes.push(`Remova ${zerados.length > 1 ? "as medidas sem estoque" : "a medida sem estoque"}: ${zerados.join("; ")}.`);
  if (acima.length) partes.push(`Reduza ${acima.length > 1 ? "as quantidades que passam" : "a quantidade que passa"} d${reservaAtualRep ? "a reserva" : "o estoque"}: ${acima.join("; ")}.`);
  document.getElementById("repAvisoEstoqueTexto").textContent = partes.join(" ");
  banner.style.display = "flex";
}

function preencherValorSugerido(tr, codigo) {
  if (!codigo) return;
  const valorInput = tr.querySelector(".rep-item-valor");
  // Representante já digitou um valor à mão nessa linha -- não mexe. Sem isso,
  // mudar região/tipo/condição enquanto ainda está preenchendo os filtros
  // (comum -- ninguém preenche os 3 de uma vez) apagava o valor digitado, sem
  // ter preço nenhum pra sugerir no lugar (achado em revisão de código).
  const regiao = document.getElementById("repCatalogoRegiao").value;
  const tipoCliente = document.getElementById("repCatalogoTipoCliente").value;
  const condicao = document.getElementById("repCatalogoCondicao").value;
  const frete = document.getElementById("repFrete").value; // CIF ou FOB: define qual tabela de preço vale pro pedido
  // sem os 3 filtros preenchidos, ou sem preço cadastrado pra essa combinação,
  // limpa o campo -- nunca deixa um valor de uma combinação anterior (regiao/
  // tipo/condição diferente, ou já desmarcada) parecer que ainda é o certo.
  // O frete também precisa estar escolhido: CIF e FOB têm preços diferentes.
  const preco = (regiao && tipoCliente && condicao && frete)
    ? produtosPrecos.find(p =>
        p.codigo === codigo && p.regiao === regiao && p.tipo_cliente === tipoCliente && p.condicao_pagamento === condicao && (p.frete || FRETE_PADRAO) === frete)
    : null;
  if (preco) {
    // Preço da tabela: sempre vale e fica travado (sobrescreve até um valor digitado antes, de quando ainda não havia tabela).
    valorInput.value = Number(preco.preco).toFixed(2);
    valorInput.readOnly = true;
    delete valorInput.dataset.manual;
  } else {
    // Sem preço pra combinação: destrava pra digitar; só limpa se o valor não foi digitado à mão.
    valorInput.readOnly = false;
    if (valorInput.dataset.manual !== "1") valorInput.value = "";
  }
  recalcularTotais();
}

function updateRemoveVisibilityRep() {
  const rows = document.querySelectorAll("#repItens tr");
  rows.forEach(r => { r.querySelector(".rep-item-remove").style.visibility = rows.length > 1 ? "visible" : "hidden"; });
}

/* ---------------- catálogo (somente leitura) ---------------- */

const CATALOGO_BUCKET = "produtos-fotos";
const repCatalogoPrazosAbertos = new Set();

function fotoProdutoUrlRep(path) {
  if (!path) return null;
  const { data } = sb.storage.from(CATALOGO_BUCKET).getPublicUrl(path);
  return data ? data.publicUrl : null;
}

function getPrecoProdutoRep(codigo, regiao, tipoCliente, condicao, frete) {
  const f = frete || FRETE_PADRAO;
  const p = produtosPrecos.find(x => x.codigo === codigo && x.regiao === regiao && x.tipo_cliente === tipoCliente && x.condicao_pagamento === condicao && (x.frete || FRETE_PADRAO) === f);
  return p ? Number(p.preco) : null;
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

function populateRepCatalogoFiltros() {
  const selCategoria = document.getElementById("repCatFiltroCategoria");
  const atual = selCategoria.value;
  const categorias = [...new Set(
    produtos.map(p => p.categoria).filter(Boolean)
  )].sort();
  // valor da option continua o bruto (comparado direto contra p.categoria) -- só o texto
  // mostrado passa pela normalização, senão o dropdown mostrava "CARGAS_TBR" em vez de "Cargas/TBR"
  selCategoria.innerHTML = `<option value="">Todas</option>` + categorias.map(c =>
    `<option value="${escapeHtml(c)}">${escapeHtml(CATEGORIA_NORM_LOOKUP[normalizarCategoria(c)] || c)}</option>`
  ).join("");
  if (categorias.includes(atual)) selCategoria.value = atual;

  const selCondicao = document.getElementById("repCatCondicaoView");
  if (selCondicao.options.length <= 1) {
    selCondicao.innerHTML = `<option value="">Todos os parcelamentos</option>` + CATALOGO_CONDICOES.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  }
  const selRegiao = document.getElementById("repCatRegiao");
  if (selRegiao.options.length <= 1) {
    selRegiao.innerHTML = `<option value="">Todas as regiões</option>` + CATALOGO_REGIOES_FILTRO.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
  }

  const opcoesHtml = TIPO_CLIENTE_OPCOES.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(TIPO_CLIENTE_LABEL[t])}</option>`).join("");
  // "Todos os tipos" só existe no filtro da lista (mostra todos os pneus, sem valores); o
  // seletor do modal precisa de um tipo concreto pra montar a grade de preços.
  [[document.getElementById("repCatTipoClienteView"), `<option value="${CATALOGO_TODOS_TIPOS}">Todos os tipos</option>`],
   [document.getElementById("repCatalogoModalTipoCliente"), ""]].forEach(([sel, extra]) => {
    if (sel && sel.options.length === 0) {
      sel.innerHTML = extra + opcoesHtml;
      sel.value = "CONSUMO";
    }
  });
}

function getPrecosDoProdutoRep(codigo, tipoCliente, frete) {
  return produtosPrecos.filter(p => p.codigo === codigo && (!tipoCliente || p.tipo_cliente === tipoCliente) && (!frete || (p.frete || FRETE_PADRAO) === frete));
}

function buildPrecoMatrixHtmlRep(codigo, tipoCliente, frete) {
  const f = frete || FRETE_PADRAO;
  const precos = getPrecosDoProdutoRep(codigo, tipoCliente, f);
  if (precos.length === 0) {
    return `<div class="muted" style="padding:8px 0;">Nenhum preço ${f} cadastrado para este produto (${escapeHtml(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente)}) ainda.</div>`;
  }
  const regs = regioesDoTipo(tipoCliente);
  const linhas = CATALOGO_CONDICOES.map(cond => {
    const cells = regs.map(r => precos.find(x => x.regiao === r && x.condicao_pagamento === cond));
    if (cells.every(c => !c)) return "";
    return `<tr><td class="mono">${escapeHtml(cond)}</td>${cells.map(c => `<td class="num mono">${c ? formatMoney(Number(c.preco)) : "—"}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="catalogo-preco-table">
    <thead><tr><th>Parcelamento</th>${regs.map(r => `<th>${escapeHtml(r)}</th>`).join("")}</tr></thead>
    <tbody>${linhas}</tbody>
  </table></div>`;
}

// Pneus que o Catálogo considera antes dos filtros de preço -- mesma regra do Catálogo interno
// (app.js catalogoProdutosVisiveis()), exceto que aqui o representante SEMPRE só vê o que tem
// estoque (essa parte já era assim antes e continua igual -- é a regra intencional do portal).
function catalogoProdutosVisiveisRep(search, categoria) {
  let rows = produtos.filter(p => p.situacao !== "DESCONTINUADO" && computeSaldoProduto(p.codigo) > 0);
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

function renderRepCatalogo() {
  populateRepCatalogoFiltros();
  restringirTiposPorCategoria("repCatFiltroCategoria", "repCatTipoClienteView");

  const search = (document.getElementById("repCatSearch").value || "").trim().toLowerCase();
  const categoria = document.getElementById("repCatFiltroCategoria").value;
  const condicao = document.getElementById("repCatCondicaoView").value;
  const regiao = document.getElementById("repCatRegiao").value;
  const frete = document.getElementById("repCatFrete").value || FRETE_PADRAO;
  const exibirValores = document.getElementById("repCatExibirValores").checked;
  const tipoSelecionado = document.getElementById("repCatTipoClienteView").value || "CONSUMO";
  const todosTipos = tipoSelecionado === CATALOGO_TODOS_TIPOS;
  const tipoCliente = todosTipos ? "CONSUMO" : tipoSelecionado;
  const tipoFiltro = todosTipos ? "" : tipoCliente;

  let rows = catalogoProdutosVisiveisRep(search, categoria);
  // Tipos restritos por categoria (Consumo = Passeio, Indústria = Cargas/TBR): os demais pneus nem entram na lista
  if (tipoFiltro) rows = rows.filter(p => tipoValeParaCategoria(tipoFiltro, p.categoria));

  // Pneu com preço só aparece se tiver preço que bata com TODOS os filtros de preço ativos
  // (tipo de cliente sempre, condição/região quando escolhidas); pneu sem preço NENHUM
  // aparece com o aviso "Sem preço cadastrado" -- mesma regra do Catálogo interno.
  const codigosComPreco = new Set(produtosPrecos.map(x => x.codigo));
  const rowsAntesFiltroPreco = rows.length;
  rows = rows.filter(p => !codigosComPreco.has(p.codigo)
    ? (!condicao && !regiao)
    : getPrecosDoProdutoRep(p.codigo, tipoFiltro, frete).some(x =>
        (!condicao || x.condicao_pagamento === condicao) && (!regiao || x.regiao === regiao)
      ));

  rows.sort((a, b) => a.codigo.localeCompare(b.codigo));

  const semPrecoMostrados = rows.filter(p => !codigosComPreco.has(p.codigo)).length;
  const ocultos = rowsAntesFiltroPreco - rows.length;
  const partesContador = [`Mostrando <span class="num">${fmt(rows.length)}</span> de <span class="num">${fmt(rowsAntesFiltroPreco)}</span> pneus`];
  if (semPrecoMostrados) partesContador.push(`<span class="num">${fmt(semPrecoMostrados)}</span> sem preço cadastrado`);
  if (ocultos) {
    partesContador.push(`<span class="aviso-oculto">${condicao || regiao
      ? `${fmt(ocultos)} sem preço que bata com os filtros de preço`
      : `${fmt(ocultos)} ${ocultos === 1 ? "tem" : "têm"} preço só de outro tipo de cliente ou da outra tabela de frete — escolha "Todos os tipos" para ver`}</span>`);
  }
  document.getElementById("repCatalogoContador").innerHTML = partesContador.map(t => `<span>${t}</span>`).join("");

  const grid = document.getElementById("repCatalogoGrid");
  const empty = document.getElementById("repCatalogoEmpty");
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
      : "Nenhum produto em estoque encontrado.";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  const condicaoAtual = condicao || "A VISTA";

  grid.innerHTML = rows.map(p => {
    const fotoUrl = fotoProdutoUrlRep(p.foto_path);
    const fotoUrl2 = fotoProdutoUrlRep(p.foto_path_2);
    const fotosCard = [fotoUrl, fotoUrl2].filter(Boolean);
    const aberto = repCatalogoPrazosAbertos.has(p.codigo);
    const specs = [
      ["PR / Lonas", p.pr], ["Cintas", p.cintas], ["Cap. carga", p.cap_carga],
      ["PSI", p.psi], ["Sulco (mm)", p.sulco_mm], ["Peso (kg)", p.peso_kg]
    ];
    const temAlgumSpec = specs.some(([, v]) => v);
    const saldoProduto = computeSaldoProduto(p.codigo);
    const statusSaldo = statusEstoque(saldoProduto);

    const semPrecoNenhum = !codigosComPreco.has(p.codigo);
    const chipsTipos = todosTipos ? TIPO_CLIENTE_OPCOES.filter(t => tipoValeParaCategoria(t, p.categoria)).map(t => {
      const tem = getPrecosDoProdutoRep(p.codigo, t, frete).some(x =>
        (!condicao || x.condicao_pagamento === condicao) && (!regiao || x.regiao === regiao));
      return `<span class="cat-tipo-chip${tem ? " tem" : ""}">${tem ? "✓ " : "— "}${escapeHtml(TIPO_CLIENTE_LABEL[t])}</span>`;
    }).join("") : "";
    const temPrecoNestaCondicao = getPrecosDoProdutoRep(p.codigo, tipoCliente, frete)
      .some(x => x.condicao_pagamento === condicaoAtual && (!regiao || x.regiao === regiao));
    // Card compacto: só as regiões COM preço pra essa condição (linha "—" escondida); com
    // região filtrada, mostra só ela. A tabela "Ver todos os prazos" mostra tudo, com "—".
    const precoPorRegiao = temPrecoNestaCondicao ? regioesDoTipo(tipoCliente)
      .filter(r => !regiao || r === regiao)
      .map(r => ({ r, preco: getPrecoProdutoRep(p.codigo, r, tipoCliente, condicaoAtual, frete) }))
      .filter(x => x.preco !== null)
      .map(({ r, preco }) => `<div class="catalogo-prazo-row">
        <span>${escapeHtml(r)}</span>
        <span class="mono">${formatMoney(preco)}</span>
      </div>`).join("") : "";

    // foto em destaque: 2 fotos dividem lado a lado, 1 ocupa tudo, 0 mostra um placeholder
    const slotsFoto = fotosCard.length > 0 ? fotosCard : [null];
    const fotoHeroHtml = slotsFoto.map((url, i) => `
      <div class="catalogo-card-foto-slot" ${url ? `data-repcatfoto="${escapeHtml(p.codigo)}" data-repcatfotoidx="${i}"` : ""}>
        ${url ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(p.codigo)}">` : `<div class="catalogo-foto-vazia"><svg class="ic" viewBox="0 0 20 20"><use href="#i-image"/></svg></div>`}
      </div>
    `).join("");

    return `
      <div class="catalogo-card" data-repcatcard="${escapeHtml(p.codigo)}">
        <div class="catalogo-foto-hero">${fotoHeroHtml}</div>
        <div class="catalogo-foto-overlay-top">
          ${p.categoria ? `<span class="catalogo-badge">${escapeHtml(CATEGORIA_NORM_LOOKUP[normalizarCategoria(p.categoria)] || p.categoria)}</span>` : "<span></span>"}
          <span class="status-pill pill-${statusSaldo}">${saldoProduto > 0 ? `${fmt(saldoProduto)} un.` : "Sem estoque"}</span>
        </div>
        <button type="button" class="catalogo-card-editbtn" data-repeditcard="${escapeHtml(p.codigo)}" title="Ver no Catálogo (fotos e preços)">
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

        ${!exibirValores ? "" : `
        <div class="catalogo-card-divider"></div>
        ${semPrecoNenhum ? `<div class="catalogo-preco-aviso" style="margin-top:0;">Sem preço cadastrado ainda.</div>` : todosTipos ? `
        <div class="catalogo-preco-condicao">Preços cadastrados</div>
        <div class="cat-tipos">${chipsTipos}</div>
        <div class="cat-dica">Escolha um tipo de cliente acima para ver os valores.</div>` : `
        <div class="catalogo-preco-condicao">Preço —${escapeHtml(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente)} · ${escapeHtml(condicaoAtual)}${regiao ? ` · ${escapeHtml(regiao)}` : ""}</div>
        ${temPrecoNestaCondicao
          ? `<div class="catalogo-prazos-lista aberto">${precoPorRegiao}</div>`
          : `<div class="catalogo-preco-aviso">Tem preço de ${escapeHtml(TIPO_CLIENTE_LABEL[tipoCliente] || tipoCliente)}, mas não pra "${escapeHtml(condicaoAtual)}"${regiao ? ` na região ${escapeHtml(regiao)}` : ""}. Veja "Ver todos os prazos" abaixo.</div>`}

        <button type="button" class="btn small outline" style="width:100%;margin-top:10px;" data-reptoggleprazos="${escapeHtml(p.codigo)}">${aberto ? "Ocultar todos os prazos" : "Ver todos os prazos"}</button>
        <div class="catalogo-prazos-matriz" style="display:${aberto ? "" : "none"};">
          ${aberto ? buildPrecoMatrixHtmlRep(p.codigo, tipoCliente, frete) : ""}
        </div>`}
        `}
        </div>
      </div>
    `;
  }).join("");

  grid.querySelectorAll("[data-repeditcard]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openRepCatalogoModal(btn.dataset.repeditcard);
    });
  });
  grid.querySelectorAll("[data-repcatfoto]").forEach(slotEl => {
    slotEl.addEventListener("click", (e) => {
      e.stopPropagation();
      const prod = produtos.find(x => x.codigo === slotEl.dataset.repcatfoto);
      if (!prod) return;
      const urls = [fotoProdutoUrlRep(prod.foto_path), fotoProdutoUrlRep(prod.foto_path_2)].filter(Boolean);
      openCatalogoFotoLightbox(urls, Number(slotEl.dataset.repcatfotoidx) || 0);
    });
  });
  grid.querySelectorAll("[data-reptoggleprazos]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const codigo = btn.dataset.reptoggleprazos;
      if (repCatalogoPrazosAbertos.has(codigo)) repCatalogoPrazosAbertos.delete(codigo);
      else repCatalogoPrazosAbertos.add(codigo);
      renderRepCatalogo();
    });
  });
}

let repCatalogoEditingCodigo = null;

function renderRepCatalogoModalPrecos(codigo) {
  const tipoCliente = document.getElementById("repCatalogoModalTipoCliente").value || "CONSUMO";
  const frete = document.getElementById("repCatalogoModalFrete").value || FRETE_PADRAO;
  document.getElementById("repCatalogoModalPrecoWrap").innerHTML = buildPrecoMatrixHtmlRep(codigo, tipoCliente, frete);
}

function openRepCatalogoModal(codigo) {
  const p = produtos.find(x => x.codigo === codigo);
  if (!p) return;
  repCatalogoEditingCodigo = codigo;

  document.getElementById("repCatalogoModalTitulo").textContent = `${p.codigo} — ${p.medida}`;

  const fotoUrl = fotoProdutoUrlRep(p.foto_path);
  const fotoUrl2 = fotoProdutoUrlRep(p.foto_path_2);
  const fotosModal = [fotoUrl, fotoUrl2].filter(Boolean);
  [[1, fotoUrl], [2, fotoUrl2]].forEach(([slot, url]) => {
    const previewEl = document.getElementById(`repCatalogoModalFotoPreview${slot}`);
    previewEl.classList.toggle("sem-foto", !url);
    previewEl.innerHTML = url
      ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(p.codigo)} - foto ${slot}">`
      : `<div class="catalogo-foto-placeholder">Sem foto</div>`;
    previewEl.onclick = url ? () => openCatalogoFotoLightbox(fotosModal, fotosModal.indexOf(url)) : null;
  });

  const specs = [
    ["Marca", p.marca], ["Categoria", p.categoria ? (CATEGORIA_NORM_LOOKUP[normalizarCategoria(p.categoria)] || p.categoria) : ""], ["Modelo", p.modelo],
    ["Carcaça", p.carcaca === "RADIAL" ? "Radial" : p.carcaca === "DIAGONAL" ? "Diagonal" : ""],
    ["IC/IV", p.ic_iv], ["PR", p.pr], ["Cintas", p.cintas], ["Cap. carga", p.cap_carga], ["PSI", p.psi],
    ["Sulco (mm)", p.sulco_mm], ["Larg. banda (mm)", p.larg_banda_mm], ["Peso (kg)", p.peso_kg], ["NCM", p.ncm]
  ].filter(([, v]) => v);
  document.getElementById("repCatalogoModalInfo").innerHTML = specs.length
    ? specs.map(([lbl, v]) => `<div class="catalogo-info-row"><span class="lbl">${escapeHtml(lbl)}</span><span class="val">${escapeHtml(v)}</span></div>`).join("")
    : `<div class="muted">Nenhuma especificação técnica cadastrada ainda.</div>`;

  populateRepCatalogoFiltros();
  document.getElementById("repCatalogoModalFrete").value = document.getElementById("repCatFrete").value || FRETE_PADRAO; // abre na tabela que a tela está mostrando
  const selTipoModal = document.getElementById("repCatalogoModalTipoCliente");
  Array.from(selTipoModal.options).forEach(o => { o.hidden = !tipoValeParaCategoria(o.value, p.categoria); });
  if (selTipoModal.options[selTipoModal.selectedIndex] && selTipoModal.options[selTipoModal.selectedIndex].hidden) selTipoModal.value = "FROTA";
  renderRepCatalogoModalPrecos(codigo);

  document.getElementById("repCatalogoModalOverlay").classList.add("show");
}

function closeRepCatalogoModal() {
  document.getElementById("repCatalogoModalOverlay").classList.remove("show");
  repCatalogoEditingCodigo = null;
}

/* ---------------- lightbox de fotos (catálogo) ---------------- */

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

/* ---------------- faturamento (era a aba Acompanhamento) ---------------- */
// Mesma tela de Faturamento do app interno (app.js renderFaturamento()), sem "Nova venda" e sem
// frete/Trademaster (info interna de operação, não do representante), só com as vendas do
// próprio (mesmo critério de nome batendo de minhasVendas(), em "meu desempenho").

function getClienteRep(nome) {
  return clientesRep.find(c => c.nome === nome);
}

// mesma lógica de app.js (refDocCanonica/vendaDentroDaJanela/entregaDaVenda) -- não há FK entre
// vendas e entregas nesse sistema, a ligação é por NF (exata) ou por pedido (janela de datas)
function refDocCanonicaRep(s) {
  let t = String(s == null ? "" : s).trim().toUpperCase();
  t = t.replace(/^(PEDIDO|PED|NF-?E|NF)\.?\s*/, "").trim();
  return /^\d+$/.test(t) ? t.replace(/^0+(?=\d)/, "") : t;
}
function vendaDentroDaJanelaRep(dataVenda, dataOutra) {
  if (!dataVenda || !dataOutra) return false;
  const dias = Math.round((Date.parse(dataVenda) - Date.parse(dataOutra)) / 86400000);
  return dias >= -30 && dias <= 90;
}
function entregaDaVendaRep(v) {
  const nf = refDocCanonicaRep(v.numero_nf_venda);
  const pedido = refDocCanonicaRep(v.numero_pedido);
  const porNF = nf ? entregas.filter(e => refDocCanonicaRep(e.numero_nf) === nf && (!e.cliente || !v.cliente || e.cliente === v.cliente)) : [];
  const candidatas = porNF.length ? porNF
    : (pedido ? entregas.filter(e => refDocCanonicaRep(e.numero_pedido) === pedido && e.cliente === v.cliente && vendaDentroDaJanelaRep(v.data, e.data)) : []);
  if (!candidatas.length) return null;
  return candidatas.slice().sort((a, b) => {
    const comAnexoA = (a.anexos || []).length > 0, comAnexoB = (b.anexos || []).length > 0;
    if (comAnexoA !== comAnexoB) return comAnexoA ? -1 : 1;
    return (b.data || "").localeCompare(a.data || "");
  })[0];
}

function populateRepFatMesFiltro() {
  const sel = document.getElementById("repFatMesFiltro");
  const prev = sel.value;
  const chaves = Array.from(new Set(minhasVendas().map(v => (v.data || "").slice(0, 7)).filter(k => k.length === 7))).sort().reverse();
  const opts = ['<option value="todos">Todos os meses</option>'].concat(
    chaves.map(chave => {
      const [ano, mes] = chave.split("-");
      return `<option value="${chave}">${MES_ABREV[mes] || mes} de ${ano}</option>`;
    })
  );
  sel.innerHTML = opts.join("");
  if (prev && (prev === "todos" || chaves.includes(prev))) sel.value = prev;
  else sel.value = chaves.length > 0 ? chaves[0] : "todos";
}

function getMinhasVendasFiltradas() {
  const mes = document.getElementById("repFatMesFiltro").value;
  const search = (document.getElementById("repFatSearch").value || "").trim().toLowerCase();
  const formaPagamento = document.getElementById("repFatFiltroFormaPagamento").value;
  const de = document.getElementById("repFatFiltroDe").value;
  const ate = document.getElementById("repFatFiltroAte").value;

  let rows = minhasVendas();
  if (mes && mes !== "todos") rows = rows.filter(v => (v.data || "").slice(0, 7) === mes);
  if (search) {
    rows = rows.filter(v => [v.cliente, v.numero_nf_venda, v.numero_pedido].join(" ").toLowerCase().includes(search));
  }
  if (formaPagamento === "BOLETO") rows = rows.filter(v => (v.forma_pagamento || "").startsWith("BOLETO")); // inclui BOLETO PRÓPRIO e TRADEMASTER das vendas antigas
  else if (formaPagamento) rows = rows.filter(v => v.forma_pagamento === formaPagamento);
  if (de) rows = rows.filter(v => v.data >= de);
  if (ate) rows = rows.filter(v => v.data <= ate);
  return rows;
}

function initRepFaturamento() {
  ["repFatMesFiltro", "repFatSearch", "repFatFiltroFormaPagamento", "repFatFiltroDe", "repFatFiltroAte"].forEach(id => {
    document.getElementById(id).addEventListener(id === "repFatSearch" ? "input" : "change", renderRepFaturamento);
  });
}

function renderRepFaturamento() {
  populateRepFatMesFiltro();
  const rows = getMinhasVendasFiltradas();

  const totalFaturamento = rows.reduce((a, v) => a + Number(v.valor_venda || 0), 0);
  const totalPneus = rows.reduce((a, v) => a + Number(v.quantidade_pneus || 0), 0);
  const totalComissao = rows.reduce((a, v) => a + Number(v.comissao || 0), 0);

  document.getElementById("repFatKpis").innerHTML = [
    { lbl: "Faturamento no período", val: formatMoney(totalFaturamento), accent: true },
    { lbl: "Pneus vendidos", val: fmt(totalPneus) },
    { lbl: "Total de comissão", val: formatMoney(totalComissao) }
  ].map(k => `
    <div class="kpi ${k.accent ? "accent" : ""}">
      <div class="lbl">${k.lbl}</div>
      <div class="val">${k.val}</div>
    </div>
  `).join("");

  document.getElementById("repFatCount").textContent = `${fmt(rows.length)} ${rows.length === 1 ? "venda" : "vendas"}`;
  const tbody = document.getElementById("repFatVendasTbody");
  const empty = document.getElementById("repFatVendasEmpty");
  if (rows.length === 0) {
    tbody.innerHTML = "";
    empty.style.display = "block";
  } else {
    empty.style.display = "none";
    tbody.innerHTML = rows.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")).map(v => {
      const entregaLigada = v.numero_nf_venda || v.numero_pedido ? entregaDaVendaRep(v) : null;
      const nfHtml = !v.numero_nf_venda ? "—"
        : entregaLigada
          ? `<button type="button" class="nf-link" data-repabrirpedido="${escapeHtml(entregaLigada.id)}">${escapeHtml(v.numero_nf_venda)}
              <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><circle cx="7.3" cy="8" r="1.5"/><path d="m4 15 4.3-4.3a1.5 1.5 0 0 1 2.1 0L16 16"/></svg>
            </button>`
          : escapeHtml(v.numero_nf_venda);
      return `
        <tr>
          <td class="mono">${formatDateBR(v.data)}</td>
          <td>${escapeHtml(v.cliente)}${v.da_equipe ? `<div class="note" style="margin:0;">Vendedor: ${nomeSubLinkRep(v.vendedor_equipe, v.vendedor_equipe_id)} (pré-posto)</div>` : ""}</td>
          <td class="mono">${nfHtml}${v.numero_pedido ? `<div class="note" style="margin:0;">Ped. ${escapeHtml(v.numero_pedido)}</div>` : ""}</td>
          <td class="num mono">${fmt(v.quantidade_pneus)}</td>
          <td class="num mono">${formatMoney(v.valor_venda)}</td>
          <td class="num mono">${formatMoney(v.comissao || 0)}</td>
          <td class="muted">${escapeHtml(v.obs || "—")}</td>
        </tr>
      `;
    }).join("");
    tbody.querySelectorAll("[data-repabrirpedido]").forEach(btn => {
      btn.addEventListener("click", () => abrirDetalheEntregaRep(btn.dataset.repabrirpedido));
    });
  }

  const porForma = {};
  rows.forEach(v => {
    const key = v.forma_pagamento || "(não informado)";
    porForma[key] = (porForma[key] || 0) + Number(v.valor_venda || 0);
  });
  const formas = Object.entries(porForma).sort((a, b) => b[1] - a[1]);
  const maxForma = formas.length ? formas[0][1] : 1;
  document.getElementById("repFatFormaPagList").innerHTML = formas.length === 0
    ? `<div class="note">Nenhuma venda no período.</div>`
    : formas.map(([nome, valor]) => `
      <div class="rank-row">
        <div class="rank-main">
          <div class="rank-label"><span>${escapeHtml(nome)}</span><span class="n">${formatMoney(valor)}</span></div>
          <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.max(4, (valor / maxForma) * 100)}%"></div></div>
        </div>
      </div>
    `).join("");

  const porCliente = {};
  rows.forEach(v => {
    if (!porCliente[v.cliente]) porCliente[v.cliente] = { faturamento: 0, pneus: 0 };
    porCliente[v.cliente].faturamento += Number(v.valor_venda || 0);
    porCliente[v.cliente].pneus += Number(v.quantidade_pneus || 0);
  });
  const clientesOrdenados = Object.entries(porCliente).sort((a, b) => b[1].faturamento - a[1].faturamento);
  document.getElementById("repFatClienteTbody").innerHTML = clientesOrdenados.length === 0
    ? `<tr><td colspan="5" class="muted">Nenhuma venda no período.</td></tr>`
    : clientesOrdenados.map(([nome, d], i) => {
        const cli = getClienteRep(nome);
        return `
          <tr class="${i < 5 ? "frete-row-contratada" : ""}">
            <td class="mono">${i + 1}</td>
            <td>${escapeHtml(nome)}</td>
            <td class="mono">${escapeHtml((cli && cli.estado) || "—")}</td>
            <td class="num mono">${formatMoney(d.faturamento)}</td>
            <td class="num mono">${fmt(d.pneus)}</td>
          </tr>
        `;
      }).join("");
}

/* ---------------- Catálogo em PDF (sem preço) ---------------- */
// Mesmo mecanismo do Catálogo interno (app.js): monta a página em #reportPrintArea e abre a
// impressão do navegador ("Salvar como PDF"). Pop-up escolhe os tipos de pneu; entram os pneus
// da lista da tela com a busca aplicada, agrupados por categoria.

const CATALOGO_PDF_FOTO_LADO_MAX = 640;
const CATALOGO_PDF_FOTO_QUALIDADE = 0.78;
const CATALOGO_PDF_FOTO_TIMEOUT_MS = 25000;
const CATALOGO_PDF_FOTOS_EM_PARALELO = 4;
let catalogoPdfBlobUrls = [];

// Corta o branco em volta do pneu (fotos quadradas com pneu estreito no meio viravam um "filete" na
// moldura larga do PDF). Mesma função do app.js do escritório.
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
    const bmp = await createImageBitmap(await resp.blob());
    try {
      const a = areaUtilDaFoto(bmp) || { sx: 0, sy: 0, sw: bmp.width, sh: bmp.height };
      const escala = Math.min(1, CATALOGO_PDF_FOTO_LADO_MAX / Math.max(a.sw, a.sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(a.sw * escala));
      canvas.height = Math.max(1, Math.round(a.sh * escala));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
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

async function carregarFotoParaPdf(fotoPath) {
  // Sem transformação de imagem do Supabase (estourava a cota do plano); a redução é feita no navegador.
  const candidatas = [fotoProdutoUrlRep(fotoPath)];
  for (const url of candidatas) {
    const reduzida = await reduzirFotoParaPdf(url);
    if (reduzida) return reduzida;
  }
  for (const url of candidatas) {
    if (await fotoAbre(url)) return url;
  }
  return null;
}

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

function catalogoPdfCategoria(p) {
  const bruta = (p.categoria || "").trim();
  if (!bruta) return { ordem: 99, rotulo: "Sem categoria" };
  const rotulo = CATEGORIA_NORM_LOOKUP[normalizarCategoria(bruta)] || bruta;
  const idx = Object.values(CATEGORIA_LABEL).indexOf(rotulo);
  return { ordem: idx === -1 ? 50 : idx, rotulo };
}

function buildCatalogoPdfHtml(produtosLista, fotos) {
  const porCategoria = new Map();
  produtosLista.forEach(p => {
    const { ordem, rotulo } = catalogoPdfCategoria(p);
    if (!porCategoria.has(rotulo)) porCategoria.set(rotulo, { ordem, rotulo, itens: [] });
    porCategoria.get(rotulo).itens.push(p);
  });
  const cmp = (a, b) => (a || "").localeCompare(b || "", "pt-BR", { numeric: true, sensitivity: "base" });
  const grupos = [...porCategoria.values()].sort((a, b) => a.ordem - b.ordem || cmp(a.rotulo, b.rotulo));

  const cardHtml = (p) => {
    const urls = [p.foto_path, p.foto_path_2].map(path => path ? fotos.get(path) : null).filter(Boolean);
    const slots = urls.length
      ? urls.map(u => `<div class="pc-slot"><img src="${escapeHtml(u)}" alt="${escapeHtml(p.codigo)}"></div>`).join("")
      : `<div class="pc-slot"><svg class="ic" viewBox="0 0 20 20"><use href="#i-image"/></svg></div>`;
    const disponivel = computeSaldoProduto(p.codigo) > 0;
    const specs = [
      ["PR / Lonas", p.pr], ["Cintas", p.cintas], ["Cap. carga", p.cap_carga],
      ["PSI", p.psi], ["Sulco (mm)", p.sulco_mm], ["Peso (kg)", p.peso_kg]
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
          <div class="pc-sub">Atualizado em ${formatDateBR(todayISO())}<br>Valores e parcelamentos sob consulta.</div>
        </div>
      </div>
      ${secoes}
    </div>`;
}

const CATALOGO_PDF_PAGINA_ALTURA = 1006;
const CATALOGO_PDF_LARGURA = 703;
const CATALOGO_PDF_COLUNAS = 3;
const CATALOGO_PDF_VAO_LINHAS = 12;
const CATALOGO_PDF_FOTO_EXTRA_MAX = 50;
const CATALOGO_PDF_FOTO_ALTURA = 225;

async function paginarCatalogoPdf(area) {
  const raiz = area.querySelector(".print-catalogo");
  const medir = (el) => {
    const cs = getComputedStyle(el);
    return el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
  };
  area.style.cssText = `display:block; position:absolute; left:-10000px; top:0; width:${CATALOGO_PDF_LARGURA}px; visibility:hidden;`;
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
    doGrupo.forEach(p => {
      const sobra = p.cap - p.usado;
      if (p.linhas.length && sobra > 0 && p.usado / p.cap >= 0.6) {
        const extra = Math.floor(Math.min(sobra / p.linhas.length, CATALOGO_PDF_FOTO_EXTRA_MAX));
        p.linhas.forEach(l => { l.extra = extra; });
      }
    });
    paginas.push(...doGrupo);
  });

  raiz.querySelectorAll(".pc-grupo").forEach(sec => sec.remove());
  paginas.forEach(p => {
    const pagina = document.createElement("section");
    pagina.className = "pc-pagina";
    const cab = p.g.cab.cloneNode(true);
    const grade = document.createElement("div");
    grade.className = "pc-grade";
    p.linhas.forEach(l => l.cards.forEach(c => {
      if (l.extra) c.querySelector(".pc-foto").style.height = (CATALOGO_PDF_FOTO_ALTURA + l.extra) + "px";
      grade.appendChild(c);
    }));
    pagina.append(cab, grade);
    raiz.appendChild(pagina);
  });
  area.style.cssText = "";
  return paginas.length;
}

function limparImpressaoCatalogo() {
  document.body.classList.remove("imprimindo-doc");
  document.body.style.zoom = "";
  document.getElementById("reportPrintArea").innerHTML = "";
  catalogoPdfBlobUrls.forEach(u => URL.revokeObjectURL(u));
  catalogoPdfBlobUrls = [];
}

function abrirCatalogoPdfModal() {
  const search = (document.getElementById("repCatSearch").value || "").trim().toLowerCase();
  const lista = catalogoProdutosVisiveisRep(search, "");
  if (lista.length === 0) { toast("Nenhum pneu na lista para gerar o catálogo."); return; }

  const porTipo = new Map();
  lista.forEach(p => {
    const { ordem, rotulo } = catalogoPdfCategoria(p);
    if (!porTipo.has(rotulo)) porTipo.set(rotulo, { ordem, rotulo, qtd: 0 });
    porTipo.get(rotulo).qtd++;
  });
  Object.values(CATEGORIA_LABEL).forEach((rotulo, i) => {
    if (!porTipo.has(rotulo)) porTipo.set(rotulo, { ordem: i, rotulo, qtd: 0 });
  });
  const tipos = [...porTipo.values()].sort((a, b) => a.ordem - b.ordem || a.rotulo.localeCompare(b.rotulo, "pt-BR"));

  const filtroTela = document.getElementById("repCatFiltroCategoria").value;
  const soEste = filtroTela ? catalogoPdfCategoria({ categoria: filtroTela }).rotulo : null;

  document.getElementById("repCatalogoPdfLista").innerHTML = tipos.map(t => `
    <label class="catpdf-linha${t.qtd === 0 ? " vazia" : ""}">
      <input type="checkbox" data-rotulo="${escapeHtml(t.rotulo)}" data-qtd="${t.qtd}" ${t.qtd === 0 ? "disabled" : (!soEste || t.rotulo === soEste ? "checked" : "")}>
      <span class="nome">${escapeHtml(t.rotulo)}</span>
      <span class="qtd">${fmt(t.qtd)} ${t.qtd === 1 ? "pneu" : "pneus"}</span>
    </label>`).join("");
  atualizarCatalogoPdfResumo();
  document.getElementById("repCatalogoPdfOverlay").classList.add("show");
}

function fecharCatalogoPdfModal() {
  document.getElementById("repCatalogoPdfOverlay").classList.remove("show");
}

function catalogoPdfCaixas() {
  return [...document.querySelectorAll("#repCatalogoPdfLista input[type=checkbox]")];
}

function atualizarCatalogoPdfResumo() {
  const marcadas = catalogoPdfCaixas().filter(c => c.checked);
  const total = marcadas.reduce((soma, c) => soma + Number(c.dataset.qtd), 0);
  document.getElementById("repCatalogoPdfResumo").innerHTML = marcadas.length
    ? `<span class="num">${fmt(total)}</span> ${total === 1 ? "pneu" : "pneus"} em <span class="num">${fmt(marcadas.length)}</span> ${marcadas.length === 1 ? "tipo" : "tipos"}`
    : "Nenhum tipo marcado";
  document.getElementById("repCatalogoPdfGerar").disabled = marcadas.length === 0;
}

async function gerarCatalogoPdf(rotulos) {
  const btn = document.getElementById("btnRepCatalogoPdf");
  if (btn.disabled) return;
  const search = (document.getElementById("repCatSearch").value || "").trim().toLowerCase();
  const lista = catalogoProdutosVisiveisRep(search, "")
    .filter(p => !rotulos || rotulos.has(catalogoPdfCategoria(p).rotulo));
  if (lista.length === 0) { toast("Nenhum pneu na lista para gerar o catálogo."); return; }

  const rotuloOriginal = btn.textContent;
  btn.disabled = true;
  try {
    const paths = lista.flatMap(p => [p.foto_path, p.foto_path_2]).filter(Boolean);
    btn.textContent = paths.length ? "Preparando fotos…" : "Gerando…";
    const fotos = await carregarFotosParaPdf(paths, (feitas, total) => {
      btn.textContent = `Preparando fotos… ${feitas}/${total}`;
    });
    const area = document.getElementById("reportPrintArea");
    document.body.style.zoom = "1";
    document.body.classList.add("imprimindo-doc");
    area.innerHTML = buildCatalogoPdfHtml(lista, fotos);
    await paginarCatalogoPdf(area);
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

function initRepCatalogo() {
  document.getElementById("repCatSearch").addEventListener("input", renderRepCatalogo);
  document.getElementById("repCatFiltroCategoria").addEventListener("change", renderRepCatalogo);
  document.getElementById("repCatCondicaoView").addEventListener("change", renderRepCatalogo);
  document.getElementById("repCatRegiao").addEventListener("change", renderRepCatalogo);
  document.getElementById("repCatTipoClienteView").addEventListener("change", renderRepCatalogo);
  document.getElementById("repCatExibirValores").addEventListener("change", renderRepCatalogo);

  document.getElementById("repCatalogoModalClose").addEventListener("click", closeRepCatalogoModal);
  document.getElementById("repCatalogoModalOverlay").addEventListener("click", (e) => {
    if (e.target.id === "repCatalogoModalOverlay") closeRepCatalogoModal();
  });
  ["repCatalogoModalTipoCliente", "repCatalogoModalFrete"].forEach(id => document.getElementById(id).addEventListener("change", () => {
    if (repCatalogoEditingCodigo) renderRepCatalogoModalPrecos(repCatalogoEditingCodigo);
  }));
  document.getElementById("repCatFrete").addEventListener("change", renderRepCatalogo);

  document.getElementById("btnRepCatalogoPdf").addEventListener("click", abrirCatalogoPdfModal);
  document.getElementById("repCatalogoPdfLista").addEventListener("change", atualizarCatalogoPdfResumo);
  document.getElementById("repCatalogoPdfTodos").addEventListener("click", () => {
    catalogoPdfCaixas().forEach(c => { if (!c.disabled) c.checked = true; });
    atualizarCatalogoPdfResumo();
  });
  document.getElementById("repCatalogoPdfLimpar").addEventListener("click", () => {
    catalogoPdfCaixas().forEach(c => { c.checked = false; });
    atualizarCatalogoPdfResumo();
  });
  document.getElementById("repCatalogoPdfCancelar").addEventListener("click", fecharCatalogoPdfModal);
  document.getElementById("repCatalogoPdfOverlay").addEventListener("click", (e) => {
    if (e.target.id === "repCatalogoPdfOverlay") fecharCatalogoPdfModal();
  });
  document.getElementById("repCatalogoPdfGerar").addEventListener("click", () => {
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
}

/* ---------------- relatório de preço (PDF pro representante gerar) ---------------- */

function initRepRelatorioPreco() {
  document.getElementById("repRelPrecoTipoCliente").innerHTML = `<option value="">Selecione…</option>` +
    TIPO_CLIENTE_OPCOES.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(TIPO_CLIENTE_LABEL[t])}</option>`).join("");
  document.getElementById("repRelPrecoCondicao").innerHTML = `<option value="">Selecione…</option>` +
    CATALOGO_CONDICOES.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  document.getElementById("repRelPrecoRegiao").innerHTML = `<option value="">Selecione…</option><option value="TODAS">Todas as regiões</option>` +
    CATALOGO_REGIOES_FILTRO.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
  document.getElementById("btnRepRelatorioPreco").addEventListener("click", gerarRelatorioPrecoRep);
}

// mesmo miolo visual do relatório de preço do admin (.print-report, styles.css) -- sem
// logo de propósito, pra poder repassar pro cliente sem a marca Torun aparecer.
// `regioes`: só com "Todas as regiões" -- uma coluna de preço por região (r.precos na mesma ordem)
function buildRelatorioPrecoRepHtml(tipo, cond, regiao, rows, frete, regioes) {
  const colunasPreco = regioes || ["Preço"];
  const larguras = regioes ? [13, 19, 7, ...regioes.map(() => 12.5)] : null;
  const totalLarg = larguras ? larguras.reduce((a, b) => a + b, 0) : 0;
  const colgroupHtml = larguras ? `<colgroup>${larguras.map(l => `<col style="width:${(l / totalLarg * 100).toFixed(2)}%">`).join("")}</colgroup>` : "";
  const tbodyHtml = rows.length
    ? rows.map(r => `
        <tr>
          <td>${escapeHtml(r.codigo)}</td>
          <td>${escapeHtml(r.medida)}</td>
          <td class="num">${fmt(r.saldo)}</td>
          ${(regioes ? r.precos : [r.preco]).map(v => `<td class="num">${v === null ? "—" : formatMoney(v)}</td>`).join("")}
        </tr>
      `).join("")
    : `<tr><td colspan="${3 + colunasPreco.length}" style="text-align:center;color:#888;">Nenhum produto encontrado.</td></tr>`;

  const summaryHtml = [
    { label: "Tabela de frete", value: frete },
    { label: "Tipo de cliente", value: TIPO_CLIENTE_LABEL[tipo] || tipo },
    { label: "Parcelamento", value: cond },
    { label: "Região", value: regioes ? "Todas" : regiao },
    { label: "Produtos incluídos", value: String(rows.length), total: true }
  ].map(s => `
    <div class="print-report-summary-row ${s.total ? "total" : ""}">
      <span>${escapeHtml(s.label)}</span><span>${escapeHtml(s.value)}</span>
    </div>
  `).join("");

  return `
    <div class="print-report">
      <div class="print-report-header">
        <div class="print-report-meta">
          <h1>Relatório de Preço</h1>
          <div class="print-report-sub">Situação em ${formatDateBR(todayISO())}</div>
          <div class="print-report-sub">Gerado em ${formatDateBR(todayISO())} às ${new Date().toLocaleTimeString("pt-BR")}</div>
        </div>
      </div>
      <table class="print-report-table${regioes ? " fixed" : ""}">
        ${colgroupHtml}
        <thead><tr><th>Código</th><th>Medida</th><th style="text-align:right;">${regioes ? "Qtd" : "Quantidade"}</th>${colunasPreco.map(c => `<th style="text-align:right;">${escapeHtml(c)}</th>`).join("")}</tr></thead>
        <tbody>${tbodyHtml}</tbody>
      </table>
      <div class="print-report-summary">${summaryHtml}</div>
    </div>
  `;
}

function limparImpressaoRelatorioPrecoRep() {
  document.body.classList.remove("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = "";
}

function gerarRelatorioPrecoRep() {
  const tipo = document.getElementById("repRelPrecoTipoCliente").value || "CONSUMO";
  const cond = document.getElementById("repRelPrecoCondicao").value || "A VISTA";
  const regiao = document.getElementById("repRelPrecoRegiao").value;
  const frete = document.getElementById("repRelPrecoFrete").value || FRETE_PADRAO;
  if (!regiao) { toast("Escolha uma região pra gerar o relatório."); return; }

  // mesma base do Catálogo (situação/estoque já aplicadas) -- só
  // fica quem tem preço cadastrado pra essa combinação exata.
  const regioes = regiao === "TODAS" ? (tipo === "INDUSTRIA" ? CATALOGO_REGIOES_INDUSTRIA : CATALOGO_REGIOES) : null;
  const rows = catalogoProdutosVisiveisRep("", "")
    .map(p => ({
      codigo: p.codigo, medida: p.medida, saldo: computeSaldoProduto(p.codigo),
      preco: regioes ? null : getPrecoProdutoRep(p.codigo, regiao, tipo, cond, frete),
      precos: regioes ? regioes.map(r => getPrecoProdutoRep(p.codigo, r, tipo, cond, frete)) : null
    }))
    .filter(r => regioes ? r.precos.some(v => v !== null) : r.preco !== null)
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  document.body.style.zoom = "1";
  document.body.classList.add("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = buildRelatorioPrecoRepHtml(tipo, cond, regiao, rows, frete, regioes);
  window.addEventListener("afterprint", limparImpressaoRelatorioPrecoRep, { once: true });
  window.print();
}

/* ---------------- relatórios de estoque (atual e previsto): PDF e Excel pro representante ---------------- */
// Sem logo, sem preço/custo e sem nenhum texto da Torun (nem no nome do arquivo nem no título da aba durante a impressão),
// pra poder repassar pro cliente. Estoque atual = mesma base do Catálogo; previsto = "previsoes" (já filtrado pelo RLS).

function relEstoqueTipoPneu(cat) {
  const raw = (cat || "").trim();
  return raw ? (CATEGORIA_NORM_LOOKUP[normalizarCategoria(raw)] || raw) : "—";
}

// abas da tela Relatórios (Preço | Estoque | Estoque Previsto)
function initRepRelatoriosAbas() {
  document.querySelectorAll(".rep-rel-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".rep-rel-tab").forEach(t => { const on = t === tab; t.classList.toggle("active", on); t.setAttribute("aria-selected", on); });
      document.querySelectorAll("[data-relpane-box]").forEach(box => { box.style.display = box.dataset.relpaneBox === tab.dataset.relpane ? "" : "none"; });
    });
  });
}

function initRepRelatoriosEstoque() {
  initRepRelatoriosAbas();
  document.getElementById("btnRepRelEstoquePdf").addEventListener("click", () => gerarRelEstoqueRep("estoque", "pdf"));
  document.getElementById("btnRepRelEstoqueXls").addEventListener("click", () => gerarRelEstoqueRep("estoque", "xls"));
  document.getElementById("btnRepRelPrevistoPdf").addEventListener("click", () => gerarRelEstoqueRep("previsto", "pdf"));
  document.getElementById("btnRepRelPrevistoXls").addEventListener("click", () => gerarRelEstoqueRep("previsto", "xls"));
  document.getElementById("btnRepRelEquipePdf").addEventListener("click", () => gerarRelEstoqueRep("equipe", "pdf"));
  document.getElementById("btnRepRelEquipeXls").addEventListener("click", () => gerarRelEstoqueRep("equipe", "xls"));
}

// aba "Comissão da equipe": só para quem tem pré-postos (equipeRep); cada pré-posto com o que vendeu, o que ganhou e o que o líder ganha em cima
function renderRepRelEquipeFiltros() {
  const tem = equipeRep.length > 0;
  document.getElementById("repRelTabEquipe").style.display = tem ? "" : "none";
  if (!tem) return;
  const sel = document.getElementById("repRelEquipePessoa"), atual = sel.value;
  sel.innerHTML = '<option value="">Todos</option>' + equipeRep.map(m => `<option value="${escapeHtml(m.user_id)}">${escapeHtml(m.nome)}</option>`).join("");
  sel.value = equipeRep.some(m => m.user_id === atual) ? atual : "";
}

function montarRelEquipe() {
  const de = document.getElementById("repRelEquipeDe").value, ate = document.getElementById("repRelEquipeAte").value;
  const pessoaId = document.getElementById("repRelEquipePessoa").value;
  const norm = n => (n || "").trim().toLowerCase();
  const nomesMeus = new Set([norm(currentUserNome), ...nomesApelidosRep]);
  const sou = n => nomesMeus.has(norm(n));
  const num = x => Number(x) || 0;
  const por = new Map(equipeRep.map(m => [m.user_id, { m, vendas: 0, fat: 0, com: 0, lider: 0, lista: [] }]));
  const proprias = { vendas: 0, fat: 0, com: 0 };
  vendas.forEach(v => {
    if (!v.data || (de && v.data < de) || (ate && v.data > ate)) return;
    const subs = Array.isArray(v.sub_representantes) ? v.sub_representantes : [];
    const meuLider = subs.find(x => x.lider && sou(x.nome));
    let membro = equipeRep.find(m => m.nomes.includes(norm(v.vendedor))), comDele = num(v.comissao);
    if (!membro) {
      const s = subs.map(x => ({ x, m: !x.lider && equipeRep.find(mm => mm.nomes.includes(norm(x.nome))) })).find(p => p.m);
      if (s) { membro = s.m; comDele = num(s.x.valor); }
    }
    if (membro) {
      const a = por.get(membro.user_id);
      a.vendas++; a.fat += num(v.valor_venda); a.com += comDele; a.lider += meuLider ? num(meuLider.valor) : 0;
      a.lista.push({ v, comDele, lider: meuLider ? num(meuLider.valor) : 0 });
    } else if (sou(v.vendedor)) {
      proprias.vendas++; proprias.fat += num(v.valor_venda); proprias.com += num(v.comissao);
    }
  });
  const dinheiro = n => formatMoney(n);
  const periodo = (de || ate) ? `Vendas de ${de ? formatDateBR(de) : "início"} até ${ate ? formatDateBR(ate) : "hoje"}` : "Todas as vendas";
  if (pessoaId) {
    const a = por.get(pessoaId);
    const columns = [
      { key: "data", label: "Data" }, { key: "cliente", label: "Cliente" }, { key: "nf", label: "NF" },
      { key: "valor", label: "Valor", numeric: true }, { key: "comDele", label: "Comissão dele", numeric: true }, { key: "lider", label: "Você em cima", numeric: true }
    ];
    const rows = a.lista.sort((x, y) => (x.v.data || "").localeCompare(y.v.data || "")).map(l => ({
      data: formatDateBR(l.v.data), cliente: l.v.cliente || "—", nf: l.v.numero_nf_venda || "—",
      valor: dinheiro(num(l.v.valor_venda)), comDele: dinheiro(l.comDele), lider: dinheiro(l.lider)
    }));
    return {
      titulo: "Relatório de Comissão da Equipe", arquivo: "Relatorio_de_Comissao_da_Equipe", columns, rows,
      subtitulo: `${a.m.nome} · ${periodo}`,
      resumo: [{ label: "Vendas", value: fmt(a.vendas) }, { label: "Faturamento dele", value: dinheiro(a.fat) }, { label: "Comissão dele", value: dinheiro(a.com) }, { label: "Você em cima", value: dinheiro(a.lider), total: true }]
    };
  }
  const columns = [
    { key: "quem", label: "Quem vendeu" }, { key: "vendas", label: "Vendas", numeric: true }, { key: "fat", label: "Faturamento", numeric: true },
    { key: "comDele", label: "Comissão dele", numeric: true }, { key: "lider", label: "Você em cima", numeric: true }
  ];
  const lista = [...por.values()].filter(a => a.vendas).sort((x, y) => y.fat - x.fat);
  const rows = lista.map(a => ({ quem: a.m.nome, vendas: fmt(a.vendas), fat: dinheiro(a.fat), comDele: dinheiro(a.com), lider: dinheiro(a.lider) }));
  const tot = lista.reduce((t, a) => ({ vendas: t.vendas + a.vendas, fat: t.fat + a.fat, com: t.com + a.com, lider: t.lider + a.lider }), { vendas: 0, fat: 0, com: 0, lider: 0 });
  if (rows.length) rows.push({ quem: "Subtotal dos pré-postos", vendas: fmt(tot.vendas), fat: dinheiro(tot.fat), comDele: dinheiro(tot.com), lider: dinheiro(tot.lider), _negrito: true });
  if (proprias.vendas) rows.push({ quem: "Vendas próprias", vendas: fmt(proprias.vendas), fat: dinheiro(proprias.fat), comDele: dinheiro(proprias.com), lider: "—" });
  return {
    titulo: "Relatório de Comissão da Equipe", arquivo: "Relatorio_de_Comissao_da_Equipe", columns, rows,
    subtitulo: `Sua equipe · ${periodo}`,
    resumo: [
      { label: "Faturamento da equipe", value: dinheiro(tot.fat + proprias.fat) },
      { label: "Você sobre os pré-postos", value: dinheiro(tot.lider) },
      { label: "Suas vendas próprias", value: dinheiro(proprias.com) },
      { label: "Total que você ganha", value: dinheiro(tot.lider + proprias.com), total: true }
    ]
  };
}

// chamado ao abrir cada tela: monta as opções dos filtros com o que o representante realmente tem
function renderRepRelEstoqueFiltros() {
  const sel = document.getElementById("repRelEstoqueTipo"), selM = document.getElementById("repRelEstoqueMarca");
  const tipoAtual = sel.value, marcaAtual = selM.value;
  const tipos = [...new Set(catalogoProdutosVisiveisRep("", "").map(p => relEstoqueTipoPneu(p.categoria)).filter(t => t !== "—"))].sort();
  sel.innerHTML = `<option value="">Todos</option>` + tipos.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
  sel.value = tipos.includes(tipoAtual) ? tipoAtual : "";
  const marcas = [...new Set(produtos.map(p => p.marca).filter(Boolean))].sort();
  selM.innerHTML = `<option value="">Todas</option>` + marcas.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  selM.value = marcas.includes(marcaAtual) ? marcaAtual : "";
}

function renderRepRelPrevistoFiltros() {
  renderRepRelEquipeFiltros();
  const selM = document.getElementById("repRelPrevistoMarca");
  const marcaAtual = selM.value;
  const marcas = [...new Set(produtos.map(p => p.marca).filter(Boolean))].sort();
  selM.innerHTML = `<option value="">Todas</option>` + marcas.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  selM.value = marcas.includes(marcaAtual) ? marcaAtual : "";
  const box = document.getElementById("repRelPrevistoStatus");
  if (!box.children.length) {
    box.innerHTML = PREVISTO_STATUS_REP.map(s => `<label><input type="checkbox" value="${escapeHtml(s)}" ${s === "FINALIZADO" ? "" : "checked"}> ${escapeHtml(s)}</label>`).join("");
  }
}

function montarRelEstoqueAtual() {
  const tipo = document.getElementById("repRelEstoqueTipo").value;
  const marca = document.getElementById("repRelEstoqueMarca").value;
  const lista = catalogoProdutosVisiveisRep("", "")
    .filter(p => (!tipo || relEstoqueTipoPneu(p.categoria) === tipo) && (!marca || p.marca === marca))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
  const columns = [
    { key: "codigo", label: "Código", mono: true }, { key: "medida", label: "Medida" }, { key: "marca", label: "Marca" },
    { key: "tipo", label: "Tipo" }, { key: "qtd", label: "Disponível", numeric: true }
  ];
  const rows = lista.map(p => ({ codigo: p.codigo, medida: p.medida, marca: p.marca || "—", tipo: relEstoqueTipoPneu(p.categoria), qtd: computeSaldoProduto(p.codigo) }));
  return {
    titulo: "Relatório de Estoque", arquivo: "Relatorio_de_Estoque", columns, rows,
    subtitulo: `Situação em ${formatDateBR(todayISO())} · ${tipo || "Todos os tipos"} · ${marca || "Todas as marcas"}`,
    resumo: [{ label: "Produtos incluídos", value: fmt(rows.length) }, { label: "Total disponível", value: fmt(rows.reduce((s, r) => s + r.qtd, 0)), total: true }]
  };
}

function montarRelPrevisto() {
  const de = document.getElementById("repRelPrevistoDe").value, ate = document.getElementById("repRelPrevistoAte").value;
  const marca = document.getElementById("repRelPrevistoMarca").value;
  const status = [...document.querySelectorAll("#repRelPrevistoStatus input:checked")].map(c => c.value);
  let procs = previsoes.filter(p => status.includes(p.status));
  if (de || ate) procs = procs.filter(p => p.data_chegada && (!de || p.data_chegada >= de) && (!ate || p.data_chegada <= ate));
  procs.sort((a, b) => String(a.data_chegada || "9999").localeCompare(String(b.data_chegada || "9999")) || String(a.numero_processo).localeCompare(String(b.numero_processo)));
  const columns = [
    { key: "processo", label: "Processo", mono: true }, { key: "status", label: "Status" }, { key: "chegada", label: "Chegada", mono: true },
    { key: "codigo", label: "Código", mono: true }, { key: "medida", label: "Medida" }, { key: "marca", label: "Marca" }, { key: "qtd", label: "Qtd", numeric: true }
  ];
  const rows = [];
  procs.forEach(p => (p.itens || []).forEach(it => {
    const prod = produtos.find(x => x.codigo === it.codigo);
    if (marca && !(prod && prod.marca === marca)) return;
    rows.push({
      processo: String(p.numero_processo), status: p.status || "—", chegada: p.data_chegada ? formatDateBR(p.data_chegada) : "—",
      codigo: it.codigo, medida: prod ? prod.medida : "(produto removido)", marca: (prod && prod.marca) || "—", qtd: Number(it.quantidade) || 0
    });
  }));
  const periodo = (de || ate) ? ` · Chegada: ${de ? formatDateBR(de) : "início"} até ${ate ? formatDateBR(ate) : "sem limite"}` : "";
  return {
    titulo: "Relatório de Estoque Previsto", arquivo: "Relatorio_de_Estoque_Previsto", columns, rows,
    subtitulo: `Status: ${status.length === PREVISTO_STATUS_REP.length ? "todos" : status.join(", ") || "nenhum"}${marca ? " · " + marca : ""}${periodo}`,
    resumo: [{ label: "Processos incluídos", value: fmt(new Set(rows.map(r => r.processo)).size) }, { label: "Total previsto", value: fmt(rows.reduce((s, r) => s + r.qtd, 0)), total: true }]
  };
}

function buildRelEstoqueRepHtml(d) {
  const th = d.columns.map(c => `<th${c.numeric ? ' style="text-align:right;"' : ""}>${escapeHtml(c.label)}</th>`).join("");
  const tbody = d.rows.length
    ? d.rows.map(r => `<tr${r._negrito ? ' style="font-weight:700;"' : ""}>${d.columns.map(c => `<td class="${c.numeric ? "num" : ""} ${c.mono ? "mono" : ""}">${escapeHtml(c.numeric && typeof r[c.key] === "number" ? fmt(r[c.key]) : r[c.key])}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${d.columns.length}" style="text-align:center;color:#888;">Nenhum dado encontrado.</td></tr>`;
  const resumo = d.resumo.map(s => `<div class="print-report-summary-row ${s.total ? "total" : ""}"><span>${escapeHtml(s.label)}</span><span>${escapeHtml(s.value)}</span></div>`).join("");
  return `
    <div class="print-report">
      <div class="print-report-header">
        <div class="print-report-meta">
          <h1>${escapeHtml(d.titulo)}</h1>
          <div class="print-report-sub">${escapeHtml(d.subtitulo)}</div>
          <div class="print-report-sub">Gerado em ${formatDateBR(todayISO())} às ${new Date().toLocaleTimeString("pt-BR")}</div>
        </div>
      </div>
      <table class="print-report-table"><thead><tr>${th}</tr></thead><tbody>${tbody}</tbody></table>
      <div class="print-report-summary">${resumo}</div>
    </div>`;
}

let tituloAbaAntesRelEstoque = null;
function limparImpressaoRelEstoqueRep() {
  document.body.classList.remove("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = "";
  if (tituloAbaAntesRelEstoque !== null) { document.title = tituloAbaAntesRelEstoque; tituloAbaAntesRelEstoque = null; }
}

function gerarRelEstoqueRep(qual, formato) {
  const d = qual === "estoque" ? montarRelEstoqueAtual() : qual === "equipe" ? montarRelEquipe() : montarRelPrevisto();
  if (!d.rows.length) { toast("Nada para o relatório com esses filtros."); return; }
  if (formato === "xls") {
    if (typeof XLSX === "undefined") { toast("Não foi possível carregar o gerador de Excel. Recarregue a página."); return; }
    const ws = XLSX.utils.aoa_to_sheet([d.columns.map(c => c.label)].concat(d.rows.map(r => d.columns.map(c => r[c.key] ?? ""))));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, d.titulo.replace("Relatório de ", "").slice(0, 31));
    XLSX.writeFile(wb, `${d.arquivo}_${todayISO()}.xlsx`);
    return;
  }
  document.body.style.zoom = "1";
  document.body.classList.add("imprimindo-doc");
  document.getElementById("reportPrintArea").innerHTML = buildRelEstoqueRepHtml(d);
  // o nome sugerido do PDF vem do título da aba ("TORUN PNEUS · ..."): troca só durante a impressão
  tituloAbaAntesRelEstoque = document.title;
  document.title = d.titulo;
  window.addEventListener("afterprint", limparImpressaoRelEstoqueRep, { once: true });
  window.print();
}

// Valor unitário (tabela) e valor sugerido da linha; desconto = % do sugerido abaixo do unitário (negativo = acima).
function valorLinhaRep(tr) {
  const unit = parseFloat(tr.querySelector(".rep-item-valor").value) || 0;
  const sug = parseFloat(tr.querySelector(".rep-item-sugerido").value) || 0;
  const efetivo = sug > 0 ? sug : unit;
  const desconto = (unit > 0 && sug > 0) ? (unit - sug) / unit * 100 : 0;
  return { unit, sug, efetivo, desconto };
}

/* ---------------- peso e cubagem totais por medida (sql/peso_cubagem_produtos.sql) ---------------- */

function lerNumeroPositivoRep(texto) {
  const n = parseFloat(String(texto == null ? "" : texto).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}
function fmtPesoKgRep(n) { return n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kg"; }
function fmtCubM3Rep(n) { return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " m³"; }

// itens: [{ codigo, quantidade }]; várias linhas da mesma medida somam numa só
function htmlPesoCubagemRep(itens) {
  const porMedida = new Map();
  (itens || []).forEach(it => {
    const qtd = Number(it.quantidade) || 0;
    if (!it.codigo || qtd <= 0) return;
    const p = produtos.find(x => x.codigo === it.codigo);
    const chave = p ? p.medida : it.codigo;
    const peso = p ? lerNumeroPositivoRep(p.peso_kg) : null;
    const cub = p && p.cubagem_m3 != null ? Number(p.cubagem_m3) : null;
    const r = porMedida.get(chave) || { medida: chave, qtd: 0, peso: 0, cub: 0, sem: false };
    r.qtd += qtd;
    if (peso != null && cub != null) { r.peso += peso * qtd; r.cub += cub * qtd; } else r.sem = true;
    porMedida.set(chave, r);
  });
  const linhas = [...porMedida.values()];
  if (!linhas.length) return "";
  const tq = linhas.reduce((a, l) => a + l.qtd, 0), tp = linhas.reduce((a, l) => a + l.peso, 0), tc = linhas.reduce((a, l) => a + l.cub, 0);
  return `<div class="peso-cub-box"><h4>Peso e cubagem por medida</h4>
    <table class="peso-cub-tab"><thead><tr><th>Medida</th><th>Qtd</th><th>Peso total</th><th>Cubagem total</th></tr></thead><tbody>${
      linhas.map(l => l.sem
        ? `<tr><td>${escapeHtml(l.medida)}</td><td>${l.qtd}</td><td colspan="2" class="peso-cub-sem">sem peso/cubagem cadastrados</td></tr>`
        : `<tr><td>${escapeHtml(l.medida)}</td><td>${l.qtd}</td><td>${fmtPesoKgRep(l.peso)}</td><td>${fmtCubM3Rep(l.cub)}</td></tr>`).join("")
    }</tbody><tfoot><tr><td>Total do pedido</td><td>${tq}</td><td>${fmtPesoKgRep(tp)}</td><td>${fmtCubM3Rep(tc)}</td></tr></tfoot></table>${
      linhas.some(l => l.sem) ? `<div class="peso-cub-aviso">Total parcial: há medida sem peso/cubagem cadastrados no produto.</div>` : ""}</div>`;
}

function recalcularTotais() {
  let total = 0;
  document.querySelectorAll("#repItens tr").forEach(tr => {
    const qtd = parseFloat(tr.querySelector(".rep-item-qtd").value) || 0;
    const valorUnit = parseFloat(tr.querySelector(".rep-item-valor").value) || 0;
    const { efetivo, desconto } = valorLinhaRep(tr);
    const valorTotal = qtd * efetivo;
    tr.querySelector(".rep-item-desc-calc").textContent = tr.querySelector(".rep-item-sugerido").value && valorUnit > 0
      ? (desconto >= 0 ? "Desconto: " : "Acréscimo: ") + Math.abs(desconto).toFixed(2).replace(".", ",") + "%" : "";
    tr.querySelector(".rep-item-valor-total").textContent = formatMoney(valorTotal);
    total += valorTotal;
  });
  document.getElementById("repTotalGeral").textContent = formatMoney(total);
  document.getElementById("repPesoCub").innerHTML = htmlPesoCubagemRep([...document.querySelectorAll("#repItens tr")].map(tr => ({
    codigo: tr.querySelector(".rep-item-produto").value, quantidade: parseFloat(tr.querySelector(".rep-item-qtd").value) || 0
  })));
  totalFormularioRep = total;
  if (pagamentoRep) pagamentoRep.atualizar();
  atualizarPainelCreditoRep();
}

let pagamentoRep = null; // bloco de formas de pagamento do formulário (pagamento-dividido.js)
function valorBoletoFormRep() { return pagamentoRep ? pagamentoRep.valorBoleto() : 0; }

/* ---------------- crédito para boleto ---------------- */

// Pedido com boleto não passa se o cliente não tem limite liberado, se a análise venceu ou se o
// valor passa do disponível (limite - em aberto - pedidos de boleto ainda sem venda). A conta é do
// banco (credito_boleto_cliente, sql/credito_boleto_pedido_representante.sql); aqui só mostra e
// trava o botão. O banco confere de novo ao gravar (trg_travar_boleto_credito_representante).
// Só pedido consome limite: proposta apenas avisa e é conferida quando o representante a confirma.
let totalFormularioRep = 0;
let creditoBoletoRep = null;        // { cliente, dados } ou { cliente, erro }
let creditoBoletoCarregando = false;
let creditoBoletoSeq = 0;

function ehBoletoRep(forma) { return /^BOLETO/i.test(String(forma || "").trim()); }

// Dos clientes de outros representantes o banco devolve só o veredito (sem_limite / vencida / acima do
// valor informado), sem os números: limite, em_aberto, pedidos_nao_faturados, disponivel e validade vêm null.
async function buscarCreditoBoletoRep(nome, excluirEntregaId, valor) {
  const [{ data, error }] = await Promise.all([
    sb.rpc("credito_boleto_cliente", { p_cliente: nome, p_excluir_entrega: excluirEntregaId || null, p_valor: Number(valor) || 0 }),
    carregarSolicitacoesCreditoRep([nome])
  ]);
  if (error) return { erro: error.message || "erro" };
  const d = Array.isArray(data) ? data[0] : data;
  // cliente sem linha em "clientes" = sem limite cadastrado
  if (!d) return { dados: { limite: null, validade: null, em_aberto: 0, pedidos_nao_faturados: 0, disponivel: 0, sem_limite: true, vencida: false, acima: false, meu_cliente: true, valor: Number(valor) || 0 } };
  const num = x => x != null ? Number(x) : null;
  return { dados: {
    limite: num(d.limite),
    validade: d.validade || null,
    em_aberto: num(d.em_aberto),
    pedidos_nao_faturados: num(d.pedidos_nao_faturados),
    disponivel: num(d.disponivel),
    sem_limite: !!d.sem_limite,
    vencida: !!d.vencida,
    acima: !!d.acima,
    meu_cliente: d.meu_cliente !== false,
    valor: Number(valor) || 0
  } };
}

// Pedido acima do disponível NÃO é barrado: vai para a etapa Análise de Crédito e o financeiro responde pelo portal
// (sql/credito_analise_pedido.sql). Só sem limite e análise vencida barram (bloqueia: true).
function avisoAnaliseCreditoRep() {
  return { motivo: "acima", selo: "Vai para análise", titulo: "Este pedido será enviado para análise de crédito.",
    texto: "A resposta volta pelo portal.", bloqueia: false };
}

// devolve null quando o boleto passa; senão { motivo, selo, titulo, texto, bloqueia }
function avaliarCreditoBoletoRep(d, total) {
  if (!d) return null;
  if (!d.meu_cliente && !d.sem_limite && !d.vencida) {
    // sem os números do cliente de outro representante: o "acima" vem pronto do banco, calculado com o valor enviado
    return d.acima ? avisoAnaliseCreditoRep() : null;
  }
  if (d.sem_limite) {
    return { motivo: "sem_limite", selo: "Sem limite", titulo: "Este cliente não tem limite de crédito liberado.",
      texto: creditoSolicDisponivel ? "Boleto não pode ser usado sem limite. Envie o cliente para análise de crédito ou escolha outra condição de pagamento." : "Boleto não pode ser usado. Escolha outra condição de pagamento ou peça a liberação de crédito ao financeiro.", bloqueia: true };
  }
  if (d.vencida) {
    return { motivo: "vencida", selo: "Análise vencida", titulo: d.validade ? `A análise de crédito venceu em ${formatDateBR(d.validade)}.` : "A análise de crédito deste cliente está vencida.",
      texto: creditoSolicDisponivel ? "Boleto não pode ser usado até o financeiro renovar a análise. Envie o cliente para análise de crédito ou escolha outra condição de pagamento." : "Boleto não pode ser usado até o financeiro renovar a análise. Escolha outra condição de pagamento ou envie os documentos do cliente de novo (o aviso fica em Meu desempenho).", bloqueia: true };
  }
  if (total > d.disponivel + 0.004) {
    return avisoAnaliseCreditoRep();
  }
  return null;
}

async function carregarCreditoBoletoRep() {
  if (!clienteAtual) return;
  const nome = clienteAtual.nome;
  const seq = ++creditoBoletoSeq;
  creditoBoletoCarregando = true;
  atualizarPainelCreditoRep();
  const r = await buscarCreditoBoletoRep(nome, null, valorBoletoFormRep());
  if (seq !== creditoBoletoSeq) return;
  creditoBoletoCarregando = false;
  creditoBoletoRep = { cliente: nome, ...r };
  atualizarPainelCreditoRep();
}

let reconsultaCreditoTimer = null;
function agendarReconsultaCreditoRep() {
  clearTimeout(reconsultaCreditoTimer);
  reconsultaCreditoTimer = setTimeout(async () => {
    if (!clienteAtual || creditoBoletoCarregando) return;
    const nome = clienteAtual.nome, seq = ++creditoBoletoSeq;
    creditoBoletoCarregando = true;
    const r = await buscarCreditoBoletoRep(nome, null, valorBoletoFormRep());
    creditoBoletoCarregando = false;
    if (seq !== creditoBoletoSeq || !clienteAtual || clienteAtual.nome !== nome) return;
    creditoBoletoRep = { cliente: nome, ...r };
    atualizarPainelCreditoRep();
  }, 500);
}

function atualizarPainelCreditoRep() {
  const box = document.getElementById("repCredito");
  const btn = document.getElementById("btnGerarPropostaRep");
  if (!box || !btn) return;
  if (!clienteAtual || !pagamentoRep || !pagamentoRep.temBoleto()) {
    box.style.display = "none";
    btn.disabled = false;
    return;
  }
  box.style.display = "flex";
  const ehPedido = formularioEhPedidoRep();
  const selo = document.getElementById("repCreditoSelo");
  const nums = document.getElementById("repCreditoNums");
  const barra = document.getElementById("repCreditoBarra");
  const legenda = document.getElementById("repCreditoLegenda");
  const msg = document.getElementById("repCreditoMsg");
  barra.style.display = "none"; legenda.style.display = "none"; nums.innerHTML = "";

  const carregado = creditoBoletoRep && creditoBoletoRep.cliente === clienteAtual.nome;
  if (!carregado) {
    if (!creditoBoletoCarregando) carregarCreditoBoletoRep();
    box.className = "rep-credito";
    selo.className = "status-pill pill-neutro"; selo.textContent = "Conferindo…";
    msg.innerHTML = "";
    btn.disabled = ehPedido;
    return;
  }
  if (creditoBoletoRep.erro) {
    box.className = "rep-credito ruim";
    selo.className = "status-pill pill-esgotado"; selo.textContent = "Sem conferência";
    msg.innerHTML = `<b>Não consegui conferir o crédito deste cliente.</b>Verifique a conexão e tente de novo. <button type="button" class="btn small outline" id="btnCreditoTentarRep">Conferir de novo</button>`;
    btn.disabled = ehPedido;
    return;
  }

  const d = creditoBoletoRep.dados;
  const valorNoBoleto = valorBoletoFormRep();
  // cliente de outro representante: o banco não manda os valores, então o "acima" vale pro total enviado;
  // se o total mudou desde a consulta, consulta de novo (sem piscar a tela)
  if (!d.meu_cliente && Math.abs((d.valor || 0) - valorNoBoleto) > 0.004) agendarReconsultaCreditoRep();
  const av = avaliarCreditoBoletoRep(d, valorNoBoleto);
  const comprometido = (d.em_aberto || 0) + (d.pedidos_nao_faturados || 0);
  if (d.meu_cliente) {
    nums.innerHTML = [
      ["Limite liberado", d.sem_limite ? "Não liberado" : formatMoney(d.limite)],
      ["Já comprometido", d.sem_limite ? "—" : formatMoney(comprometido)],
      ["Disponível", d.sem_limite ? "—" : formatMoney(d.disponivel)],
      ["Análise vale até", d.validade ? escapeHtml(formatDateBR(d.validade)) + (d.vencida ? " (vencida)" : "") : "—"]
    ].map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join("");
  } else {
    nums.innerHTML = `<div class="note" style="grid-column:1/-1;">Os valores de crédito deste cliente só aparecem para o representante dele. A conferência do boleto funciona do mesmo jeito.</div>`;
  }

  if (d.meu_cliente && !d.sem_limite && d.limite > 0) {
    const pUsado = Math.min(100, Math.max(0, comprometido) / d.limite * 100);
    const resto = 100 - pUsado;
    const pPedido = Math.min(resto, valorNoBoleto / d.limite * 100);
    const pEstouro = Math.min(100, Math.max(0, valorNoBoleto / d.limite * 100 - resto));
    barra.innerHTML = `<i style="width:${pUsado}%; background:var(--ink-soft);"></i><i style="width:${pPedido}%; background:var(--orange);"></i>`
      + (pEstouro ? `<i style="width:${pEstouro}%; background:var(--danger-border);"></i>` : "");
    barra.style.display = "flex"; legenda.style.display = "flex";
  }

  if (av) {
    const barrado = av.bloqueia && ehPedido;
    box.className = "rep-credito " + (barrado ? "ruim" : "aviso");
    selo.className = "status-pill " + (barrado ? "pill-esgotado" : "pill-atencao");
    selo.textContent = av.selo;
    if (!ehPedido && !av.bloqueia) {
      msg.innerHTML = "<b>Proposta não consome limite.</b>Se o valor passar do disponível quando você confirmar a venda, o pedido vai para análise de crédito.";
    } else {
      msg.innerHTML = `<b>${av.titulo}</b>${av.texto}` + (ehPedido ? "" : " Você ainda pode gerar a proposta, mas o boleto será barrado ao confirmar a venda enquanto isso não mudar.");
    }
  } else {
    box.className = "rep-credito ok";
    selo.className = "status-pill pill-normal"; selo.textContent = "Dentro do limite";
    msg.innerHTML = ehPedido && !d.meu_cliente
      ? "O boleto está dentro do limite deste cliente."
      : ehPedido
      ? `Ao lançar, ${formatMoney(valorNoBoleto)} ficam comprometidos no limite do cliente. Sobram ${formatMoney(d.disponivel - valorNoBoleto)}.`
      : "Proposta não consome limite. O boleto é conferido de novo quando você confirma a venda.";
  }
  btn.disabled = ehPedido && !!(av && av.bloqueia);
  if (av && (av.motivo === "sem_limite" || av.motivo === "vencida") && creditoSolicDisponivel) pintarAnaliseClienteRep(av, ehPedido);
}

/* ---------------- análise de crédito do cliente (sql/credito_solicitacoes.sql) ---------------- */
// Cliente sem limite (ou com análise vencida) no boleto: o representante envia os documentos, o financeiro libera o limite
// ou nega em Limite de Crédito. Enquanto isso só dá para lançar proposta. Sem o SQL rodado nada disso aparece.
const CREDITO_DOCS_BUCKET = "credito-docs";
const CREDITO_DOCS_EXIGIDOS = {
  PJ: ["Ficha cadastral preenchida", "Cartão de CNPJ ou comprovante de inscrição", "Contrato social e última alteração contratual", "Documentos de identificação dos sócios e/ou representantes legais", "Balanço / DRE", "Faturamento dos últimos 12 meses"],
  PF: ["Ficha cadastral preenchida", "Documento com foto (RG, CNH ou outro oficial válido)", "Comprovante de endereço (de preferência dos últimos 90 dias)", "Comprovante de renda ou declaração de Imposto de Renda"]
};
let creditoSolicRep = {};            // cliente -> situação da solicitação mais recente
let creditoSolicDisponivel = false;
let creditoEnvio = null;             // { cliente, tipo, arquivos: { PJ: [[File]], PF: [[File]] }, alvo }

async function carregarSolicitacoesCreditoRep(nomes) {
  const lista = [...new Set((nomes || []).filter(Boolean))];
  if (!lista.length) return;
  try {
    const { data, error } = await sb.rpc("credito_solicitacao_situacao", { p_clientes: lista });
    if (error) return;
    creditoSolicDisponivel = true;
    lista.forEach(n => delete creditoSolicRep[n]);
    (data || []).forEach(r => { creditoSolicRep[r.cliente] = r; });
  } catch (_) { /* sem o SQL: segue como antes */ }
}

function dataSolicRep(iso) { return iso ? new Date(iso).toLocaleDateString("pt-BR") : ""; }

// troca o aviso de "sem limite" / "análise vencida" do painel de crédito pelo estado da solicitação
function pintarAnaliseClienteRep(av, ehPedido) {
  const s = creditoSolicRep[clienteAtual.nome];
  const box = document.getElementById("repCredito");
  const selo = document.getElementById("repCreditoSelo");
  const msg = document.getElementById("repCreditoMsg");
  const acao = (id, rotulo) => `<div class="rep-credito-acoes"><button type="button" class="btn small primary" id="${id}">${rotulo}</button></div>`;
  if (s && s.status === "em_analise") {
    box.className = "rep-credito aviso";
    selo.className = "status-pill pill-atencao"; selo.textContent = "Em análise";
    msg.innerHTML = `<b>Cliente em análise de crédito desde ${dataSolicRep(s.created_at)}.</b>` + (ehPedido
      ? "Ainda não dá para lançar o pedido no boleto. Lance como proposta: ela vira pedido quando o limite for cadastrado." + acao("btnCreditoIrPropostaRep", "Ir para Nova Proposta")
      : "Proposta não consome limite. Ela fica aguardando e vira pedido quando o limite for cadastrado.");
    return;
  }
  const negada = !!s && s.status === "negada";
  if (negada) { selo.textContent = "Crédito negado"; }
  msg.innerHTML = (negada
    ? `<b>O financeiro negou o crédito deste cliente.</b>${s.motivo ? "Motivo: " + escapeHtml(s.motivo) + ". " : ""}Escolha outra condição de pagamento ou envie os documentos de novo.`
    : `<b>${av.titulo}</b>${ehPedido ? "Para vender no boleto, envie o cliente para análise de crédito." : "Você ainda pode gerar a proposta. Para ela virar pedido no boleto, envie o cliente para análise de crédito."}`)
    + acao("btnCreditoEnviarRep", negada ? "Enviar documentos de novo" : "Enviar para análise de crédito");
}

// "Ir para Nova Proposta" sem perder o cliente e os itens já digitados (pelo menu o formulário volta limpo)
function irParaPropostaMantendoFormRep() {
  repModoForm = "proposta";
  aplicarTextosModoRep();
  document.querySelectorAll("#repSidebar [data-reptab]").forEach(t => t.classList.toggle("active", t.dataset.reptab === "proposta"));
  atualizarPainelCreditoRep();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function abrirEnvioCreditoRep() {
  if (!clienteAtual) return;
  const digitos = String(clienteAtual.documento || "").replace(/\D/g, "");
  const vazio = tipo => CREDITO_DOCS_EXIGIDOS[tipo].map(() => []);
  if (!creditoEnvio || creditoEnvio.cliente !== clienteAtual.nome) {
    creditoEnvio = { cliente: clienteAtual.nome, tipo: digitos.length === 11 ? "PF" : "PJ", arquivos: { PJ: vazio("PJ"), PF: vazio("PF") }, alvo: 0 };
    document.getElementById("repAnaliseObs").value = "";
  }
  document.getElementById("repAnaliseCliente").textContent = clienteAtual.nome;
  renderEnvioCreditoRep();
  document.getElementById("repAnaliseOverlay").classList.add("show");
}

function renderEnvioCreditoRep() {
  const { tipo, arquivos } = creditoEnvio;
  document.querySelectorAll("#repAnaliseTipo [data-tipo]").forEach(b => b.setAttribute("aria-pressed", b.dataset.tipo === tipo));
  document.getElementById("repAnaliseDocs").innerHTML = CREDITO_DOCS_EXIGIDOS[tipo].map((rotulo, i) => {
    const lista = arquivos[tipo][i];
    return `<div class="credito-doc${lista.length ? " ok" : ""}">
      <div class="credito-doc-txt"><b>${rotulo}</b>${lista.length
        ? lista.map((f, j) => `<span class="credito-doc-arq">${escapeHtml(f.name)}<button type="button" data-doc-tirar="${i}:${j}" aria-label="Remover arquivo" title="Remover">×</button></span>`).join("")
        : "<small>Nenhum arquivo</small>"}</div>
      <button type="button" class="btn small outline" data-doc-anexar="${i}">+ Anexar</button>
    </div>`;
  }).join("");
  const faltam = arquivos[tipo].filter(l => !l.length).length;
  document.getElementById("repAnaliseFalta").textContent = faltam ? `Falta${faltam > 1 ? "m" : ""} ${faltam} documento${faltam > 1 ? "s" : ""}` : "Tudo anexado";
  document.getElementById("btnAnaliseEnviar").disabled = faltam > 0;
}

async function enviarAnaliseCreditoRep() {
  const { cliente, tipo, arquivos } = creditoEnvio;
  const btn = document.getElementById("btnAnaliseEnviar");
  const rotuloBtn = btn.textContent;
  btn.disabled = true; btn.textContent = "Enviando...";
  const enviados = [];
  const desfazer = () => enviados.length ? sb.storage.from(CREDITO_DOCS_BUCKET).remove(enviados.map(d => d.path)) : null;
  try {
    for (let i = 0; i < arquivos[tipo].length; i++) {
      for (const f of arquivos[tipo][i]) {
        const path = `${currentUser.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizarNomeArquivo(f.name)}`;
        const { error } = await sb.storage.from(CREDITO_DOCS_BUCKET).upload(path, f, { contentType: f.type || undefined });
        if (error) throw new Error(f.name + ": " + error.message);
        enviados.push({ item: i, rotulo: CREDITO_DOCS_EXIGIDOS[tipo][i], nome: f.name, path, tamanho: f.size });
      }
    }
    const { error } = await sb.rpc("credito_solicitar_analise", { p_cliente: cliente, p_tipo: tipo, p_documentos: enviados, p_obs: document.getElementById("repAnaliseObs").value.trim() || null });
    if (error) throw new Error(error.message);
  } catch (e) {
    await desfazer();
    btn.disabled = false; btn.textContent = rotuloBtn;
    toast("Não foi possível enviar para análise. " + e.message, 8000);
    return;
  }
  btn.textContent = rotuloBtn;
  creditoEnvio = null;
  document.getElementById("repAnaliseOverlay").classList.remove("show");
  await carregarSolicitacoesCreditoRep([cliente]);
  atualizarPainelCreditoRep();
  toast("Enviado para análise de crédito. Acompanhe pela proposta.", 6000);
}

function initAnaliseCreditoClienteRep() {
  document.getElementById("repCredito").addEventListener("click", e => {
    if (e.target.closest("#btnCreditoEnviarRep")) abrirEnvioCreditoRep();
    if (e.target.closest("#btnCreditoIrPropostaRep")) irParaPropostaMantendoFormRep();
  });
  const input = document.getElementById("repAnaliseInput");
  document.getElementById("repAnaliseTipo").addEventListener("click", e => {
    const b = e.target.closest("[data-tipo]");
    if (b) { creditoEnvio.tipo = b.dataset.tipo; renderEnvioCreditoRep(); }
  });
  document.getElementById("repAnaliseDocs").addEventListener("click", e => {
    const anexar = e.target.closest("[data-doc-anexar]");
    if (anexar) { creditoEnvio.alvo = Number(anexar.dataset.docAnexar); input.value = ""; input.click(); return; }
    const tirar = e.target.closest("[data-doc-tirar]");
    if (tirar) {
      const [i, j] = tirar.dataset.docTirar.split(":").map(Number);
      creditoEnvio.arquivos[creditoEnvio.tipo][i].splice(j, 1);
      renderEnvioCreditoRep();
    }
  });
  input.addEventListener("change", () => {
    const recusados = [];
    [...input.files].forEach(f => {
      if (f.size > 10 * 1024 * 1024) recusados.push(f.name + " (acima de 10MB)");
      else if (!/\.(pdf|jpe?g|png|docx?|xlsx?)$/i.test(f.name)) recusados.push(f.name + " (tipo não aceito)");
      else creditoEnvio.arquivos[creditoEnvio.tipo][creditoEnvio.alvo].push(f);
    });
    if (recusados.length) toast("Não anexado: " + recusados.join(", "), 7000);
    renderEnvioCreditoRep();
  });
  document.getElementById("btnAnaliseCancelar").addEventListener("click", () => document.getElementById("repAnaliseOverlay").classList.remove("show"));
  document.getElementById("btnAnaliseEnviar").addEventListener("click", enviarAnaliseCreditoRep);
}

// nomes dos clientes das propostas no boleto, para a situação aparecer em Minhas Propostas
function atualizarSolicitacoesPropostasRep() {
  const nomes = entregas.filter(e => e.etapa === "PRE_VENDA" && ehBoletoRep(e.forma_pagamento)).map(e => e.cliente);
  if (nomes.length) carregarSolicitacoesCreditoRep(nomes).then(renderRepPropostas);
}

// selo da análise na linha da proposta; trava = o Confirmar fica desligado
function analiseDaPropostaRep(e) {
  const s = ehBoletoRep(e.forma_pagamento) ? creditoSolicRep[e.cliente] : null;
  if (!s) return { html: "", trava: "" };
  const linha = (cls, rotulo, texto) => `<div class="rep-prop-credito"><span class="status-pill ${cls}">${rotulo}</span><div class="muted">${texto}</div></div>`;
  if (s.status === "em_analise") return { html: linha("pill-atencao", "Em análise de crédito", "Vira pedido quando o limite for cadastrado."), trava: "Cliente em análise de crédito" };
  if (s.status === "negada") return { html: linha("pill-esgotado", "Crédito negado", (s.motivo ? "Motivo: " + escapeHtml(s.motivo) + ". " : "") + "Troque a forma de pagamento em Editar ou decline."), trava: "Crédito negado: troque a forma de pagamento" };
  if (String(s.decidido_em || "").slice(0, 10) >= String(e.data || "")) return { html: linha("pill-normal", "Crédito aprovado", "Já pode confirmar."), trava: "" };
  return { html: "", trava: "" };
}

/* ---------------- análise de crédito do pedido: selo, aviso, histórico, Meu desempenho ---------------- */

const CREDITO_SELO = {
  em_analise: { cls: "analise", texto: "Em análise de crédito" },
  aprovado: { cls: "ok", texto: "Crédito aprovado" },
  majorado: { cls: "ok", texto: "Aprovado com majoração" },
  negado: { cls: "ruim", texto: "Crédito negado" }
};

function creditoSeloRep(e) {
  const s = CREDITO_SELO[e.credito_status];
  return s ? `<span class="rep-cred-selo ${s.cls}">${s.texto}</span>` : "";
}

// frase da devolutiva, usada no aviso e no detalhe do pedido
function creditoMensagemRep(e) {
  const n = escapeHtml(e.numero_pedido || "—");
  const quem = e.credito_decidido_por ? ` Decidido por ${escapeHtml(e.credito_decidido_por)}${e.credito_decidido_em ? " em " + formatDateBR(e.credito_decidido_em.slice(0, 10)) : ""}.` : "";
  if (e.credito_status === "em_analise") {
    return `<b>Pedido ${n} está em análise de crédito.</b>O financeiro foi avisado. A resposta volta aqui no portal.${e.credito_excede ? ` O pedido passa ${formatMoney(e.credito_excede)} do limite disponível.` : ""}`;
  }
  if (e.credito_status === "aprovado") {
    return `<b>Crédito aprovado: pedido ${n} seguiu para confirmação.</b>O limite do cliente não mudou.${quem}`;
  }
  if (e.credito_status === "majorado") {
    return `<b>Crédito aprovado com aumento de limite: pedido ${n}.</b>Novo limite de ${e.credito_limite_novo != null ? formatMoney(e.credito_limite_novo) : "—"}${e.credito_validade_nova ? `, válido até ${formatDateBR(e.credito_validade_nova)}` : ""}.${quem}`;
  }
  if (e.credito_status === "negado") {
    return `<b>Crédito negado: pedido ${n} voltou para você.</b>${e.credito_motivo ? "Motivo: " + escapeHtml(e.credito_motivo) + ". " : ""}${e.credito_obs ? escapeHtml(e.credito_obs) + " " : ""}Reduza os itens ou troque a forma de pagamento: o valor já saiu do limite comprometido do cliente.${quem}`;
  }
  return "";
}

// avisos fixos no topo de Status do Pedido: negado (pede ação) e decisões dos últimos 7 dias
function renderBannerCreditoRep() {
  const box = document.getElementById("repCreditoBanner");
  if (!box) return;
  const limite = Date.now() - 7 * 86400000;
  const itens = entregas.filter(e => e.created_by === currentUser.id && !e.cancelado && (
    e.credito_status === "negado"
    || ((e.credito_status === "aprovado" || e.credito_status === "majorado") && e.credito_decidido_em && new Date(e.credito_decidido_em).getTime() >= limite)
  )).sort((a, b) => (b.credito_decidido_em || "").localeCompare(a.credito_decidido_em || ""));
  box.innerHTML = itens.map(e => {
    const s = CREDITO_SELO[e.credito_status];
    return `<div class="rep-cred-aviso ${s.cls}" data-credito-ver="${escapeHtml(e.id)}" role="button" tabindex="0">${creditoMensagemRep(e)}</div>`;
  }).join("");
}

// detalhe do pedido: caixa com a situação do crédito, histórico e botão de ajustar quando foi negado
async function renderCreditoDetalheRep(e) {
  const wrap = document.getElementById("repEntregaCreditoWrap");
  if (!wrap) return;
  if (!e.credito_status) { wrap.style.display = "none"; wrap.innerHTML = ""; return; }
  const s = CREDITO_SELO[e.credito_status];
  const souDono = e.created_by === currentUser.id;
  wrap.style.display = "flex";
  wrap.className = "rep-cred-aviso " + s.cls;
  wrap.innerHTML = `${creditoMensagemRep(e)}
    <div id="repCreditoHistorico" class="rep-cred-hist"></div>
    ${e.credito_status === "negado" && souDono ? `<div><button type="button" class="btn small primary" id="btnAjustarPedidoNegadoRep">Ajustar pedido</button></div>` : ""}`;
  const btn = document.getElementById("btnAjustarPedidoNegadoRep");
  if (btn) btn.addEventListener("click", () => iniciarEdicaoPropostaRep(e.id));
  const { data, error } = await sb.from("credito_pedido_eventos").select("*").eq("entrega_id", e.id).order("created_at");
  const hist = document.getElementById("repCreditoHistorico");
  if (error || !hist || entregaDetalheAtualId !== e.id) return; // sem o SQL rodado ou pedido trocado: o aviso já basta
  const rotulo = { enviado: "Enviado para análise", aprovado: "Crédito aprovado", majorado: "Limite majorado e pedido aprovado", negado: "Crédito negado, pedido devolvido" };
  hist.innerHTML = (data || []).map(ev => {
    const det = [
      ev.evento === "enviado" && ev.excede ? "passa " + formatMoney(ev.excede) + " do disponível" : "",
      ev.evento === "majorado" ? `${ev.limite_anterior != null ? formatMoney(ev.limite_anterior) : "—"} para ${formatMoney(ev.limite_novo)}` : "",
      ev.motivo || "", ev.observacao || ""
    ].filter(Boolean).join(" · ");
    return `<div><b>${rotulo[ev.evento] || ev.evento}</b> <span class="muted">${new Date(ev.created_at).toLocaleString("pt-BR")}${ev.user_email && ev.evento !== "enviado" ? " · " + escapeHtml(ev.user_email) : ""}</span>${det ? `<div class="muted">${escapeHtml(det)}</div>` : ""}</div>`;
  }).join("");
}

// popup quando a decisão chega com a aba aberta (ou na próxima visita, comparando com a última que o representante viu)
const CREDITO_CONHECIDO_KEY = "torun_credito_conhecido_v1";
function avisarDecisoesCreditoRep() {
  let anteriores;
  try { anteriores = JSON.parse(localStorage.getItem(CREDITO_CONHECIDO_KEY)); } catch (_) { anteriores = null; }
  const meus = entregas.filter(e => e.created_by === currentUser.id);
  if (anteriores) {
    meus.forEach(p => {
      const antes = anteriores[p.id];
      if (antes === "em_analise" && ["aprovado", "majorado", "negado"].includes(p.credito_status)) mostrarPopupCreditoRep(p);
    });
  }
  const atual = {};
  meus.forEach(p => { if (p.credito_status) atual[p.id] = p.credito_status; });
  try { localStorage.setItem(CREDITO_CONHECIDO_KEY, JSON.stringify(atual)); } catch (_) {}
}
function mostrarPopupCreditoRep(p) {
  const container = document.getElementById("propostaAlerts");
  if (!container) return;
  const s = CREDITO_SELO[p.credito_status];
  const el = document.createElement("div");
  el.className = "proposta-alert-item";
  el.innerHTML = `<div class="titulo"><span>${s.texto}</span><button type="button" class="fechar">✕</button></div>
    <div>Pedido ${escapeHtml(p.numero_pedido || "—")} · ${escapeHtml(p.cliente || "")}${p.credito_status === "negado" ? ". Abra Status do Pedido para ver o motivo." : ""}</div>`;
  container.appendChild(el);
  el.querySelector(".fechar").addEventListener("click", () => el.remove());
  setTimeout(() => el.remove(), 12000);
}

// Meu desempenho: clientes do representante com a análise vencida ou vencendo em 30 dias
let validadesCreditoRep = null; // null = ainda não carregou ou SQL não rodado
let validadesCreditoEm = 0;
async function carregarValidadesCreditoRep(forcar) {
  if (!forcar && Date.now() - validadesCreditoEm < 60000) { renderCreditoDesempenhoRep(); return; }
  validadesCreditoEm = Date.now();
  const { data, error } = await sb.rpc("credito_validades_meus_clientes");
  validadesCreditoRep = error ? null : (data || []);
  renderCreditoDesempenhoRep();
}
function renderCreditoDesempenhoRep() {
  const card = document.getElementById("repDashCreditoCard");
  if (!card) return;
  const lista = validadesCreditoRep || [];
  if (!lista.length) { card.style.display = "none"; return; }
  const vencidas = lista.filter(x => x.vencida);
  card.style.display = "";
  document.getElementById("repDashCreditoTitulo").textContent = vencidas.length
    ? `${vencidas.length} ${vencidas.length > 1 ? "dos seus clientes estão" : "dos seus clientes está"} com a análise de crédito vencida`
    : `${lista.length} ${lista.length > 1 ? "análises de crédito dos seus clientes vencem" : "análise de crédito de um cliente seu vence"} em até 30 dias`;
  document.getElementById("repDashCreditoNota").textContent = vencidas.length
    ? "Enquanto não renovar, pedido no boleto desses clientes não passa. Envie os documentos atualizados ao financeiro e marque como enviados."
    : "Envie os documentos atualizados ao financeiro antes do vencimento para não travar o boleto.";
  card.className = "rep-dash-card rep-cred-aviso " + (vencidas.length ? "ruim" : "analise");
  document.getElementById("repDashCreditoLista").innerHTML = lista.map(x => {
    const quando = x.vencida ? `venceu em ${formatDateBR(x.validade)} (${-x.dias} ${-x.dias === 1 ? "dia" : "dias"})` : `vence em ${formatDateBR(x.validade)} (${x.dias} ${x.dias === 1 ? "dia" : "dias"})`;
    const acao = x.docs_enviados_em
      ? `<span class="rep-cred-selo analise">Aguardando o financeiro</span>`
      : `<button type="button" class="btn small" data-credito-docs="${escapeHtml(x.cliente)}">Marquei como enviados</button>`;
    return `<div class="rep-cred-linha"><div><b>${escapeHtml(x.cliente)}</b><div class="muted">${quando}${x.limite ? " · limite " + formatMoney(x.limite) : ""}</div></div>${acao}</div>`;
  }).join("");
}
async function marcarDocsCreditoRep(cliente, btn) {
  btn.disabled = true;
  const { error } = await sb.rpc("credito_marcar_docs_enviados", { p_cliente: cliente });
  if (error) { btn.disabled = false; toast("Não consegui avisar o financeiro: " + error.message, 6000); return; }
  toast("Financeiro avisado de que os documentos foram enviados.");
  await carregarValidadesCreditoRep(true);
}

// formulário aberto é de pedido (consome limite): Novo Pedido, ou edição de um pedido que voltou com crédito negado
function formularioEhPedidoRep() {
  if (!editandoPropostaId) return repModoForm === "pedido";
  const e = entregas.find(x => x.id === editandoPropostaId);
  return !!e && e.etapa !== "PRE_VENDA";
}

/* ---------------- impressão ---------------- */

function buildPedidoPrintHtml(pedido) {
  const itensHtml = pedido.itens.map(it => {
    const prod = produtos.find(p => p.codigo === it.codigo);
    const specParts = prod ? [prod.categoria, prod.pr ? prod.pr + "PR" : "", prod.capCarga ? "carga " + prod.capCarga : ""].filter(Boolean) : [];
    return `
      <tr>
        <td>
          ${escapeHtml(prod ? prod.medida : it.codigo)}
          ${specParts.length ? `<div class="ficha-spec">${escapeHtml(specParts.join(" · "))}</div>` : ""}
        </td>
        <td class="num mono">${fmt(it.quantidade)}</td>
        <td class="num mono">${formatMoney(it.valorSugerido > 0 ? it.valorSugerido : it.valorUnitario)}</td>
        <td class="num mono">${formatMoney(it.valorTotal)}</td>
      </tr>
    `;
  }).join("");
  const total = pedido.itens.reduce((a, it) => a + it.valorTotal, 0);
  const dataEmissao = new Date(pedido.data + "T00:00:00");
  const dataValidade = new Date(dataEmissao.getTime() + propostaValidadeDias * 24 * 3600 * 1000);
  const validadeStr = formatDateBR(dataValidade.toISOString().slice(0, 10));
  const contatoVendedor = [pedido.vendedor, (currentUser && currentUser.email) || null].filter(Boolean).join(" — ");
  const tabelaPreco = [pedido.tabela_preco_regiao, TIPO_CLIENTE_LABEL[pedido.tabela_preco_tipo_cliente] || null, pedido.tabela_preco_condicao].filter(Boolean).join(" · ");

  return `
    <div class="ficha-proposta">
      <div class="ficha-top">
        <div class="ficha-brand">TORUN <span>PNEUS</span></div>
        <div class="ficha-meta">PROPOSTA <b>Nº ${escapeHtml(pedido.numero_pedido)}</b><br>Emitida ${formatDateBR(pedido.data)} · Válida até <b>${validadeStr}</b></div>
      </div>
      <div class="ficha-section-title">Dados do cliente</div>
      <div class="ficha-info">
        <div><b>Cliente</b>${escapeHtml(pedido.cliente || "—")}</div>
        <div><b>CNPJ/CPF</b>${escapeHtml(pedido.documento_cliente || "—")}</div>
        <div><b>Endereço de entrega</b>${escapeHtml(pedido.destino || "—")}</div>
        <div><b>Condição de frete</b>${escapeHtml(pedido.condicao_frete || "—")}</div>
      </div>
      <table class="ficha-table">
        <thead><tr><th>Item</th><th>Qtd.</th><th>Vl. sugerido</th><th>Total</th></tr></thead>
        <tbody>${itensHtml}</tbody>
      </table>
      <div class="ficha-foot">
        <div class="ficha-terms">
          <div class="ficha-term"><span>Parcelamento</span><b>${escapeHtml(pedido.condicao_pagamento || "—")}</b></div>
          <div class="ficha-term"><span>Condição de pagamento</span><b>${PagamentoDividido.html(pedido.forma_pagamento, pedido.divisao_pagamento)}</b></div>
          <div class="ficha-term"><span>Condição de parcelamento</span><b>${escapeHtml(pedido.condicao_parcelamento || "—")}</b></div>
          ${tabelaPreco ? `<div class="ficha-term"><span>Tabela</span><b>${escapeHtml(tabelaPreco)}</b></div>` : ""}
        </div>
        <div class="ficha-total">${formatMoney(total)}</div>
      </div>
      <div class="ficha-bottom">
        <span>${escapeHtml(contatoVendedor || "—")}</span>
        <span>Proposta sujeita a confirmação de estoque</span>
      </div>
      ${(pedido.obs || pedido.obs_impressao_nf) ? `
        <div class="ficha-obs">
          ${pedido.obs ? `<div><b>Observações:</b> ${escapeHtml(pedido.obs)}</div>` : ""}
          ${pedido.obs_impressao_nf ? `<div><b>Observações para impressão na NF:</b> ${escapeHtml(pedido.obs_impressao_nf)}</div>` : ""}
        </div>
      ` : ""}
    </div>
  `;
}

/* ---------------- form ---------------- */

// arquivos escolhidos no formulário do pedido/proposta, ainda não enviados (sobem junto com o lançamento)
let pedidoArquivosPendentes = [];

function adicionarArquivosPedidoRep(arquivos) {
  const recusados = [];
  arquivos.forEach(f => {
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (!PRECAD_ANEXO_EXT.includes(ext)) recusados.push(f.name + " (tipo não aceito)");
    else if (f.size > 10 * 1024 * 1024) recusados.push(f.name + " (acima de 10MB)");
    else pedidoArquivosPendentes.push(f);
  });
  if (recusados.length) toast("Não anexado: " + recusados.join("; "), 6000);
  renderArquivosPedidoRep();
}

function renderArquivosPedidoRep() {
  document.getElementById("repPedidoAnexosPendentes").innerHTML = pedidoArquivosPendentes.map((f, i) => `
    <div class="anexo-row">
      <span class="anexo-nome" style="cursor:default;">${escapeHtml(f.name)}</span>
      <span class="anexo-tamanho">${escapeHtml(formatFileSize(f.size))}</span>
      <button type="button" class="rep-precad-rem" data-rem-pedanexo="${i}" aria-label="Remover ${escapeHtml(f.name)}">×</button>
    </div>`).join("");
}

// sobe os arquivos do formulário para o pedido já salvo e grava a lista em entregas.anexos; devolve o que falhou
async function subirAnexosPedidoRep(pedido, arquivos) {
  const falhas = [];
  const novos = [];
  for (const file of arquivos) {
    const path = `${pedido.id}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
    const { error } = await sb.storage.from(ANEXOS_BUCKET).upload(path, file);
    if (error) { falhas.push(file.name); continue; }
    novos.push({ nome: file.name, path, tamanho: file.size, criadoEm: new Date().toISOString(), criadoPor: currentUser.email });
  }
  if (novos.length) {
    // função do banco: o UPDATE direto em entregas é barrado fora da Pré-venda e falha SEM erro (0 linhas)
    const { data, error } = await sb.rpc("anexar_arquivos_pedido_representante", { p_id: pedido.id, p_novos: novos });
    if (error) falhas.push("(lista de anexos não salva: " + error.message + ")");
    else pedido.anexos = data;
  }
  return falhas;
}

function initAnexosPedidoRep() {
  document.getElementById("btnRepPedidoAnexos").addEventListener("click", () => document.getElementById("repPedidoAnexosInput").click());
  document.getElementById("repPedidoAnexosInput").addEventListener("change", (ev) => {
    adicionarArquivosPedidoRep([...ev.target.files]);
    ev.target.value = "";
  });
  const drop = document.getElementById("repPedidoAnexosDrop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.add("sobre"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.remove("sobre"); }));
  drop.addEventListener("drop", (ev) => adicionarArquivosPedidoRep([...ev.dataTransfer.files]));
  document.getElementById("repPedidoAnexosPendentes").addEventListener("click", (ev) => {
    const x = ev.target.closest("[data-rem-pedanexo]");
    if (!x) return;
    pedidoArquivosPendentes.splice(Number(x.dataset.remPedanexo), 1);
    renderArquivosPedidoRep();
  });
}

function resetFormularioRep() {
  pedidoArquivosPendentes = [];
  renderArquivosPedidoRep();
  document.getElementById("formPedidoRepresentante").reset();
  document.getElementById("formPedidoRepresentante").style.display = "block";
  document.getElementById("repConfirmacao").style.display = "none";
  document.getElementById("repConfirmacaoReserva").style.display = "none";
  document.getElementById("repClienteGrid").style.display = "none";
  document.getElementById("repItensBox").style.display = "none";
  document.getElementById("repItens").innerHTML = "";
  document.getElementById("repTotalGeral").textContent = formatMoney(0);
  document.getElementById("repAvisoEstoque").style.display = "none";
  document.getElementById("repClienteErro").style.display = "none";
  document.getElementById("repNumeroPedido").textContent = "a gerar";
  clienteAtual = null;
  ultimoPedidoSalvo = null;
  // sai do modo edição (cliente destravado, faixa escondida, textos de volta ao normal)
  editandoPropostaId = null;
  reservaAtualRep = null;
  document.getElementById("btnCancelarEdicaoRep").textContent = "Cancelar edição";
  document.getElementById("repEdicaoBanner").style.display = "none";
  document.getElementById("repDocumento").readOnly = false;
  document.querySelector(".rep-cliente-busca").style.display = "";
  document.getElementById("repDataPedido").textContent = formatDateBR(todayISO());
  aplicarTextosModoRep();
  creditoBoletoRep = null; totalFormularioRep = 0;
  if (pagamentoRep) pagamentoRep.definir("", "", null);
  atualizarPainelCreditoRep();
}

// O representante só edita proposta em Pré-venda, ou pedido que voltou da análise com crédito negado (para reduzir os itens
// ou trocar a forma de pagamento; ao gravar, a trava do banco confere o crédito de novo).
function editavelPeloRepresentante(e) {
  return e.etapa === "PRE_VENDA" || (e.etapa === "ENTRADA" && e.credito_status === "negado");
}

// Abre a proposta (só em Pré-venda, só do próprio representante) no formulário da Nova Proposta, com o cliente travado.
function iniciarEdicaoPropostaRep(id) {
  const e = entregas.find(x => x.id === id);
  if (!e || !editavelPeloRepresentante(e) || e.created_by !== currentUser.id) {
    toast("Esta proposta não pode mais ser editada.");
    renderRepPropostas();
    return;
  }
  document.getElementById("repEntregaDetalheOverlay").classList.remove("show");
  abrindoEdicaoRep = true;
  document.querySelector('#repSidebar [data-reptab="proposta"]').click();
  abrindoEdicaoRep = false;
  resetFormularioRep();
  editandoPropostaId = id;
  clienteAtual = { nome: e.cliente, razao_social: e.razao_social, documento: e.documento_cliente, endereco: e.destino };

  const doc = document.getElementById("repDocumento");
  doc.value = e.cliente || "";
  doc.readOnly = true;
  document.querySelector(".rep-cliente-busca").style.display = "none";
  document.getElementById("repClienteNome").textContent = e.cliente || "—";
  document.getElementById("repRazaoSocial").textContent = e.razao_social || "—";
  document.getElementById("repEndereco").textContent = e.destino || "—";
  document.getElementById("repVendedorDisplay").textContent = e.vendedor || currentUserNome;
  document.getElementById("repClienteGrid").style.display = "flex";
  document.getElementById("repItensBox").style.display = "block";
  document.getElementById("repNumeroPedido").textContent = e.numero_pedido || "—";
  document.getElementById("repDataPedido").textContent = formatDateBR(e.data);

  document.getElementById("repFrete").value = e.condicao_frete || "";
  document.getElementById("repCatalogoRegiao").value = e.tabela_preco_regiao || "";
  document.getElementById("repCatalogoTipoCliente").value = e.tabela_preco_tipo_cliente || "";
  document.getElementById("repCatalogoCondicao").value = e.tabela_preco_condicao || "";
  document.getElementById("repObs").value = e.obs || "";
  document.getElementById("repObsImpressaoNF").value = e.obs_impressao_nf || "";

  // itens com os valores que foram salvos (não puxa de novo da tabela de preço: a proposta guarda o que foi combinado)
  const tbody = document.getElementById("repItens");
  tbody.innerHTML = "";
  (e.itens || []).forEach(it => {
    const tr = createItemRowRep();
    const prod = produtos.find(p => p.codigo === it.codigo);
    tr.querySelector(".rep-item-produto").value = it.codigo;
    tr.querySelector(".rep-item-produto-busca").value = `${it.codigo} — ${prod ? prod.medida : "(produto removido)"}`;
    tr.querySelector(".rep-item-qtd").value = it.quantidade;
    const valor = tr.querySelector(".rep-item-valor");
    valor.value = it.valorUnitario != null ? it.valorUnitario : "";
    valor.dataset.manual = "1";
    tr.querySelector(".rep-item-sugerido").value = it.valorSugerido != null ? it.valorSugerido : "";
    tbody.appendChild(tr);
  });
  if (!tbody.children.length) tbody.appendChild(createItemRowRep());
  updateRemoveVisibilityRep();
  recalcularTotais();
  pagamentoRep.definir(e.forma_pagamento || "", e.condicao_parcelamento || "", e.divisao_pagamento);
  atualizarPainelCreditoRep();
  // proposta feita a partir de uma reserva: o limite é o saldo da reserva mais o que esta própria proposta já usa
  const prevDaReserva = e.previsao_id ? previsoes.find(x => x.id === e.previsao_id) : null;
  reservaAtualRep = null;
  if (prevDaReserva) {
    const saldos = {};
    (prevDaReserva.reservas || []).forEach(r => {
      const dela = (e.itens || []).filter(it => it.codigo === r.codigo).reduce((a, it) => a + (Number(it.quantidade) || 0), 0);
      saldos[r.codigo] = Math.max(0, (Number(r.quantidade) || 0) - (Number(r.usada) || 0) + dela);
    });
    reservaAtualRep = { previsaoId: prevDaReserva.id, numero: prevDaReserva.numero_processo, saldos };
  }
  atualizarAvisosEstoqueRep();

  document.getElementById("repEdicaoBannerTexto").textContent = e.etapa === "PRE_VENDA"
    ? `Editando a proposta ${e.numero_pedido || ""}. Ela segue em Pré-venda com o mesmo número.`
      + (reservaAtualRep ? ` As quantidades saem da sua reserva do processo ${reservaAtualRep.numero}.` : "")
    : `Ajustando o pedido ${e.numero_pedido || ""}, que voltou com crédito negado. Reduza os itens ou troque a forma de pagamento. Ao salvar, o crédito é conferido de novo e, se ainda passar do limite, ele volta para análise.`;
  document.getElementById("repEdicaoBanner").style.display = "flex";
  aplicarTextosModoRep();
  window.scrollTo({ top: 0 });
}

function cancelarEdicaoPropostaRep() {
  resetFormularioRep();
  document.querySelector('#repSidebar [data-reptab="propostas"]').click();
}

async function salvarEdicaoPropostaRep(itens) {
  const e = entregas.find(x => x.id === editandoPropostaId);
  if (!e || !editavelPeloRepresentante(e)) {
    toast("Esta proposta não pode mais ser editada.");
    return;
  }
  const ehPedidoNegado = e.etapa !== "PRE_VENDA";
  const pag = pagamentoRep.ler();
  if (pag.erro) { toast(pag.erro, 6000); return; }
  const btn = document.getElementById("btnGerarPropostaRep");
  btn.disabled = true;
  const patch = {
    condicao_frete: document.getElementById("repFrete").value.trim() || null,
    condicao_pagamento: document.getElementById("repCatalogoCondicao").value || null,
    forma_pagamento: pag.forma_pagamento,
    condicao_parcelamento: pag.condicao_parcelamento,
    // a coluna só vai quando há divisão (ou havia): pedido de uma forma não depende do SQL novo
    ...(pag.divisao || e.divisao_pagamento ? { divisao_pagamento: pag.divisao } : {}),
    obs: document.getElementById("repObs").value.trim() || null,
    obs_impressao_nf: document.getElementById("repObsImpressaoNF").value.trim() || null,
    itens,
    tabela_preco_regiao: document.getElementById("repCatalogoRegiao").value || null,
    tabela_preco_tipo_cliente: document.getElementById("repCatalogoTipoCliente").value || null,
    tabela_preco_condicao: document.getElementById("repCatalogoCondicao").value || null
  };
  // .eq("etapa") garante que nada é gravado se a proposta já virou pedido; sem linha devolvida = não gravou
  const { data, error } = await sb.from("entregas").update(patch).eq("id", e.id).eq("etapa", e.etapa).select("id, etapa, credito_status, credito_excede");
  btn.disabled = false;
  if (error) {
    toast(/^Crédito:/i.test(error.message) ? "Não foi possível salvar. " + error.message.replace(/^Crédito:\s*/i, "")
      : /Estoque insuficiente|Reserva insuficiente/i.test(error.message) ? error.message + " Ajuste as quantidades."
      : "Erro ao salvar alterações: " + error.message, 7000);
    return;
  }
  if (!data || !data.length) {
    toast(ehPedidoNegado ? "Não foi possível salvar: o pedido mudou de etapa. Atualize a página." : "Não foi possível salvar: a proposta já não está em Pré-venda.");
    return;
  }
  Object.assign(e, patch, { etapa: data[0].etapa, credito_status: data[0].credito_status || null, credito_excede: data[0].credito_excede || null });
  if (ehPedidoNegado) {
    if (patch.itens) await recarregarMovimentosRep();
    resetFormularioRep();
    document.querySelector('#repSidebar [data-reptab="entregas"]').click();
    toast(e.credito_status === "em_analise"
      ? `Pedido ${e.numero_pedido || ""} ainda passa do limite e voltou para análise de crédito. A resposta volta pelo portal.`
      : `Pedido ${e.numero_pedido || ""} ajustado e liberado: o crédito está dentro do limite.`, 7000);
    renderRepEntregas();
    return;
  }
  const falhasAnexo = pedidoArquivosPendentes.length ? await subirAnexosPedidoRep(e, pedidoArquivosPendentes) : [];
  const numero = e.numero_pedido || "";
  const reservaEditada = !!reservaAtualRep;
  resetFormularioRep();
  if (reservaEditada) await recarregarPrevisoesRep();
  document.querySelector('#repSidebar [data-reptab="propostas"]').click();
  toast(falhasAnexo.length
    ? `Proposta ${numero} atualizada, mas estes arquivos não subiram: ${falhasAnexo.join(", ")}. Anexe de novo pelo detalhe do pedido.`
    : `Proposta ${numero} atualizada.`, falhasAnexo.length ? 8000 : undefined);
}

let formInitialized = false;
function initForm() {
  if (formInitialized) return;
  formInitialized = true;

  document.getElementById("btnBuscarCliente").addEventListener("click", buscarClienteRep);
  document.getElementById("repDocumento").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); buscarClienteRep(); }
    if (e.key === "Escape") document.getElementById("repClienteLista").classList.remove("show");
  });
  document.getElementById("repDocumento").addEventListener("input", atualizarSugestoesClienteRep);
  document.getElementById("repClienteLista").addEventListener("mousedown", (e) => {
    const item = e.target.closest(".produto-combo-item");
    const lista = document.getElementById("repClienteLista");
    if (!item || !lista._achados) return;
    e.preventDefault();
    const c = lista._achados[Number(item.dataset.idx)];
    if (c) selecionarClienteRep(c);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#repClienteLista") && e.target.id !== "repDocumento") {
      document.getElementById("repClienteLista").classList.remove("show");
    }
  });
  document.getElementById("btnAddItemRep").addEventListener("click", () => {
    document.getElementById("repItens").appendChild(createItemRowRep());
    updateRemoveVisibilityRep();
  });
  ["repCatalogoRegiao", "repCatalogoTipoCliente", "repCatalogoCondicao", "repFrete"].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
      document.querySelectorAll("#repItens tr").forEach(tr => {
        preencherValorSugerido(tr, tr.querySelector(".rep-item-produto").value);
      });
    });
  });
  initAnexosPedidoRep();
  initAnaliseCreditoClienteRep();
  let tinhaBoleto = false;
  pagamentoRep = PagamentoDividido.criar(document.getElementById("repPagamento"), {
    total: () => totalFormularioRep,
    podeAdicionar: () => podeDividirPagamento,
    aoMudar: () => {
      // escolheu boleto de novo: confere o crédito na hora, sem usar número velho
      if (pagamentoRep.temBoleto() && !tinhaBoleto) creditoBoletoRep = null;
      tinhaBoleto = pagamentoRep.temBoleto();
      atualizarPainelCreditoRep();
    }
  });
  document.getElementById("repCredito").addEventListener("click", (e) => {
    if (e.target.closest("#btnCreditoTentarRep")) { creditoBoletoRep = null; atualizarPainelCreditoRep(); }
  });
  document.getElementById("btnNovoPedidoRep").addEventListener("click", resetFormularioRep);
  document.getElementById("btnImprimirPedidoRep").addEventListener("click", () => {
    if (!ultimoPedidoSalvo) return;
    document.getElementById("printArea").innerHTML = buildPedidoPrintHtml(ultimoPedidoSalvo);
    window.print();
  });

  document.getElementById("formPedidoRepresentante").addEventListener("submit", (e) => {
    e.preventDefault();
    salvarPedidoRep();
  });
}

async function salvarPedidoRep() {
  if (!clienteAtual) {
    toast("Busque um cliente antes de salvar.");
    return;
  }
  const rows = Array.from(document.querySelectorAll("#repItens tr"));
  const itens = [];
  for (const tr of rows) {
    const codigo = tr.querySelector(".rep-item-produto").value;
    const qtdRaw = tr.querySelector(".rep-item-qtd").value;
    const valorRaw = tr.querySelector(".rep-item-valor").value;
    if (!codigo && !qtdRaw && !valorRaw) continue;
    const qtd = parseFloat(qtdRaw);
    const valorUnit = parseFloat(valorRaw);
    if (!codigo || !qtd || qtd <= 0 || !(valorUnit >= 0)) {
      toast("Preencha produto, quantidade e valor unitário em todos os itens.");
      return;
    }
    const { sug, efetivo, desconto } = valorLinhaRep(tr);
    const valorTotal = qtd * efetivo;
    itens.push({ codigo, quantidade: qtd, valorUnitario: valorUnit, valorSugerido: sug > 0 ? sug : null, desconto: Math.round(desconto * 100) / 100, valorTotal });
  }
  if (!itens.length) {
    toast("Adicione ao menos um item ao pedido.");
    return;
  }
  // Trava: medida com saldo zerado, ou com quantidade acima do saldo, não passa, pra ninguém.
  // Só na tela -- o banco não barra.
  let temSemEstoque = false;
  const porCodigoEstoque = qtdPedidaPorCodigoRep();
  rows.forEach(tr => {
    const info = atualizarAvisoEstoqueRep(tr, porCodigoEstoque);
    if (info && (info.nivel === "zerado" || info.nivel === "excede")) temSemEstoque = true;
  });
  if (temSemEstoque) {
    atualizarBannerEstoqueRep(true);
    document.getElementById("repAvisoEstoque").scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  if (editandoPropostaId) { await salvarEdicaoPropostaRep(itens); return; }
  const pag = pagamentoRep.ler();
  if (pag.erro) {
    document.getElementById("repPagamento").scrollIntoView({ block: "center", behavior: "smooth" });
    toast(pag.erro, 6000);
    return;
  }
  const ehPedidoDireto = repModoForm === "pedido";
  // Trava de crédito: boleto só passa com limite liberado, análise em dia e valor dentro do disponível.
  // Confere de novo agora (número fresco do banco), não confia no painel; o banco também barra ao gravar.
  if (ehPedidoDireto && ehBoletoRep(pag.forma_pagamento)) {
    const totalPedido = PagamentoDividido.valorBoleto(pag.forma_pagamento, pag.divisao, itens.reduce((a, it) => a + it.valorTotal, 0));
    const r = await buscarCreditoBoletoRep(clienteAtual.nome, null, totalPedido);
    creditoBoletoRep = { cliente: clienteAtual.nome, ...r };
    atualizarPainelCreditoRep();
    const av = r.erro ? null : avaliarCreditoBoletoRep(r.dados, totalPedido);
    // acima do disponível não barra: o pedido vai para análise de crédito (a trava do banco decide a etapa)
    if (r.erro || (av && av.bloqueia)) {
      document.getElementById("repCredito").scrollIntoView({ block: "center", behavior: "smooth" });
      toast(r.erro ? "Não consegui conferir o crédito do cliente. Tente de novo." : `Pedido não foi salvo. ${av.titulo} ${av.texto}`, 8000);
      return;
    }
  }
  const btnProposta = document.getElementById("btnGerarPropostaRep");
  btnProposta.disabled = true;
  const labelOriginal = btnProposta.textContent;
  btnProposta.textContent = "Salvando...";

  const resetBotoes = () => {
    btnProposta.disabled = false;
    btnProposta.textContent = labelOriginal;
  };

  const { data: numeroData, error: numeroError } = await sb.rpc("proximo_numero_pedido_representante");
  if (numeroError) {
    toast("Erro ao gerar número: " + numeroError.message);
    resetBotoes();
    return;
  }
  // o banco já devolve o número pronto no formato AAAA-NN (sequência única entre todos os representantes)
  const numeroFormatado = String(numeroData);

  const payload = {
    id: uid("ped"),
    numero_pedido: numeroFormatado,
    data: todayISO(),
    vendedor: currentUserNome,
    cliente: clienteAtual.nome,
    razao_social: clienteAtual.razao_social || null,
    documento_cliente: clienteAtual.documento || null,
    destino: enderecoCompletoCliente(clienteAtual) || null,
    condicao_frete: document.getElementById("repFrete").value.trim() || null,
    // Condição de pagamento não tem mais campo de texto próprio aqui -- vem
    // direto da "Tabela de preço — Condição de pagamento" dos Itens do
    // pedido, pra não perguntar a mesma coisa duas vezes com nomes parecidos.
    condicao_pagamento: document.getElementById("repCatalogoCondicao").value || null,
    forma_pagamento: pag.forma_pagamento,
    condicao_parcelamento: pag.condicao_parcelamento,
    ...(pag.divisao ? { divisao_pagamento: pag.divisao } : {}),
    obs: document.getElementById("repObs").value.trim() || null,
    obs_impressao_nf: document.getElementById("repObsImpressaoNF").value.trim() || null,
    itens,
    // Novo Pedido entra direto em Entrada (a trigger do banco baixa o estoque); Nova Proposta fica em Pré-venda até o representante confirmar.
    etapa: ehPedidoDireto ? "ENTRADA" : "PRE_VENDA",
    ...(ehPedidoDireto ? {} : { nasceu_proposta: true }),
    ...(reservaAtualRep && !ehPedidoDireto ? { previsao_id: reservaAtualRep.previsaoId } : {}),
    cte_status: "aguardando",
    origem: "representante",
    created_by: currentUser.id,
    reserva: false,
    reserva_status: null,
    reserva_expira_em: null,
    tabela_preco_regiao: document.getElementById("repCatalogoRegiao").value || null,
    tabela_preco_tipo_cliente: document.getElementById("repCatalogoTipoCliente").value || null,
    tabela_preco_condicao: document.getElementById("repCatalogoCondicao").value || null
  };

  const { data: inseridos, error: insertError } = await sb.from("entregas").insert(payload).select();
  if (insertError) {
    resetBotoes();
    // a trava de estoque do banco (trg_travar_estoque_representante) responde "Estoque insuficiente: ..."
    // a trava de crédito do banco (trg_travar_boleto_credito_representante) responde "Crédito: ..."
    toast(/Estoque insuficiente|Reserva insuficiente/i.test(insertError.message)
      ? insertError.message + " Atualize a página e ajuste as quantidades."
      : /^Crédito:/i.test(insertError.message)
        ? "Pedido não foi salvo. " + insertError.message.replace(/^Crédito:\s*/i, "")
        : "Erro ao salvar: " + insertError.message, 6000);
    return;
  }

  // a trava do banco pode ter mandado o pedido para Análise de Crédito: vale o que o banco gravou, não o que enviei
  if (inseridos && inseridos[0]) Object.assign(payload, { etapa: inseridos[0].etapa, credito_status: inseridos[0].credito_status, credito_excede: inseridos[0].credito_excede });
  const foiParaAnalise = payload.credito_status === "em_analise";

  // anexos escolhidos no formulário sobem agora que o pedido existe; falha de arquivo não desfaz o pedido
  const falhasAnexo = pedidoArquivosPendentes.length ? await subirAnexosPedidoRep(payload, pedidoArquivosPendentes) : [];
  pedidoArquivosPendentes = [];
  renderArquivosPedidoRep();
  if (falhasAnexo.length) toast("Pedido salvo, mas estes arquivos não subiram: " + falhasAnexo.join(", ") + ". Anexe de novo pelo detalhe do pedido.", 8000);

  resetBotoes();
  // a proposta consumiu a reserva: o saldo mostrado no Estoque Previsto muda
  if (payload.previsao_id) await recarregarPrevisoesRep();

  ultimoPedidoSalvo = payload;
  document.getElementById("repTipoConfirmado").textContent = ehPedidoDireto ? "Pedido" : "Proposta";
  document.getElementById("repNumeroConfirmado").textContent = numeroFormatado;
  document.getElementById("repNumeroPedido").textContent = numeroFormatado;
  document.getElementById("formPedidoRepresentante").style.display = "none";
  document.getElementById("repConfirmacao").style.display = "flex";
  const avisoConf = document.getElementById("repConfirmacaoReserva");
  avisoConf.textContent = ehPedidoDireto
    ? (foiParaAnalise
      ? "O pedido foi enviado para análise de crédito. A resposta volta pelo portal. Acompanhe em Status do Pedido."
      : "O pedido foi para a etapa Pedido e o estoque já foi baixado. Acompanhe em Status do Pedido.")
    : "A proposta está em Pré-venda e não baixa estoque. Confirme ou decline em Minhas Propostas.";
  avisoConf.style.display = "block";
  document.getElementById("btnNovoPedidoRep").textContent = ehPedidoDireto ? "Novo pedido" : "Nova proposta";
  document.getElementById("btnIrMinhasPropostasRep").style.display = ehPedidoDireto ? "none" : "";
  entregas.unshift(payload);
  if (ehPedidoDireto) await recarregarMovimentosRep();
  renderRepEntregas();
  renderRepPropostas();
}

// O estoque baixou no banco; recarrega o saldo pra tela não ficar com número velho até o realtime chegar.
async function recarregarMovimentosRep() {
  try {
    const res = await selectTudoPaginadoRep("movimentos", "id, codigo, tipo, quantidade, data, entrega_id", "id");
    if (!res.error) movimentos = res.data;
  } catch (_) { /* segue com o saldo que já tinha; o realtime corrige */ }
}

/* ---------------- abas ---------------- */

// "pedido" e "proposta" usam o mesmo formulário (repTabPedido); só o modo muda o destino (Entrada x Pré-venda).
let repModoForm = "pedido";
let editandoPropostaId = null;   // proposta em Pré-venda aberta no formulário pra editar
let abrindoEdicaoRep = false;
function aplicarTextosModoRep() {
  const ehPedido = repModoForm === "pedido";
  const editando = !!editandoPropostaId;
  document.getElementById("repDocTituloLabel").textContent = ehPedido ? "PEDIDO DE COMPRA" : (editando ? "PROPOSTA · EDITANDO" : "PROPOSTA");
  document.getElementById("repItensTitulo").textContent = ehPedido ? "Itens do pedido" : "Itens da proposta";
  document.getElementById("repTotalLabel").textContent = ehPedido ? "Total do pedido" : "Total da proposta";
  document.getElementById("repAvisoEstoqueTitulo").textContent = ehPedido ? "Pedido não foi salvo" : (editando ? "Alterações não foram salvas" : "Proposta não foi salva");
  document.getElementById("btnGerarPropostaRep").textContent = ehPedido ? "Lançar pedido" : (editando ? "Salvar alterações" : "Gerar proposta");
  document.getElementById("repNotaModo").textContent = ehPedido
    ? "O pedido entra direto em Pedido e o estoque é baixado na hora."
    : (editando
      ? "A proposta continua em Pré-venda, com o mesmo número. Depois de confirmada ela vira pedido e não pode mais ser editada."
      : "A proposta fica em Pré-venda e não baixa estoque. Você confirma ou declina em Minhas Propostas.");
}

function setModoFormRep(modo) {
  const mudou = modo !== repModoForm;
  repModoForm = modo;
  aplicarTextosModoRep();
  // são o mesmo formulário por baixo: ao trocar entre Novo Pedido e Nova Proposta ele volta limpo,
  // pra um não aparecer preenchido com o que foi digitado no outro
  if (mudou) resetFormularioRep();
}

const REP_TAB_IDS = {
  pedido: "repTabPedido", proposta: "repTabPedido", propostas: "repTabPropostas", catalogo: "repTabCatalogo", entregas: "repTabEntregas", clientes: "repTabClientes",
  precadastro: "repTabPreCadastro", faturamento: "repTabFaturamento", dashboard: "repTabDashboard",
  estoqueprevisto: "repTabEstoquePrevisto", relatorios: "repTabRelatorios"
};

function initRepTabs() {
  document.querySelectorAll("#repSidebar [data-reptab]").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#repSidebar [data-reptab]").forEach(t => t.classList.toggle("active", t === tab));
      const alvo = tab.dataset.reptab;
      if (alvo === "pedido" || alvo === "proposta") {
        setModoFormRep(alvo);
        // clicou em Nova Proposta no menu com uma edição aberta: começa uma proposta nova, limpa
        if ((editandoPropostaId && !abrindoEdicaoRep) || (reservaAtualRep && !abrindoReservaRep)) resetFormularioRep();
      }
      // dois nomes podem apontar pro mesmo painel (pedido/proposta), então compara por id do painel
      new Set(Object.values(REP_TAB_IDS)).forEach(id => {
        const el = document.getElementById(id);
        el.classList.toggle("active", id === REP_TAB_IDS[alvo]);
        el.style.display = id === REP_TAB_IDS[alvo] ? "" : "none";
      });
      if (alvo === "faturamento") renderRepFaturamento();
      if (alvo === "catalogo") renderRepCatalogo();
      if (alvo === "dashboard") renderRepDashboard();
      if (alvo === "propostas") { renderRepPropostas(); atualizarSolicitacoesPropostasRep(); }
      if (alvo === "clientes") renderRepClientes();
      if (alvo === "estoqueprevisto") renderRepEstoquePrevisto();
      if (alvo === "relatorios") { renderRepRelEstoqueFiltros(); renderRepRelPrevistoFiltros(); }
      setMobileMenuRep(false);
    });
  });
}

function setMobileMenuRep(open) {
  document.getElementById("repSidebar").classList.toggle("open", open);
  document.getElementById("repMobileMenuBackdrop").classList.toggle("show", open);
}

function initMobileMenuRep() {
  document.getElementById("repMobileMenuBtn").addEventListener("click", () => setMobileMenuRep(true));
  document.getElementById("repMobileMenuBackdrop").addEventListener("click", () => setMobileMenuRep(false));
}

/* ---------------- meu desempenho (dashboard do vendedor) ---------------- */

// vendas.vendedor é texto livre digitado pela equipe interna ao faturar -- não tem vínculo
// direto com o login. Liga pelo nome batendo (sem diferenciar maiúsc./minúsc. ou espaço),
// mesmo risco de digitação que já existe hoje em qualquer relatório por vendedor.
// Venda com sub-representante: quem é sub vê a venda inteira no faturamento dele, com a comissão que lhe cabe
// (a cópia leva a comissão do sub no lugar da do principal, então todas as telas abaixo já somam certo).
// Apelidos (ex.: "Fran" = "FRANCIANE") vêm de meus_nomes_representante() (sql/representantes_apelidos_portal.sql);
// sem o SQL rodado, vale só o nome do login, como antes.
function minhasVendas() {
  const meuNome = (currentUserNome || "").trim().toLowerCase();
  const nomes = new Set([meuNome, ...nomesApelidosRep]);
  const sou = (n) => nomes.has((n || "").trim().toLowerCase());
  const minhas = [];
  vendas.forEach(v => {
    const soMeu = escopoEquipeRep === "tudo" || escopoEquipeRep === "meu";
    if (sou(v.vendedor)) { if (soMeu) minhas.push(v); return; }
    const sub = (Array.isArray(v.sub_representantes) ? v.sub_representantes : []).find(x => sou(x.nome));
    // entrada de líder (sql/equipes_comissao.sql): a venda é de um pré-posto meu; vale a atribuição da equipe, com a comissão do líder
    const liderMeu = sub && sub.lider && equipeRep.length ? sub : null;
    if (sub && !liderMeu) { if (soMeu) minhas.push({ ...v, comissao: Number(sub.valor) || 0, sou_sub: true }); return; }
    // venda de alguém da minha equipe (o banco só entrega a venda se ele for meu sub)
    if (equipeRep.length && escopoEquipeRep !== "meu") {
      const norm = (n) => (n || "").trim().toLowerCase();
      const so = membroEscopoRep();
      const membro = equipeRep.find(m => m.nomes.includes(norm(v.vendedor)));
      if (membro) { if (!so || so.user_id === membro.user_id) minhas.push({ ...v, ...(liderMeu ? { comissao: Number(liderMeu.valor) || 0 } : {}), da_equipe: true, vendedor_equipe: membro.nome, vendedor_equipe_id: membro.user_id }); return; }
      const subV = (Array.isArray(v.sub_representantes) ? v.sub_representantes : []).map(x => ({ x, m: equipeRep.find(m => m.nomes.includes(norm(x.nome))) })).find(p => p.m);
      if (subV && (!so || so.user_id === subV.m.user_id)) minhas.push({ ...v, comissao: Number(subV.x.valor) || 0, da_equipe: true, vendedor_equipe: subV.m.nome, vendedor_equipe_id: subV.m.user_id });
    }
  });
  return minhas;
}

let repDashMesAtual = null;

// Pedido/proposta que é de alguém da minha equipe (e não meu). O banco já só entrega os meus e os dos meus subs.
function entregaDaEquipeRep(e) {
  if (!equipeRep.length) return false;
  if (e.created_by === currentUser.id) return false;
  const v = (e.vendedor || "").trim().toLowerCase();
  if (v && (v === (currentUserNome || "").trim().toLowerCase() || nomesApelidosRep.includes(v))) return false;
  return equipeRep.some(m => m.user_id === e.created_by || (v && m.nomes.includes(v)));
}
function entregaNoEscopoRep(e) {
  if (!equipeRep.length || escopoEquipeRep === "tudo") return true;
  const so = membroEscopoRep();
  if (so) { const v = (e.vendedor || "").trim().toLowerCase(); return e.created_by === so.user_id || (!!v && so.nomes.includes(v)); }
  return escopoEquipeRep === "eq" ? entregaDaEquipeRep(e) : !entregaDaEquipeRep(e);
}
// "Carteira de <sub>" na lista de clientes (só quando o cliente é de alguém da equipe e não meu)
function carteiraDoSubRep(cliente) {
  if (!equipeRep.length || (vinculosClientesRep || []).includes(cliente)) return "";
  const r = vinculosEquipeRep.find(x => x.cliente === cliente);
  const m = r && equipeRep.find(x => x.user_id === r.user_id);
  return m ? `<div class="split-row-meta" style="margin-top:2px;"><span>Carteira de ${nomeSubLinkRep(m.nome, m.user_id)}</span></div>` : "";
}
function idDoSubRep(e) {
  const v = (e.vendedor || "").trim().toLowerCase();
  const m = equipeRep.find(x => x.user_id === e.created_by || (v && x.nomes.includes(v)));
  return m ? m.user_id : "";
}
function nomeDoSubRep(e) {
  const v = (e.vendedor || "").trim().toLowerCase();
  const m = equipeRep.find(x => x.user_id === e.created_by || (v && x.nomes.includes(v)));
  return m ? m.nome : "";
}
// seletor "Tudo / Só minhas / Só da equipe": só aparece para quem tem equipe; um só estado para o portal inteiro
function rotuloEscopoEquipeRep() {
  return `<option value="tudo">Tudo (eu + equipe)</option><option value="meu">Só minhas</option><option value="eq">Só da equipe (pré-postos)</option>`
    + `<optgroup label="Um pré-posto por vez">${equipeRep.map(m => `<option value="sub:${escapeHtml(m.user_id)}">${escapeHtml(m.nome)}</option>`).join("")}</optgroup>`;
}
// nome do sub clicável: abre só a equipe dele (o clique é tratado em initEscopoEquipeRep)
function nomeSubLinkRep(nome, userId) {
  return `<button type="button" class="rep-sublink" data-repsub="${escapeHtml(userId)}" title="Ver só o que é de ${escapeHtml(nome)}">${escapeHtml(nome)}</button>`;
}
function aplicarEscopoEquipeRep(valor) {
  escopoEquipeRep = valor;
  document.querySelectorAll(".rep-escopo-equipe").forEach(o => { o.value = escopoEquipeRep; });
  renderRepDashboard(); renderRepFaturamento(); renderRepEntregas(); renderRepPropostas(); renderRepClientesLista();
  atualizarSolicitacoesPropostasRep();
}
function initEscopoEquipeRep() {
  const sels = Array.from(document.querySelectorAll(".rep-escopo-equipe"));
  sels.forEach(sel => {
    sel.innerHTML = rotuloEscopoEquipeRep();
    sel.value = escopoEquipeRep;
    const campo = sel.closest(".field") || sel;
    campo.style.display = equipeRep.length ? "" : "none";
    sel.addEventListener("change", () => aplicarEscopoEquipeRep(sel.value));
  });
  // fase de captura: o clique no nome não abre o cartão/linha que está embaixo dele
  if (!window.__escopoLinkRep) {
    window.__escopoLinkRep = true;
    document.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-repsub]");
      if (!b) return;
      ev.stopPropagation(); ev.preventDefault();
      aplicarEscopoEquipeRep("sub:" + b.dataset.repsub);
    }, true);
  }
}

function formatMesLabel(mesIso) {
  const nomes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const [ano, mes] = mesIso.split("-");
  return `${nomes[parseInt(mes, 10) - 1]}/${ano.slice(2)}`;
}

// cliques da análise de crédito: aviso de Status do Pedido abre o detalhe; botão de Meu desempenho avisa o financeiro
function initCreditoRep() {
  const banner = document.getElementById("repCreditoBanner");
  if (banner) {
    const abrir = (ev) => { const a = ev.target.closest("[data-credito-ver]"); if (a) abrirDetalheEntregaRep(a.dataset.creditoVer); };
    banner.addEventListener("click", abrir);
    banner.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrir(ev); } });
  }
  const lista = document.getElementById("repDashCreditoLista");
  if (lista) lista.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-credito-docs]");
    if (b) marcarDocsCreditoRep(b.dataset.creditoDocs, b);
  });
}

function initRepDashboard() {
  document.getElementById("btnRepDashVoltar").addEventListener("click", () => {
    document.getElementById("repDashDetalheWrap").style.display = "none";
    document.getElementById("repDashListaWrap").style.display = "";
  });
  document.getElementById("repDashMesFiltro").addEventListener("change", (e) => {
    repDashMesAtual = e.target.value;
    renderRepDashboard();
  });
}

// eixo Y da evolução: arredonda o teto pra um número redondo acima do maior valor do ano,
// senão a grade fica com valores estranhos tipo "R$ 68.400,00" numa linha
function tetoArredondado(valor) {
  if (valor <= 0) return 100;
  const ordem = Math.pow(10, Math.floor(Math.log10(valor)));
  return Math.ceil(valor / ordem) * ordem;
}

function buildEvolucaoSvg(pontos, ano) {
  const teto = tetoArredondado(Math.max(...pontos.map(p => p.valor), 1));
  const passos = 4;
  const largura = 900, alturaBase = 220, alturaTexto = 240, margemEsq = 60, margemDir = 40;
  const passoX = (largura - margemEsq - margemDir) / (pontos.length - 1);
  const nomesMes = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const anoCurto = String(ano).slice(2);
  const hoje = new Date();
  const mesAtualChave = String(hoje.getMonth() + 1).padStart(2, "0");
  const anoAtualReal = String(hoje.getFullYear());

  const coords = pontos.map((p, i) => ({
    x: margemEsq + i * passoX,
    y: alturaBase - (p.valor / teto) * (alturaBase - 20),
    ...p
  }));

  const linhaPoints = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath = `M${coords[0].x.toFixed(1)},${alturaBase} L` +
    coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" L") +
    ` L${coords[coords.length - 1].x.toFixed(1)},${alturaBase} Z`;

  let gridEEixos = "";
  for (let i = 0; i <= passos; i++) {
    const valor = (teto / passos) * i;
    const y = alturaBase - (valor / teto) * (alturaBase - 20);
    gridEEixos += `<line x1="${margemEsq}" y1="${y.toFixed(1)}" x2="${largura - margemDir}" y2="${y.toFixed(1)}" stroke="#EFEEEA" stroke-width="1"/>`;
    gridEEixos += `<text x="${margemEsq - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#6B6B6B" font-family="'Space Mono',monospace">${escapeHtml(formatMoney(valor))}</text>`;
  }

  const dots = coords.map(c =>
    `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="#FFFFFF" stroke="#FF6A13" stroke-width="2.5"/>`
  ).join("");
  const mesLabels = coords.map(c => {
    const ehAtual = c.mes === mesAtualChave && String(ano) === anoAtualReal;
    return `<text x="${c.x.toFixed(1)}" y="${alturaTexto}" text-anchor="middle" font-size="11" fill="${ehAtual ? "#161616" : "#6B6B6B"}" font-weight="${ehAtual ? "700" : "400"}">${nomesMes[parseInt(c.mes, 10) - 1]}/${anoCurto}</text>`;
  }).join("");

  return `
    <svg viewBox="0 0 900 250" width="100%" height="220" style="overflow:visible;">
      <defs>
        <linearGradient id="repDashAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FF6A13" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#FF6A13" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${gridEEixos}
      <path d="${areaPath}" fill="url(#repDashAreaGrad)"/>
      <polyline points="${linhaPoints}" fill="none" stroke="#FF6A13" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      ${mesLabels}
    </svg>
  `;
}

// Propostas do mês escolhido: enviadas (nasceram como proposta no mês), confirmadas e declinadas (pela data da decisão),
// aguardando (todas as que estão em Pré-venda agora). Conversão = confirmadas ÷ (confirmadas + declinadas).
function renderRepDashPropostas(mes) {
  const todas = entregas.concat(propostasDeclinadas).filter(entregaNoEscopoRep);
  const noMes = (iso) => (iso || "").slice(0, 7) === mes;
  const enviadas = todas.filter(e => e.nasceu_proposta && noMes(e.data)).length;
  const confirmadas = todas.filter(e => e.confirmada_em && noMes(e.confirmada_em)).length;
  const declinadasMes = propostasDeclinadas.filter(e => noMes(e.declinada_em) && entregaNoEscopoRep(e));
  const aguardando = entregas.filter(e => e.etapa === "PRE_VENDA" && entregaNoEscopoRep(e)).length;
  const decididas = confirmadas + declinadasMes.length;
  const conversao = decididas ? Math.round((confirmadas / decididas) * 100) + "%" : "—";
  const valorDeclinado = declinadasMes.reduce((a, e) => a + totalItensRep(e), 0);

  const card = document.getElementById("repDashPropostasCard");
  const semDados = !enviadas && !confirmadas && !declinadasMes.length && !aguardando;
  card.style.display = semDados ? "none" : "";
  if (semDados) return;
  card.querySelector(".rep-dash-card-head span").textContent = `Propostas de ${formatMesLabel(mes)}`;
  document.getElementById("repDashPropostasKpis").innerHTML = [
    { lbl: "Propostas enviadas", val: fmt(enviadas) },
    { lbl: "Confirmadas", val: fmt(confirmadas) },
    { lbl: "Declinadas", val: fmt(declinadasMes.length) },
    { lbl: "Aguardando", val: fmt(aguardando) },
    { lbl: "Conversão", val: conversao, accent: true },
    { lbl: "Valor declinado", val: formatMoney(valorDeclinado) }
  ].map(k => `<div class="kpi ${k.accent ? "accent" : ""}"><div class="lbl">${k.lbl}</div><div class="val">${k.val}</div></div>`).join("");

  const porMotivo = {};
  declinadasMes.forEach(e => { const m = e.declinada_motivo || "Sem motivo"; porMotivo[m] = (porMotivo[m] || 0) + 1; });
  const lista = Object.entries(porMotivo).sort((a, b) => b[1] - a[1]);
  const max = lista.length ? lista[0][1] : 1;
  document.getElementById("repDashPropostasMotivos").innerHTML = lista.length
    ? `<div style="font-size:10.5px; text-transform:uppercase; letter-spacing:.09em; color:var(--ink-soft); font-weight:700; margin:4px 0 8px;">Motivos de declínio</div>` +
      lista.map(([m, n]) => `
        <div style="display:grid; grid-template-columns:minmax(120px,200px) minmax(0,1fr) 28px; gap:10px; align-items:center; margin:6px 0; font-size:13px;">
          <span>${escapeHtml(m)}</span>
          <div style="height:10px; border-radius:5px; background:var(--danger,#B91C1C); width:${Math.round((n / max) * 100)}%;"></div>
          <b class="mono">${n}</b>
        </div>`).join("")
    : "";
}

function renderRepDashboard() {
  carregarValidadesCreditoRep();
  document.getElementById("repDashDetalheWrap").style.display = "none";
  document.getElementById("repDashListaWrap").style.display = "";
  document.getElementById("repDashSaudacao").textContent = `Olá, ${currentUserNome}`;

  const minhas = minhasVendas();
  const mesesDisponiveis = Array.from(new Set(minhas.map(v => (v.data || "").slice(0, 7)))).sort().reverse();
  const selectMes = document.getElementById("repDashMesFiltro");

  if (mesesDisponiveis.length === 0) {
    selectMes.innerHTML = `<option value="">Sem vendas ainda</option>`;
    document.getElementById("repDashKpis").style.display = "none";
    document.getElementById("repDashEvolucaoCard").style.display = "none";
    document.getElementById("repDashClientesCard").style.display = "none";
    document.getElementById("repDashVazio").style.display = "";
    renderRepDashPropostas(todayISO().slice(0, 7));
    return;
  }
  document.getElementById("repDashKpis").style.display = "";
  document.getElementById("repDashEvolucaoCard").style.display = "";
  document.getElementById("repDashClientesCard").style.display = "";
  document.getElementById("repDashVazio").style.display = "none";
  if (!repDashMesAtual || !mesesDisponiveis.includes(repDashMesAtual)) repDashMesAtual = mesesDisponiveis[0];
  selectMes.innerHTML = mesesDisponiveis.map(m =>
    `<option value="${m}" ${m === repDashMesAtual ? "selected" : ""}>${formatMesLabel(m)}</option>`
  ).join("");

  renderRepDashPropostas(repDashMesAtual);
  const anoAtual = repDashMesAtual.slice(0, 4);
  const vendasDoMes = minhas.filter(v => (v.data || "").slice(0, 7) === repDashMesAtual);
  const vendasDoAno = minhas.filter(v => (v.data || "").slice(0, 4) === anoAtual);

  const faturamentoMes = vendasDoMes.reduce((a, v) => a + Number(v.valor_venda || 0), 0);
  const faturamentoAno = vendasDoAno.reduce((a, v) => a + Number(v.valor_venda || 0), 0);
  const comissaoMes = vendasDoMes.reduce((a, v) => a + Number(v.comissao || 0), 0);
  const pneusMes = vendasDoMes.reduce((a, v) => a + Number(v.quantidade_pneus || 0), 0);

  document.getElementById("repDashKpis").innerHTML = [
    { lbl: "Faturamento do mês", val: formatMoney(faturamentoMes) },
    { lbl: "Faturamento no ano", val: formatMoney(faturamentoAno) },
    { lbl: "Comissão do mês", val: formatMoney(comissaoMes), accent: true },
    { lbl: "Pneus vendidos (mês)", val: `${fmt(pneusMes)} un.` }
  ].map(k => `
    <div class="kpi ${k.accent ? "accent" : ""}">
      <div class="lbl">${k.lbl}</div>
      <div class="val">${k.val}</div>
    </div>
  `).join("");

  const porMes = {};
  vendasDoAno.forEach(v => {
    const mes = (v.data || "").slice(5, 7);
    porMes[mes] = (porMes[mes] || 0) + Number(v.valor_venda || 0);
  });
  const pontosEvolucao = [];
  for (let m = 1; m <= 12; m++) {
    const chave = String(m).padStart(2, "0");
    pontosEvolucao.push({ mes: chave, valor: porMes[chave] || 0 });
  }
  document.getElementById("repDashEvolucaoChart").innerHTML = buildEvolucaoSvg(pontosEvolucao, anoAtual);
  document.getElementById("repDashEvolucaoTotal").textContent = formatMoney(faturamentoAno);

  const porCliente = {};
  meusClientesNomes().forEach(nome => { porCliente[nome] = { qtd: 0, faturamento: 0 }; });
  minhas.forEach(v => {
    if (!porCliente[v.cliente]) porCliente[v.cliente] = { qtd: 0, faturamento: 0 };
    porCliente[v.cliente].qtd += 1;
    porCliente[v.cliente].faturamento += Number(v.valor_venda || 0);
  });
  const clientesOrdenados = Object.entries(porCliente).sort((a, b) => b[1].faturamento - a[1].faturamento);
  document.getElementById("repDashClientesLista").innerHTML = clientesOrdenados.length === 0
    ? `<div class="muted" style="padding:12px 0;">Nenhum cliente ainda.</div>`
    : clientesOrdenados.map(([nome, d]) => `
      <button type="button" class="rep-dash-cliente-row" data-repdashcliente="${escapeHtml(nome)}">
        <span class="rep-dash-cliente-info">
          <span class="nome">${escapeHtml(nome)}</span>
          <span class="qtd">${d.qtd} compra${d.qtd === 1 ? "" : "s"}</span>
        </span>
        <span class="valor mono">${formatMoney(d.faturamento)}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
      </button>
    `).join("");
  document.querySelectorAll("[data-repdashcliente]").forEach(btn => {
    btn.addEventListener("click", () => abrirRepDashClienteDetalhe(btn.dataset.repdashcliente));
  });
}

// medida mais comprada por um cliente: não dá pra tirar de "vendas" (só guarda quantidade
// total, não por medida) -- vem de movimentos (baixa de estoque real) ligados à entrega
// daquele cliente com o mesmo vendedor, igual ao Dashboard interno faz pra "Pneus Mais Vendidos"
function abrirRepDashClienteDetalhe(clienteNome) {
  document.getElementById("repDashListaWrap").style.display = "none";
  document.getElementById("repDashDetalheWrap").style.display = "";

  const minhasDoCliente = minhasVendas().filter(v => v.cliente === clienteNome);
  const faturamentoTotal = minhasDoCliente.reduce((a, v) => a + Number(v.valor_venda || 0), 0);

  const meuNome = (currentUserNome || "").trim().toLowerCase();
  const idsEntregasDoCliente = new Set(
    entregas.filter(e => e.cliente === clienteNome && (e.vendedor || "").trim().toLowerCase() === meuNome).map(e => e.id)
  );
  const porMedida = {};
  movimentos.filter(m => m.tipo === "venda" && idsEntregasDoCliente.has(m.entrega_id)).forEach(m => {
    const p = produtos.find(x => x.codigo === m.codigo);
    const medida = (p && p.medida) || "—";
    porMedida[medida] = (porMedida[medida] || 0) + Number(m.quantidade || 0);
  });
  const medidasOrdenadas = Object.entries(porMedida).sort((a, b) => b[1] - a[1]);
  const maxMedida = medidasOrdenadas.length ? medidasOrdenadas[0][1] : 1;

  const ultimasCompras = [...minhasDoCliente].sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 5);

  document.getElementById("repDashDetalheConteudo").innerHTML = `
    <div class="rep-dash-detalhe-head">
      <div class="nome">${escapeHtml(clienteNome)}</div>
      <div class="sub">${minhasDoCliente.length} compra${minhasDoCliente.length === 1 ? "" : "s"} · ${formatMoney(faturamentoTotal)} no total</div>
    </div>
    <div class="rep-dash-card">
      <div class="rep-dash-card-head"><span>Medidas compradas</span></div>
      ${medidasOrdenadas.length === 0
        ? `<div class="muted" style="padding:12px 0;">Sem histórico de medida vinculado ainda.</div>`
        : `<div class="rank-list">${medidasOrdenadas.map(([medida, qtd]) => `
          <div class="rank-row">
            <div class="rank-main">
              <div class="rank-label"><span class="mono">${escapeHtml(medida)}</span><span class="n">${fmt(qtd)} un.</span></div>
              <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.max(4, (qtd / maxMedida) * 100)}%"></div></div>
            </div>
          </div>
        `).join("")}</div>`}
    </div>
    <div class="rep-dash-card">
      <div class="rep-dash-card-head"><span>Últimas compras</span></div>
      ${ultimasCompras.map(v => `
        <div class="rep-dash-compra-row">
          <span class="mono">${formatDateBR(v.data)} · NF ${escapeHtml(v.numero_nf_venda || "—")}</span>
          <span class="mono">${formatMoney(v.valor_venda)}</span>
        </div>
      `).join("")}
    </div>
  `;
}

/* ---------------- saldo de produto (usado no Catálogo) ---------------- */

function computeSaldoProduto(codigo) {
  return movimentos
    .filter(m => m.codigo === codigo)
    .reduce((saldo, m) => saldo + (m.tipo === "entrada" ? Number(m.quantidade) : -Number(m.quantidade)), 0);
}

/* ---------------- entregas (somente leitura) ---------------- */

// Segurar e arrastar o quadro pro lado (os cards aqui são só leitura, então dá pra
// começar o arraste em cima de um card; se arrastou, o clique que vem depois é ignorado).
function initRepBoardDrag(boardId) {
  const board = document.getElementById(boardId);
  let arrastando = false, moveu = false, startX = 0, scrollStart = 0;
  board.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    arrastando = true; moveu = false;
    startX = e.pageX; scrollStart = board.scrollLeft;
  });
  window.addEventListener("mousemove", (e) => {
    if (!arrastando) return;
    const dx = e.pageX - startX;
    if (!moveu && Math.abs(dx) < 5) return;
    moveu = true;
    board.classList.add("dragging-scroll");
    board.scrollLeft = scrollStart - dx;
  });
  window.addEventListener("mouseup", () => {
    arrastando = false;
    board.classList.remove("dragging-scroll");
  });
  board.addEventListener("click", (e) => {
    if (moveu) { e.stopPropagation(); e.preventDefault(); moveu = false; }
  }, true);
}

function initRepEntregas() {
  initRepPropostas();
  initRepBoardDrag("repEntregasBoard");
  document.getElementById("repEntregasSearch").addEventListener("input", renderRepEntregas);
  document.getElementById("repEntregasFiltroEtapa").addEventListener("change", renderRepEntregas);
  document.getElementById("repEntregasViewKanban").addEventListener("click", () => setRepEntregasView("kanban"));
  document.getElementById("repEntregasViewCards").addEventListener("click", () => setRepEntregasView("cards"));
  document.getElementById("repEntregaDetalheClose").addEventListener("click", () => {
    document.getElementById("repEntregaDetalheOverlay").classList.remove("show");
  });
  document.getElementById("btnAbrirLinkRastreioRep").addEventListener("click", () => {
    if (entregaDetalheAtualId) abrirLinkRastreioRep(entregaDetalheAtualId);
  });
  document.getElementById("repEntregaDetalheOverlay").addEventListener("click", (e) => {
    if (e.target.id === "repEntregaDetalheOverlay") document.getElementById("repEntregaDetalheOverlay").classList.remove("show");
  });

  document.getElementById("btnConfirmarVendaRep").addEventListener("click", () => {
    if (entregaDetalheAtualId) confirmarVendaRep(entregaDetalheAtualId);
  });
  document.getElementById("btnFinalizarReserva").addEventListener("click", () => {
    if (entregaDetalheAtualId) finalizarReservaRep(entregaDetalheAtualId);
  });
  document.getElementById("btnAnexarEntregaRep").addEventListener("click", () => {
    document.getElementById("repEntregaAnexoInput").click();
  });
  document.getElementById("repEntregaAnexoInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file && entregaDetalheAtualId) await uploadAnexoEntregaRep(file, entregaDetalheAtualId);
  });
}

const REP_ENTREGAS_VIEW_KEY = "torun_rep_entregas_view";
function repEntregasView() {
  try { return localStorage.getItem(REP_ENTREGAS_VIEW_KEY) === "cards" ? "cards" : "kanban"; } catch (_) { return "kanban"; }
}
function setRepEntregasView(v) {
  try { localStorage.setItem(REP_ENTREGAS_VIEW_KEY, v); } catch (_) {}
  renderRepEntregas();
}

function repEntregaCardHtml(e) {
  const cor = ETAPA_COR[e.etapa] || ETAPA_COR.PRE_VENDA;
  const itensHtml = (e.itens || []).map(it => {
    const prod = produtos.find(p => p.codigo === it.codigo);
    return `
      <li>
        <span class="mono">${escapeHtml(it.codigo)}</span>
        <span class="medida-txt">${escapeHtml(prod ? prod.medida : "(produto removido)")}</span>
        <span class="num mono">${fmt(it.quantidade)}</span>
      </li>
    `;
  }).join("");
  return `
    <div class="kanban-card rep-entrega-card" data-entid="${escapeHtml(e.id)}" style="--col-accent:${cor.accent};">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
        <span class="kanban-card-nf">${escapeHtml(e.numero_nf || e.numero_pedido || "Sem NF")}</span>
        <span class="kanban-card-tag" style="background:${cor.pale}; color:${cor.deep}; border-color:${cor.accent};">${escapeHtml(ETAPA_LABEL[e.etapa] || e.etapa || "—")}</span>
      </div>
      <div class="kanban-card-cliente">${escapeHtml(e.cliente || "(sem cliente)")}</div>
      ${entregaDaEquipeRep(e) ? `<div class="note" style="margin:2px 0 0;">Pré-posto: ${nomeSubLinkRep(nomeDoSubRep(e), idDoSubRep(e))}</div>` : ""}
      ${creditoSeloRep(e)}
      ${e.reserva_status === "pendente" ? `<span class="kanban-card-tag reserva" style="margin-top:6px; display:inline-block;">RESERVA</span>` : ""}
      ${itensHtml ? `<ul class="kanban-card-itens-list">${itensHtml}</ul>` : ""}
      ${e.destino ? `<div class="kanban-card-endereco">📍 ${escapeHtml(e.destino)}</div>` : ""}
      <div class="kc-tabela">
        <span><small>Tabela</small>${escapeHtml([e.tabela_preco_regiao, TIPO_CLIENTE_LABEL[e.tabela_preco_tipo_cliente], e.tabela_preco_condicao].map(v => v || "—").join(" · "))}</span>
        <span>Condição de parcelamento: <b class="mono">${escapeHtml(e.condicao_parcelamento || "—")}</b></span>
      </div>
      <div class="kanban-card-meta">
        ${e.transportadora ? `<span class="kanban-card-tag">${escapeHtml(e.transportadora)}</span>` : ""}
        ${e.data_prevista ? `<span class="kanban-card-tag">Prev. ${formatDateBR(e.data_prevista)}</span>` : ""}
        ${e.data_entrega ? `<span class="kanban-card-tag entregue">Entregue ${formatDateBR(e.data_entrega)}</span>` : ""}
        ${(e.anexos || []).length ? `<span class="kanban-card-tag">${e.anexos.length} anexo${e.anexos.length > 1 ? "s" : ""}</span>` : ""}
        <span class="kanban-card-tag cte ${(e.cte_status || "aguardando").replace("_", "-")}">${CTE_STATUS_LABEL[e.cte_status] || CTE_STATUS_LABEL.aguardando}</span>
      </div>
    </div>
  `;
}

function renderRepEntregas() {
  renderBannerCreditoRep();
  const search = (document.getElementById("repEntregasSearch").value || "").trim().toLowerCase();
  const filtroEtapa = document.getElementById("repEntregasFiltroEtapa").value;
  // proposta ainda em Pré-venda não é pedido em andamento: fica em Minhas Propostas
  let rows = entregas.filter(e => e.etapa !== "PRE_VENDA" && entregaNoEscopoRep(e));
  if (filtroEtapa === "EM_ANDAMENTO") rows = rows.filter(e => e.etapa !== "FINALIZADOS");
  else if (filtroEtapa) rows = rows.filter(e => e.etapa === filtroEtapa);
  if (search) {
    rows = rows.filter(e => [e.numero_nf, e.numero_pedido, e.cliente, e.transportadora].join(" ").toLowerCase().includes(search));
  }

  const view = repEntregasView();
  document.getElementById("repEntregasViewKanban").setAttribute("aria-pressed", view === "kanban");
  document.getElementById("repEntregasViewCards").setAttribute("aria-pressed", view === "cards");
  const board = document.getElementById("repEntregasBoard");
  const grid = document.getElementById("repEntregasGrid");
  board.style.display = view === "kanban" ? "" : "none";
  grid.style.display = view === "cards" ? "" : "none";
  document.getElementById("repEntregasEmpty").style.display = rows.length ? "none" : "block";

  if (view === "cards") {
    board.innerHTML = "";
    // na lista em cartões, a ordem por nota vale quando o filtro é só Finalizados
    if (filtroEtapa === "FINALIZADOS") {
      const num = e => parseInt(String(e.numero_nf || "").replace(/\D/g, ""), 10) || 0;
      rows.sort((a, b) => num(b) - num(a));
    }
    grid.innerHTML = rows.map(repEntregaCardHtml).join("");
  } else {
    grid.innerHTML = "";
    const etapas = (typeof ETAPAS_ORDEM !== "undefined" ? ETAPAS_ORDEM : Object.keys(ETAPA_COR))
      .filter(et => et !== "PRE_VENDA" && (filtroEtapa !== "EM_ANDAMENTO" || et !== "FINALIZADOS"));
    board.innerHTML = rows.length ? etapas.map(et => {
      let lista = rows.filter(e => e.etapa === et);
      // Finalizados: maior número de nota em cima; sem nota vai pro fim
      if (et === "FINALIZADOS") {
        const num = e => parseInt(String(e.numero_nf || "").replace(/\D/g, ""), 10) || 0;
        lista = lista.sort((a, b) => num(b) - num(a));
      }
      return `
        <section class="kanban-col" data-etapa="${et}">
          <div class="kanban-col-head" style="cursor:default;">
            <span>${escapeHtml(ETAPA_LABEL[et] || et)}</span>
            <span class="kanban-count" style="margin-left:auto;">${lista.length}</span>
          </div>
          <div class="kanban-cards">${lista.length ? lista.map(repEntregaCardHtml).join("") : `<div class="rep-kanban-vazio">Nenhum pedido</div>`}</div>
        </section>
      `;
    }).join("") : "";
  }

  document.querySelectorAll(".rep-entrega-card").forEach(card => {
    card.addEventListener("click", () => abrirDetalheEntregaRep(card.dataset.entid));
  });
}

let entregaDetalheAtualId = null;

function abrirLinkRastreioRep(id) {
  const e = entregas.find(x => x.id === id);
  if (!e || !e.numero_nf) { toast("Esse pedido ainda não tem NF pra gerar o link de rastreio."); return; }
  const link = `${location.origin}/rastreio.html?nf=${encodeURIComponent(e.numero_nf)}`;
  window.open(link, "_blank");
}

function abrirDetalheEntregaRep(id) {
  const e = entregas.find(x => x.id === id) || propostasDeclinadas.find(x => x.id === id);
  if (!e) return;
  entregaDetalheAtualId = id;
  document.getElementById("repEntregaDetalheTitulo").textContent = e.numero_nf || e.numero_pedido || "Sem NF";
  document.getElementById("repEntregaDetalheInfo").innerHTML = [
    ["Cliente", e.cliente], ["Representante", e.vendedor], ["Etapa", ETAPA_LABEL[e.etapa] || e.etapa],
    ["Data", formatDateBR(e.data)], ["Transportadora", e.transportadora], ["Destino", e.destino]
  ].map(([lbl, val]) => `<div><label>${lbl}</label><div class="rep-readonly">${escapeHtml(val || "—")}</div></div>`).join("")
    + `<div style="grid-column:1/-1;"><div class="tab-pag-bloco" style="margin-bottom:0;"><div class="tab-pag-head">Tabela e pagamento</div><div class="tab-pag-grid">${
      [["Região", e.tabela_preco_regiao], ["Tipo de cliente", TIPO_CLIENTE_LABEL[e.tabela_preco_tipo_cliente]],
       ["Parcelamento da tabela", e.tabela_preco_condicao], ["Condição de parcelamento", e.condicao_parcelamento]]
        .map(([lbl, val]) => `<div><label>${lbl}</label><div class="tab-pag-valor">${escapeHtml(val || "—")}</div></div>`).join("")
      + `<div><label>Condição de pagamento</label><div class="tab-pag-valor">${PagamentoDividido.html(e.forma_pagamento, e.divisao_pagamento)}</div></div>`
    }</div></div></div>`;

  const itens = e.itens || [];
  const temValores = itens.some(it => it.valorUnitario != null);
  const theadRow = document.querySelector("#repEntregaDetalheOverlay .rep-itens-table thead tr");
  theadRow.innerHTML = `<th>Código</th><th>Medida</th><th>Quantidade</th>` +
    (temValores ? `<th>Valor unitário</th><th>Desc.</th><th>Valor total</th>` : "");

  document.getElementById("repEntregaDetalheItens").innerHTML = itens.length
    ? itens.map(it => {
        const prod = produtos.find(p => p.codigo === it.codigo);
        return `<tr>
          <td class="mono">${escapeHtml(it.codigo)}</td>
          <td>${escapeHtml(prod ? prod.medida : "—")}</td>
          <td class="num mono">${fmt(it.quantidade)}</td>
          ${temValores ? `
            <td class="num mono">${it.valorUnitario != null ? formatMoney(it.valorUnitario) : "—"}</td>
            <td class="num mono">${it.desconto ? it.desconto + "%" : "—"}</td>
            <td class="num mono">${it.valorTotal != null ? formatMoney(it.valorTotal) : "—"}</td>
          ` : ""}
        </tr>`;
      }).join("") + (temValores ? `<tr><td colspan="5" style="text-align:right;font-weight:800;">Total</td><td class="num mono" style="font-weight:800;">${formatMoney(itens.reduce((a, it) => a + (it.valorTotal || 0), 0))}</td></tr>` : "")
    : `<tr><td colspan="3" style="text-align:center;color:var(--ink-soft);">Nenhum item.</td></tr>`;

  document.getElementById("repEntregaDetalhePesoCub").innerHTML = htmlPesoCubagemRep(itens);
  renderReservaEConfirmarVenda(e);
  renderCreditoDetalheRep(e);
  document.getElementById("repEntregaDetalheOverlay").classList.add("show");
}

/* ---------------- estoque previsto (visão do representante) ---------------- */
// "previsoes" já vem filtrado pelo RLS (sql/previsoes_representante.sql) -- só traz os
// processos vinculados a este representante, então não precisa filtrar de novo aqui.

// mesmas colunas e cores do kanban do Estoque Previsto do sistema principal (PREVISTO_STATUS / PREVISTO_COR em app.js).
// Este portal não carrega o app.js, então a paleta e a montagem da lista são repetidas aqui (manter igual a previstoStatusAplicar).
// A lista vem de Administração > Listas e opções (tabela listas_opcoes); sem a tabela vale o padrão abaixo.
const PREVISTO_PALETA_REP = {
  cinza: { accent: "#78716C", deep: "#44403C", pale: "#EFECEA" },
  laranja: { accent: "#FF6A13", deep: "#C64F0C", pale: "#FFE7D6" },
  azul: { accent: "#2F80ED", deep: "#1D4FA8", pale: "#E4EEFD" },
  rosa: { accent: "#EC4899", deep: "#BE185D", pale: "#FCE7F3" },
  roxo: { accent: "#8B5CF6", deep: "#5B21B6", pale: "#EDE7FD" },
  ambar: { accent: "#D97706", deep: "#92400E", pale: "#FCECC9" },
  vermelho: { accent: "#DC2626", deep: "#991B1B", pale: "#FEE2E2" },
  ciano: { accent: "#0891B2", deep: "#155E75", pale: "#CFFAFE" },
  verde: { accent: "#22C55E", deep: "#15803D", pale: "#E1F8E8" },
  teal: { accent: "#0D9488", deep: "#115E59", pale: "#D5F5F0" }
};
const PREVISTO_STATUS_PADRAO_REP = [
  { valor: "AGUARDANDO PRONTIDÃO", cor: "cinza" }, { valor: "AGUARDANDO EMBARQUE", cor: "laranja" }, { valor: "PROCESSO EM AGUA", cor: "azul" },
  { valor: "AGUARDANDO PRESENÇA", cor: "rosa" }, { valor: "PRESENCIADO", cor: "roxo" }, { valor: "NACIONALIZADO, AG RETIRADA DO PORTO", cor: "ambar" },
  { valor: "FINALIZADO", cor: "verde", fixo: true }
];
let PREVISTO_STATUS_REP = [];
let PREVISTO_COR_REP = {};
// linhas = registros de listas_opcoes (ou null: vale o padrão). O representante nunca vê o que é só do Sem Venda (FATURADO).
// Status desativado continua como coluna enquanto algum processo dele estiver nele (emUso = Set dos status dos processos carregados).
function previstoStatusAplicarRep(linhas, emUso) {
  const valida = Array.isArray(linhas) && linhas.some(l => l.valor === "FINALIZADO");
  const base = valida ? linhas : PREVISTO_STATUS_PADRAO_REP.map((o, i) => ({ valor: o.valor, ordem: i, ativo: true, cor: o.cor, fixo: !!o.fixo, extra: {} }));
  const lista = base.slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).filter(l => !(l.extra && l.extra.soSemVenda));
  PREVISTO_COR_REP = {};
  lista.forEach(l => { PREVISTO_COR_REP[l.valor] = corStatusDe(l.cor, PREVISTO_PALETA_REP); }); // corStatusDe: cor-status.js
  PREVISTO_STATUS_REP = lista.filter(l => l.fixo || l.ativo !== false || !!(emUso && emUso.has(l.valor))).map(l => l.valor);
}
previstoStatusAplicarRep(null);
const REP_PREVISTO_VIEW_KEY = "torun_rep_previsto_view";
function repPrevistoView() {
  try { return localStorage.getItem(REP_PREVISTO_VIEW_KEY) === "cards" ? "cards" : "kanban"; } catch (_) { return "kanban"; }
}
function setRepPrevistoView(v) {
  try { localStorage.setItem(REP_PREVISTO_VIEW_KEY, v); } catch (_) {}
  renderRepEstoquePrevisto();
}

function initRepEstoquePrevisto() {
  initRepBoardDrag("repEstoquePrevistoBoard");
  document.getElementById("repEstoquePrevistoSearch").addEventListener("input", renderRepEstoquePrevisto);
  document.getElementById("repEstoquePrevistoFiltro").addEventListener("change", renderRepEstoquePrevisto);
  {
    const selOrdem = document.getElementById("repEstoquePrevistoOrdem");
    try { const v = localStorage.getItem("prevOrdemChegada_rep"); if (v === "ASC" || v === "DESC") selOrdem.value = v; } catch (e) {}
    selOrdem.addEventListener("change", () => { try { localStorage.setItem("prevOrdemChegada_rep", selOrdem.value); } catch (e) {} renderRepEstoquePrevisto(); });
  }
  document.getElementById("repEstoquePrevistoViewKanban").addEventListener("click", () => setRepPrevistoView("kanban"));
  document.getElementById("repEstoquePrevistoViewCards").addEventListener("click", () => setRepPrevistoView("cards"));
  // botões do card (reservar, fazer proposta, cancelar saldo): o card é redesenhado a cada busca, então delegação
  ["repEstoquePrevistoBoard", "repEstoquePrevistoGrid"].forEach(id => {
    document.getElementById(id).addEventListener("click", (ev) => {
      const reservar = ev.target.closest("[data-rep-reservar]");
      if (reservar) { abrirReservaRep(reservar.dataset.repReservar); return; }
      const proposta = ev.target.closest("[data-rep-proposta-reserva]");
      if (proposta) { iniciarPropostaDaReservaRep(proposta.dataset.repPropostaReserva); return; }
      const cancelar = ev.target.closest("[data-rep-cancelar-reserva]");
      if (cancelar) cancelarReservaRep(cancelar.dataset.repCancelarReserva);
    });
  });
  document.getElementById("repReservaFechar").addEventListener("click", fecharReservaRep);
  document.getElementById("repReservaCancelar").addEventListener("click", fecharReservaRep);
  document.getElementById("repReservaSalvar").addEventListener("click", salvarReservaRep);
}

/* ---------------- reserva de processo ---------------- */

let reservandoPrevisaoId = null;

function abrirReservaRep(previsaoId) {
  const p = previsoes.find(x => x.id === previsaoId);
  if (!p || !podeReservarProcessos) return;
  reservandoPrevisaoId = previsaoId;
  document.getElementById("repReservaTitulo").textContent = `Reservar no processo ${p.numero_processo}`;
  const reservas = repReservasDoProcesso(p);
  document.getElementById("repReservaCorpo").innerHTML = (p.itens || []).map((it, i) => {
    const prod = produtos.find(x => x.codigo === it.codigo);
    const minha = reservas.filter(r => r.codigo === it.codigo).reduce((a, r) => a + (Number(r.quantidade) || 0), 0);
    // a quantidade do card já vem sem o que outros reservaram; o livre para mim tira também o que já reservei
    const livre = Math.max(0, (Number(it.quantidade) || 0) - minha);
    return `<tr data-codigo="${escapeHtml(it.codigo)}" data-livre="${livre}">
      <td class="medida-txt">${escapeHtml(prod ? prod.medida : it.codigo)}</td>
      <td class="num mono">${fmt(livre)}</td>
      <td class="num mono">${fmt(minha)}</td>
      <td class="num"><input type="number" class="rep-reserva-qtd" min="0" max="${livre}" step="1" value="0" ${livre <= 0 ? "disabled" : ""} aria-label="Reservar ${escapeHtml(prod ? prod.medida : it.codigo)}"></td>
    </tr>`;
  }).join("") || `<tr><td colspan="4" style="text-align:center;color:var(--ink-soft);">Este processo não tem medidas.</td></tr>`;
  document.getElementById("repReservaErro").style.display = "none";
  document.getElementById("repReservaOverlay").classList.add("show");
}

function fecharReservaRep() {
  document.getElementById("repReservaOverlay").classList.remove("show");
  reservandoPrevisaoId = null;
}

async function salvarReservaRep() {
  const erro = document.getElementById("repReservaErro");
  const itens = [];
  let acima = "";
  document.querySelectorAll("#repReservaCorpo tr[data-codigo]").forEach(tr => {
    const qtd = parseInt(tr.querySelector(".rep-reserva-qtd").value || "0", 10) || 0;
    if (qtd <= 0) return;
    const livre = Number(tr.dataset.livre) || 0;
    if (qtd > livre) acima += (acima ? "; " : "") + `${tr.querySelector(".medida-txt").textContent} (livre ${livre}, pedido ${qtd})`;
    itens.push({ codigo: tr.dataset.codigo, quantidade: qtd });
  });
  erro.style.display = "none";
  if (acima) { erro.textContent = "Passou do livre: " + acima + "."; erro.style.display = "block"; return; }
  if (!itens.length) { erro.textContent = "Informe a quantidade de pelo menos uma medida."; erro.style.display = "block"; return; }
  const btn = document.getElementById("repReservaSalvar");
  btn.disabled = true;
  const { error } = await sb.rpc("reservar_processo", { p_previsao_id: reservandoPrevisaoId, p_itens: itens });
  btn.disabled = false;
  if (error) { erro.textContent = error.message; erro.style.display = "block"; return; }
  const total = itens.reduce((a, it) => a + it.quantidade, 0);
  fecharReservaRep();
  await recarregarPrevisoesRep();
  toast(`Reserva salva: ${fmt(total)} pneus. O escritório foi avisado.`);
}

async function cancelarReservaRep(reservaId) {
  if (!window.confirm("Cancelar o saldo desta reserva? O que já foi usado em propostas continua com você.")) return;
  const { error } = await sb.rpc("cancelar_reserva_processo", { p_reserva_id: reservaId });
  if (error) { toast("Não foi possível cancelar: " + error.message, 6000); return; }
  await recarregarPrevisoesRep();
  toast("Saldo da reserva cancelado.");
}

// Abre a Nova Proposta já com as medidas da reserva (cada uma com o saldo). Escolher o cliente preenche os preços.
function iniciarPropostaDaReservaRep(previsaoId) {
  const p = previsoes.find(x => x.id === previsaoId);
  if (!p) return;
  const saldos = {};
  repReservasDoProcesso(p).forEach(r => {
    const s = (Number(r.quantidade) || 0) - (Number(r.usada) || 0);
    if (s > 0) saldos[r.codigo] = s;
  });
  const codigos = Object.keys(saldos);
  if (!codigos.length) { toast("Não há saldo na reserva deste processo."); return; }
  abrindoReservaRep = true;
  document.querySelector('#repSidebar [data-reptab="proposta"]').click();
  abrindoReservaRep = false;
  resetFormularioRep();
  reservaAtualRep = { previsaoId: p.id, numero: p.numero_processo, saldos };
  const tbody = document.getElementById("repItens");
  tbody.innerHTML = "";
  codigos.forEach(cod => {
    const tr = createItemRowRep();
    const prod = produtos.find(x => x.codigo === cod);
    tr.querySelector(".rep-item-produto").value = cod;
    tr.querySelector(".rep-item-produto-busca").value = `${cod} — ${prod ? prod.medida : "(produto removido)"}`;
    tr.querySelector(".rep-item-qtd").value = saldos[cod];
    tbody.appendChild(tr);
  });
  updateRemoveVisibilityRep();
  recalcularTotais();
  atualizarAvisosEstoqueRep();
  document.getElementById("repEdicaoBannerTexto").textContent = `Proposta a partir da sua reserva do processo ${p.numero_processo}. Escolha o cliente: as quantidades vêm da reserva e não podem passar do saldo. O pedido só sai depois que o processo chegar.`;
  document.getElementById("btnCancelarEdicaoRep").textContent = "Cancelar";
  document.getElementById("repEdicaoBanner").style.display = "flex";
  window.scrollTo({ top: 0 });
}

function repReservasDoProcesso(p) {
  return Array.isArray(p.reservas) ? p.reservas : [];
}

function repPrevistoCardHtml(p, comStatus) {
  const cor = PREVISTO_COR_REP[p.status] || { accent: "#78716C", deep: "#44403C", pale: "#EFECEA" };
  const itensHtml = (p.itens || []).map(it => {
    const prod = produtos.find(x => x.codigo === it.codigo);
    return `
      <li>
        <span class="mono">${escapeHtml(it.codigo)}</span>
        <span class="medida-txt">${escapeHtml(prod ? prod.medida : "(produto removido)")}</span>
        <span class="num mono">${fmt(it.quantidade)}</span>
      </li>
    `;
  }).join("");
  const finalizado = p.status === "FINALIZADO";
  const reservas = repReservasDoProcesso(p);
  const comSaldo = reservas.some(r => (Number(r.quantidade) || 0) - (Number(r.usada) || 0) > 0);
  const reservaHtml = reservas.length ? `
      <div class="rep-reserva-bloco">
        <div class="rep-reserva-titulo">Reservado para você</div>
        ${reservas.map(r => {
          const prod = produtos.find(x => x.codigo === r.codigo);
          const saldo = (Number(r.quantidade) || 0) - (Number(r.usada) || 0);
          return `<div class="rep-reserva-linha">
            <span class="medida-txt">${escapeHtml(prod ? prod.medida : r.codigo)}</span>
            <span class="mono" title="Reservado ${fmt(r.quantidade)}, usado em propostas ${fmt(r.usada)}">${fmt(saldo)} de ${fmt(r.quantidade)}</span>
            ${saldo > 0 ? `<button type="button" class="rep-reserva-x" data-rep-cancelar-reserva="${escapeHtml(r.id)}" title="Cancelar o saldo desta reserva" aria-label="Cancelar saldo da reserva de ${escapeHtml(prod ? prod.medida : r.codigo)}">×</button>` : ""}
          </div>`;
        }).join("")}
      </div>` : "";
  const botoes = (podeReservarProcessos && !finalizado) || comSaldo ? `
      <div class="rep-reserva-botoes">
        ${podeReservarProcessos && !finalizado ? `<button type="button" class="btn small" data-rep-reservar="${escapeHtml(p.id)}">Reservar</button>` : ""}
        ${comSaldo ? `<button type="button" class="btn small primary" data-rep-proposta-reserva="${escapeHtml(p.id)}">Fazer proposta com a reserva</button>` : ""}
      </div>` : "";
  return `
    <div class="kanban-card" style="--col-accent:${cor.accent};">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
        <span class="kanban-card-nf">${escapeHtml(p.numero_processo)}</span>
        ${comStatus ? `<span class="kanban-card-tag" style="background:${cor.pale}; color:${cor.deep}; border-color:${cor.accent};">${escapeHtml(p.status || "—")}</span>` : ""}
      </div>
      ${itensHtml ? `<ul class="kanban-card-itens-list">${itensHtml}</ul>` : ""}
      ${reservaHtml}
      <div class="kanban-card-meta">
        ${p.data_chegada
          ? `<span class="kanban-card-tag ${finalizado ? "entregue" : ""}">${finalizado ? "Chegada" : "Prev."} ${formatDateBR(p.data_chegada)}</span>`
          : `<span class="kanban-card-tag sem-data">Sem data de chegada</span>`}
      </div>
      ${botoes}
    </div>
  `;
}

function renderRepEstoquePrevisto() {
  const board = document.getElementById("repEstoquePrevistoBoard");
  const grid = document.getElementById("repEstoquePrevistoGrid");
  const empty = document.getElementById("repEstoquePrevistoEmpty");
  const view = repPrevistoView();
  document.getElementById("repEstoquePrevistoViewKanban").setAttribute("aria-pressed", view === "kanban");
  document.getElementById("repEstoquePrevistoViewCards").setAttribute("aria-pressed", view === "cards");

  if (previsoes.length === 0) {
    board.innerHTML = ""; grid.innerHTML = "";
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  const search = (document.getElementById("repEstoquePrevistoSearch").value || "").trim().toLowerCase();
  const emAndamento = document.getElementById("repEstoquePrevistoFiltro").value === "EM_ANDAMENTO";
  let rows = previsoes.slice();
  if (emAndamento) rows = rows.filter(p => p.status !== "FINALIZADO");
  if (search) {
    rows = rows.filter(p => {
      const medidas = (p.itens || []).map(it => { const prod = produtos.find(x => x.codigo === it.codigo); return prod ? prod.medida : it.codigo; }).join(" ");
      return (String(p.numero_processo || "") + " " + medidas).toLowerCase().includes(search);
    });
  }

  // ordem escolhida no seletor (padrão: chegada mais próxima no topo); sem data no fim; FINALIZADO (já chegou) depois dos demais
  const desc = document.getElementById("repEstoquePrevistoOrdem").value === "DESC";
  rows.sort((a, b) => {
    const fa = a.status === "FINALIZADO", fb = b.status === "FINALIZADO";
    if (fa !== fb) return fa ? 1 : -1;
    if (!a.data_chegada || !b.data_chegada) return (a.data_chegada ? 0 : 1) - (b.data_chegada ? 0 : 1);
    return desc ? String(b.data_chegada).localeCompare(String(a.data_chegada)) : String(a.data_chegada).localeCompare(String(b.data_chegada));
  });

  board.style.display = view === "kanban" ? "" : "none";
  grid.style.display = view === "cards" ? "" : "none";
  if (view === "cards") {
    board.innerHTML = "";
    grid.innerHTML = rows.length ? rows.map(p => repPrevistoCardHtml(p, true)).join("") : `<div class="note">Nenhum processo encontrado.</div>`;
  } else {
    grid.innerHTML = "";
    board.innerHTML = PREVISTO_STATUS_REP.filter(s => !emAndamento || s !== "FINALIZADO").map(s => {
      const cor = PREVISTO_COR_REP[s];
      const lista = rows.filter(p => p.status === s);
      return `
        <section class="kanban-col" style="--col-accent:${cor.accent}; --col-deep:${cor.deep}; --col-pale:${cor.pale};">
          <div class="kanban-col-head" style="cursor:default;">
            <span>${escapeHtml(s)}</span>
            <span class="kanban-count" style="margin-left:auto;">${lista.length}</span>
          </div>
          <div class="kanban-cards">${lista.length ? lista.map(p => repPrevistoCardHtml(p, false)).join("") : `<div class="rep-kanban-vazio">Nenhum processo</div>`}</div>
        </section>
      `;
    }).join("");
  }
}

/* ---------------- clientes (visão do representante) ---------------- */

// dados sensíveis (limite de crédito) não entram no fetch geral de "clientes" (que
// qualquer representante já lê pra buscar CNPJ no Novo Pedido) -- busca à parte, filtrada
// só nos nomes que já são meus clientes de verdade, então nunca chega no navegador limite
// de crédito de cliente de outro representante.
let clientesDetalhadosRep = [];
// saldo em aberto de CADA venda do cliente, de qualquer vendedor (RPC no banco -- ver
// sql/rpc_saldo_em_aberto_clientes.sql). Precisa ser assim porque "vendas" só deixa o
// representante ler as próprias linhas (RLS); calcular só com minhasVendas() subestimaria
// o saldo em aberto se o cliente já foi atendido por outro vendedor antes, inflando o
// "Disponível" de crédito mostrado aqui.
let saldoEmAbertoPorCliente = {};

// Clientes vinculados a este representante (tabela clientes_representantes). null = a tabela ainda não existe
// no banco, e aí vale o histórico (quem tem venda ou pedido no nome dele). O vínculo nasce quando o escritório
// aprova o pré-cadastro dele, ou pelo vínculo em massa do histórico.
let vinculosClientesRep = null;

// todos os clientes que o portal precisa carregar (meus e da equipe), sem olhar o seletor
function todosClientesNomesRep() {
  const base = escopoEquipeRep;
  escopoEquipeRep = "tudo";
  const nomes = meusClientesNomes();
  escopoEquipeRep = base;
  return nomes;
}
function meusClientesNomes() {
  const so = membroEscopoRep();
  const doSub = vinculosEquipeRep.filter(r => !so || r.user_id === so.user_id).map(r => r.cliente);
  const daEquipe = doSub.concat(equipeRep.length ? minhasVendas().filter(v => v.da_equipe && v.cliente).map(v => v.cliente) : []);
  if (escopoEquipeRep === "eq" || so) return Array.from(new Set(daEquipe));
  if (vinculosClientesRep) return Array.from(new Set(vinculosClientesRep.concat(escopoEquipeRep === "tudo" ? daEquipe : [])));
  const meuNome = (currentUserNome || "").trim().toLowerCase();
  const nomes = new Set();
  minhasVendas().forEach(v => { if (v.cliente) nomes.add(v.cliente); });
  entregas.forEach(e => {
    if (e.cliente && (e.vendedor || "").trim().toLowerCase() === meuNome) nomes.add(e.cliente);
  });
  return Array.from(nomes);
}

async function carregarClientesDetalhadosRep() {
  const nomes = todosClientesNomesRep();
  if (!nomes.length) { clientesDetalhadosRep = []; saldoEmAbertoPorCliente = {}; return; }
  const COLUNAS = "nome, cidade, estado, documento, limite_credito, validade_analise_credito";
  // sem o sql/cliente_referencia_parecer.sql a ficha segue com as colunas de antes
  const buscarDetalhes = async () => {
    const res = await sb.from("clientes").select(COLUNAS + ", referencia_comercial, parecer_representante").in("nome", nomes);
    return res.error ? sb.from("clientes").select(COLUNAS).in("nome", nomes) : res;
  };
  const [detalhesRes, saldosRes, pedidosRes] = await Promise.all([
    buscarDetalhes(),
    sb.rpc("saldo_em_aberto_clientes", { p_nomes: nomes }),
    // pedidos de boleto já lançados e ainda sem venda também consomem o limite
    sb.rpc("pedidos_boleto_nao_faturados", { p_nomes: nomes })
  ]);
  if (detalhesRes.error) toast("Erro ao carregar dados dos clientes.");
  if (saldosRes.error) toast("Erro ao calcular saldo em aberto dos clientes.");
  clientesDetalhadosRep = detalhesRes.data || [];
  saldoEmAbertoPorCliente = {};
  (saldosRes.data || []).forEach(r => { saldoEmAbertoPorCliente[r.cliente] = Number(r.saldo || 0); });
  // se o SQL da trava de crédito ainda não foi rodado, segue só com o saldo das vendas (a ficha não quebra)
  if (!pedidosRes.error) (pedidosRes.data || []).forEach(r => {
    saldoEmAbertoPorCliente[r.cliente] = (saldoEmAbertoPorCliente[r.cliente] || 0) + Number(r.valor || 0);
  });
}

function initRepClientes() {
  document.getElementById("repClientesSearch").addEventListener("input", renderRepClientesLista);
}

function statusValidadeAnaliseRep(validade) {
  if (!validade) return null;
  const dias = Math.round((Date.parse(validade) - Date.parse(todayISO())) / 86400000);
  if (dias < 0) return "vencida";
  if (dias <= 30) return "vence-em-breve";
  return "ok";
}

// mesmos limiares do status de atividade da tela de Clientes do app principal
// (statusAtividadeCliente em app.js) -- "novo" é quem nunca comprou, diferente de "inativo".
function statusAtividadeClienteRep(ultimaCompra) {
  if (!ultimaCompra) return "novo";
  // dias de calendário (só data, virada à meia-noite), igual ao statusValidadeAnaliseRep logo acima
  const dias = Math.round((Date.parse(todayISO()) - Date.parse(String(ultimaCompra).slice(0, 10))) / 86400000);
  if (dias <= 60) return "ativo";
  if (dias <= 120) return "atencao";
  return "inativo";
}
const STATUS_ATIVIDADE_LABEL_REP = { ativo: "Ativo", atencao: "Atenção", inativo: "Inativo", novo: "Novo" };
const STATUS_ATIVIDADE_PILL_REP = { ativo: "pill-normal", atencao: "pill-atencao", inativo: "pill-esgotado", novo: "pill-neutro" };

let repClienteSelecionado = null;

function dadosClienteRep(nome) {
  const detalhe = clientesDetalhadosRep.find(c => c.nome === nome) || {};
  const vendasDoCliente = minhasVendas().filter(v => v.cliente === nome);
  const entregasDoCliente = entregas.filter(e => e.cliente === nome).sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  const saldoEmAberto = saldoEmAbertoPorCliente[nome] || 0;
  const faturamento = vendasDoCliente.reduce((a, v) => a + Number(v.valor_venda || 0), 0);
  const totalPneus = vendasDoCliente.reduce((a, v) => a + Number(v.quantidade_pneus || 0), 0);
  const ultimaCompra = vendasDoCliente.reduce((max, v) => (!max || (v.data || "") > max) ? v.data : max, null);
  const limiteCredito = detalhe.limite_credito != null ? Number(detalhe.limite_credito) : null;
  return {
    nome, cidade: detalhe.cidade, estado: detalhe.estado, documento: detalhe.documento,
    limiteCredito, disponivel: limiteCredito != null ? limiteCredito - saldoEmAberto : null,
    referenciaComercial: detalhe.referencia_comercial, parecerRepresentante: detalhe.parecer_representante,
    validade: detalhe.validade_analise_credito, faturamento, totalPneus, ultimaCompra,
    vendas: vendasDoCliente.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")),
    entregasDoCliente
  };
}

function renderRepClientesLista() {
  const search = (document.getElementById("repClientesSearch").value || "").trim().toLowerCase();
  let nomes = meusClientesNomes();
  if (search) {
    nomes = nomes.filter(nome => {
      const d = clientesDetalhadosRep.find(c => c.nome === nome) || {};
      const digitos = search.replace(/\D/g, ""); // CNPJ/CPF com ou sem pontuação, 3+ dígitos
      return [nome, d.cidade, d.estado, d.documento].join(" ").toLowerCase().includes(search)
        || (digitos.length >= 3 && String(d.documento || "").replace(/\D/g, "").includes(digitos));
    });
  }
  nomes.sort((a, b) => a.localeCompare(b));

  document.getElementById("repClientesCount").textContent = `${fmt(nomes.length)} cliente${nomes.length === 1 ? "" : "s"}`;
  document.getElementById("repClientesRows").innerHTML = nomes.map(nome => {
    const d = dadosClienteRep(nome);
    const status = statusAtividadeClienteRep(d.ultimaCompra);
    return `
      <div class="split-row ${nome === repClienteSelecionado ? "active" : ""}" data-repcliente="${escapeHtml(nome)}">
        <div class="split-row-body">
          <div class="split-row-top"><span class="split-row-nome">${escapeHtml(nome)}</span></div>
          <div class="split-row-meta">
            <span class="status-pill ${STATUS_ATIVIDADE_PILL_REP[status]}">${STATUS_ATIVIDADE_LABEL_REP[status]}</span>
            <span class="fat mono">${formatMoney(d.faturamento)}</span>
          </div>
          <div class="split-row-meta" style="margin-top:2px;">
            <span>${escapeHtml([d.cidade, d.estado].filter(Boolean).join(" · ") || "—")}</span>
          </div>
          ${carteiraDoSubRep(nome)}
        </div>
      </div>
    `;
  }).join("");

  document.querySelectorAll("[data-repcliente]").forEach(row => {
    row.addEventListener("click", () => abrirRepClienteDetalhe(row.dataset.repcliente));
  });

  if (nomes.length === 0) {
    repClienteSelecionado = null;
    document.getElementById("repClienteDetalheConteudo").style.display = "none";
    document.getElementById("repClienteDetalheVazio").textContent = search
      ? "Nenhum cliente encontrado com esse termo de busca."
      : "Você ainda não tem clientes com venda ou pedido registrado.";
    document.getElementById("repClienteDetalheVazio").style.display = "";
  } else if (!repClienteSelecionado || !nomes.includes(repClienteSelecionado)) {
    abrirRepClienteDetalhe(nomes[0]);
  }
}

function abrirRepClienteDetalhe(nome) {
  repClienteSelecionado = nome;
  document.querySelectorAll("[data-repcliente]").forEach(row => row.classList.toggle("active", row.dataset.repcliente === nome));

  const d = dadosClienteRep(nome);
  document.getElementById("repClienteDetalheVazio").style.display = "none";
  document.getElementById("repClienteDetalheConteudo").style.display = "";

  document.getElementById("repClienteModalNome").textContent = d.nome;
  const statusValidade = statusValidadeAnaliseRep(d.validade);
  const seloValidade = statusValidade === "vencida"
    ? ` <span class="rep-tag-reserva">VENCIDA</span>`
    : statusValidade === "vence-em-breve"
      ? ` <span class="kanban-card-tag" style="background:var(--orange-pale); color:var(--orange-deep); border-color:var(--orange);">VENCE EM BREVE</span>`
      : "";
  document.getElementById("repClienteModalInfo").innerHTML = [
    ["Documento", d.documento ? escapeHtml(d.documento) : null], ["Cidade/UF", escapeHtml([d.cidade, d.estado].filter(Boolean).join(" / ")) || null],
    ["Limite de crédito", d.limiteCredito != null ? escapeHtml(formatMoney(d.limiteCredito)) : null],
    ["Validade da análise de crédito", d.validade ? escapeHtml(formatDateBR(d.validade)) + seloValidade : null]
  ].map(([lbl, val]) => `<div><div class="lbl">${lbl}</div><div class="val">${val || "—"}</div></div>`).join("")
    + [["Referência (comercial)", d.referenciaComercial], ["Parecer do representante", d.parecerRepresentante]]
      .map(([lbl, val]) => `<div class="cli-info-longo"><div class="lbl">${lbl}</div><div class="val">${escapeHtml(val || "—")}</div></div>`).join("");

  const dispEstilo = d.disponivel != null && d.disponivel < 0;
  document.getElementById("repClienteModalKpis").innerHTML = [
    { lbl: "Faturamento comigo", val: formatMoney(d.faturamento), accent: true },
    { lbl: "Pneus comprados", val: fmt(d.totalPneus) + " un." },
    { lbl: "Última compra", val: d.ultimaCompra ? formatDateBR(d.ultimaCompra) : "—" },
    { lbl: "Disponível", val: d.disponivel != null ? formatMoney(d.disponivel) : "—", accent: dispEstilo }
  ].map(k => `<div class="kpi ${k.accent ? "accent" : ""}"><div class="lbl">${k.lbl}</div><div class="val">${k.val}</div></div>`).join("");

  document.getElementById("repClienteModalVendasTbody").innerHTML = d.vendas.length
    ? d.vendas.map(v => `
        <tr>
          <td class="mono">${formatDateBR(v.data)}</td>
          <td class="mono">${escapeHtml(v.numero_nf_venda || "—")}</td>
          <td class="num mono">${fmt(v.quantidade_pneus)}</td>
          <td class="num mono">${formatMoney(v.valor_venda)}</td>
          <td>${escapeHtml(v.forma_pagamento || "—")}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="5" class="muted" style="text-align:center;padding:16px;">Nenhuma venda registrada ainda.</td></tr>`;

  document.getElementById("repClienteModalEntregasList").innerHTML = d.entregasDoCliente.length
    ? d.entregasDoCliente.map(e => {
        const cor = ETAPA_COR[e.etapa] || ETAPA_COR.PRE_VENDA;
        return `
          <div class="cliente-entrega-row rep-clickable-row" data-repclienteped="${escapeHtml(e.id)}" title="Ver detalhe e anexos deste pedido">
            <span>${escapeHtml(e.numero_nf || e.numero_pedido || "Sem NF")} · ${formatDateBR(e.data)}</span>
            <span class="kanban-card-tag" style="background:${cor.pale}; color:${cor.deep}; border-color:${cor.accent};">${escapeHtml(ETAPA_LABEL[e.etapa] || e.etapa || "—")}</span>
          </div>
        `;
      }).join("")
    : `<div class="muted" style="font-size:12.5px;">Nenhum pedido em Status do Pedido para este cliente.</div>`;

  // reaproveita o MESMO painel de detalhe (com NF/anexos) que a aba Entregas já usa --
  // evita ter que ir até lá e procurar o pedido de novo.
  document.querySelectorAll("[data-repclienteped]").forEach(row => {
    row.addEventListener("click", () => abrirDetalheEntregaRep(row.dataset.repclienteped));
  });
}

function renderRepClientes() {
  renderRepClientesLista();
}

/* ---------------- pré-cadastro de cliente ---------------- */

// arquivos escolhidos no formulário, ainda não enviados (sobem junto com o pré-cadastro)
let preCadArquivosPendentes = [];
let preCadEnviando = false;
const PRECAD_ANEXO_EXT = ["pdf", "jpg", "jpeg", "png", "doc", "docx", "xls", "xlsx"];

// Cliente do tipo Consumo pode ser enviado sem documento; os demais tipos exigem pelo menos 1 arquivo
function preCadDocsObrigatorios() {
  return document.getElementById("preCadTipoCliente").value !== "CONSUMO";
}
function atualizarObrigDocsPreCad() {
  const obrig = preCadDocsObrigatorios();
  document.querySelector("#repPreCadDocs .rep-precad-obrig").style.display = obrig ? "" : "none";
  document.getElementById("repPreCadDocsNota").textContent = obrig
    ? "Anexe a documentação do cliente (cartão CNPJ, contrato social, comprovante de endereço…). Pelo menos 1 arquivo é obrigatório. PDF, imagem, Word ou Excel, até 10 MB cada."
    : "Para cliente do tipo Consumo o anexo é opcional. Se quiser, anexe a documentação (PDF, imagem, Word ou Excel, até 10 MB cada).";
  if (!obrig) mostrarErroDocsPreCad(false);
}

function mostrarErroDocsPreCad(mostrar) {
  document.getElementById("repPreCadDocsErro").style.display = mostrar ? "block" : "none";
  document.getElementById("repPreCadDocs").classList.toggle("erro", mostrar);
}

function adicionarArquivosPendentesPreCad(arquivos) {
  const recusados = [];
  arquivos.forEach(f => {
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (!PRECAD_ANEXO_EXT.includes(ext)) recusados.push(f.name + " (tipo não aceito)");
    else if (f.size > 10 * 1024 * 1024) recusados.push(f.name + " (acima de 10MB)");
    else preCadArquivosPendentes.push(f);
  });
  if (recusados.length) toast("Não anexado: " + recusados.join("; "), 6000);
  renderArquivosPendentesPreCad();
}

function renderArquivosPendentesPreCad() {
  const lista = document.getElementById("repPreCadPendentes");
  lista.innerHTML = preCadArquivosPendentes.map((f, i) => `
    <div class="anexo-row">
      <span class="anexo-nome" style="cursor:default;">${escapeHtml(f.name)}</span>
      <span class="anexo-tamanho">${escapeHtml(formatFileSize(f.size))}</span>
      <button type="button" class="rep-precad-rem" data-rem-precad="${i}" aria-label="Remover ${escapeHtml(f.name)}">×</button>
    </div>`).join("");
  if (preCadArquivosPendentes.length) mostrarErroDocsPreCad(false);
}

// sobe os arquivos do formulário para o pré-cadastro recém-criado; devolve os nomes que falharam
async function subirArquivosPreCadastro(pre, arquivos) {
  const falhas = [];
  const anexos = [];
  for (const file of arquivos) {
    const path = `${pre.id}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
    const { error } = await sb.storage.from(PRECAD_ANEXOS_BUCKET).upload(path, file);
    if (error) { falhas.push(file.name); continue; }
    anexos.push({ nome: file.name, path, tamanho: file.size, criadoEm: new Date().toISOString(), criadoPor: currentUser.email });
  }
  if (anexos.length) {
    const todos = [...(pre.anexos || []), ...anexos];
    const { error } = await sb.from("clientes_pendentes").update({ anexos: todos }).eq("id", pre.id);
    if (error) falhas.push("(lista de anexos não salva: " + error.message + ")");
    else pre.anexos = todos;
  }
  return falhas;
}

// Aviso na hora, logo abaixo do CNPJ/CPF: já é cliente, já tem pré-cadastro em análise ou está livre.
// A consulta é a função precadastro_consulta_documento (sql/precadastro_consulta_documento.sql); se ela não existir
// ou falhar, nada aparece e o envio segue como antes (a trava de nome/CNPJ do envio continua valendo).
let preCadDocBloqueado = false;
let preCadDocConsultaSeq = 0;
let preCadDocUltimoConsultado = "";
function limparAvisoDocPreCad() {
  preCadDocBloqueado = false;
  preCadDocUltimoConsultado = "";
  preCadDocConsultaSeq++;
  const aviso = document.getElementById("preCadDocAviso");
  aviso.style.display = "none";
  aviso.innerHTML = "";
}
async function consultarDocPreCad() {
  const digitos = document.getElementById("preCadDocumento").value.replace(/\D/g, "");
  if (digitos.length !== 11 && digitos.length !== 14) { limparAvisoDocPreCad(); return; }
  if (digitos === preCadDocUltimoConsultado) return;
  preCadDocUltimoConsultado = digitos;
  const seq = ++preCadDocConsultaSeq;
  let res;
  try { res = await sb.rpc("precadastro_consulta_documento", { p_documento: digitos }); } catch (_) { return; }
  if (seq !== preCadDocConsultaSeq) return; // o campo mudou enquanto a consulta rodava: resposta velha, descarta
  const aviso = document.getElementById("preCadDocAviso");
  if (res.error || !res.data) { preCadDocBloqueado = false; preCadDocUltimoConsultado = ""; aviso.style.display = "none"; return; }
  const r = res.data;
  const rotulo = digitos.length === 11 ? "CPF" : "CNPJ";
  let titulo = "", detalhe = "";
  if (r.situacao === "cliente") {
    titulo = "Este cliente já está cadastrado.";
    detalhe = `${escapeHtml(r.nome || "")}. Você pode fazer o pedido direto, sem pré-cadastro.`;
  } else if (r.situacao === "meu") {
    titulo = `Você já enviou este cliente em ${formatDateBR(r.enviado_em)}.`;
    detalhe = `Aguardando aprovação do escritório, em "Meus envios".`;
  } else if (r.situacao === "outro") {
    titulo = "Já existe um pré-cadastro deste cliente em análise.";
    detalhe = "O escritório vai avisar quando for aprovado.";
  }
  if (titulo) {
    preCadDocBloqueado = true;
    aviso.className = "precad-doc-aviso bloqueia";
    aviso.innerHTML = `<b>${titulo}</b><span>${detalhe}</span>`;
  } else {
    preCadDocBloqueado = false;
    aviso.className = "precad-doc-aviso livre";
    aviso.innerHTML = `<b>${rotulo} livre.</b><span>Pode continuar o preenchimento.</span>`;
  }
  aviso.style.display = "";
}

// Seletor de endereços do pré-cadastro (ViaCEP: UF + cidade + rua). Ao digitar a rua aparece uma lista de
// sugestões (rua, bairro, CEP); escolher uma preenche Endereço e CEP. CEP digitado à mão nunca é sobrescrito.
let preCadCepSeq = 0, preCadCepAuto = "", preCadSugestoes = [], preCadSugSel = -1, preCadSugTimer = null;
function preCadRuaDigitada() {
  // tira número/complemento/bairro: "Rua X, 123 - Centro" -> "Rua X"
  return document.getElementById("preCadEndereco").value.split(/[,\-–]|\s\d/)[0].trim();
}
function fecharSugestoesEnderecoPreCad() {
  document.getElementById("preCadEnderecoLista").classList.remove("on");
  preCadSugSel = -1;
}
function renderSugestoesEnderecoPreCad(msgVazio) {
  const lista = document.getElementById("preCadEnderecoLista");
  const cidade = document.getElementById("preCadCidade").value.trim(), uf = document.getElementById("preCadEstado").value;
  lista.innerHTML = preCadSugestoes.length
    ? preCadSugestoes.map((s, i) => `<div class="end-op${i === preCadSugSel ? " sel" : ""}" data-i="${i}"><span><b>${escapeHtml(s.logradouro)}</b> <small>${escapeHtml(s.bairro || "")}</small></span><span class="end-cep">${escapeHtml(s.cep)}</span></div>`).join("")
      + `<div class="end-rod">${preCadSugestoes.length} resultado(s) · ${escapeHtml(cidade)}/${escapeHtml(uf)}</div>`
    : `<div class="end-vazio">${msgVazio || "Nada encontrado — digite o endereço à mão."}</div>`;
  lista.classList.add("on");
}
async function buscarSugestoesEnderecoPreCad() {
  const uf = document.getElementById("preCadEstado").value;
  const cidade = document.getElementById("preCadCidade").value.trim();
  const rua = preCadRuaDigitada();
  if (rua.length < 3) { fecharSugestoesEnderecoPreCad(); return; }
  if (!uf || cidade.length < 3) { preCadSugestoes = []; renderSugestoesEnderecoPreCad("Preencha o Estado e a Cidade antes para buscar as ruas."); return; }
  const seq = ++preCadCepSeq;
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${uf}/${encodeURIComponent(cidade)}/${encodeURIComponent(rua)}/json/`);
    if (seq !== preCadCepSeq) return;
    if (!resp.ok) { preCadSugestoes = []; renderSugestoesEnderecoPreCad(); return; }
    const lista = await resp.json();
    if (seq !== preCadCepSeq) return;
    preCadSugestoes = (Array.isArray(lista) ? lista : []).filter(x => x.cep && x.logradouro).slice(0, 8);
    preCadSugSel = -1;
    renderSugestoesEnderecoPreCad();
  } catch (_) {
    if (seq === preCadCepSeq) { preCadSugestoes = []; renderSugestoesEnderecoPreCad("Não foi possível consultar agora — digite o endereço à mão."); }
  }
}
function escolherSugestaoEnderecoPreCad(i) {
  const s = preCadSugestoes[i];
  if (!s) return;
  preCadCepSeq++; // descarta busca em andamento
  document.getElementById("preCadEndereco").value = s.logradouro + (s.bairro ? " - " + s.bairro : "");
  const campoCep = document.getElementById("preCadCep");
  campoCep.value = s.cep; preCadCepAuto = s.cep;
  campoCep.classList.add("cep-auto");
  fecharSugestoesEnderecoPreCad();
}

// Seletores encadeados Estado -> Cidade -> Endereço do pré-cadastro. Estado: lista dos 27 (sigla e nome, filtra sem
// acento). Cidade: municípios do estado (API do IBGE, guardados na memória por UF). Se o IBGE falhar, a cidade vira
// digitação livre. O valor do estado (sigla) fica em #preCadEstado (hidden); o campo visível é #preCadEstadoBusca.
const UF_NOMES = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo",
  GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba",
  PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins"
};
const semAcentoPreCad = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Tipo do imóvel do endereço do cliente (campo opcional). O endereço em si é guardado em "endereco" (via + bairro) e "numero_endereco".
const TIPOS_IMOVEL = ["Casa", "Apartamento", "Galpão", "Comercial", "Loja", "Sala comercial", "Terreno", "Chácara", "Sítio", "Outro"];
// "Rua Sete de Setembro, 123" a partir do endereço e do número (destino do pedido e tela do cliente)
function enderecoCompletoCliente(c) {
  return [c.endereco, c.numero_endereco].filter(Boolean).join(", ");
}
const preCadMunicipios = {}; // uf -> Promise<string[] | null>
// BrasilAPI (nomes em MAIÚSCULAS, convertidos aqui) com o IBGE direto como reserva: o IBGE costuma ficar fora do ar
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
function carregarMunicipiosPreCad(uf) {
  if (!preCadMunicipios[uf]) {
    preCadMunicipios[uf] = (async () => {
      const lista = await buscarMunicipiosUmaFonte(`https://brasilapi.com.br/api/ibge/municipios/v1/${uf}`)
        || await buscarMunicipiosUmaFonte(`https://servicos.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`);
      if (!lista) { delete preCadMunicipios[uf]; return null; } // falhou: deixa tentar de novo depois
      return lista.sort((x, y) => x.localeCompare(y, "pt-BR"));
    })();
  }
  return preCadMunicipios[uf];
}
function limparCepAutoPreCad() {
  const campoCep = document.getElementById("preCadCep");
  if (preCadCepAuto && campoCep.value === preCadCepAuto) { campoCep.value = ""; preCadCepAuto = ""; campoCep.classList.remove("cep-auto"); }
}
function atualizarBloqueiosPreCad() {
  const uf = document.getElementById("preCadEstado").value;
  const cid = document.getElementById("preCadCidade"), end = document.getElementById("preCadEndereco");
  cid.disabled = !uf;
  cid.placeholder = uf ? "Digite a cidade…" : "Escolha o estado primeiro";
  const cidOk = !!uf && cid.value.trim().length >= 3;
  end.disabled = !cidOk && !end.value.trim();
  end.placeholder = cidOk ? "Comece a digitar a rua…" : "Escolha a cidade primeiro";
}
// seletor genérico (lista de opções filtrada pelo que se digita)
function preCadCombo(cfg) {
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
    const t = semAcentoPreCad(cfg.termo(inp.value));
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
function escolherEstadoPreCad(uf) {
  const busca = document.getElementById("preCadEstadoBusca");
  document.getElementById("preCadEstado").value = uf;
  busca.value = `${uf} · ${UF_NOMES[uf]}`;
  document.getElementById("preCadCidade").value = "";
  document.getElementById("preCadEndereco").value = "";
  document.getElementById("preCadNumeroEndereco").value = "";
  limparCepAutoPreCad();
  atualizarBloqueiosPreCad();
  document.getElementById("preCadCidade").focus();
}
function initSeletoresLocalPreCad() {
  const busca = document.getElementById("preCadEstadoBusca"), cid = document.getElementById("preCadCidade");
  preCadCombo({
    input: "preCadEstadoBusca", lista: "preCadEstadoLista", minimo: 0, max: 27,
    termo: v => v.replace(/ · .*/, "").trim(),
    itens: async t => ({ lista: UF_LIST.filter(u => semAcentoPreCad(u).startsWith(t) || semAcentoPreCad(UF_NOMES[u]).includes(t)) }),
    render: u => `<span><b>${u}</b> <small>${escapeHtml(UF_NOMES[u])}</small></span>`,
    escolher: escolherEstadoPreCad
  });
  preCadCombo({
    input: "preCadCidade", lista: "preCadCidadeLista", minimo: 1, max: 8,
    termo: v => v.trim(),
    itens: async t => {
      const uf = document.getElementById("preCadEstado").value;
      if (!uf) return { lista: [], vazio: "Escolha o estado primeiro." };
      const todas = await carregarMunicipiosPreCad(uf);
      if (!todas) return { lista: [], vazio: "Lista de cidades indisponível agora — digite à mão." };
      const achadas = todas.filter(c => semAcentoPreCad(c).includes(t))
        .sort((a, b) => semAcentoPreCad(b).startsWith(t) - semAcentoPreCad(a).startsWith(t));
      return { lista: achadas };
    },
    render: c => `<span><b>${escapeHtml(c)}</b></span><span class="end-cep">${document.getElementById("preCadEstado").value}</span>`,
    escolher: c => { cid.value = c; limparCepAutoPreCad(); atualizarBloqueiosPreCad(); document.getElementById("preCadEndereco").focus(); }
  });
  // digitar no estado invalida o escolhido; ao sair, aceita sigla exata ou nome único digitado
  busca.addEventListener("input", () => {
    document.getElementById("preCadEstado").value = "";
    atualizarBloqueiosPreCad();
  });
  busca.addEventListener("blur", () => {
    if (document.getElementById("preCadEstado").value) return;
    const t = semAcentoPreCad(busca.value.replace(/ · .*/, "").trim());
    if (!t) return;
    const achados = UF_LIST.filter(u => semAcentoPreCad(u) === t || semAcentoPreCad(UF_NOMES[u]) === t);
    if (achados.length === 1) {
      const uf = achados[0];
      document.getElementById("preCadEstado").value = uf;
      busca.value = `${uf} · ${UF_NOMES[uf]}`;
      atualizarBloqueiosPreCad();
    }
  });
  cid.addEventListener("input", () => { limparCepAutoPreCad(); atualizarBloqueiosPreCad(); });
  document.getElementById("formPreCadastroCliente").addEventListener("reset", () => setTimeout(atualizarBloqueiosPreCad, 0));
  atualizarBloqueiosPreCad();
}

function initPreCadastroForm() {
  const campoEnd = document.getElementById("preCadEndereco"), campoCep = document.getElementById("preCadCep");
  campoEnd.addEventListener("input", () => {
    // o CEP que veio do seletor sai junto quando o endereço muda; o digitado à mão fica
    if (preCadCepAuto && campoCep.value === preCadCepAuto) { campoCep.value = ""; preCadCepAuto = ""; campoCep.classList.remove("cep-auto"); }
    clearTimeout(preCadSugTimer);
    preCadSugTimer = setTimeout(buscarSugestoesEnderecoPreCad, 350);
  });
  campoEnd.addEventListener("keydown", (e) => {
    const aberta = document.getElementById("preCadEnderecoLista").classList.contains("on") && preCadSugestoes.length;
    if (!aberta) return;
    if (e.key === "ArrowDown") { preCadSugSel = Math.min(preCadSugSel + 1, preCadSugestoes.length - 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { preCadSugSel = Math.max(preCadSugSel - 1, 0); e.preventDefault(); }
    else if (e.key === "Enter" && preCadSugSel >= 0) { e.preventDefault(); escolherSugestaoEnderecoPreCad(preCadSugSel); return; }
    else if (e.key === "Escape") { fecharSugestoesEnderecoPreCad(); return; }
    else return;
    renderSugestoesEnderecoPreCad();
  });
  document.getElementById("preCadEnderecoLista").addEventListener("mousedown", (e) => {
    const op = e.target.closest(".end-op");
    if (op) { e.preventDefault(); escolherSugestaoEnderecoPreCad(+op.dataset.i); }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#preCadEnderecoWrap")) fecharSugestoesEnderecoPreCad();
    document.querySelectorAll(".end-lista.on").forEach(l => { if (!l.parentElement.contains(e.target)) l.classList.remove("on"); });
  });
  initSeletoresLocalPreCad();
  campoCep.addEventListener("input", (e) => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 8);
    e.target.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
    if (e.target.value !== preCadCepAuto) e.target.classList.remove("cep-auto");
  });
  document.getElementById("formPreCadastroCliente").addEventListener("reset", () => { preCadCepAuto = ""; campoCep.classList.remove("cep-auto"); fecharSugestoesEnderecoPreCad(); });
  const campoDoc = document.getElementById("preCadDocumento");
  campoDoc.addEventListener("input", consultarDocPreCad);
  campoDoc.addEventListener("blur", consultarDocPreCad);
  document.getElementById("formPreCadastroCliente").addEventListener("reset", limparAvisoDocPreCad);
  document.getElementById("preCadTipoCliente").addEventListener("change", atualizarObrigDocsPreCad);
  // o reset do formulário volta o tipo ao padrão só depois do evento: atualiza no próximo ciclo
  document.getElementById("formPreCadastroCliente").addEventListener("reset", () => setTimeout(atualizarObrigDocsPreCad, 0));
  atualizarObrigDocsPreCad();
  document.getElementById("formPreCadastroCliente").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (preCadDocBloqueado) { toast("Esse CNPJ/CPF já está cadastrado ou em análise. Veja o aviso abaixo do campo.", 6000); return; }
    const nome = document.getElementById("preCadNome").value.trim();
    if (!nome) { toast("Informe o nome do cliente."); return; }
    if (!document.getElementById("preCadDocumento").value.trim()) { toast("Informe o CNPJ/CPF do cliente."); return; }
    if (!document.getElementById("preCadFormaPagamento").value) { toast("Escolha a forma de pagamento do cliente."); return; }
    if (preCadDocsObrigatorios() && !preCadArquivosPendentes.length) { mostrarErroDocsPreCad(true); toast("Anexe pelo menos 1 documento do cliente."); return; }
    const btnEnviar = e.target.querySelector('button[type="submit"]');
    // trava de reentrada: um segundo "submit" enquanto o primeiro ainda está em andamento não cria outro registro
    if (preCadEnviando || btnEnviar.disabled) return;
    preCadEnviando = true;
    btnEnviar.disabled = true;
    try {
    // já existe cliente ou pré-cadastro com esse nome / CNPJ? (o banco também barra, ver sql/precadastro_trava_duplicado.sql)
    const normNome = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
    const normDoc = s => String(s || "").replace(/\D/g, "");
    const docDigitado = normDoc(document.getElementById("preCadDocumento").value);
    const { data: clientesExistentes } = await carregarClientesBusca(true);
    const jaExiste = [...(clientesExistentes || []), ...meusPreCadastros.filter(p => p.status !== "rejeitado")].find(c =>
      normNome(c.nome) === normNome(nome) || (docDigitado && normDoc(c.documento) === docDigitado));
    if (jaExiste) {
      toast("Já existe um cliente ou pré-cadastro com esse nome ou CNPJ/CPF (\"" + jaExiste.nome + "\"). Confira antes de enviar de novo.", 7000);
      return;
    }

    const referenciaComercial = document.getElementById("preCadReferencia").value.trim();
    const parecerRepresentante = document.getElementById("preCadParecerRep").value.trim();
    if (!referenciaComercial) { toast("Preencha a referência do cliente."); return; }
    if (!parecerRepresentante) { toast("Preencha o seu parecer sobre o cliente."); return; }

    const payload = {
      nome,
      referencia_comercial: referenciaComercial,
      parecer_representante: parecerRepresentante,
      documento: document.getElementById("preCadDocumento").value.trim() || null,
      // só vai no envio quando preenchido: assim um pré-cadastro sem inscrição não depende da coluna nova do banco
      ...(document.getElementById("preCadInscricaoEstadual").value.trim() ? { inscricao_estadual: document.getElementById("preCadInscricaoEstadual").value.trim() } : {}),
      // só vai quando preenchido: pré-cadastro sem CEP não depende da coluna nova (sql/precadastro_cep.sql)
      // só vão quando preenchidos: pré-cadastro sem tipo/número não depende das colunas novas (sql/cliente_endereco_numero_tipo.sql)
      ...(document.getElementById("preCadTipoImovel").value ? { tipo_imovel: document.getElementById("preCadTipoImovel").value } : {}),
      ...(document.getElementById("preCadNumeroEndereco").value.trim() ? { numero_endereco: document.getElementById("preCadNumeroEndereco").value.trim() } : {}),
      ...(document.getElementById("preCadCep").value.trim() ? { cep: document.getElementById("preCadCep").value.trim() } : {}),
      razao_social: document.getElementById("preCadRazaoSocial").value.trim() || null,
      contato: document.getElementById("preCadContato").value.trim() || null,
      telefone: document.getElementById("preCadTelefone").value.trim() || null,
      email: document.getElementById("preCadEmail").value.trim() || null,
      estado: document.getElementById("preCadEstado").value || null,
      cidade: document.getElementById("preCadCidade").value.trim() || null,
      endereco: document.getElementById("preCadEndereco").value.trim() || null,
      tipo_cliente: document.getElementById("preCadTipoCliente").value || null,
      forma_pagamento: document.getElementById("preCadFormaPagamento").value,
      status: "pendente",
      created_by: currentUser.id,
      enviado_por: currentUserNome
    };

    const { data: inserido, error } = await sb.from("clientes_pendentes").insert(payload).select();
    if (error) { toast("Erro ao enviar pré-cadastro: " + error.message); return; }

    // o registro já existe: limpa o formulário AGORA (antes dos uploads, que podem demorar), pra não parecer que
    // travou e ninguém preencher e enviar de novo
    const novo = inserido[0];
    meusPreCadastros.unshift(novo);
    const arquivos = preCadArquivosPendentes;
    e.target.reset();
    preCadArquivosPendentes = [];
    renderArquivosPendentesPreCad();
    document.getElementById("repPreCadAviso").style.display = "none";
    renderMeusPreCadastros();
    toast("Pré-cadastro enviado. Enviando os documentos, aguarde…", 6000);
    let falhas = [];
    try {
      falhas = await subirArquivosPreCadastro(novo, arquivos);
    } catch (err) {
      falhas = ["(erro de conexão no envio dos arquivos)"];
    }
    renderMeusPreCadastros();
    toast(falhas.length
      ? "Pré-cadastro enviado, mas estes arquivos não subiram: " + falhas.join(", ") + ". Clique no envio em Meus envios para anexar de novo."
      : "Pré-cadastro enviado. Aguarde a aprovação do escritório.", falhas.length ? 8000 : undefined);
    } finally {
      preCadEnviando = false;
      btnEnviar.disabled = false;
    }
  });

  document.getElementById("btnRepPreCadDocs").addEventListener("click", () => document.getElementById("repPreCadDocsInput").click());
  document.getElementById("repPreCadDocsInput").addEventListener("change", (ev) => {
    adicionarArquivosPendentesPreCad([...ev.target.files]);
    ev.target.value = "";
  });
  const drop = document.getElementById("repPreCadDrop");
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.add("sobre"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.remove("sobre"); }));
  drop.addEventListener("drop", (ev) => adicionarArquivosPendentesPreCad([...ev.dataTransfer.files]));
  document.getElementById("repPreCadPendentes").addEventListener("click", (ev) => {
    const x = ev.target.closest("[data-rem-precad]");
    if (!x) return;
    preCadArquivosPendentes.splice(Number(x.dataset.remPrecad), 1);
    renderArquivosPendentesPreCad();
  });

  document.getElementById("btnAnexarPreCad").addEventListener("click", () => {
    document.getElementById("repPreCadAnexoInput").click();
  });
  document.getElementById("repPreCadAnexoInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) await uploadAnexoPreCad(file);
  });
}

function renderMeusPreCadastros() {
  document.getElementById("repPreCadastrosEmpty").style.display = meusPreCadastros.length ? "none" : "block";
  const STATUS_LABEL = { pendente: "Pendente", aprovado: "Aprovado", rejeitado: "Rejeitado" };
  document.getElementById("repPreCadastrosTbody").innerHTML = meusPreCadastros.map(p => `
    <tr class="rep-clickable-row" data-precadid="${escapeHtml(p.id)}">
      <td>${escapeHtml(p.nome)}</td>
      <td class="mono">${escapeHtml(p.documento || "—")}</td>
      <td class="mono">${formatDateBR((p.created_at || "").slice(0, 10))}</td>
      <td>${escapeHtml(STATUS_LABEL[p.status] || p.status)}${p.status === "rejeitado" && p.motivo_rejeicao ? ` — ${escapeHtml(p.motivo_rejeicao)}` : ""}</td>
    </tr>
  `).join("");

  document.querySelectorAll("[data-precadid]").forEach(tr => {
    tr.addEventListener("click", () => abrirPreCadAnexos(tr.dataset.precadid));
  });

  if (preCadSelecionadoId && meusPreCadastros.some(p => p.id === preCadSelecionadoId)) {
    abrirPreCadAnexos(preCadSelecionadoId);
  }
}

/* ---------------- anexos (pré-cadastro de cliente) ---------------- */

const PRECAD_ANEXOS_BUCKET = "clientes-pendentes-anexos";
let preCadSelecionadoId = null;

function abrirPreCadAnexos(id) {
  const p = meusPreCadastros.find(x => x.id === id);
  if (!p) return;
  preCadSelecionadoId = id;
  document.getElementById("repPreCadAnexosCard").style.display = "block";
  document.getElementById("repPreCadAnexosTitulo").textContent = p.nome;
  renderAnexosPreCad(p);
}

function renderAnexosPreCad(p) {
  const container = document.getElementById("repPreCadAnexosList");
  const anexos = p.anexos || [];
  container.innerHTML = anexos.length
    ? anexos.map(a => `
        <div class="anexo-row">
          <span class="anexo-nome" data-abrirprecadanexo="${escapeHtml(a.path)}">${escapeHtml(a.nome)}</span>
          <span class="anexo-tamanho">${escapeHtml(formatFileSize(a.tamanho))}</span>
        </div>
      `).join("")
    : `<div class="note">Nenhum arquivo anexado ainda.</div>`;

  container.querySelectorAll("[data-abrirprecadanexo]").forEach(el => {
    el.addEventListener("click", () => abrirAnexoPreCad(el.dataset.abrirprecadanexo));
  });
}

async function uploadAnexoPreCad(file) {
  if (!preCadSelecionadoId) return;
  if (file.size > 10 * 1024 * 1024) { toast("Arquivo muito grande (máximo 10MB)."); return; }

  const path = `${preCadSelecionadoId}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(PRECAD_ANEXOS_BUCKET).upload(path, file);
  if (uploadError) { toast("Erro ao anexar arquivo: " + uploadError.message); return; }

  const p = meusPreCadastros.find(x => x.id === preCadSelecionadoId);
  const novosAnexos = [...(p.anexos || []), { nome: file.name, path, tamanho: file.size, criadoEm: new Date().toISOString(), criadoPor: currentUser.email }];
  const { error } = await sb.from("clientes_pendentes").update({ anexos: novosAnexos }).eq("id", preCadSelecionadoId);
  if (error) { toast("Erro ao salvar anexo: " + error.message); return; }

  p.anexos = novosAnexos;
  renderAnexosPreCad(p);
  toast("Arquivo anexado.");
}

async function abrirAnexoPreCad(path) {
  const { data, error } = await sb.storage.from(PRECAD_ANEXOS_BUCKET).createSignedUrl(path, 60);
  if (error) { toast("Erro ao abrir arquivo: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
}

/* ---------------- reserva / confirmar venda / anexos (dentro do detalhe de Entregas) ---------------- */
// Era a aba "Acompanhamento" (lista própria de pedidos, com aba horizontal por pedido) --
// a pedido do usuário, essa parte virou uma seção do detalhe de Entregas que já existia,
// visível só quando o pedido é do próprio representante (created_by === currentUser.id).

const ANEXOS_BUCKET = "entregas-anexos";

function renderReservaEConfirmarVenda(pedido) {
  const souDono = pedido.created_by === currentUser.id;
  // pedidos lançados direto pela equipe interna (sem passar pelo portal) têm created_by de
  // outra pessoa, mas ainda são vendas do representante -- libera ver o anexo por esse critério
  // também (igual o resto do app faz pra faturamento/comissão), só não libera anexar/editar.
  const souVendedor = (pedido.vendedor || "").trim().toLowerCase() === (currentUserNome || "").trim().toLowerCase();
  const podeVerAnexos = souDono || souVendedor;

  document.getElementById("repEntregaConfirmarVendaWrap").style.display =
    (souDono && pedido.etapa === "PRE_VENDA") ? "flex" : "none";
  const wrapDeclinada = document.getElementById("repEntregaDeclinadaWrap");
  if (pedido.etapa === "DECLINADA") {
    wrapDeclinada.textContent = `Proposta declinada em ${pedido.declinada_em ? formatDateBR(pedido.declinada_em.slice(0, 10)) : "—"}. Motivo: ${pedido.declinada_motivo || "—"}${pedido.declinada_obs ? ` (${pedido.declinada_obs})` : ""}.`;
    wrapDeclinada.style.display = "block";
  } else {
    wrapDeclinada.style.display = "none";
  }

  const wrapPendente = document.getElementById("repEntregaReservaPendenteWrap");
  const wrapEstornada = document.getElementById("repEntregaReservaEstornadaWrap");
  wrapPendente.style.display = "none";
  wrapEstornada.style.display = "none";
  if (souDono && pedido.reserva_status === "pendente") {
    const expiraEm = new Date(pedido.reserva_expira_em);
    const horasRestantes = Math.max(0, Math.round((expiraEm - new Date()) / 3600000));
    document.getElementById("repEntregaReservaPendenteTexto").textContent =
      `Reserva pendente — expira em ${formatDateBR(pedido.reserva_expira_em.slice(0, 10))} às ${expiraEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} (faltam ${horasRestantes}h)`;
    wrapPendente.style.display = "flex";
  } else if (souDono && pedido.reserva_status === "estornada") {
    wrapEstornada.textContent = "Esta reserva expirou e foi estornada automaticamente — o estoque foi liberado.";
    wrapEstornada.style.display = "block";
  }

  const anexosWrap = document.getElementById("repEntregaAnexosWrap");
  anexosWrap.style.display = podeVerAnexos ? "block" : "none";
  document.getElementById("btnAnexarEntregaRep").style.display = souDono ? "" : "none";
  if (podeVerAnexos) renderAnexosEntregaRep(pedido);
}

// Medidas da proposta que pedem mais do que o saldo de agora (a proposta não reserva estoque).
function faltasEstoqueProposta(e) {
  const porCodigo = {};
  (e.itens || []).forEach(it => {
    if (it.codigo) porCodigo[it.codigo] = (porCodigo[it.codigo] || 0) + (Number(it.quantidade) || 0);
  });
  return Object.entries(porCodigo).map(([codigo, qtd]) => {
    const saldo = computeSaldoProduto(codigo);
    const prod = produtos.find(p => p.codigo === codigo);
    return qtd > saldo ? { codigo, medida: prod ? prod.medida : codigo, pedido: qtd, saldo, falta: qtd - Math.max(saldo, 0) } : null;
  }).filter(Boolean);
}

async function confirmarVendaRep(id) {
  const pedido = entregas.find(e => e.id === id);
  if (!pedido) return;
  const faltas = faltasEstoqueProposta(pedido);
  if (faltas.length) {
    toast(`Sem estoque para confirmar: ${faltas.map(f => `${f.medida} (faltam ${fmt(f.falta)} un.)`).join("; ")}`, 7000);
    return;
  }
  // proposta com boleto: o crédito do cliente é conferido agora, que é quando ela passa a consumir limite
  if (ehBoletoRep(pedido.forma_pagamento)) {
    const totalProposta = PagamentoDividido.valorBoleto(pedido.forma_pagamento, pedido.divisao_pagamento, totalItensRep(pedido));
    const r = await buscarCreditoBoletoRep(pedido.cliente, pedido.id, totalProposta);
    if (r.erro) { toast("Não consegui conferir o crédito do cliente para o boleto. Tente de novo.", 7000); return; }
    const av = avaliarCreditoBoletoRep(r.dados, totalProposta);
    if (av && av.bloqueia) { toast(`Não foi possível confirmar. ${av.titulo} ${av.texto}`, 9000); return; }
    var vaiParaAnalise = !!av; // acima do disponível: confirma e o pedido vai para análise de crédito
  }
  const ok = window.confirm(vaiParaAnalise
    ? 'Confirmar essa proposta como venda? O valor passa do limite disponível do cliente: o pedido será enviado para análise de crédito e o estoque é baixado agora. A resposta volta pelo portal.'
    : 'Confirmar essa proposta como venda? O pedido vai para a etapa "Pedido", o estoque é baixado agora e o escritório dá sequência ao processo.');
  if (!ok) return;
  const agora = new Date().toISOString();
  const { data: confirmados, error } = await sb.from("entregas").update({ etapa: "ENTRADA", nasceu_proposta: true, confirmada_em: agora }).eq("id", id).select("etapa, credito_status, credito_excede");
  if (error) {
    toast(/Estoque insuficiente/i.test(error.message) ? error.message
      : /^Crédito:/i.test(error.message) ? "Não foi possível confirmar. " + error.message.replace(/^Crédito:\s*/i, "")
      : "Erro ao confirmar venda: " + error.message, 7000);
    return;
  }
  const gravado = (confirmados && confirmados[0]) || { etapa: "ENTRADA" };
  Object.assign(pedido, { etapa: gravado.etapa, credito_status: gravado.credito_status || null, credito_excede: gravado.credito_excede || null, nasceu_proposta: true, confirmada_em: agora });
  await recarregarMovimentosRep();
  toast(gravado.credito_status === "em_analise"
    ? "Venda confirmada e enviada para análise de crédito. A resposta volta pelo portal."
    : "Venda confirmada — pedido avançou para Pedido e o estoque foi baixado.");
  document.getElementById("repEntregaDetalheOverlay").classList.remove("show");
  renderRepEntregas();
  renderRepPropostas();
}

/* ---------------- Minhas Propostas (aguardando / declinadas) ---------------- */

let repPropostasAba = "aguardando";
let declinandoPropostaId = null;

function totalItensRep(e) {
  return (e.itens || []).reduce((a, it) => a + (Number(it.valorTotal) || 0), 0);
}
function resumoItensRep(e) {
  return (e.itens || []).map(it => {
    const prod = produtos.find(p => p.codigo === it.codigo);
    return `${fmt(it.quantidade)}× ${escapeHtml(prod ? prod.medida : it.codigo)}`;
  }).join(" · ") || "—";
}

// Os motivos do filtro de propostas declinadas: a lista de agora e também os que ainda aparecem em propostas antigas (renomeados,
// desativados ou de antes da lista editável), para o histórico continuar filtrável.
function motivosDoFiltroDeclinadasRep() {
  const extras = [...new Set(propostasDeclinadas.filter(entregaNoEscopoRep).map(e => e.declinada_motivo).filter(m => m && !MOTIVOS_DECLINIO.includes(m)))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  return MOTIVOS_DECLINIO.concat(extras);
}

function renderRepPropostas() {
  const thead = document.getElementById("repPropostasThead");
  if (!thead) return;
  const aguardando = entregas.filter(e => e.etapa === "PRE_VENDA" && entregaNoEscopoRep(e));
  const badge = document.getElementById("repNavPropostasBadge");
  badge.textContent = aguardando.length;
  badge.style.display = aguardando.length ? "" : "none";

  const ehAguardando = repPropostasAba === "aguardando";
  document.getElementById("repPropAbaAguardando").setAttribute("aria-pressed", ehAguardando);
  document.getElementById("repPropAbaDeclinadas").setAttribute("aria-pressed", !ehAguardando);
  const selMotivo = document.getElementById("repPropostasFiltroMotivo");
  selMotivo.style.display = ehAguardando ? "none" : "";
  // refaz as opções só quando a lista de motivos mudou (uma proposta nova declinada, ou a lista editada), guardando o filtro escolhido
  const motivosFiltro = motivosDoFiltroDeclinadasRep();
  const assinaturaMotivos = motivosFiltro.join("\n");
  if (!selMotivo.options.length || selMotivo.dataset.motivos !== assinaturaMotivos) {
    const atual = selMotivo.value;
    selMotivo.innerHTML = `<option value="">Todos os motivos</option>` + motivosFiltro.map(m => `<option>${escapeHtml(m)}</option>`).join("");
    selMotivo.value = motivosFiltro.includes(atual) ? atual : "";
    selMotivo.dataset.motivos = assinaturaMotivos;
  }

  const busca = (document.getElementById("repPropostasSearch").value || "").trim().toLowerCase();
  let rows = (ehAguardando ? aguardando : propostasDeclinadas.filter(entregaNoEscopoRep))
    .filter(e => !busca || [e.numero_pedido, e.cliente].join(" ").toLowerCase().includes(busca));
  if (!ehAguardando && selMotivo.value) rows = rows.filter(e => e.declinada_motivo === selMotivo.value);
  rows.sort((a, b) => ((ehAguardando ? b.data : b.declinada_em) || "").localeCompare((ehAguardando ? a.data : a.declinada_em) || ""));

  thead.innerHTML = ehAguardando
    ? `<tr><th>Nº</th><th>Cliente</th><th>Data</th><th>Itens</th><th class="num">Total</th><th>Estoque agora</th><th></th></tr>`
    : `<tr><th>Nº</th><th>Cliente</th><th>Declinada em</th><th>Itens</th><th class="num">Total</th><th>Motivo</th><th></th></tr>`;

  document.getElementById("repPropostasTbody").innerHTML = rows.map(e => {
    const total = totalItensRep(e);
    const analise = ehAguardando ? analiseDaPropostaRep(e) : { html: "", trava: "" };
    const base = `<td class="mono">${escapeHtml(e.numero_pedido || "—")}</td><td>${escapeHtml(e.cliente || "—")}${entregaDaEquipeRep(e) ? `<div class="muted" style="font-size:11.5px;">Pré-posto: ${nomeSubLinkRep(nomeDoSubRep(e), idDoSubRep(e))}</div>` : ""}${analise.html}</td>`;
    const itens = `<td>${resumoItensRep(e)}</td><td class="num mono">${total ? formatMoney(total) : "—"}</td>`;
    if (!ehAguardando) {
      return `<tr>${base}<td>${e.declinada_em ? formatDateBR(e.declinada_em.slice(0, 10)) : "—"}</td>${itens}
        <td>${escapeHtml(e.declinada_motivo || "—")}${e.declinada_obs ? `<div class="muted" style="font-size:11.5px;">${escapeHtml(e.declinada_obs)}</div>` : ""}</td>
        <td><button type="button" class="btn small outline" data-propver="${escapeHtml(e.id)}">Ver</button></td></tr>`;
    }
    const souDono = e.created_by === currentUser.id;
    const faltas = faltasEstoqueProposta(e);
    const estoque = faltas.length
      ? `<span class="kanban-card-tag" style="background:#FDE6E6;color:#B91C1C;border-color:#EF4444;">Falta</span>${faltas.map(f => `<div class="muted" style="font-size:11.5px;">${escapeHtml(f.medida)}: faltam ${fmt(f.falta)} un.</div>`).join("")}`
      : `<span class="kanban-card-tag entregue">OK</span>`;
    const acoes = souDono
      ? `<div class="row-actions">
           <button type="button" class="btn small outline" data-propver="${escapeHtml(e.id)}">Ver</button>
           <button type="button" class="btn small outline" data-propedit="${escapeHtml(e.id)}">Editar</button>
           <button type="button" class="btn small primary" data-propconf="${escapeHtml(e.id)}" ${faltas.length ? 'disabled title="Sem estoque para confirmar"' : analise.trava ? `disabled title="${analise.trava}"` : ""}>Confirmar</button>
           <button type="button" class="btn small danger" data-propdec="${escapeHtml(e.id)}">Declinar</button>
         </div>`
      : `<button type="button" class="btn small outline" data-propver="${escapeHtml(e.id)}">Ver</button><div class="muted" style="font-size:11.5px;">${entregaDaEquipeRep(e) ? "Lançada por " + nomeSubLinkRep(nomeDoSubRep(e), idDoSubRep(e)) + " (pré-posto)" : "Lançada pelo escritório"}</div>`;
    return `<tr>${base}<td>${formatDateBR(e.data)}</td>${itens}<td>${estoque}</td><td>${acoes}</td></tr>`;
  }).join("");

  const vazio = document.getElementById("repPropostasEmpty");
  vazio.style.display = rows.length ? "none" : "block";
  vazio.textContent = ehAguardando
    ? (busca ? "Nenhuma proposta encontrada." : 'Nenhuma proposta aguardando. Use "Nova Proposta" para criar.')
    : "Nenhuma proposta declinada encontrada.";
}

function abrirDeclinarRep(id) {
  const e = entregas.find(x => x.id === id);
  if (!e) return;
  declinandoPropostaId = id;
  document.getElementById("repDeclinarResumo").textContent = `Proposta ${e.numero_pedido || ""} · ${e.cliente || ""}`;
  document.getElementById("repDeclinarMotivo").innerHTML = MOTIVOS_DECLINIO.map(m => `<option>${escapeHtml(m)}</option>`).join("");
  document.getElementById("repDeclinarObs").value = "";
  document.getElementById("repDeclinarOverlay").classList.add("show");
}

async function declinarPropostaRep() {
  const e = entregas.find(x => x.id === declinandoPropostaId);
  if (!e) return;
  const btn = document.getElementById("btnDeclinarConfirmar");
  btn.disabled = true;
  const agora = new Date().toISOString();
  const patch = {
    etapa: "DECLINADA", nasceu_proposta: true, declinada_em: agora,
    declinada_motivo: document.getElementById("repDeclinarMotivo").value,
    declinada_obs: document.getElementById("repDeclinarObs").value.trim() || null
  };
  const { error } = await sb.from("entregas").update(patch).eq("id", e.id);
  btn.disabled = false;
  if (error) { toast("Erro ao declinar: " + error.message); return; }
  Object.assign(e, patch);
  separarDeclinadasRep(propostasDeclinadas.concat(entregas));
  document.getElementById("repDeclinarOverlay").classList.remove("show");
  document.getElementById("repEntregaDetalheOverlay").classList.remove("show");
  declinandoPropostaId = null;
  toast(e.previsao_id ? "Proposta declinada. A quantidade voltou para a sua reserva." : "Proposta declinada. Ela ficou no arquivo, na aba Declinadas.");
  renderRepEntregas();
  renderRepPropostas();
  if (e.previsao_id) await recarregarPrevisoesRep();
}

function initRepPropostas() {
  document.getElementById("repPropAbaAguardando").addEventListener("click", () => { repPropostasAba = "aguardando"; renderRepPropostas(); });
  document.getElementById("repPropAbaDeclinadas").addEventListener("click", () => { repPropostasAba = "declinadas"; renderRepPropostas(); });
  document.getElementById("repPropostasSearch").addEventListener("input", renderRepPropostas);
  document.getElementById("repPropostasFiltroMotivo").addEventListener("change", renderRepPropostas);
  document.getElementById("repPropostasTbody").addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.propver) abrirDetalheEntregaRep(b.dataset.propver);
    else if (b.dataset.propedit) iniciarEdicaoPropostaRep(b.dataset.propedit);
    else if (b.dataset.propconf) confirmarVendaRep(b.dataset.propconf);
    else if (b.dataset.propdec) abrirDeclinarRep(b.dataset.propdec);
  });
  document.getElementById("btnDeclinarVoltar").addEventListener("click", () => document.getElementById("repDeclinarOverlay").classList.remove("show"));
  document.getElementById("btnDeclinarConfirmar").addEventListener("click", declinarPropostaRep);
  document.getElementById("btnEditarPropostaRep").addEventListener("click", () => { if (entregaDetalheAtualId) iniciarEdicaoPropostaRep(entregaDetalheAtualId); });
  document.getElementById("btnCancelarEdicaoRep").addEventListener("click", cancelarEdicaoPropostaRep);
  document.getElementById("btnDeclinarPropostaRep").addEventListener("click", () => { if (entregaDetalheAtualId) abrirDeclinarRep(entregaDetalheAtualId); });
  document.getElementById("btnIrMinhasPropostasRep").addEventListener("click", () => document.querySelector('#repSidebar [data-reptab="propostas"]').click());
  renderRepPropostas();
}

async function finalizarReservaRep(id) {
  const { error } = await sb.from("entregas").update({ reserva_status: "finalizada" }).eq("id", id);
  if (error) { toast("Erro ao finalizar pedido: " + error.message); return; }
  const pedido = entregas.find(e => e.id === id);
  if (pedido) pedido.reserva_status = "finalizada";
  toast("Pedido finalizado.");
  if (pedido) renderReservaEConfirmarVenda(pedido);
}

/* ---------------- anexos do pedido, com pré-visualização de imagem/PDF ---------------- */

function formatFileSize(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}

function extensaoAnexoRep(nome) {
  const m = /\.([a-z0-9]+)$/i.exec(nome || "");
  return m ? m[1].toLowerCase() : "";
}

const EXTENSOES_IMAGEM = ["jpg", "jpeg", "png", "gif", "webp"];

function renderAnexosEntregaRep(pedido) {
  const container = document.getElementById("repEntregaAnexosList");
  const previewsContainer = document.getElementById("repEntregaAnexosPreviews");
  const anexos = pedido.anexos || [];
  container.innerHTML = anexos.length
    ? anexos.map(a => `
        <div class="anexo-row">
          <span class="anexo-nome" data-abrirentreganexo="${escapeHtml(a.path)}">${escapeHtml(a.nome)}</span>
          <span class="anexo-tamanho">${escapeHtml(formatFileSize(a.tamanho))}</span>
        </div>
      `).join("")
    : `<div class="note">Nenhum arquivo anexado ainda.</div>`;

  document.querySelectorAll("[data-abrirentreganexo]").forEach(el => {
    el.addEventListener("click", () => abrirAnexoEntregaRep(el.dataset.abrirentreganexo));
  });

  // imagem e PDF já aparecem pré-visualizados aqui, sem precisar abrir em outra aba --
  // outros formatos (planilha, Word...) continuam só com o link de abrir
  previewsContainer.innerHTML = "";
  anexos
    .filter(a => EXTENSOES_IMAGEM.includes(extensaoAnexoRep(a.nome)) || extensaoAnexoRep(a.nome) === "pdf")
    .forEach(async (a) => {
      const { data, error } = await sb.storage.from(ANEXOS_BUCKET).createSignedUrl(a.path, 300);
      if (error || !data) return;
      const ehImagem = EXTENSOES_IMAGEM.includes(extensaoAnexoRep(a.nome));
      const bloco = document.createElement("div");
      bloco.className = "rep-anexo-preview";
      bloco.innerHTML = `
        <div class="rep-anexo-preview-head">
          <span>PRÉ-VISUALIZAÇÃO — ${escapeHtml(a.nome)}</span>
          <a href="${escapeHtml(data.signedUrl)}" target="_blank" rel="noopener">Abrir em nova aba ↗</a>
        </div>
        <div class="rep-anexo-preview-body">
          ${ehImagem
            ? `<img src="${escapeHtml(data.signedUrl)}" alt="${escapeHtml(a.nome)}">`
            : `<iframe src="${escapeHtml(data.signedUrl)}" title="${escapeHtml(a.nome)}"></iframe>`}
        </div>
      `;
      previewsContainer.appendChild(bloco);
    });
}

function sanitizarNomeArquivo(nome) {
  const semAcentos = nome.normalize("NFKD").split("").filter(ch => ch.charCodeAt(0) < 128).join("");
  return semAcentos.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function uploadAnexoEntregaRep(file, entregaId) {
  if (file.size > 10 * 1024 * 1024) { toast("Arquivo muito grande (máximo 10MB)."); return; }
  const path = `${entregaId}/${Date.now()}-${sanitizarNomeArquivo(file.name)}`;
  const { error: uploadError } = await sb.storage.from(ANEXOS_BUCKET).upload(path, file);
  if (uploadError) { toast("Erro ao anexar arquivo: " + uploadError.message); return; }

  const pedido = entregas.find(e => e.id === entregaId);
  const novo = { nome: file.name, path, tamanho: file.size, criadoEm: new Date().toISOString(), criadoPor: currentUser.email };
  const { data, error } = await sb.rpc("anexar_arquivos_pedido_representante", { p_id: entregaId, p_novos: [novo] });
  if (error) { toast("Erro ao salvar anexo: " + error.message); return; }

  pedido.anexos = data;
  renderAnexosEntregaRep(pedido);
  renderRepFaturamento(); // um anexo novo pode fazer a NF virar link clicável na tabela
  toast("Arquivo anexado.");
}

async function abrirAnexoEntregaRep(path) {
  const { data, error } = await sb.storage.from(ANEXOS_BUCKET).createSignedUrl(path, 60);
  if (error) { toast("Erro ao abrir arquivo: " + error.message); return; }
  window.open(data.signedUrl, "_blank");
}

// Pop-up só fecha pelos botões (X / Cancelar / Fechar): clicar na área escura fora dele não faz nada.
// Captura no document, antes dos "click" que cada overlay tinha pra se fechar, então vale pra todos (inclusive os criados depois).
document.addEventListener("click", (e) => {
  if (e.target.classList && e.target.classList.contains("modal-overlay")) e.stopImmediatePropagation();
}, true);
