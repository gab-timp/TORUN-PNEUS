/* Administração > Telas e permissões (só administrador). Matriz "Por pessoa": todas as pessoas lado a lado, com os interruptores de
   acesso e de permissão, edição direta, "N alterações não salvas" e um Salvar só. Escreve em user_roles do mesmo jeito que o Editar
   acesso (usuarios.js), só os campos que mudaram. As telas de cada sistema e o papel do CRM continuam no Editar acesso (botão Escolher).
   Carrega DEPOIS do usuarios.js e usa o que ele define (usrState, usrValoresDe, usrAcessosDe, usrEhRepresentante, usrColunas, usrIniciais,
   usrAbrirAcesso, usrRenderLista) e do app.js (sb, toast, confirmModal, escapeHtml, escapeAttr, currentUser) em tempo de execução.
   Mockup: https://claude.ai/artifact/HtSQ8Rk29MvK1y6DRhqs7v */

// as colunas da matriz, na ordem da tela: o campo de user_roles e o nome que a pessoa lê
const PRM_COLUNAS = [
  { campo: "pode_acessar_varejo", rotulo: "Varejo" },
  { campo: "pode_acessar_sem_venda", rotulo: "Sem Venda" },
  { campo: "pode_acessar_portal_representante", rotulo: "Portal do rep." },
  { campo: "pode_autorizar_gerencia", rotulo: "Autorizar gerência" },
  { campo: "pode_exportar_backup", rotulo: "Exportar backup" },
  { campo: "pode_transferir_estoque", rotulo: "Transferir estoque" },
  { campo: "pode_reservar_processos", rotulo: "Reservar processos" },
  { campo: "pode_dividir_pagamento", rotulo: "Dividir pagamento" }
];

// mudancas: { user_id: { campo: valor novo } }, só o que difere do que está salvo
const prmUi = { mudancas: {}, busca: "", seg: "", salvando: false };

/* ---------------- regras da matriz (sem tela, para poder testar) ---------------- */

// o que a pessoa tem hoje (salvo) com o que está pendente por cima
function prmEfetivos(row, mudancas) {
  return Object.assign({}, usrValoresDe(row), (mudancas || {})[row.user_id] || {});
}

// o que a célula mostra: marcada ou não, travada ou não e o motivo da trava. As mesmas regras do Editar acesso.
function prmCelula(row, campo, colunas, ef) {
  if (!colunas.has(campo)) return { marcado: false, travado: true, motivo: "O banco ainda não tem esta coluna." };
  const marcado = !!ef[campo];
  if (campo === "pode_acessar_sem_venda" && row.is_admin) return { marcado: true, travado: true, motivo: "Administrador sempre acessa o Sem Venda." };
  if (campo === "pode_transferir_estoque" && row.is_admin) return { marcado: true, travado: true, motivo: "Administrador sempre pode transferir estoque." };
  if (campo === "pode_acessar_portal_representante" && row.role === "representante") return { marcado: true, travado: true, motivo: "O papel Representante já é o acesso ao portal." };
  if ((campo === "pode_reservar_processos" || campo === "pode_dividir_pagamento") && !(row.role === "representante" || ef.pode_acessar_portal_representante)) return { marcado, travado: true, motivo: "Só vale para quem usa o portal do representante." };
  return { marcado, travado: false, motivo: "" };
}

// a pessoa não entra em sistema nenhum? (a mesma conta do filtro "Sem acesso" da lista de usuários)
function prmSemAcesso(row, ef) {
  const m = Object.assign({}, row, ef);
  const v = usrValoresDe(m);
  const a = usrAcessosDe(v);
  return v.pode_acessar_varejo === false && !a.semvenda && !a.encomenda && !a.atacado && !usrEhRepresentante(m);
}

// o que vai ser gravado, uma entrada por pessoa que mudou de verdade: só os campos diferentes do salvo.
// Quem passa a usar o portal sem nunca ter sido representante entra SEM nenhuma categoria de pneu (a mesma regra do Editar acesso,
// usrAoVirarRepresentante): o administrador libera as categorias em Representantes e pneus.
function prmPlano(lista, mudancas, colunas) {
  const plano = [];
  lista.forEach(row => {
    const mud = mudancas[row.user_id];
    if (!mud) return;
    const salvo = usrValoresDe(row);
    const payload = {};
    Object.keys(mud).forEach(k => { if (colunas.has(k) && mud[k] !== salvo[k]) payload[k] = mud[k]; });
    if (!Object.keys(payload).length) return;
    const ef = Object.assign({}, salvo, payload);
    const viraRep = usrEhRepresentante(Object.assign({}, row, payload)) && !usrEhRepresentante(row);
    const semCategorias = viraRep && colunas.has("tipos_pneu_liberados") && salvo.tipos_pneu_liberados === null;
    if (semCategorias) payload.tipos_pneu_liberados = [];
    plano.push({ row, payload, semCategorias, ficaSemAcesso: !prmSemAcesso(row, salvo) && prmSemAcesso(row, ef) });
  });
  return plano;
}

