/* Administração > Listas e opções (só administrador). Primeira lista: status do Estoque Previsto, uma lista só para o
   Varejo, o Sem Venda e o portal do representante.
   Banco: sql/listas_opcoes.sql (tabela listas_opcoes e as funções previsto_status_em_uso, renomear_previsto_status e
   reordenar_previsto_status). A lista em si (PREVISTO_OPCOES, cores, colunas dos quadros) é montada pelo app.js
   (previstoStatusAplicar); aqui fica só a tela de edição. Carrega ANTES do app.js e usa funções dele em tempo de execução. */

const lstUi = { uso: {}, semBanco: false, sortable: null, renomeando: null, previa: null, ocupado: false };

const lstEl = id => document.getElementById(id);

// o nome como o banco guarda: sem espaço sobrando e em maiúsculas
function lstNomeNormalizado(s) {
  return String(s || "").trim().replace(/\s+/g, " ").toUpperCase();
}

// a linha nova entra depois da última "a caminho" (os fixos ficam sempre no fim)
function lstProximaOrdem(opcoes) {
  const ordens = opcoes.filter(o => !o.fixo).map(o => o.ordem);
  return (ordens.length ? Math.max(...ordens) : 0) + 10;
}

// sobra outro status ativo (fora os fixos) para oferecer em processo novo?
function lstPodeDesativar(opcoes, valor) {
  return opcoes.some(o => !o.fixo && o.ativo && o.valor !== valor);
}

// motivo pelo qual o nome não serve (ou "" se está bom): vazio, longo demais ou já existente
function lstProblemaNoNome(opcoes, nome, valorAtual) {
  if (!nome) return "Digite o nome.";
  if (nome.length > 60) return "O nome pode ter até 60 caracteres.";
  if (valorAtual && nome === valorAtual) return "O nome novo é igual ao atual.";
  if (opcoes.some(o => o.valor === nome)) return `Já existe um status chamado "${nome}".`;
  return "";
}

function lstMostrarErro(txt) {
  const e = lstEl("lstErro");
  if (!e) return;
  e.style.display = txt ? "" : "none";
  e.textContent = txt || "";
}

// Lê a lista e quantos processos usam cada status, e monta as listas do sistema (colunas, cores, seletores).
// Sem a tabela no banco (SQL não rodado) a tela mostra a lista padrão do código, só para leitura.
async function lstCarregar() {
  const [lst, uso] = await Promise.all([
    sb.from("listas_opcoes").select("valor, ordem, ativo, cor, fixo, extra").eq("lista", "previsto_status").then(r => r, () => ({ data: null, error: true })),
    sb.rpc("previsto_status_em_uso").then(r => r, () => ({ data: null, error: true }))
  ]);
  lstUi.semBanco = !!lst.error || !Array.isArray(lst.data) || !lst.data.some(l => l.valor === "FINALIZADO");
  lstUi.uso = {};
  if (!uso.error && Array.isArray(uso.data)) uso.data.forEach(r => { lstUi.uso[r.valor] = { varejo: Number(r.varejo) || 0, sem_venda: Number(r.sem_venda) || 0 }; });
  const emUso = chave => new Set(Object.keys(lstUi.uso).filter(k => lstUi.uso[k][chave] > 0));
  previstoStatusAplicar(lstUi.semBanco ? null : lst.data, emUso("varejo"), emUso("sem_venda"));
  previstoRemontarQuadros(); // cor, ordem ou nome podem ter mudado: os quadros refazem as colunas no próximo render
}

function lstTextoUso(valor) {
  const u = lstUi.uso[valor];
  if (!u || (!u.varejo && !u.sem_venda)) return '<span class="muted">Nenhum processo</span>';
  const partes = [];
  if (u.varejo) partes.push(`${u.varejo} no Varejo`);
  if (u.sem_venda) partes.push(`${u.sem_venda} no Sem Venda`);
  return escapeHtml(partes.join(" · "));
}