function prmContar(mudancas) {
  return Object.keys(mudancas).reduce((n, id) => n + Object.keys(mudancas[id]).length, 0);
}

function prmTextoBarra(n) {
  return n === 1 ? "1 alteração não salva" : `${n} alterações não salvas`;
}

// o texto da janela que avisa antes de salvar: quem fica sem acesso a nada e quem entra no portal sem categoria de pneu
function prmTextoAviso(plano, nomeDe) {
  const sem = plano.filter(p => p.ficaSemAcesso).map(p => nomeDe(p.row));
  const cat = plano.filter(p => p.semCategorias).map(p => nomeDe(p.row));
  const partes = [];
  if (sem.length) partes.push(`${sem.length === 1 ? "Vai ficar sem acesso a nenhum sistema" : "Vão ficar sem acesso a nenhum sistema"} (o login continua, mas ${sem.length === 1 ? "a pessoa entra" : "as pessoas entram"} numa tela vazia): ${sem.join(", ")}.`);
  if (cat.length) partes.push(`${cat.length === 1 ? "Vai entrar" : "Vão entrar"} no portal do representante sem nenhuma categoria de pneu liberada (libere em Representantes e pneus): ${cat.join(", ")}.`);
  return partes.length ? partes.join(" ") + " Salvar assim mesmo?" : "";
}

/* ---------------- tela ---------------- */

const prmEl = id => document.getElementById(id);
const prmNome = u => u.nome || u.email || "(sem nome)";

function prmPessoas() {
  const busca = (prmUi.busca || "").trim().toLowerCase();
  return usrState.lista.filter(u => {
    if (busca && !`${u.nome || ""} ${u.email || ""}`.toLowerCase().includes(busca)) return false;
    if (prmUi.seg === "rep" && !usrEhRepresentante(u)) return false;
    if (prmUi.seg === "int" && usrEhRepresentante(u)) return false;
    return true;
  }).sort((a, b) => prmNome(a).localeCompare(prmNome(b), "pt-BR"));
}

// tira das pendências o que voltou a ser igual ao salvo (depois de recarregar a lista, por exemplo)
function prmLimparIguais() {
  Object.keys(prmUi.mudancas).forEach(id => {
    const row = usrState.lista.find(u => u.user_id === id);
    if (!row) { delete prmUi.mudancas[id]; return; }
    const salvo = usrValoresDe(row);
    Object.keys(prmUi.mudancas[id]).forEach(k => { if (prmUi.mudancas[id][k] === salvo[k]) delete prmUi.mudancas[id][k]; });
    if (!Object.keys(prmUi.mudancas[id]).length) delete prmUi.mudancas[id];
  });
}

function prmLinha(u, colunas) {
  const ef = prmEfetivos(u, prmUi.mudancas);
  const mud = prmUi.mudancas[u.user_id] || {};
  const celulas = PRM_COLUNAS.map(c => {
    const x = prmCelula(u, c.campo, colunas, ef);
    const nome = `${prmNome(u)}: ${c.rotulo}`;
    return `<div class="c${c.campo in mud ? " mud" : ""}"><input class="adm-sw" type="checkbox" data-prmuser="${escapeAttr(u.user_id)}" data-prmcampo="${c.campo}" aria-label="${escapeAttr(nome)}"${x.marcado ? " checked" : ""}${x.travado ? " disabled" : ""}${x.motivo ? ` title="${escapeAttr(x.motivo)}"` : ""}></div>`;
  }).join("");
  return `<div class="prm-m${Object.keys(mud).length ? " mud" : ""}">
    <div class="usr-pessoa"><div class="usr-av">${escapeHtml(usrIniciais(u.nome, u.email))}</div>
      <div><b>${escapeHtml(u.nome || "(sem nome)")}</b>${u.is_admin ? ' <span class="usr-selo adm">Administrador</span>' : ""}
      <div class="muted usr-sub mono">${escapeHtml(u.email || "—")}</div></div></div>
    ${celulas}
    <div class="c"><button type="button" class="btn small outline" data-prmescolher="${escapeAttr(u.user_id)}">Escolher</button></div></div>`;
}

// foco: { id, campo } devolve o foco ao interruptor que a pessoa acabou de mexer (a matriz é refeita a cada clique)
function prmRender(foco) {
  const box = prmEl("prmMatriz");
  if (!box) return;
  prmLimparIguais();
  const colunas = usrColunas();
  const pessoas = prmPessoas();
  const cab = `<div class="prm-m h"><div>Pessoa</div>${PRM_COLUNAS.map(c => `<div class="c">${escapeHtml(c.rotulo)}</div>`).join("")}<div class="c">Telas</div></div>`;
  box.innerHTML = cab + pessoas.map(u => prmLinha(u, colunas)).join("");
  const vazio = prmEl("prmVazio");
  vazio.style.display = pessoas.length ? "none" : "block";
  vazio.textContent = !usrState.carregou ? "Carregando…" : usrState.lista.length ? "Ninguém com esses filtros." : "Nenhum usuário carregado.";
  const faltam = PRM_COLUNAS.filter(c => !colunas.has(c.campo) && usrState.lista.length);
  const aviso = prmEl("prmAviso");
  aviso.style.display = faltam.length ? "" : "none";
  aviso.textContent = faltam.length ? `O banco ainda não tem a coluna de: ${faltam.map(c => c.rotulo).join(", ")}. Essas colunas ficam travadas até o SQL correspondente rodar no Supabase.` : "";
  const n = prmContar(prmUi.mudancas);
  prmEl("prmBarra").style.display = n ? "" : "none";
  prmEl("prmBarraTxt").textContent = n ? prmTextoBarra(n) : "";
  prmEl("prmSalvar").disabled = !n || prmUi.salvando;
  prmEl("prmDescartar").disabled = !n || prmUi.salvando;
  if (foco) {
    const sw = box.querySelector(`[data-prmuser="${foco.id}"][data-prmcampo="${foco.campo}"]`);
    if (sw) sw.focus();
  }
}

function prmAoAbrir() {
  prmRender();
}

function prmAoMudar(e) {
  const sw = e.target.closest("[data-prmuser]");
  if (!sw || prmUi.salvando) return;
  const id = sw.dataset.prmuser, campo = sw.dataset.prmcampo;
  const row = usrState.lista.find(u => u.user_id === id);
  if (!row) return;
  const mud = prmUi.mudancas[id] || (prmUi.mudancas[id] = {});
  if (sw.checked === usrValoresDe(row)[campo]) delete mud[campo]; else mud[campo] = sw.checked;
  if (!Object.keys(mud).length) delete prmUi.mudancas[id];
  prmRender({ id, campo });
}

function prmDescartar() {
  if (prmUi.salvando) return;
  prmUi.mudancas = {};
  prmRender();
}

async function prmSalvar() {
  if (prmUi.salvando) return;
  const plano = prmPlano(usrState.lista, prmUi.mudancas, usrColunas());
  if (!plano.length) { prmUi.mudancas = {}; prmRender(); return; }
  const aviso = prmTextoAviso(plano, prmNome);
  if (aviso && !(await confirmModal("Salvar estas permissões?", aviso))) return;
  prmUi.salvando = true;
  prmRender();
  const falhas = [];
  let salvas = 0, propria = false;
  try {
    for (const p of plano) {
      // uma pessoa de cada vez; quem falhar fica com as pendências para tentar de novo
      const { data, error } = await sb.from("user_roles").update(p.payload).eq("user_id", p.row.user_id).select();
      if (error || !data || !data.length) { falhas.push(`${prmNome(p.row)} (${error ? error.message : "sem permissão"})`); continue; }
      Object.assign(p.row, data[0]);
      delete prmUi.mudancas[p.row.user_id];
      salvas++;
      if (currentUser && p.row.user_id === currentUser.id) propria = true;
    }
  } finally {
    prmUi.salvando = false;
  }
  usrRenderLista(); // refaz a lista e, estando nesta seção, a matriz
  prmRender();
  if (falhas.length) toast(`${salvas ? `Salvo para ${salvas} ${salvas === 1 ? "pessoa" : "pessoas"}. ` : ""}Não foi possível salvar: ${falhas.join("; ")}.`);
  else toast(`${salvas === 1 ? "Permissões salvas para 1 pessoa" : `Permissões salvas para ${salvas} pessoas`}.${propria ? " Para a sua própria conta, vale no próximo login." : ""}`);
}

function initPermissoes() {
  const card = prmEl("prmCard");
  if (!card) return;
  card.addEventListener("change", prmAoMudar);
  card.addEventListener("click", (e) => {
    const b = e.target.closest("[data-prmescolher]");
    if (b) usrAbrirAcesso(b.dataset.prmescolher);
  });
  prmEl("prmBusca").addEventListener("input", (e) => { prmUi.busca = e.target.value; prmRender(); });
  prmEl("prmSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-prmseg]");
    if (!b) return;
    prmUi.seg = b.dataset.prmseg;
    document.querySelectorAll("#prmSeg button").forEach(x => x.classList.toggle("on", x === b));
    prmRender();
  });
  prmEl("prmSalvar").addEventListener("click", prmSalvar);
  prmEl("prmDescartar").addEventListener("click", prmDescartar);
}