function lstLinhaHtml(o, travado) {
  const pal = PREVISTO_PALETA[o.cor] || PREVISTO_PALETA.cinza;
  const bolinha = `<span class="lst-bolinha" style="background:${pal.accent}"></span>`;
  const nome = `<b>${escapeHtml(o.valor)}</b>` + (o.fixo ? ` <span class="lst-selo" title="O banco usa este nome: não pode ser mudado">Fixo</span>` : "")
    + (o.soSemVenda ? ` <span class="lst-selo">Só Sem Venda</span>` : "") + (!o.ativo ? ` <span class="lst-selo lst-selo-off">Desativado</span>` : "");
  if (o.fixo) {
    return `<tr class="lst-fixo" data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"></td><td>${nome}</td><td><div class="lst-cor-caixa">${bolinha}${escapeHtml(pal.rotulo)}</div></td><td>${lstTextoUso(o.valor)}</td><td class="muted">Sempre</td><td></td></tr>`;
  }
  const opcoesCor = PREVISTO_CORES_ESCOLHA.map(k => `<option value="${k}"${k === o.cor ? " selected" : ""}>${escapeHtml(PREVISTO_PALETA[k].rotulo)}</option>`).join("");
  const dis = travado ? " disabled" : "";
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td>${nome}</td>`
    + `<td><div class="lst-cor-caixa">${bolinha}<select class="lst-cor" data-lstcor="${escapeAttr(o.valor)}" aria-label="Cor de ${escapeAttr(o.valor)}"${dis}>${opcoesCor}</select></div></td>`
    + `<td>${lstTextoUso(o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lstativo="${escapeAttr(o.valor)}" aria-label="Oferecer ${escapeAttr(o.valor)} em processos novos"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lstren="${escapeAttr(o.valor)}"${dis}>Renomear</button></td></tr>`;
}

function lstRender() {
  const travado = lstUi.semBanco;
  lstMostrarErro(travado ? "A lista ainda não está no banco: rode sql/listas_opcoes.sql no Supabase para poder editar. Enquanto isso o sistema usa a lista padrão." : "");
  lstEl("lstStatusTbody").innerHTML = PREVISTO_OPCOES.filter(o => !o.fixo).map(o => lstLinhaHtml(o, travado)).join("");
  lstEl("lstStatusFixos").innerHTML = PREVISTO_OPCOES.filter(o => o.fixo).map(o => lstLinhaHtml(o, travado)).join("");
  lstEl("lstNovaCor").innerHTML = PREVISTO_CORES_ESCOLHA.map(k => `<option value="${k}">${escapeHtml(PREVISTO_PALETA[k].rotulo)}</option>`).join("");
  lstEl("lstNovoNome").disabled = travado;
  lstEl("lstNovaCor").disabled = travado;
  lstEl("lstBtnAdicionar").disabled = travado;

  if (lstUi.sortable) { lstUi.sortable.destroy(); lstUi.sortable = null; }
  if (!travado && typeof Sortable !== "undefined") {
    lstUi.sortable = Sortable.create(lstEl("lstStatusTbody"), { handle: ".lst-alca", animation: 150, onEnd: lstAoReordenar });
  }
}

// chamado quando a seção abre (usuarios.js, admAplicarSecao) e depois de cada mudança
async function listasAoAbrir() {
  await lstCarregar();
  lstRender();
}

async function lstDepoisDeMudar(mensagem) {
  await lstCarregar();
  lstRender();
  if (mensagem) toast(mensagem);
}

async function lstAoReordenar() {
  const valores = [...lstEl("lstStatusTbody").querySelectorAll("tr")].map(tr => tr.dataset.valor);
  const { error } = await sb.rpc("reordenar_previsto_status", { p_valores: valores });
  if (error) { toast("Erro ao reordenar: " + error.message); await listasAoAbrir(); return; }
  await lstDepoisDeMudar("Ordem salva.");
}

async function lstAoMudarAtivo(valor, ativo) {
  if (!ativo && !lstPodeDesativar(PREVISTO_OPCOES, valor)) {
    toast("Deixe pelo menos um status ativo para processos novos.");
    await listasAoAbrir();
    return;
  }
  const { error } = await sb.from("listas_opcoes").update({ ativo }).eq("lista", "previsto_status").eq("valor", valor);
  if (error) { toast("Erro ao salvar: " + error.message); await listasAoAbrir(); return; }
  await lstDepoisDeMudar(ativo ? `${valor} volta a ser oferecido em processos novos.` : `${valor} não é mais oferecido em processos novos.`);
}

async function lstAoMudarCor(valor, cor) {
  const { error } = await sb.from("listas_opcoes").update({ cor }).eq("lista", "previsto_status").eq("valor", valor);
  if (error) { toast("Erro ao salvar: " + error.message); await listasAoAbrir(); return; }
  await lstDepoisDeMudar("Cor salva.");
}

async function lstAoAdicionar(e) {
  e.preventDefault();
  if (lstUi.ocupado) return;
  const nome = lstNomeNormalizado(lstEl("lstNovoNome").value);
  const problema = lstProblemaNoNome(PREVISTO_OPCOES, nome, "");
  if (problema) { toast(problema); return; }
  lstUi.ocupado = true;
  try {
    const { error } = await sb.from("listas_opcoes").insert({
      lista: "previsto_status", valor: nome, ordem: lstProximaOrdem(PREVISTO_OPCOES), ativo: true, cor: lstEl("lstNovaCor").value, fixo: false, extra: {}
    });
    if (error) { toast("Erro ao adicionar: " + error.message); return; }
    lstEl("lstNovoNome").value = "";
    await lstDepoisDeMudar(`${nome} adicionado. Entra como a última coluna antes de FINALIZADO.`);
  } finally { lstUi.ocupado = false; }
}

/* ---- renomear com prévia: o banco atualiza os processos dos dois sistemas junto ---- */

function lstAbrirRenomear(valor) {
  lstUi.renomeando = valor;
  lstUi.previa = null;
  lstEl("lstRenSub").textContent = `Status atual: ${valor}`;
  lstEl("lstRenNome").value = valor;
  lstEl("lstRenPrevia").style.display = "none";
  lstEl("lstRenErro").style.display = "none";
  lstEl("lstRenConfirmar").disabled = true;
  lstEl("lstRenConfirmar").textContent = "Renomear";
  lstEl("lstRenOverlay").classList.add("show");
  lstEl("lstRenNome").focus();
  lstEl("lstRenNome").select();
}

function lstFecharRenomear() {
  lstEl("lstRenOverlay").classList.remove("show");
  lstUi.renomeando = null;
  lstUi.previa = null;
}

function lstErroRenomear(txt) {
  const e = lstEl("lstRenErro");
  e.style.display = txt ? "" : "none";
  e.textContent = txt || "";
}

// o texto da prévia: quantos processos mudam de nome
function lstTextoPrevia(de, para, varejo, semVenda) {
  const total = varejo + semVenda;
  if (!total) return `Nenhum processo usa <b>${escapeHtml(de)}</b> agora. Só o nome na lista muda para <b>${escapeHtml(para)}</b>.`;
  const partes = [];
  if (varejo) partes.push(`<b>${varejo} ${varejo === 1 ? "processo" : "processos"} do Varejo</b>`);
  if (semVenda) partes.push(`<b>${semVenda} ${semVenda === 1 ? "processo" : "processos"} do Sem Venda</b>`);
  return `${partes.join(" e ")} passam de <b>${escapeHtml(de)}</b> para <b>${escapeHtml(para)}</b>. O portal do representante também passa a mostrar o nome novo.`;
}

async function lstVerPrevia() {
  if (lstUi.ocupado || !lstUi.renomeando) return;
  const de = lstUi.renomeando;
  const para = lstNomeNormalizado(lstEl("lstRenNome").value);
  const problema = lstProblemaNoNome(PREVISTO_OPCOES, para, de);
  if (problema) { lstErroRenomear(problema); return; }
  lstErroRenomear("");
  lstUi.ocupado = true;
  try {
    const { data, error } = await sb.rpc("renomear_previsto_status", { p_de: de, p_para: para, p_confirmar: false });
    if (error) { lstErroRenomear(error.message); return; }
    const varejo = Number(data && data.varejo) || 0, semVenda = Number(data && data.sem_venda) || 0;
    lstUi.previa = { de, para, total: varejo + semVenda };
    const caixa = lstEl("lstRenPrevia");
    caixa.innerHTML = lstTextoPrevia(de, para, varejo, semVenda);
    caixa.style.display = "";
    const btn = lstEl("lstRenConfirmar");
    btn.disabled = false;
    btn.textContent = lstUi.previa.total ? `Renomear e atualizar ${lstUi.previa.total} ${lstUi.previa.total === 1 ? "processo" : "processos"}` : "Renomear";
  } finally { lstUi.ocupado = false; }
}

// O banco renomeou os processos, mas os que já estão carregados nesta tela ficam com o nome velho (somem do quadro) e com a
// data de alteração velha (a próxima edição daria falso "alterado por outra pessoa"). Recarrega os dois sistemas.
async function lstRecarregarProcessos() {
  try {
    const { data, error } = await sb.from("previsoes").select("*");
    if (!error && Array.isArray(data)) state.previsoes = data.map(previstoFromRow);
  } catch (_) { /* a tela mostra a lista velha até recarregar a página */ }
  try { if (typeof svCarregarDados === "function") await svCarregarDados(true); } catch (_) { /* idem */ }
}

async function lstConfirmarRenomear() {
  const p = lstUi.previa;
  if (lstUi.ocupado || !p) return;
  lstUi.ocupado = true;
  lstEl("lstRenConfirmar").disabled = true;
  try {
    const { data, error } = await sb.rpc("renomear_previsto_status", { p_de: p.de, p_para: p.para, p_confirmar: true });
    if (error) { lstErroRenomear(error.message); lstEl("lstRenConfirmar").disabled = false; return; }
    lstFecharRenomear();
    await lstRecarregarProcessos();
    const atualizados = (Number(data && data.varejo) || 0) + (Number(data && data.sem_venda) || 0);
    await lstDepoisDeMudar(atualizados ? `Renomeado. ${atualizados} ${atualizados === 1 ? "processo atualizado" : "processos atualizados"}.` : "Renomeado.");
  } finally { lstUi.ocupado = false; }
}

function initListasOpcoes() {
  if (!lstEl("listasCard")) return;
  lstEl("lstStatusForm").addEventListener("submit", lstAoAdicionar);
  lstEl("listasCard").addEventListener("change", (e) => {
    const sw = e.target.closest("[data-lstativo]");
    if (sw) { lstAoMudarAtivo(sw.dataset.lstativo, sw.checked); return; }
    const cor = e.target.closest("[data-lstcor]");
    if (cor) lstAoMudarCor(cor.dataset.lstcor, cor.value);
  });
  lstEl("listasCard").addEventListener("click", (e) => {
    const ren = e.target.closest("[data-lstren]");
    if (ren && !ren.disabled) lstAbrirRenomear(ren.dataset.lstren);
  });
  lstEl("lstRenNome").addEventListener("input", () => {
    // mudou o nome depois da prévia: a prévia deixa de valer
    lstUi.previa = null;
    lstEl("lstRenPrevia").style.display = "none";
    lstEl("lstRenConfirmar").disabled = true;
    lstEl("lstRenConfirmar").textContent = "Renomear";
    lstErroRenomear("");
  });
  lstEl("lstRenNome").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); lstVerPrevia(); } });
  lstEl("lstRenVerPrevia").addEventListener("click", lstVerPrevia);
  lstEl("lstRenConfirmar").addEventListener("click", lstConfirmarRenomear);
  lstEl("lstRenCancelar").addEventListener("click", lstFecharRenomear);
  lstEl("lstRenFechar").addEventListener("click", lstFecharRenomear);
}
