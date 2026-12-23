/* ---------------- Administração: usuários e acessos ---------------- */
/* Matriz "quem acessa o quê", janela "Novo usuário" (cria o login pela função admin-usuarios do Supabase, que fica
   no servidor e confere se quem chamou é administrador), liberação de logins que ainda não têm acesso e a página
   "Acesso de uma pessoa". Carrega antes do app.js; usa os helpers dele (sb, toast, confirmModal, escapeHtml,
   escapeAttr, computeUserInitials, setView, ADMIN_VIEW_DEFS, currentUser, currentUserIsAdmin), que só são
   resolvidos na hora da chamada. Mockup aprovado: https://claude.ai/artifact/7NzQ2965jvsAbCziz9FjEv */

const USR_FUNCAO = "admin-usuarios";
const USR_TELAS_FINANCEIRO = ["faturamento", "limitecredito", "contasreceber", "comissoes", "historicocredito", "fluxocaixa"];
const USR_PAPEL_VAREJO = { editor: "Editor", viewer: "Somente leitura", representante: "Representante (portal)" };
const USR_PAPEL_CRM = { executivo: "Executivo", financeiro: "Financeiro", gestao: "Gestão", admin: "Administrador", representante: "Representante" };
const USR_SISTEMA = { atacado: "Atacado", encomenda: "Encomenda" };

// tipos de pneu que um representante pode ver no portal (user_roles.tipos_pneu_liberados, sql/rep_tipos_pneu.sql).
// null = todos; as chaves são as mesmas das categorias dos produtos (CATEGORIA_LABEL do app.js)
const USR_TIPOS_PNEU = [
  { k: "PASSEIO", n: "Passeio", d: "Carro, SUV e utilitário leve" },
  { k: "CARGAS_TBR", n: "Cargas/TBR", d: "Caminhão e ônibus" },
  { k: "AGRICOLA_FLORESTAL", n: "Agrícola/Florestal", d: "Trator, implemento, florestal" },
  { k: "OUTRO", n: "Outro", d: "Moto, OTR, remold e sem classificação" }
];

// telas do Sem Venda e do CRM que a pessoa pode abrir (user_roles.telas_sem_venda / telas_crm, sql/acesso_telas_sem_venda_crm.sql). Lista nula = todas.
const USR_TELAS_SV = [
  { key: "sv-dashboard", label: "Dashboard" }, { key: "sv-estoque", label: "Estoque" }, { key: "sv-previsto", label: "Estoque Previsto" },
  { key: "sv-produtos", label: "Produtos" }, { key: "sv-catalogo", label: "Catálogo" }, { key: "sv-clientes", label: "Clientes" },
  { key: "sv-reserva", label: "Reserva" }, { key: "sv-relatoriopreco", label: "Propostas" }, { key: "sv-armazenagem", label: "Armazenagem" },
  { key: "sv-relatorios", label: "Relatórios" }
];
const USR_TELAS_CRM = [
  { key: "crm-hoje", label: "Hoje" }, { key: "crm-clientes", label: "Clientes" }, { key: "crm-fornecedores", label: "Fornecedores" },
  { key: "crm-ligacoes", label: "Ligações" }, { key: "crm-desempenho", label: "Ligações e desempenho" }, { key: "crm-dashboard", label: "Dashboard" },
  { key: "crm-faturamento", label: "Faturamento" }, { key: "crm-relatorio", label: "Relatório de comissão" }, { key: "crm-metas", label: "Metas e comissões" }
];
const USR_TELAS_EXTRA = { telas_sem_venda: { defs: USR_TELAS_SV, nome: "Sem Venda" }, telas_crm: { defs: USR_TELAS_CRM, nome: "CRM" } };

const USR_BASE = {
  telas_sem_venda: null, telas_crm: null,
  tipos_pneu_liberados: null,
  role: "editor", is_admin: false, pode_autorizar_gerencia: false, pode_exportar_backup: false, pode_acessar_sem_venda: false,
  pode_acessar_portal_representante: false, pode_reservar_processos: false, pode_dividir_pagamento: false, conta_teste: false, pode_transferir_estoque: false, pode_acessar_varejo: true, crm_papel: null, crm_representante: null, crm_sistema: null, crm_sistemas: [], crm_tem_carteira: false, visible_views: null
};

// Perfis prontos da janela "Novo usuário". Executivo entra no Torun só com o Dashboard (visible_views = ["dashboard"]).
const USR_PERFIS = [
  { id: "exec-atacado", nome: "Executivo de Atacado", desc: "Vê só a própria carteira do Atacado e registra as ligações dela.",
    valores: { ...USR_BASE, pode_acessar_varejo: false, crm_papel: "executivo", crm_sistema: "atacado", crm_sistemas: ["atacado"], visible_views: ["dashboard"] } },
  { id: "exec-encomenda", nome: "Executivo de Encomenda", desc: "Vê só a própria carteira da Encomenda e registra as ligações dela.",
    valores: { ...USR_BASE, pode_acessar_varejo: false, crm_papel: "executivo", crm_sistema: "encomenda", crm_sistemas: ["encomenda"], visible_views: ["dashboard"] } },
  { id: "exec-ambos", nome: "Executivo de Atacado e Encomenda", desc: "Vê só as próprias carteiras do Atacado e da Encomenda e troca entre os dois sistemas.",
    valores: { ...USR_BASE, pode_acessar_varejo: false, crm_papel: "executivo", crm_sistema: "atacado", crm_sistemas: ["atacado", "encomenda"], visible_views: ["dashboard"] } },
  { id: "financeiro", nome: "Financeiro", desc: "Telas do Financeiro no Torun e leitura das carteiras do Atacado e da Encomenda.",
    valores: { ...USR_BASE, crm_papel: "financeiro", visible_views: USR_TELAS_FINANCEIRO.slice() } },
  { id: "gestao", nome: "Gestão / Direção", desc: "Lê tudo no Atacado e na Encomenda e redistribui as carteiras.",
    valores: { ...USR_BASE, pode_acessar_varejo: false, crm_papel: "gestao" } },
  { id: "varejo", nome: "Torun (Varejo)", desc: "Painel do dia a dia, como Editor, com todas as telas.",
    valores: { ...USR_BASE } },
  { id: "leitura", nome: "Somente leitura", desc: "Vê o Torun, mas não grava nada.",
    valores: { ...USR_BASE, role: "viewer" } }
];

const usrState = { lista: [], pendentes: [], aviso: "", carregou: false, carregando: false };
const usrUi = { acessoId: null, form: null, original: null, avancadoAberto: false, aba: "geral", novoModo: "criar", novoPendente: null, novoPerfil: "exec-atacado", novoSalvando: false, salvando: false, senhaSalvando: false };

/* ---------------- leitura de um acesso ---------------- */

function usrColunas() {
  return usrState.lista.length ? new Set(Object.keys(usrState.lista[0])) : new Set();
}

// os campos que a tela administra, a partir de uma linha de user_roles (ou de um perfil pronto)
function usrValoresDe(row) {
  const v = { ...USR_BASE };
  Object.keys(USR_BASE).forEach(k => { if (row[k] !== undefined && row[k] !== null) v[k] = row[k]; });
  v.crm_papel = row.crm_papel || null;
  // executivo pode ter um sistema ou os dois: a lista nova, ou o sistema único de antes
  const lista = Array.isArray(row.crm_sistemas) ? row.crm_sistemas : (row.crm_sistema ? [row.crm_sistema] : []);
  v.crm_representante = row.crm_representante || null;
  v.crm_sistemas = v.crm_papel === "executivo" || v.crm_representante ? Object.keys(USR_SISTEMA).filter(k => lista.includes(k)) : [];
  v.crm_sistema = v.crm_sistemas[0] || null;
  // carteira própria só existe para a gestão (administrador sem papel conta como gestão)
  v.crm_tem_carteira = (v.crm_papel === "gestao" || v.crm_papel === "admin" || (!v.crm_papel && v.is_admin)) && row.crm_tem_carteira === true;
  v.visible_views = Array.isArray(row.visible_views) ? row.visible_views.slice() : null;
  Object.keys(USR_TELAS_EXTRA).forEach(campo => {
    const defs = USR_TELAS_EXTRA[campo].defs;
    const marcadas = Array.isArray(row[campo]) ? defs.map(d => d.key).filter(k => row[campo].includes(k)) : null;
    v[campo] = marcadas && marcadas.length < defs.length ? marcadas : null;
  });
  // lista nula (ou com todos os tipos) = sem restrição
  const tipos = Array.isArray(row.tipos_pneu_liberados) ? USR_TIPOS_PNEU.map(t => t.k).filter(k => row.tipos_pneu_liberados.includes(k)) : null;
  v.tipos_pneu_liberados = tipos && tipos.length < USR_TIPOS_PNEU.length ? tipos : null;
  return v;
}

function usrTextoTelas(vv) {
  if (vv === null || vv === undefined) return "todas as telas";
  if (vv.length === 0 || (vv.length === 1 && vv[0] === "dashboard")) return "só o Dashboard";
  return `${vv.length} ${vv.length === 1 ? "tela" : "telas"}`;
}

// o que a pessoa enxerga em cada sistema. Administrador sem papel no CRM conta como gestão (mesma regra do banco).
function usrAcessosDe(v) {
  // login de representante: sem papel no CRM, só o painel dele no sistema marcado
  if (v.crm_representante && !v.crm_papel) {
    return { varejo: { papel: v.role, telas: usrTextoTelas(v.visible_views) }, semvenda: false,
      atacado: v.crm_sistemas.includes("atacado") ? "representante" : null, encomenda: v.crm_sistemas.includes("encomenda") ? "representante" : null };
  }
  const papel = v.crm_papel || (v.is_admin ? "gestao" : null);
  const nosDois = papel && papel !== "executivo";
  return {
    varejo: { papel: v.role, telas: usrTextoTelas(v.visible_views) },
    semvenda: !!v.is_admin || !!v.pode_acessar_sem_venda,
    atacado: papel && (nosDois || v.crm_sistemas.includes("atacado")) ? papel : null,
    encomenda: papel && (nosDois || v.crm_sistemas.includes("encomenda")) ? papel : null
  };
}

function usrTextoCrm(papel, sistemas, representante) {
  if (representante && !papel) return `Representante ${representante} (${(sistemas || []).map(k => USR_SISTEMA[k]).join(" e ") || "?"})`;
  if (!papel) return "sem acesso";
  return papel === "executivo" ? `Executivo (${(sistemas || []).map(k => USR_SISTEMA[k]).join(" e ") || "?"})` : (papel === "gestao" ? "Gestão / Direção" : papel === "admin" ? "Administrador" : "Financeiro");
}

function usrTextoTipos(lista) {
  if (lista === null || lista === undefined) return "todos os tipos";
  if (!lista.length) return "nenhum tipo";
  return lista.map(k => (USR_TIPOS_PNEU.find(t => t.k === k) || { n: k }).n).join(", ");
}

// cartão "Tipos de pneu liberados" (só para quem usa o portal do representante e se o banco já tem a coluna)
// caixinhas de telas do Sem Venda / do CRM (mesmo desenho das telas do Torun)
function usrBlocoTelas(f, colunas, campo) {
  if (!colunas.has(campo)) return "";
  const { defs, nome } = USR_TELAS_EXTRA[campo];
  const marcadas = f[campo] === null ? defs.map(d => d.key) : f[campo];
  const topo = `<div class="usr-tela-topo"><span class="usr-conta">${usrTextoTelasExtra(campo, f[campo])}</span><button type="button" data-usrtelasextra="${campo}">Marcar todas</button></div>`;
  const caixas = `<div class="usr-cols">${defs.map(d => `<label class="${marcadas.includes(d.key) ? "on" : ""}"><input type="checkbox" data-usrtelaextra="${campo}" data-usrtelakey="${d.key}" ${marcadas.includes(d.key) ? "checked" : ""}>${escapeHtml(d.label)}</label>`).join("")}</div>`;
  return usrCfg("Telas liberadas", campo === "telas_crm" ? "Só escondem telas que o papel já permitiria (o executivo, por exemplo, só vê a própria carteira)." : "Marque só as que essa pessoa precisa.", topo + caixas);
}

function usrTextoTelasExtra(campo, lista) {
  if (lista === null || lista === undefined) return "todas as telas";
  return `${lista.length} de ${USR_TELAS_EXTRA[campo].defs.length} telas`;
}

// Sem nenhuma categoria de pneu, o banco esconde produtos, estoque e movimentações de TODAS as telas do Varejo. Para quem só usa o
// portal do representante (papel Representante ou Varejo desligado) é o esperado; para quem entra no Varejo (funcionário) não.
function usrZeraEstoqueDoVarejo(f) {
  return Array.isArray(f.tipos_pneu_liberados) && f.tipos_pneu_liberados.length === 0 && f.pode_acessar_varejo !== false && f.role !== "representante";
}

function usrCartaoTiposPneu(f, colunas) {
  if (!colunas.has("tipos_pneu_liberados") || !(f.role === "representante" || f.pode_acessar_portal_representante)) return "";
  const marcados = f.tipos_pneu_liberados === null ? USR_TIPOS_PNEU.map(t => t.k) : f.tipos_pneu_liberados;
  const aviso = usrZeraEstoqueDoVarejo(f) ? "Atenção: esta pessoa tem acesso ao Varejo. Sem nenhum tipo marcado ela não vê produtos, estoque nem movimentações em nenhuma tela. Para funcionário interno use “Todos”."
    : marcados.length === 0 ? "Nenhum tipo marcado: a pessoa entra no portal e não vê nenhum pneu. Marque pelo menos um tipo ou use “Todos”."
    : marcados.length === USR_TIPOS_PNEU.length ? "Todos os tipos liberados (sem restrição)."
    : `${marcados.length} de ${USR_TIPOS_PNEU.length} tipos liberados. Os outros não aparecem em lugar nenhum do portal.`;
  return usrCfg("Tipos de pneu no portal", "Só os tipos marcados aparecem no catálogo, na busca de medida e no pedido deste representante. Pedidos já feitos continuam aparecendo.",
    `<div class="usr-tela-topo"><span class="usr-conta">${escapeHtml(aviso)}</span><button type="button" data-usrtipos="todos">Todos</button><button type="button" data-usrtipos="nenhum">Nenhum</button></div>
    <div class="usr-cols usr-cols-2">${USR_TIPOS_PNEU.map(t => `<label class="${marcados.includes(t.k) ? "on" : ""}" title="${escapeAttr(t.d)}"><input type="checkbox" data-usrtipo="${t.k}" ${marcados.includes(t.k) ? "checked" : ""}>${escapeHtml(t.n)}</label>`).join("")}</div>`);
}

function usrSelo(classe, texto) {
  return `<span class="usr-selo ${classe}">${escapeHtml(texto)}</span>`;
}

function usrSeloCrm(papel, comCarteira) {
  if (!papel) return `<span class="muted">—</span>`;
  return usrSelo({ executivo: "exe", financeiro: "fin", gestao: "ges", admin: "admcrm", representante: "exe" }[papel], USR_PAPEL_CRM[papel] + ((papel === "gestao" || papel === "admin") && comCarteira ? " + carteira" : ""));
}

/* ---------------- carga e chamada da função ---------------- */

// Chama a função do Supabase. Devolve { dados } ou { erro, naoPublicada }.
async function usrChamarFuncao(corpo) {
  let resposta;
  try { resposta = await sb.functions.invoke(USR_FUNCAO, { body: corpo }); } catch (e) { resposta = { data: null, error: e }; }
  const { data, error } = resposta;
  if (!error) return data && data.erro ? { erro: data.erro } : { dados: data };
  let status = 0, mensagem = "";
  try {
    if (error.context && typeof error.context.json === "function") {
      status = error.context.status;
      const j = await error.context.json();
      if (j && j.erro) mensagem = j.erro;
    }
  } catch (e) { /* corpo que não é JSON: cai nas mensagens abaixo */ }
  if (mensagem) return { erro: mensagem };
  if (status === 404 || error.name === "FunctionsFetchError") {
    return { erro: "A função admin-usuarios ainda não foi publicada no Supabase (passo a passo em supabase/functions/admin-usuarios/LEIAME.md).", naoPublicada: true };
  }
  return { erro: "Erro ao chamar a função do Supabase: " + (error.message || status) };
}

// representantes cadastrados no CRM (tipo Representante), para ligar o login de um representante ao cadastro dele
async function usrCarregarRepresentantes() {
  usrState.carregandoRep = true;
  try {
    const { data, error } = await sb.from("crm_clientes").select("nome").eq("tipo", "representante").order("nome");
    usrState.representantes = error ? [] : (data || []).map(x => x.nome);
  } finally {
    usrState.carregandoRep = false;
  }
  if (usrUi.form) usrRenderAcesso();
}

async function usrCarregar() {
  if (usrState.carregando) return;
  usrState.carregando = true;
  try {
    const { data, error } = await sb.from("user_roles").select("*").order("email");
    if (error) { toast("Erro ao carregar usuários: " + error.message); return; }
    usrState.lista = data || [];
    usrState.carregou = true;
    usrRenderLista();
    // logins sem acesso: vêm da função (só ela enxerga os logins do Supabase); sem a função, a lista segue normal
    const r = await usrChamarFuncao({ acao: "pendentes" });
    usrState.pendentes = r.dados && Array.isArray(r.dados.pendentes) ? r.dados.pendentes : [];
    usrState.aviso = r.erro && r.naoPublicada ? "Aviso: a função admin-usuarios ainda não foi publicada no Supabase, então não dá para criar usuário pela tela nem ver logins sem acesso." : "";
    usrRenderLista();
  } finally {
    usrState.carregando = false;
  }
}

// chamado pelo setView() quando a tela Administração abre
function usrAoAbrirAdministracao() {
  if (document.getElementById("usrTbody")) usrCarregar();
  admAplicarSecao();
}

/* ---------------- Administração como sistema: seções, resumo e categorias por representante ---------------- */

const ADM_SECOES = {
  usu: { titulo: "Usuários e acessos", sub: "Quem entra em cada sistema e com qual papel. Edite uma pessoa para mudar o que ela vê." },
  rep: { titulo: "Representantes e pneus", sub: "Escolha quais categorias de pneu cada representante enxerga no portal: catálogo, estoque e pedido." },
  cfg: { titulo: "Configurações do site", sub: "Ajustes gerais do sistema." },
  listas: { titulo: "Listas e opções", sub: "Status do Estoque Previsto, regiões e condições do Catálogo, armazéns e formas de pagamento do Sem Venda, e motivos de declínio e de negação de crédito. Item em uso não some: desative e ele deixa de ser oferecido para registros novos." },
  sv: { titulo: "Cadastros do Sem Venda", sub: "Listas usadas nas reservas e vendas: vendedores internos, representantes sem login e transportadoras." },
  online: { titulo: "Quem está online", sub: "Quem está com o sistema aberto agora, em qual sistema e tela. Dá pra mandar um aviso só para uma pessoa." },
  eq: { titulo: "Equipes de representantes", sub: "Monte a equipe de um representante principal com os pré-postos dele. O principal passa a ver o que os pré-postos fazem; o pré-posto não vê nada do principal." },
  perm: { titulo: "Telas e permissões", sub: "Todas as pessoas lado a lado: quem acessa cada sistema e o que cada uma pode fazer. Marque e desmarque à vontade; nada vale até clicar em Salvar." },
  aviso: { titulo: "Aviso geral", sub: "Avisa na hora quem está com o sistema aberto, por exemplo que houve uma atualização e é preciso recarregar a página." }
};
const admUi = { secao: "usu", svTab: "vend", lstTab: "previsto_status", seg: "" };

function admAplicarSecao() {
  const sec = ADM_SECOES[admUi.secao] ? admUi.secao : "usu";
  document.querySelectorAll("#view-administracao [data-admsec]").forEach(el => { el.style.display = el.dataset.admsec === sec ? "" : "none"; });
  document.querySelectorAll("#navAdmin [data-admsec]").forEach(b => b.classList.toggle("active", b.dataset.admsec === sec));
  const t = document.getElementById("admTitulo"), sub = document.getElementById("admSub"), c = document.getElementById("admCrumb");
  if (t) t.textContent = ADM_SECOES[sec].titulo;
  if (sub) sub.textContent = ADM_SECOES[sec].sub;
  if (c) c.textContent = "Administração / " + ADM_SECOES[sec].titulo;
  // Sem Venda: um cadastro por vez, escolhido nas abas
  if (sec === "sv") {
    document.querySelectorAll("#view-administracao [data-svtab]").forEach(el => {
      if (el.tagName === "BUTTON") el.classList.toggle("on", el.dataset.svtab === admUi.svTab);
      else el.style.display = el.dataset.svtab === admUi.svTab ? "" : "none";
    });
  }
  // Listas e opções: uma lista por vez, escolhida nas abas
  if (sec === "listas") {
    document.querySelectorAll("#view-administracao [data-lsttab]").forEach(el => {
      if (el.tagName === "BUTTON") el.classList.toggle("on", el.dataset.lsttab === admUi.lstTab);
      else el.style.display = el.dataset.lsttab === admUi.lstTab ? "" : "none";
    });
  }
  if (sec === "rep") admRenderMatriz();
  if (sec === "perm" && typeof prmAoAbrir === "function") prmAoAbrir();
  if (sec === "eq") admEqAbrir();
  if (sec === "cfg") cfgHistoricoCarregar();
  if (sec === "listas" && typeof listasAoAbrir === "function") listasAoAbrir();
  if (sec === "aviso" && typeof avisosAdminAbrir === "function") avisosAdminAbrir();
  if (sec === "online" && typeof avisosOnlineAbrir === "function") avisosOnlineAbrir();
}

/* ---------------- Configurações do site: histórico de quem mudou cada ajuste ---------------- */

// o nome da coluna em configuracoes_site vira o texto que a pessoa conhece (colunas que não estão aqui aparecem pelo nome da coluna)
const CFG_ROTULOS = {
  estoque_baixo_limite: "Estoque baixo no Varejo",
  sv_estoque_baixo_limite: "Estoque baixo no Sem Venda",
  sv_estoque_atencao_margem: "Faixa de atenção do Sem Venda",
  proposta_validade_dias: "Validade da proposta (dias)",
  cliente_novo_horas: "Cliente aparece como novo (horas)",
  formas_sem_analise_credito: "Formas sem análise de crédito"
};

// o gatilho do banco guarda o valor como texto; lista (text[]) chega como JSON, ex.: ["PIX","DINHEIRO"]
function cfgValorHistorico(v) {
  if (v == null) return "—";
  if (/^\s*\[/.test(v)) {
    try { const l = JSON.parse(v); return Array.isArray(l) ? (l.length ? l.join(", ") : "nenhuma") : v; } catch (e) { return v; }
  }
  return v;
}

async function cfgHistoricoCarregar() {
  const corpo = document.getElementById("cfgHistTbody"), vazio = document.getElementById("cfgHistVazio");
  if (!corpo || !vazio) return;
  // erro de rede ou tabela ainda não criada (sql/configuracoes_site_regras.sql) não pode quebrar a tela de configurações
  let linhas = null, semTabela = false;
  try {
    const { data, error } = await sb.from("configuracoes_site_historico").select("campo, de, para, alterado_por, alterado_em").order("alterado_em", { ascending: false }).limit(15);
    if (!error) linhas = data || [];
    else semTabela = error.code === "42P01" || error.code === "PGRST205" || /does not exist|could not find the table|schema cache/i.test(error.message || "");
  } catch (e) { linhas = null; }
  if (linhas === null) {
    corpo.innerHTML = "";
    vazio.style.display = "";
    vazio.textContent = semTabela
      ? "O histórico começa depois de rodar sql/configuracoes_site_regras.sql no Supabase."
      : "Não consegui carregar o histórico agora. Abra esta tela de novo em instantes.";
    return;
  }
  const ids = [...new Set(linhas.map(l => l.alterado_por).filter(Boolean))];
  const nomes = {};
  if (ids.length) {
    try {
      const { data } = await sb.from("user_roles").select("user_id, nome, email").in("user_id", ids);
      (data || []).forEach(u => { nomes[u.user_id] = u.nome || u.email || ""; });
    } catch (e) { /* sem nome: mostra "—" */ }
  }
  if (!linhas.length) {
    corpo.innerHTML = "";
    vazio.style.display = "";
    vazio.textContent = "Nenhum ajuste mudou ainda.";
    return;
  }
  vazio.style.display = "none";
  const quando = iso => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  corpo.innerHTML = linhas.map(l => `<tr>
    <td>${escapeHtml(quando(l.alterado_em))}</td>
    <td>${escapeHtml(nomes[l.alterado_por] || "—")}</td>
    <td>${escapeHtml(CFG_ROTULOS[l.campo] || l.campo)}</td>
    <td class="cfg-de">${escapeHtml(cfgValorHistorico(l.de))}</td>
    <td><b>${escapeHtml(cfgValorHistorico(l.para))}</b></td>
  </tr>`).join("");
}

// abre uma seção da Administração (usado ao entrar no sistema e pelo menu)
function admAbrirSecao(sec) {
  admUi.secao = sec;
  setView("administracao");
}

function usrEhRepresentante(u) {
  return u.role === "representante" || u.pode_acessar_portal_representante === true;
}

function admRenderResumo() {
  const box = document.getElementById("admStats");
  if (!box) return;
  const l = usrState.lista;
  const reps = l.filter(usrEhRepresentante).length;
  const inter = l.filter(u => ["executivo", "gestao", "financeiro", "admin"].includes(u.crm_papel)).length;
  const sem = usrState.pendentes.length;
  const cel = (n, rot, alerta) => `<div class="adm-stat${alerta && n ? " al" : ""}"><span>${rot}</span><b>${n}</b></div>`;
  box.innerHTML = cel(l.length, "Usuários") + cel(reps, "Representantes") + cel(inter, "Executivos e gestão") + cel(sem, "Login sem acesso a nada", true);
}

function admTagsPneus(u) {
  if (!usrEhRepresentante(u) || !usrColunas().has("tipos_pneu_liberados")) return '<span class="muted">—</span>';
  const t = usrValoresDe(u).tipos_pneu_liberados;
  if (t === null) return '<span class="usr-tag">Todas</span>';
  if (!t.length) return '<span class="usr-tag ruim">Nenhuma liberada</span>';
  return t.map(k => `<span class="usr-tag">${escapeHtml((USR_TIPOS_PNEU.find(x => x.k === k) || { n: k }).n)}</span>`).join("");
}

function admRenderMatriz() {
  const box = document.getElementById("admMatriz");
  if (!box) return;
  const reps = usrState.lista.filter(usrEhRepresentante).sort((a, b) => (a.nome || a.email || "").localeCompare(b.nome || b.email || "", "pt-BR"));
  const vazio = document.getElementById("admMatrizVazio");
  const temColuna = usrColunas().has("tipos_pneu_liberados");
  if (vazio) { vazio.style.display = reps.length ? "none" : "block"; vazio.textContent = usrState.carregou ? "Nenhum representante cadastrado ainda." : "Carregando…"; }
  if (!temColuna && reps.length) { box.innerHTML = '<div class="note usr-aviso">O banco ainda não tem a coluna das categorias (rode sql/rep_tipos_pneu.sql no Supabase).</div>'; return; }
  const cab = `<div class="adm-m h"><div>Representante</div>${USR_TIPOS_PNEU.map(t => `<div class="c">${escapeHtml(t.n)}</div>`).join("")}<div>Situação</div></div>`;
  box.innerHTML = cab + reps.map(u => {
    const t = usrValoresDe(u).tipos_pneu_liberados;
    const marcados = t === null ? USR_TIPOS_PNEU.map(x => x.k) : t;
    const n = marcados.length;
    const sit = n === 0 ? "Não vê nenhum pneu" : n === USR_TIPOS_PNEU.length ? "Todas as categorias" : `${n} de ${USR_TIPOS_PNEU.length} categorias`;
    return `<div class="adm-m${n === 0 ? " z" : ""}">
      <div class="usr-pessoa"><div class="usr-av">${escapeHtml(usrIniciais(u.nome, u.email))}</div><div><b>${escapeHtml(u.nome || "(sem nome)")}</b><div class="muted usr-sub mono">${escapeHtml(u.email || "—")}</div></div></div>
      ${USR_TIPOS_PNEU.map(x => `<div class="c"><input class="adm-sw" type="checkbox" data-admrep="${escapeAttr(u.user_id)}" data-admtipo="${x.k}" aria-label="${escapeAttr((u.nome || u.email) + " — " + x.n)}" ${marcados.includes(x.k) ? "checked" : ""}></div>`).join("")}
      <div class="adm-sit${n === 0 ? " z" : ""}">${sit}</div></div>`;
  }).join("");
}

async function admSalvarTipos(userId, novos) {
  const row = usrState.lista.find(u => u.user_id === userId);
  if (!row) return;
  const { data, error } = await sb.from("user_roles").update({ tipos_pneu_liberados: novos }).eq("user_id", userId).select();
  if (error || !data || !data.length) { toast(error ? "Erro ao salvar: " + error.message : "Não foi possível salvar (sem permissão)."); return false; }
  Object.assign(row, data[0]);
  return true;
}

async function admMudancaMatriz(e) {
  const c = e.target.closest("[data-admrep]");
  if (!c) return;
  const row = usrState.lista.find(u => u.user_id === c.dataset.admrep);
  if (!row) return;
  const t = usrValoresDe(row).tipos_pneu_liberados;
  const atuais = t === null ? USR_TIPOS_PNEU.map(x => x.k) : t;
  const novos = USR_TIPOS_PNEU.map(x => x.k).filter(k => k === c.dataset.admtipo ? c.checked : atuais.includes(k));
  await admSalvarTipos(row.user_id, novos.length === USR_TIPOS_PNEU.length ? null : novos);
  admRenderMatriz();
  usrRenderLista();
}

async function admCliqueEmMassa(e) {
  const b = e.target.closest("[data-admrepall]");
  if (!b) return;
  const reps = usrState.lista.filter(usrEhRepresentante);
  if (!reps.length) return;
  const nenhum = b.dataset.admrepall === "nenhum";
  const ok = await confirmModal(nenhum ? "Bloquear todas as categorias?" : "Liberar todas as categorias?",
    nenhum ? `Os ${reps.length} representantes deixam de ver qualquer pneu no portal até você liberar de novo.` : `Os ${reps.length} representantes passam a ver todas as categorias de pneu.`);
  if (!ok) return;
  for (const u of reps) { if (!(await admSalvarTipos(u.user_id, nenhum ? [] : null))) break; }
  admRenderMatriz();
  usrRenderLista();
}

/* ---------------- lista (matriz) ---------------- */

function usrIniciais(nome, email) {
  return computeUserInitials(nome || email || "?");
}

function usrLinhaPessoa(u) {
  const v = usrValoresDe(u);
  const a = usrAcessosDe(v);
  const crmExiste = "crm_papel" in u;
  const celulaVarejo = v.pode_acessar_varejo === false ? '<span class="muted">sem acesso</span>' : `${usrSelo({ editor: "ed", viewer: "leit", representante: "rep" }[v.role] || "ed", USR_PAPEL_VAREJO[v.role] || v.role)}` +
    `<div class="muted usr-sub">${v.role === "representante" ? "só o portal" : usrTextoTelas(v.visible_views)}${v.pode_acessar_portal_representante && v.role !== "representante" ? " · + portal" : ""}</div>`;
  return `
    <tr>
      <td><div class="usr-pessoa"><div class="usr-av">${escapeHtml(usrIniciais(u.nome, u.email))}</div>
        <div><b>${escapeHtml(u.nome || "(sem nome)")}</b>${u.is_admin ? ' <span class="usr-selo adm">Administrador</span>' : ""}
        <div class="muted usr-sub mono">${escapeHtml(u.email || "—")}</div></div></div></td>
      <td>${celulaVarejo}</td>
      <td>${a.semvenda ? usrSelo("ok", "Liberado") : '<span class="muted">—</span>'}</td>
      <td>${crmExiste ? usrSeloCrm(a.encomenda, v.crm_tem_carteira) : '<span class="muted">—</span>'}</td>
      <td>${crmExiste ? usrSeloCrm(a.atacado, v.crm_tem_carteira) : '<span class="muted">—</span>'}</td>
      <td>${admTagsPneus(u)}</td>
      <td class="usr-acoes"><button type="button" class="btn small outline" data-usracesso="${escapeAttr(u.user_id)}">Editar acesso</button></td>
    </tr>`;
}

function usrFiltrar() {
  const busca = (document.getElementById("usrBusca").value || "").trim().toLowerCase();
  const sistema = document.getElementById("usrFiltroSistema").value;
  const papel = document.getElementById("usrFiltroPapel").value;
  return usrState.lista.filter(u => {
    const v = usrValoresDe(u);
    const a = usrAcessosDe(v);
    if (busca && !`${u.nome || ""} ${u.email || ""}`.toLowerCase().includes(busca)) return false;
    if (sistema === "semvenda" && !a.semvenda) return false;
    if (sistema === "atacado" && !a.atacado) return false;
    if (sistema === "encomenda" && !a.encomenda) return false;
    if (admUi.seg === "rep" && !usrEhRepresentante(u)) return false;
    if (admUi.seg === "int" && usrEhRepresentante(u)) return false;
    if (admUi.seg === "sem" && (v.pode_acessar_varejo !== false || a.semvenda || a.encomenda || a.atacado || usrEhRepresentante(u))) return false;
    if (papel === "admin" && !u.is_admin) return false;
    if (["executivo", "financeiro", "gestao"].includes(papel) && v.crm_papel !== papel && !(papel === "gestao" && !v.crm_papel && v.is_admin)) return false;
    return true;
  }).sort((a, b) => (a.nome || a.email || "").localeCompare(b.nome || b.email || "", "pt-BR"));
}

function usrRenderPendentes() {
  const box = document.getElementById("usrPendentes");
  const p = usrState.pendentes;
  let html = "";
  if (p.length) {
    html += p.slice(0, 3).map(x => `
      <div class="usr-pendente">
        <div class="usr-pendente-txt"><div class="usr-av usr-av-alerta">${escapeHtml(computeUserInitials(x.email.split("@")[0].replace(/[._-]+/g, " ")))}</div>
          <div><b class="mono">${escapeHtml(x.email)}</b> já tem login, mas ainda não vê nenhum sistema.</div></div>
        <button type="button" class="btn small outline" data-usrliberar="${escapeAttr(x.user_id)}">Liberar acesso</button>
      </div>`).join("");
    if (p.length > 3) html += `<div class="note">e mais ${p.length - 3} ${p.length - 3 === 1 ? "login" : "logins"} sem acesso.</div>`;
  }
  if (usrState.aviso) html += `<div class="note usr-aviso">${escapeHtml(usrState.aviso)}</div>`;
  box.innerHTML = html;
}

function usrRenderLista() {
  usrRenderPendentes();
  admRenderResumo();
  if (admUi.secao === "rep") admRenderMatriz();
  if (admUi.secao === "perm" && typeof prmRender === "function") prmRender();
  if (admUi.secao === "eq" && typeof admEqRender === "function") admEqRender();
  const linhas = usrFiltrar();
  document.getElementById("usrTbody").innerHTML = linhas.map(usrLinhaPessoa).join("");
  const vazio = document.getElementById("usrVazio");
  vazio.style.display = linhas.length ? "none" : "block";
  vazio.textContent = usrState.lista.length ? "Ninguém com esses filtros." : "Nenhum usuário carregado.";
  const n = usrState.lista.length;
  document.getElementById("usrContagem").textContent =
    `${n} ${n === 1 ? "pessoa com acesso" : "pessoas com acesso"}` + (usrState.pendentes.length ? ` · ${usrState.pendentes.length} aguardando liberação` : "");
}

/* ---------------- prévia de "como a pessoa vê o sistema" (janela e página) ---------------- */

function usrResumoHtml(v, quem) {
  const a = usrAcessosDe(v);
  const crmAtivo = usrState.lista.length === 0 || usrColunas().has("crm_papel");
  const cartao = (nome, texto, ativo, escuro) =>
    `<div class="usr-mini ${ativo ? (escuro ? "escuro" : "") : "off"}"><b>${nome}</b><span class="${ativo && !escuro ? "usr-ok" : ""}">${escapeHtml(texto)}</span></div>`;
  const menus = [];
  if (a.atacado || a.encomenda) {
    const sist = [a.atacado ? "Atacado" : "", a.encomenda ? "Encomenda" : ""].filter(Boolean).join(" e ");
    const papel = a.atacado || a.encomenda;
    menus.push(`<div class="usr-menu"><div class="usr-rot">Menu do ${escapeHtml(sist)}</div>
      ${papel === "representante" ? "<div><b>Painel do representante</b><br>Faturamento e comissão dele. Nada do resto do CRM.</div>" : "<div><b>Carteira</b><br>Hoje · Clientes" + (a.atacado ? " (lista e kanban)" : " (lista)") + "</div>"}
      ${papel === "executivo" ? '<div class="muted usr-sub">Só a própria carteira; só ele registra ligações.</div>' : papel === "representante" ? '<div class="muted usr-sub">Não vê o Torun nem o Sem Venda.</div>' : '<div class="muted usr-sub">Lê todas as carteiras.</div>'}</div>`);
  }
  const flags = [
    ["Administrador", v.is_admin], ["Autorizar Gerência", v.pode_autorizar_gerencia], ["Exportar backup", v.pode_exportar_backup]
  ].map(([t, on]) => `<div class="usr-flag"><span>${t}</span><b>${on ? "sim" : "não"}</b></div>`).join("");
  return `
    <div class="usr-rot">Como ${escapeHtml(quem)} vê o sistema</div>
    <div class="usr-minis">
      ${v.pode_acessar_varejo === false ? cartao("TORUN (VAREJO)", "sem acesso", false) : cartao("TORUN (VAREJO)", v.role === "representante" ? "só o portal" : usrTextoTelas(v.visible_views), true, true)}
      ${cartao("SEM VENDA", a.semvenda ? "Liberado" : "sem acesso", a.semvenda)}
      ${cartao("ENCOMENDA", crmAtivo && a.encomenda ? USR_PAPEL_CRM[a.encomenda] : "sem acesso", crmAtivo && !!a.encomenda)}
      ${cartao("ATACADO", crmAtivo && a.atacado ? USR_PAPEL_CRM[a.atacado] : "sem acesso", crmAtivo && !!a.atacado)}
    </div>
    ${menus.join("")}
    <div class="usr-flags">${flags}</div>`;
}

/* ---------------- Novo usuário / Liberar acesso ---------------- */

function usrGerarSenha() {
  const alfabeto = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem letras que se confundem (l, I, O, 0, 1)
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let s = "";
  bytes.forEach(b => { s += alfabeto[b % alfabeto.length]; });
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

function usrPerfilAtual() {
  return USR_PERFIS.find(p => p.id === usrUi.novoPerfil) || USR_PERFIS[0];
}

function usrRenderNovo() {
  document.getElementById("usrNovoPerfis").innerHTML = USR_PERFIS.map(p => `
    <button type="button" class="usr-perfil ${p.id === usrUi.novoPerfil ? "on" : ""}" data-usrperfil="${p.id}" aria-pressed="${p.id === usrUi.novoPerfil}">
      <b>${escapeHtml(p.nome)}</b><span>${escapeHtml(p.desc)}</span></button>`).join("");
  const nome = (document.getElementById("usrNovoNome").value || "").trim().split(" ")[0] || "a pessoa";
  document.getElementById("usrNovoResumo").innerHTML = usrResumoHtml(usrValoresDe(usrPerfilAtual().valores), nome);
}

function usrAbrirNovo(pendente) {
  usrUi.novoModo = pendente ? "liberar" : "criar";
  usrUi.novoPendente = pendente || null;
  usrUi.novoPerfil = "exec-atacado";
  const liberar = !!pendente;
  document.getElementById("usrNovoTitulo").textContent = liberar ? "Liberar acesso" : "Novo usuário";
  document.getElementById("usrNovoSub").textContent = liberar
    ? "Esse login já existe. Escolha o que a pessoa vai poder abrir."
    : "Crie o login e escolha o que a pessoa vai poder abrir. O resumo ao lado mostra como ela vai enxergar o sistema.";
  const email = document.getElementById("usrNovoEmail");
  email.value = liberar ? pendente.email : "";
  email.readOnly = liberar;
  const sugestao = liberar ? pendente.email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "";
  document.getElementById("usrNovoNome").value = sugestao;
  document.getElementById("usrNovoSenhaCampo").style.display = liberar ? "none" : "";
  document.getElementById("usrNovoSenha").value = liberar ? "" : usrGerarSenha();
  document.getElementById("usrNovoRodape").textContent = liberar ? "A pessoa continua com a senha que já tem." : "O login é criado já confirmado e a pessoa já pode entrar.";
  document.getElementById("usrNovoSalvar").textContent = liberar ? "Liberar acesso" : "Criar usuário";
  document.getElementById("usrNovoErro").style.display = "none";
  usrRenderNovo();
  document.getElementById("usrNovoOverlay").classList.add("show");
  document.getElementById("usrNovoNome").focus();
}

function usrFecharNovo() {
  document.getElementById("usrNovoOverlay").classList.remove("show");
}

function usrErroNovo(msg) {
  const el = document.getElementById("usrNovoErro");
  el.textContent = msg;
  el.style.display = "block";
}

// só manda para a função os campos que existem na tabela (coluna nova que o banco ainda não tem não pode derrubar o cadastro)
function usrPerfilParaEnvio(valores) {
  const colunas = usrColunas();
  const sempre = ["role", "is_admin", "pode_autorizar_gerencia", "pode_exportar_backup", "pode_acessar_sem_venda", "visible_views"];
  const opcionais = ["pode_acessar_portal_representante", "pode_acessar_varejo", "crm_papel", "crm_sistema", "crm_sistemas", "crm_tem_carteira"];
  const envio = {};
  sempre.forEach(k => { envio[k] = valores[k]; });
  opcionais.forEach(k => { if (colunas.has(k)) envio[k] = valores[k]; });
  return envio;
}

async function usrSalvarNovo() {
  if (usrUi.novoSalvando) return;
  const liberar = usrUi.novoModo === "liberar";
  const nome = document.getElementById("usrNovoNome").value.replace(/\s+/g, " ").trim();
  const email = document.getElementById("usrNovoEmail").value.trim().toLowerCase();
  const senha = document.getElementById("usrNovoSenha").value;
  if (!nome) { usrErroNovo("Informe o nome da pessoa."); return; }
  if (!liberar) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { usrErroNovo("Informe um e-mail válido."); return; }
    if (senha.length < 8) { usrErroNovo("A senha provisória precisa ter pelo menos 8 caracteres."); return; }
    if (usrState.lista.some(u => (u.email || "").toLowerCase() === email)) { usrErroNovo("Esse e-mail já tem acesso. Use “Editar acesso” na lista."); return; }
  }
  const perfil = usrPerfilAtual();
  if (!usrColunas().has("crm_papel") && perfil.valores.crm_papel) {
    usrErroNovo("Esse perfil usa o CRM, e o banco ainda não tem as colunas dele (rode sql/crm_nucleo.sql). Escolha outro perfil.");
    return;
  }
  usrUi.novoSalvando = true;
  const botao = document.getElementById("usrNovoSalvar");
  botao.disabled = true;
  try {
    const corpo = liberar
      ? { acao: "liberar", user_id: usrUi.novoPendente.user_id, nome, perfil: usrPerfilParaEnvio(perfil.valores) }
      : { acao: "criar", nome, email, senha, perfil: usrPerfilParaEnvio(perfil.valores) };
    const r = await usrChamarFuncao(corpo);
    if (r.erro) { usrErroNovo(r.erro); return; }
    // a função publicada antes de existir a lista de sistemas ignora crm_sistemas: completa direto na tabela
    const vals = usrValoresDe(perfil.valores);
    if (vals.crm_papel === "executivo" && vals.crm_sistemas.length > 1 && usrColunas().has("crm_sistemas") && r.user_id) {
      const up = await sb.from("user_roles").update({ crm_sistemas: vals.crm_sistemas }).eq("user_id", r.user_id);
      if (up.error) toast("Usuário criado, mas os dois sistemas não foram gravados: " + up.error.message + ". Abra Editar acesso e marque de novo.");
    }
    if (vals.pode_acessar_varejo === false && usrColunas().has("pode_acessar_varejo") && r.user_id) {
      const up = await sb.from("user_roles").update({ pode_acessar_varejo: false }).eq("user_id", r.user_id);
      if (up.error) toast("Usuário criado, mas o Torun não foi desligado: " + up.error.message + ". Abra Editar acesso e desligue a chave.");
    }
    usrFecharNovo();
    await usrCarregar();
    if (liberar) { toast("Acesso liberado."); return; }
    usrMostrarCredenciais({ nome, email, senha, redefinida: false });
  } finally {
    usrUi.novoSalvando = false;
    botao.disabled = false;
  }
}

// janela com e-mail e senha para anotar/copiar: serve para usuário novo e para senha redefinida
function usrMostrarCredenciais({ nome, email, senha, redefinida }) {
  document.getElementById("usrCredTitulo").textContent = redefinida ? "Senha redefinida" : "Usuário criado";
  document.getElementById("usrCredTexto").innerHTML = redefinida
    ? 'A senha de <b id="usrCredNome"></b> foi trocada. Anote os dados agora: depois não dá para ver a senha de novo.'
    : '<b id="usrCredNome"></b> já pode entrar. Anote os dados agora: depois não dá para ver a senha de novo.';
  document.getElementById("usrCredNome").textContent = nome;
  document.getElementById("usrCredRotuloSenha").textContent = redefinida ? "Nova senha provisória" : "Senha provisória";
  document.getElementById("usrCredEmail").textContent = email;
  document.getElementById("usrCredSenha").textContent = senha;
  document.getElementById("usrCredOverlay").classList.add("show");
}

async function usrCopiarCredenciais() {
  const texto = `Acesso ao sistema TORUN PNEUS\nEndereço: ${location.origin}\nE-mail: ${document.getElementById("usrCredEmail").textContent}\nSenha provisória: ${document.getElementById("usrCredSenha").textContent}`;
  try { await navigator.clipboard.writeText(texto); toast("Dados de acesso copiados."); }
  catch (e) { toast("Não deu para copiar sozinho: selecione e copie o e-mail e a senha na janela."); }
}

/* ---------------- Acesso de uma pessoa ---------------- */

function usrRowAcesso() {
  return usrState.lista.find(u => u.user_id === usrUi.acessoId) || null;
}

/* ---------------- Redefinir senha ---------------- */
/* Vale na hora e não depende de "Salvar acesso". A troca é feita pela função admin-usuarios (ação "redefinir"). */

function usrErroSenha(msg) {
  const el = document.getElementById("usrSenhaErro");
  el.textContent = msg;
  el.style.display = "block";
}

function usrAbrirSenha() {
  const row = usrRowAcesso();
  if (!row) return;
  const eu = currentUser && row.user_id === currentUser.id;
  const primeiro = (row.nome || "").trim().split(" ")[0] || "A pessoa";
  document.getElementById("usrSenhaTitulo").textContent = `Redefinir a senha de ${row.nome || row.email}`;
  document.getElementById("usrSenhaEmail").textContent = row.email || "";
  document.getElementById("usrSenhaTexto").textContent = eu
    ? "A senha atual deixa de funcionar no próximo login. Você continua logado agora; anote a nova senha."
    : `A senha atual deixa de funcionar. ${primeiro} entra com a senha provisória abaixo, e você passa a ela pessoalmente ou por mensagem.`;
  document.getElementById("usrSenhaNova").value = usrGerarSenha();
  document.getElementById("usrSenhaErro").style.display = "none";
  document.getElementById("usrSenhaOverlay").classList.add("show");
  document.getElementById("usrSenhaNova").focus();
}

function usrFecharSenha() {
  document.getElementById("usrSenhaOverlay").classList.remove("show");
}

async function usrSalvarSenha() {
  if (usrUi.senhaSalvando) return;
  const row = usrRowAcesso();
  if (!row) return;
  const senha = document.getElementById("usrSenhaNova").value;
  if (senha.length < 8) { usrErroSenha("A senha provisória precisa ter pelo menos 8 caracteres."); return; }
  usrUi.senhaSalvando = true;
  const botao = document.getElementById("usrSenhaSalvar");
  botao.disabled = true;
  try {
    const r = await usrChamarFuncao({ acao: "redefinir", user_id: row.user_id, senha });
    if (r.erro) {
      // a função antiga (publicada antes desta ação existir) responde "Ação desconhecida."
      usrErroSenha(r.erro === "Ação desconhecida."
        ? "A função admin-usuarios no Supabase ainda é a versão antiga. Cole o index.ts de novo e publique (passo a passo em supabase/functions/admin-usuarios/LEIAME.md)."
        : r.erro);
      return;
    }
    usrFecharSenha();
    // trilha de auditoria: quem redefiniu e de quem (a senha nunca vai para o log)
    Promise.resolve(registrarLog("user_roles", row.user_id, "edicao", "Senha redefinida", `Senha de ${row.nome || row.email} redefinida pelo administrador`)).catch(() => {});
    usrMostrarCredenciais({ nome: row.nome || row.email, email: row.email, senha, redefinida: true });
  } finally {
    usrUi.senhaSalvando = false;
    botao.disabled = false;
  }
}

// Quem passa a ser representante (papel Representante ou caixa do portal) começa SEM nenhuma categoria de pneu liberada;
// o administrador marca as categorias no cartão logo abaixo ou em Representantes e pneus. Quem já era representante não muda.
function usrAoVirarRepresentante() {
  const f = usrUi.form, o = usrUi.original;
  if (!f || !o || usrUi.tiposEscolhido || !usrColunas().has("tipos_pneu_liberados")) return;
  const eraRep = o.role === "representante" || o.pode_acessar_portal_representante === true;
  const ehRep = f.role === "representante" || f.pode_acessar_portal_representante === true;
  if (ehRep && !eraRep && f.tipos_pneu_liberados === null && o.tipos_pneu_liberados === null) f.tipos_pneu_liberados = [];
}

function usrAbrirAcesso(userId) {
  const row = usrState.lista.find(u => u.user_id === userId);
  if (!row) return;
  usrUi.acessoId = userId;
  usrUi.tiposEscolhido = false; // o administrador ainda não mexeu nas categorias desta pessoa
  usrUi.form = { nome: row.nome || "", ...usrValoresDe(row) };
  usrUi.original = JSON.parse(JSON.stringify(usrUi.form));
  usrUi.aba = "geral";
  usrUi.avancadoAberto = !!(row.is_admin || row.pode_autorizar_gerencia || row.pode_exportar_backup || row.pode_acessar_portal_representante || row.pode_transferir_estoque);
  setView("usuario-acesso");
  document.querySelectorAll('.nav-item[data-view="administracao"]').forEach(b => b.classList.toggle("active", b.dataset.admsec === (admUi.secao === "perm" ? "perm" : "usu") || b.dataset.admsec === undefined));
}

// diferenças entre o que está na tela e o que está salvo, já com texto para a pessoa ler
function usrDiferencas() {
  const f = usrUi.form, o = usrUi.original;
  const sim = (b) => (b ? "sim" : "não");
  const itens = [];
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (f.nome.trim() !== o.nome.trim()) itens.push(["Nome", o.nome || "—", f.nome.trim() || "—"]);
  if (f.pode_acessar_varejo !== o.pode_acessar_varejo) itens.push(["Acesso ao Torun (Varejo)", o.pode_acessar_varejo ? "ligado" : "desligado", f.pode_acessar_varejo ? "ligado" : "desligado"]);
  if (f.role !== o.role) itens.push(["Papel no Torun", USR_PAPEL_VAREJO[o.role], USR_PAPEL_VAREJO[f.role]]);
  if (!igual(f.visible_views, o.visible_views)) itens.push(["Telas do Torun", usrTextoTelas(o.visible_views), usrTextoTelas(f.visible_views)]);
  if (f.pode_acessar_sem_venda !== o.pode_acessar_sem_venda) itens.push(["Sem Venda", o.pode_acessar_sem_venda ? "liberado" : "sem acesso", f.pode_acessar_sem_venda ? "liberado" : "sem acesso"]);
  Object.keys(USR_TELAS_EXTRA).forEach(campo => { if (!igual(f[campo], o[campo])) itens.push([`Telas do ${USR_TELAS_EXTRA[campo].nome}`, usrTextoTelasExtra(campo, o[campo]), usrTextoTelasExtra(campo, f[campo])]); });
  if (f.crm_papel !== o.crm_papel || f.crm_representante !== o.crm_representante || !igual(f.crm_sistemas, o.crm_sistemas)) itens.push(["Papel no CRM", usrTextoCrm(o.crm_papel, o.crm_sistemas, o.crm_representante), usrTextoCrm(f.crm_papel, f.crm_sistemas, f.crm_representante)]);
  if (f.crm_tem_carteira !== o.crm_tem_carteira) itens.push(["Carteira própria da gestão", o.crm_tem_carteira ? "sim" : "não", f.crm_tem_carteira ? "sim" : "não"]);
  if (f.is_admin !== o.is_admin) itens.push(["Administrador", sim(o.is_admin), sim(f.is_admin)]);
  if (f.pode_autorizar_gerencia !== o.pode_autorizar_gerencia) itens.push(["Autorizar Gerência", sim(o.pode_autorizar_gerencia), sim(f.pode_autorizar_gerencia)]);
  if (f.pode_exportar_backup !== o.pode_exportar_backup) itens.push(["Exportar backup", sim(o.pode_exportar_backup), sim(f.pode_exportar_backup)]);
  if (f.pode_transferir_estoque !== o.pode_transferir_estoque) itens.push(["Transferir estoque", sim(o.pode_transferir_estoque), sim(f.pode_transferir_estoque)]);
  if (f.pode_reservar_processos !== o.pode_reservar_processos) itens.push(["Reservar processos", sim(o.pode_reservar_processos), sim(f.pode_reservar_processos)]);
  if (f.pode_dividir_pagamento !== o.pode_dividir_pagamento) itens.push(["Dividir pagamento", sim(o.pode_dividir_pagamento), sim(f.pode_dividir_pagamento)]);
  if (f.conta_teste !== o.conta_teste) itens.push(["Conta de teste", sim(o.conta_teste), sim(f.conta_teste)]);
  if (f.pode_acessar_portal_representante !== o.pode_acessar_portal_representante) itens.push(["Portal do representante", sim(o.pode_acessar_portal_representante), sim(f.pode_acessar_portal_representante)]);
  if (!igual(f.tipos_pneu_liberados, o.tipos_pneu_liberados)) itens.push(["Tipos de pneu no portal", usrTextoTipos(o.tipos_pneu_liberados), usrTextoTipos(f.tipos_pneu_liberados)]);
  return itens;
}

function usrSwitch(campo, rotulo, desc, desabilitado, nota) {
  const on = !!usrUi.form[campo];
  return `<div class="usr-linha-sw"><div><b>${rotulo}</b><div class="muted usr-sub">${desc}${nota ? ` <i>${nota}</i>` : ""}</div></div>
    <input class="usr-sw" type="checkbox" role="switch" data-usrsw="${campo}" aria-label="${escapeAttr(rotulo)}" ${on ? "checked" : ""} ${desabilitado ? "disabled" : ""}></div>`;
}

// "Acesso de uma pessoa": abas e linhas de configuração (título e explicação à esquerda, controle à direita)
const USR_ABAS = [["geral", "Geral"], ["torun", "Torun (Varejo)"], ["sv", "Sem Venda"], ["crm", "Atacado e Encomenda"], ["avancado", "Avançado"]];
// as mesmas gavetas do menu do Torun, para as telas aparecerem agrupadas como a pessoa vai ver
const USR_GAVETAS_TORUN = [
  ["Estoque", ["dashboard", "estoque", "previsto", "movimentacoes", "produtos", "catalogo"]],
  ["Comercial", ["clientes", "fretes", "coleta", "entregas"]],
  ["Financeiro", ["faturamento", "limitecredito", "contasreceber", "comissoes", "historicocredito", "fluxocaixa"]],
  ["Gestão", ["relatorios", "historico"]]
];

function usrCfg(titulo, desc, conteudo, classe) {
  return `<div class="usr-cfg ${classe || ""}"><div><h2>${titulo}</h2>${desc ? `<p>${desc}</p>` : ""}</div><div class="usr-cfg-ctl">${conteudo}</div></div>`;
}

// chave liga/desliga com o estado escrito ao lado
function usrChave(campo, desabilitado, nota) {
  const on = !!usrUi.form[campo];
  return `<label class="usr-chave"><input class="usr-sw" type="checkbox" role="switch" data-usrsw="${campo}" ${on ? "checked" : ""} ${desabilitado ? "disabled" : ""}><span>${on ? "Ligado" : "Desligado"}</span></label>${nota ? ` <span class="muted usr-sub">${nota}</span>` : ""}`;
}

function usrAbaGeral(f, row) {
  return usrCfg("Nome", "Como aparece no sistema.", `<input type="text" id="usrAcNome" maxlength="80" value="${escapeAttr(f.nome)}" autocomplete="off">`) +
    usrCfg("Senha", `Ninguém consegue ver a senha atual. Se ${escapeHtml((row.nome || "").trim().split(" ")[0] || "a pessoa")} esqueceu, gere uma provisória nova. Vale na hora, sem precisar de “Salvar acesso”.`,
      `<button type="button" class="btn small outline" data-usrsenha="1">Redefinir senha</button>`);
}

function usrAbaTorun(f, colunas) {
  const marcadas = f.visible_views === null ? ADMIN_VIEW_DEFS.map(v => v.key) : f.visible_views;
  const porChave = new Map(ADMIN_VIEW_DEFS.map(v => [v.key, v]));
  const usadas = new Set();
  const grupos = USR_GAVETAS_TORUN.map(([nome, chaves]) => [nome, chaves.filter(k => porChave.has(k))]);
  grupos.forEach(([, ch]) => ch.forEach(k => usadas.add(k)));
  const outras = ADMIN_VIEW_DEFS.map(v => v.key).filter(k => !usadas.has(k));
  if (outras.length) grupos.push(["Outras", outras]);
  const caixa = (k) => `<label class="${marcadas.includes(k) ? "on" : ""}"><input type="checkbox" data-usrtela="${k}" ${marcadas.includes(k) ? "checked" : ""}>${escapeHtml(porChave.get(k).label)}</label>`;
  const telas = `<div class="usr-tela-topo"><span class="usr-conta">${usrTextoTelas(f.visible_views)}</span>
      <button type="button" data-usrtelas="todas">Marcar todas</button><button type="button" data-usrtelas="dashboard">Só o Dashboard</button><button type="button" data-usrtelas="financeiro">Só o Financeiro</button></div>
    ${grupos.map(([nome, ch]) => `<div class="usr-grupo"><h3>${nome}</h3><div class="usr-cols">${ch.map(caixa).join("")}</div></div>`).join("")}`;
  return (colunas.has("pode_acessar_varejo")
      ? usrCfg("Acesso ao Torun (Varejo)", f.pode_acessar_varejo ? "Ligado: a pessoa vê o Torun pelas telas marcadas abaixo." : "Desligado: o Varejo some da escolha de sistema e as telas ficam bloqueadas. A pessoa abre direto os outros sistemas dela.", usrChave("pode_acessar_varejo", false, ""))
      : "") +
    `<div class="${f.pode_acessar_varejo ? "" : "usr-desl"}">` +
    usrCfg("Papel", "Editor ou somente leitura. Vale para todos os sistemas dela.",
      `<div class="usr-seg" role="group" aria-label="Papel: Editor ou Somente leitura">${Object.entries(USR_PAPEL_VAREJO).map(([id, rot]) => `<button type="button" data-usrrole="${id}" class="${f.role === id ? "on" : ""}">${rot}</button>`).join("")}</div>`) +
    usrCfg("Telas liberadas", "Organizadas como no menu. Marque só as que essa pessoa precisa.", telas) +
    `</div>`;
}

function usrAbaSemVenda(f, row, colunas) {
  return usrCfg("Acesso ao Sem Venda", "Estoque previsto, catálogo, reservas e armazenagem dos pneus comprados a mais.", usrChave("pode_acessar_sem_venda", false, row.is_admin ? "(administrador sempre acessa)" : "")) +
    (f.pode_acessar_sem_venda && !row.is_admin ? usrBlocoTelas(f, colunas, "telas_sem_venda") : "");
}

function usrAbaCrm(f, row, colunas, crmExiste, chaveCrm, papelCrm) {
  if (!crmExiste) return `<div class="usr-cfg"><div class="note">O CRM ainda não foi liberado no banco (rode sql/crm_nucleo.sql no Supabase).</div></div>`;
  let html = usrCfg("Papel no CRM", "Define o que a pessoa enxerga nas carteiras de clientes.", `<div class="usr-perfis usr-perfis-3">
      ${papelCrm("none", "Sem acesso", "Não vê o CRM.")}
      ${papelCrm("executivo", "Executivo", "Só a própria carteira.")}
      ${papelCrm("financeiro", "Financeiro", "Lê todas as carteiras.")}
      ${papelCrm("gestao", "Gestão / Direção", "Lê tudo e redistribui.")}
      ${papelCrm("admin", "Administrador", "Faz tudo no CRM: lança faturamento e liga em qualquer cliente.")}
      ${colunas.has("crm_representante") ? papelCrm("representante", "Representante", "Só o painel dele: faturamento e comissão.") : ""}
    </div>`);
  if (chaveCrm === "representante") {
    html += usrCfg("Qual representante?", "Entra só no painel do representante dele: não vê o Torun, o Sem Venda nem as carteiras do CRM. Cadastre o representante antes, em Clientes (tipo Representante).",
      `<div class="field"><label for="usrAcRep">Representante cadastrado no CRM</label>
        <select id="usrAcRep" data-usrreprep="1"><option value="">Escolha…</option>${(usrState.representantes || []).map(n => `<option value="${escapeAttr(n)}" ${n === f.crm_representante ? "selected" : ""}>${escapeHtml(n)}</option>`).join("")}${f.crm_representante && !(usrState.representantes || []).includes(f.crm_representante) ? `<option value="${escapeAttr(f.crm_representante)}" selected>${escapeHtml(f.crm_representante)}</option>` : ""}</select></div>
        <div class="usr-perfis usr-espaco" role="group" aria-label="Sistema do representante">
        ${Object.entries(USR_SISTEMA).map(([id, rot]) => `<button type="button" class="usr-perfil ${f.crm_sistemas.includes(id) ? "on" : ""}" role="radio" aria-checked="${f.crm_sistemas.includes(id)}" data-usrcrmsis="${id}"><b>${f.crm_sistemas.includes(id) ? "✓ " : ""}${rot}</b><span>Painel do representante no ${rot}.</span></button>`).join("")}</div>`);
  }
  if (f.crm_papel === "executivo") {
    html += usrCfg("Sistemas do executivo", f.crm_sistemas.length === 2 ? "Vê só as próprias carteiras do Atacado e da Encomenda e troca entre os dois sistemas." : f.crm_sistemas.length === 1 ? "Vê só a própria carteira " + (f.crm_sistemas[0] === "atacado" ? "do Atacado." : "da Encomenda.") : "Marque pelo menos um sistema.",
      `<div class="usr-perfis" role="group" aria-label="Sistemas do executivo">
        ${Object.entries(USR_SISTEMA).map(([id, rot]) => `<button type="button" class="usr-perfil ${f.crm_sistemas.includes(id) ? "on" : ""}" role="checkbox" aria-checked="${f.crm_sistemas.includes(id)}" data-usrcrmsis="${id}"><b>${f.crm_sistemas.includes(id) ? "✓ " : ""}${rot}</b><span>${id === "atacado" ? "Kanban, Hoje e carteira própria do Atacado." : "Hoje e carteira própria da Encomenda."}</span></button>`).join("")}
      </div>`);
  }
  if (f.crm_papel === "gestao" || f.crm_papel === "admin" || (!f.crm_papel && row.is_admin)) {
    html += colunas.has("crm_tem_carteira")
      ? usrCfg("Carteira própria", f.crm_tem_carteira ? "Aparece como responsável ao adicionar cliente, abre em Hoje e registra ligações nos clientes dela." : "Desligado: só lê as carteiras e redistribui. Não tem clientes próprios.",
          `<button type="button" class="usr-perfil ${f.crm_tem_carteira ? "on" : ""}" role="switch" aria-checked="${f.crm_tem_carteira}" data-usrcrmcart="1"><b>${f.crm_tem_carteira ? "✓ " : ""}Também tem carteira própria</b></button>`)
      : usrCfg("Carteira própria", "", '<div class="muted usr-sub">Para dar carteira própria à gestão, rode sql/crm_gestao_carteira_propria.sql no Supabase.</div>');
  }
  if (!f.crm_papel && row.is_admin) html += `<div class="usr-cfg"><div class="muted usr-sub">Administrador sem papel marcado conta como Gestão no CRM.</div></div>`;
  if (f.crm_papel === "admin") html += usrCfg("Telas liberadas", "", `<div class="muted usr-sub">Todas as telas do CRM. O Administrador não tem telas escondidas.</div>`);
  else if (f.crm_papel && !row.is_admin) html += usrBlocoTelas(f, colunas, "telas_crm");
  return html;
}

function usrAbaAvancado(f, row, colunas, eu) {
  return usrCfg("Administrador", "Acessa a Administração e vê tudo, inclusive os acessos de todos os usuários.", usrChave("is_admin", !!eu, eu ? "(você não pode mudar o seu próprio acesso de administrador)" : "")) +
    usrCfg("Autorização de Gerência", "Pode tirar pedidos da etapa Autorização de Gerência.", usrChave("pode_autorizar_gerencia", false, "")) +
    usrCfg("Exportar backup", "Pode baixar o backup (JSON).", usrChave("pode_exportar_backup", false, "")) +
    (colunas.has("pode_transferir_estoque") ? usrCfg("Transferir estoque", "Pode passar saldo do Varejo para o Sem Venda e do Sem Venda para o Varejo. Desfazer uma transferência continua só com o administrador.", usrChave("pode_transferir_estoque", !!row.is_admin, row.is_admin ? "(administrador sempre pode)" : "Quem tem o Varejo transfere do Varejo para o Sem Venda; quem tem o Sem Venda, do Sem Venda para o Varejo.")) : "") +
    (colunas.has("pode_acessar_portal_representante") ? usrCfg("Portal do representante", "Abre o portal de pedidos com o mesmo login.", usrChave("pode_acessar_portal_representante", false, "")) : "") +
    (colunas.has("pode_reservar_processos") && (f.role === "representante" || f.pode_acessar_portal_representante)
      ? usrCfg("Pode reservar processos", "No Estoque Previsto do portal, reserva parte das quantidades dos processos vinculados a ele e gera proposta a partir da reserva.", usrChave("pode_reservar_processos", false, "")) : "") +
    (colunas.has("pode_dividir_pagamento") && (f.role === "representante" || f.pode_acessar_portal_representante)
      ? usrCfg("Pagamento em mais de uma forma", "No pedido e na proposta do portal, divide o pagamento entre duas ou mais formas (ex.: parte no PIX, parte no boleto).", usrChave("pode_dividir_pagamento", false, "")) : "") +
    (colunas.has("conta_teste") ? usrCfg("Conta de teste", "Os pedidos de representante criados por esta conta recebem número próprio (TESTE-01, TESTE-02...) e não consomem a sequência oficial 2026-NN.", usrChave("conta_teste", false, "")) : "") +
    usrCartaoTiposPneu(f, colunas);
}

function usrStatusTexto() {
  const dif = usrDiferencas();
  return dif.length ? `${dif.length} ${dif.length === 1 ? "alteração não salva" : "alterações não salvas"}: ${dif.map(d => d[0]).join(" · ")}` : "";
}

function usrAtualizarLateral() {
  const st = document.getElementById("usrAcStatus");
  if (st) st.textContent = usrStatusTexto();
  const salvar = document.getElementById("usrAcSalvar");
  if (salvar) salvar.disabled = usrDiferencas().length === 0;
}

function usrRenderAcesso() {
  const row = usrRowAcesso();
  const raiz = document.getElementById("usrAcesso");
  if (!row || !usrUi.form) {
    raiz.innerHTML = `<div class="card"><div class="empty-state">Escolha uma pessoa na lista. <button type="button" class="sv-link" data-usrvoltar="1">Voltar para Usuários</button></div></div>`;
    return;
  }
  const f = usrUi.form;
  const colunas = usrColunas();
  const eu = currentUser && row.user_id === currentUser.id;
  const crmExiste = colunas.has("crm_papel");
  const chaveCrm = f.crm_representante !== null && !f.crm_papel ? "representante" : (f.crm_papel || "none");
  const papelCrm = (id, titulo, desc) =>
    `<button type="button" class="usr-perfil ${chaveCrm === id ? "on" : ""}" data-usrcrm="${id}" aria-pressed="${chaveCrm === id}"><b>${titulo}</b><span>${desc}</span></button>`;
  if (f.crm_representante !== null && !usrState.representantes && !usrState.carregandoRep) usrCarregarRepresentantes();
  if (!USR_ABAS.some(a => a[0] === usrUi.aba)) usrUi.aba = "geral";
  const corpo = usrUi.aba === "torun" ? usrAbaTorun(f, colunas)
    : usrUi.aba === "sv" ? usrAbaSemVenda(f, row, colunas)
    : usrUi.aba === "crm" ? usrAbaCrm(f, row, colunas, crmExiste, chaveCrm, papelCrm)
    : usrUi.aba === "avancado" ? usrAbaAvancado(f, row, colunas, eu)
    : usrAbaGeral(f, row);
  raiz.innerHTML = `
    <div class="usr-caminho"><button type="button" data-usrvoltar="1">Usuários e acessos</button> / ${escapeHtml(row.nome || "(sem nome)")}</div>
    <div class="page-head">
      <div class="usr-cabeca"><div><h1>${escapeHtml(row.nome || "(sem nome)")}</h1><div class="mono muted usr-sub">${escapeHtml(row.email || "—")}${eu ? " · você" : ""}</div></div></div>
      <div class="page-head-actions">
        <button type="button" class="btn outline" data-usrdescartar="1">Descartar</button>
        <button type="button" class="btn primary" id="usrAcSalvar" data-usrsalvar="1" disabled>Salvar acesso</button>
      </div>
    </div>
    <div class="usr-abas" role="tablist">${USR_ABAS.map(([k, n]) => `<button type="button" role="tab" data-usraba="${k}" aria-selected="${usrUi.aba === k}">${n}</button>`).join("")}</div>
    <div class="usr-painel" role="tabpanel">${corpo}</div>
    <div class="usr-rodape"><span id="usrAcStatus">${escapeHtml(usrStatusTexto())}</span></div>`;
  usrAtualizarLateral();
}

function usrAplicarTelas(modo) {
  if (modo === "todas") usrUi.form.visible_views = null;
  else if (modo === "dashboard") usrUi.form.visible_views = ["dashboard"];
  else usrUi.form.visible_views = USR_TELAS_FINANCEIRO.slice();
}

function usrAlternarTela(chave, ligada) {
  const atuais = usrUi.form.visible_views === null ? ADMIN_VIEW_DEFS.map(v => v.key) : usrUi.form.visible_views.slice();
  const novas = ligada ? Array.from(new Set([...atuais, chave])) : atuais.filter(k => k !== chave);
  if (!novas.length) { toast("Deixe pelo menos uma tela liberada."); return false; }
  // todas marcadas = sem restrição (mesma convenção do banco: visible_views nulo)
  usrUi.form.visible_views = novas.length === ADMIN_VIEW_DEFS.length ? null : ADMIN_VIEW_DEFS.map(v => v.key).filter(k => novas.includes(k));
  return true;
}

function usrEscolherCrm(id) {
  const f = usrUi.form;
  f.crm_representante = id === "representante" ? (f.crm_representante || usrUi.original.crm_representante || "") : null;
  f.crm_papel = id === "none" || id === "representante" ? null : id;
  f.crm_sistemas = id === "representante" ? (f.crm_sistemas.length ? [f.crm_sistemas[0]] : (usrUi.original.crm_sistemas.length ? [usrUi.original.crm_sistemas[0]] : ["atacado"])) : id === "executivo" ? (f.crm_sistemas.length ? f.crm_sistemas : (usrUi.original.crm_sistemas.length ? usrUi.original.crm_sistemas.slice() : ["atacado"])) : [];
  f.crm_sistema = f.crm_sistemas[0] || null;
  if (id === "executivo" || id === "financeiro") f.crm_tem_carteira = false;
}

async function usrSalvarAcesso() {
  if (usrUi.salvando) return;
  const row = usrRowAcesso();
  if (!row) return;
  const dif = usrDiferencas();
  if (!dif.length) return;
  const f = usrUi.form, o = usrUi.original;
  if (!f.nome.trim()) { toast("Informe o nome."); return; }
  if (f.crm_papel === "executivo" && !f.crm_sistemas.length) { toast("Marque pelo menos um sistema para o executivo (Atacado ou Encomenda)."); return; }
  if (!f.pode_acessar_varejo && !(f.is_admin || f.pode_acessar_sem_venda || f.crm_papel || f.crm_representante)) {
    toast("Sem o Torun, a pessoa precisa de pelo menos um outro sistema: Sem Venda, Atacado ou Encomenda. Marque algum antes de salvar."); return;
  }
  if (f.crm_papel === "executivo" && f.crm_sistemas.length > 1 && !usrColunas().has("crm_sistemas")) { toast("O banco ainda não guarda dois sistemas por executivo (rode sql/crm_executivo_dois_sistemas.sql no Supabase)."); return; }
  if (f.crm_representante !== null && !f.crm_papel && !f.crm_representante) { toast("Escolha qual representante essa pessoa é."); return; }
  if (f.is_admin && !o.is_admin) {
    const ok = await confirmModal("Dar acesso de administrador?", `${f.nome.trim() || row.email} vai poder ver e mudar tudo, inclusive os acessos de todos os usuários.`);
    if (!ok) return;
  }
  if (currentUser && row.user_id === currentUser.id && o.is_admin && !f.is_admin) { toast("Você não pode tirar o seu próprio acesso de administrador."); return; }
  if (usrZeraEstoqueDoVarejo(f) && (JSON.stringify(f.tipos_pneu_liberados) !== JSON.stringify(o.tipos_pneu_liberados) || f.pode_acessar_varejo !== o.pode_acessar_varejo || f.role !== o.role)) {
    const ok = await confirmModal("Esta pessoa vai ficar sem estoque no Varejo", `${f.nome.trim() || row.email} tem acesso ao Varejo, mas está sem nenhuma categoria de pneu liberada. Ela vai ver Produtos, Estoque e Movimentações vazios. Se ela é funcionário interno, volte e use “Todos” em “Tipos de pneu no portal”. Salvar assim mesmo?`);
    if (!ok) return;
  }

  // só vão os campos que mudaram (e que existem na tabela); o papel do CRM sempre leva o sistema junto
  const colunas = usrColunas();
  const payload = {};
  const mudou = (k) => JSON.stringify(f[k]) !== JSON.stringify(o[k]);
  if (f.nome.trim() !== o.nome.trim()) payload.nome = f.nome.trim();
  ["role", "visible_views", "pode_acessar_sem_venda", "is_admin", "pode_autorizar_gerencia", "pode_exportar_backup"].forEach(k => { if (mudou(k)) payload[k] = f[k]; });
  if (colunas.has("pode_acessar_portal_representante") && mudou("pode_acessar_portal_representante")) payload.pode_acessar_portal_representante = f.pode_acessar_portal_representante;
  Object.keys(USR_TELAS_EXTRA).forEach(campo => { if (colunas.has(campo) && mudou(campo)) payload[campo] = f[campo]; });
  if (colunas.has("tipos_pneu_liberados") && mudou("tipos_pneu_liberados")) payload.tipos_pneu_liberados = f.tipos_pneu_liberados;
  if (colunas.has("pode_transferir_estoque") && mudou("pode_transferir_estoque")) payload.pode_transferir_estoque = f.pode_transferir_estoque;
  if (colunas.has("pode_reservar_processos") && mudou("pode_reservar_processos")) payload.pode_reservar_processos = f.pode_reservar_processos;
  if (colunas.has("pode_dividir_pagamento") && mudou("pode_dividir_pagamento")) payload.pode_dividir_pagamento = f.pode_dividir_pagamento;
  if (colunas.has("conta_teste") && mudou("conta_teste")) payload.conta_teste = f.conta_teste;
  if (colunas.has("crm_tem_carteira") && mudou("crm_tem_carteira")) payload.crm_tem_carteira = f.crm_tem_carteira;
  if (colunas.has("pode_acessar_varejo") && mudou("pode_acessar_varejo")) payload.pode_acessar_varejo = f.pode_acessar_varejo;
  if (colunas.has("crm_papel") && (mudou("crm_papel") || mudou("crm_sistemas") || mudou("crm_representante"))) {
    const ehRep = f.crm_representante !== null && !f.crm_papel;
    payload.crm_papel = f.crm_papel;
    payload.crm_sistema = f.crm_papel === "executivo" || ehRep ? f.crm_sistemas[0] : null; // o primeiro: a regra antiga do banco exige um sistema
    if (colunas.has("crm_sistemas")) payload.crm_sistemas = f.crm_papel === "executivo" || ehRep ? f.crm_sistemas : null;
    if (colunas.has("crm_representante")) payload.crm_representante = ehRep ? f.crm_representante : null;
  }

  usrUi.salvando = true;
  const botao = document.getElementById("usrAcSalvar");
  if (botao) botao.disabled = true;
  try {
    const { data, error } = await sb.from("user_roles").update(payload).eq("user_id", row.user_id).select();
    if (error) { toast("Erro ao salvar o acesso: " + error.message); return; }
    if (!data || data.length === 0) { toast("Não foi possível salvar (sem permissão)."); return; }
    Object.assign(row, data[0]);
    const eu = currentUser && row.user_id === currentUser.id;
    toast(eu ? "Acesso salvo. Para a sua própria conta, vale no próximo login." : "Acesso salvo.");
    usrUi.original = null;
    setView("administracao");
  } finally {
    usrUi.salvando = false;
    if (botao) botao.disabled = false;
  }
}

async function usrDescartar() {
  if (usrUi.original && usrDiferencas().length) {
    const ok = await confirmModal("Descartar as mudanças?", "O que você mexeu nesta pessoa e não salvou vai ser perdido.");
    if (!ok) return;
  }
  usrUi.original = null;
  setView("administracao");
}

/* ---------------- eventos ---------------- */

function usrCliqueAcesso(e) {
  const t = e.target.closest("[data-usrvoltar],[data-usrdescartar],[data-usrsalvar],[data-usrrole],[data-usrtelas],[data-usrcrm],[data-usrcrmsis],[data-usrcrmcart],[data-usravancado],[data-usrsenha],[data-usrtipos],[data-usrtelasextra],[data-usraba]");
  if (!t || !usrUi.form) { if (t && t.dataset.usrvoltar) setView("administracao"); return; }
  if (t.dataset.usrsenha) { usrAbrirSenha(); return; }
  if (t.dataset.usrvoltar) { usrDescartar(); return; }
  if (t.dataset.usrdescartar) { usrDescartar(); return; }
  if (t.dataset.usrsalvar) { usrSalvarAcesso(); return; }
  if (t.dataset.usrrole) { usrUi.form.role = t.dataset.usrrole; usrAoVirarRepresentante(); }
  else if (t.dataset.usrtelas) usrAplicarTelas(t.dataset.usrtelas);
  else if (t.dataset.usrcrm) usrEscolherCrm(t.dataset.usrcrm);
  else if (t.dataset.usrcrmsis) {
    const f = usrUi.form, id = t.dataset.usrcrmsis;
    if (f.crm_representante !== null && !f.crm_papel) { f.crm_sistemas = [id]; f.crm_sistema = id; usrRenderAcesso(); return; }
    const marcados = f.crm_sistemas.includes(id) ? f.crm_sistemas.filter(k => k !== id) : [...f.crm_sistemas, id];
    f.crm_sistemas = Object.keys(USR_SISTEMA).filter(k => marcados.includes(k));
    f.crm_sistema = f.crm_sistemas[0] || null;
  }
  else if (t.dataset.usrtipos) { usrUi.tiposEscolhido = true; usrUi.form.tipos_pneu_liberados = t.dataset.usrtipos === "todos" ? null : []; }
  else if (t.dataset.usraba) usrUi.aba = t.dataset.usraba;
  else if (t.dataset.usrtelasextra) usrUi.form[t.dataset.usrtelasextra] = null;
  else if (t.dataset.usrcrmcart) usrUi.form.crm_tem_carteira = !usrUi.form.crm_tem_carteira;
  usrRenderAcesso();
}

function usrMudancaAcesso(e) {
  if (!usrUi.form) return;
  const tela = e.target.closest("[data-usrtela]");
  const sw = e.target.closest("[data-usrsw]");
  const tipo = e.target.closest("[data-usrtipo]");
  const extra = e.target.closest("[data-usrtelaextra]");
  if (extra) {
    const campo = extra.dataset.usrtelaextra, defs = USR_TELAS_EXTRA[campo].defs, f = usrUi.form;
    const atuais = f[campo] === null ? defs.map(d => d.key) : f[campo];
    const novas = defs.map(d => d.key).filter(k => k === extra.dataset.usrtelakey ? extra.checked : atuais.includes(k));
    if (!novas.length) toast("Deixe pelo menos uma tela liberada.");
    else f[campo] = novas.length === defs.length ? null : novas;
    usrRenderAcesso();
    return;
  }
  if (tipo) {
    usrUi.tiposEscolhido = true;
    const f = usrUi.form;
    const atuais = f.tipos_pneu_liberados === null ? USR_TIPOS_PNEU.map(t => t.k) : f.tipos_pneu_liberados;
    const novos = USR_TIPOS_PNEU.map(t => t.k).filter(k => k === tipo.dataset.usrtipo ? tipo.checked : atuais.includes(k));
    f.tipos_pneu_liberados = novos.length === USR_TIPOS_PNEU.length ? null : novos;
    usrRenderAcesso();
    return;
  }
  if (e.target.matches && e.target.matches("[data-usrreprep]")) { usrUi.form.crm_representante = e.target.value; usrRenderAcesso(); return; }
  if (tela) { usrAlternarTela(tela.dataset.usrtela, tela.checked); usrRenderAcesso(); }
  else if (sw) { usrUi.form[sw.dataset.usrsw] = sw.checked; usrAoVirarRepresentante(); usrRenderAcesso(); }
}

function initUsuariosAdmin() {
  if (!document.getElementById("usrTbody")) return;
  ["usrBusca", "usrFiltroSistema", "usrFiltroPapel"].forEach(id => document.getElementById(id).addEventListener("input", usrRenderLista));
  document.getElementById("usrBtnNovo").addEventListener("click", () => usrAbrirNovo(null));
  // menu da Administração: guarda a seção antes do clique geral dos itens abrir a tela
  document.getElementById("navAdmin").addEventListener("click", (e) => {
    const b = e.target.closest("[data-admsec]");
    if (b) admUi.secao = b.dataset.admsec;
  }, true);
  document.getElementById("usrSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-usrseg]");
    if (!b) return;
    admUi.seg = b.dataset.usrseg;
    document.querySelectorAll("#usrSeg button").forEach(x => x.classList.toggle("on", x === b));
    usrRenderLista();
  });
  document.getElementById("admSvAbas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-svtab]");
    if (!b) return;
    admUi.svTab = b.dataset.svtab;
    admAplicarSecao();
  });
  const matriz = document.getElementById("admRepCard");
  matriz.addEventListener("change", admMudancaMatriz);
  matriz.addEventListener("click", admCliqueEmMassa);
  document.getElementById("usrCard").addEventListener("click", (e) => {
    const b = e.target.closest("[data-usracesso],[data-usrliberar]");
    if (!b) return;
    if (b.dataset.usracesso) usrAbrirAcesso(b.dataset.usracesso);
    else { const p = usrState.pendentes.find(x => x.user_id === b.dataset.usrliberar); if (p) usrAbrirNovo(p); }
  });

  const acesso = document.getElementById("usrAcesso");
  acesso.addEventListener("click", usrCliqueAcesso);
  acesso.addEventListener("change", usrMudancaAcesso);
  acesso.addEventListener("input", (e) => {
    if (e.target.id !== "usrAcNome" || !usrUi.form) return;
    usrUi.form.nome = e.target.value;
    usrAtualizarLateral();
  });

  document.getElementById("usrNovoPerfis").addEventListener("click", (e) => {
    const b = e.target.closest("[data-usrperfil]");
    if (!b) return;
    usrUi.novoPerfil = b.dataset.usrperfil;
    document.getElementById("usrNovoErro").style.display = "none";
    usrRenderNovo();
  });
  document.getElementById("usrNovoNome").addEventListener("input", usrRenderNovo);
  document.getElementById("usrNovoGerar").addEventListener("click", () => { document.getElementById("usrNovoSenha").value = usrGerarSenha(); });
  document.getElementById("usrNovoCancelar").addEventListener("click", usrFecharNovo);
  document.getElementById("usrNovoFechar").addEventListener("click", usrFecharNovo);
  document.getElementById("usrNovoSalvar").addEventListener("click", usrSalvarNovo);
  document.getElementById("usrSenhaGerar").addEventListener("click", () => { document.getElementById("usrSenhaNova").value = usrGerarSenha(); });
  document.getElementById("usrSenhaCancelar").addEventListener("click", usrFecharSenha);
  document.getElementById("usrSenhaSalvar").addEventListener("click", usrSalvarSenha);
  document.getElementById("usrSenhaNova").addEventListener("keydown", (e) => { if (e.key === "Enter") usrSalvarSenha(); });
  document.getElementById("usrCredCopiar").addEventListener("click", usrCopiarCredenciais);
  document.getElementById("usrCredFechar").addEventListener("click", () => document.getElementById("usrCredOverlay").classList.remove("show"));
}

/* ---------------- Minhas configurações: trocar a própria senha ---------------- */
/* Seção "Senha" da gaveta de perfil, para qualquer pessoa logada. Não usa a função do Supabase nem SQL: confere a senha
   atual entrando de novo com ela (signInWithPassword) e troca com o próprio login (updateUser). Vale na hora e não
   depende do botão "Salvar alterações" da gaveta. Mockup: https://claude.ai/artifact/7NzQ2965jvsAbCziz9FjEv (telas 6 a 8) */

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

// volta a seção ao estado recolhido (a gaveta chama ao abrir, para nunca reaparecer com senha digitada)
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
    // 1) confere a senha atual: entrar de novo com ela (mesma pessoa, então a sessão segue igual)
    const conferencia = await sb.auth.signInWithPassword({ email: currentUser.email, password: atual });
    if (conferencia.error) {
      const msg = String(conferencia.error.message || "");
      senhaErro("Atual", /invalid|credential/i.test(msg)
        ? "A senha atual não confere. Se você esqueceu, peça ao administrador para redefinir."
        : "Não foi possível conferir a senha atual: " + msg);
      return;
    }
    // 2) troca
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
    // trilha de auditoria: quem trocou a própria senha (a senha nunca vai para o log)
    Promise.resolve(registrarLog("user_roles", currentUser.id, "edicao", "Senha alterada", `${currentUser.email} trocou a própria senha`)).catch(() => {});
  } finally {
    senhaUi.salvando = false;
    botao.disabled = false;
  }
}

function initMinhaSenha() {
  if (!senhaEl("minhaSenhaSecao")) return;
  senhaEl("minhaSenhaAbrir").addEventListener("click", senhaAbrir);
  senhaEl("minhaSenhaCancelar").addEventListener("click", senhaResetar);
  senhaEl("minhaSenhaSalvar").addEventListener("click", senhaSalvar);
  senhaEl("minhaSenhaMostrar").addEventListener("change", (e) => senhaMostrar(e.target.checked));
  SENHA_CAMPOS.forEach(k => senhaEl(`minhaSenha${k}`).addEventListener("keydown", (e) => { if (e.key === "Enter") senhaSalvar(); }));
}

/* ---------------- Equipes de representantes (sql/equipes_representantes.sql) ---------------- */
// equipes_representantes: uma linha por sub (sub_user_id) com o principal (chefe_user_id). Só o administrador grava.
const admEq = { linhas: [], vazias: [], erro: null, carregou: false, pct: new Map(), pctOk: true };
// percentuais fixos da equipe (sql/equipes_comissao.sql); sem linha vale o padrão
const ADM_EQ_PADRAO = { pct_pre_posto: 2.5, pct_lider: 1.5, pct_lider_proprio: 4 };

async function admEqAbrir() {
  const { data, error } = await sb.from("equipes_representantes").select("sub_user_id, chefe_user_id");
  admEq.erro = error ? error.message : null;
  admEq.linhas = error ? [] : (data || []);
  admEq.carregou = true;
  const pc = await sb.from("equipes_comissao").select("chefe_user_id, pct_pre_posto, pct_lider, pct_lider_proprio");
  admEq.pctOk = !pc.error;
  admEq.pct = new Map((pc.error ? [] : (pc.data || [])).map(x => [x.chefe_user_id, x]));
  admEqRender();
}

function admEqNome(id) {
  const u = usrState.lista.find(x => x.user_id === id);
  return u ? (u.nome || u.email || "(sem nome)") : "(usuário removido)";
}

function admEqPctHtml(cid) {
  if (!admEq.pctOk) return '<div class="note usr-aviso" style="margin:10px 0 0 40px;">Para definir a comissão da equipe, rode sql/equipes_comissao.sql no Supabase.</div>';
  const p = { ...ADM_EQ_PADRAO, ...(admEq.pct.get(cid) || {}) };
  const campo = (k, rot) => `<div class="field"><label for="admEqPct-${k}-${escapeAttr(cid)}">${rot}</label><input type="number" min="0" max="100" step="0.01" id="admEqPct-${k}-${escapeAttr(cid)}" value="${Number(p[k])}"></div>`;
  return `<div class="form-row" style="margin:10px 0 0 40px;">${campo("pct_pre_posto", "Comissão do pré-posto (%)")}${campo("pct_lider", "Comissão do líder sobre cada venda de pré-posto (%)")}${campo("pct_lider_proprio", "Comissão do líder em venda própria (%)")}
    <div class="field" style="flex:0 0 auto;justify-content:flex-end;"><button type="button" class="btn small primary" style="width:auto;" data-admeqpct="${escapeAttr(cid)}">Salvar percentuais</button></div></div>`;
}

function admEqRender() {
  const box = document.getElementById("admEqLista");
  if (!box) return;
  if (admEq.erro) { box.innerHTML = '<div class="note usr-aviso">Não foi possível ler as equipes (rode sql/equipes_representantes.sql no Supabase). Detalhe: ' + escapeHtml(admEq.erro) + "</div>"; return; }
  const reps = usrState.lista.filter(usrEhRepresentante);
  const ehSub = new Set(admEq.linhas.map(l => l.sub_user_id));
  const chefes = Array.from(new Set(admEq.linhas.map(l => l.chefe_user_id).concat(admEq.vazias)));
  const livres = (chefeId) => reps.filter(u => u.user_id !== chefeId && !ehSub.has(u.user_id) && !chefes.includes(u.user_id));
  const ordenar = (a, b) => admEqNome(a).localeCompare(admEqNome(b), "pt-BR");
  if (!chefes.length) { box.innerHTML = '<div class="empty-state">Nenhuma equipe montada ainda. Clique em "Nova equipe".</div>'; return; }
  box.innerHTML = chefes.sort(ordenar).map(cid => {
    const subs = admEq.linhas.filter(l => l.chefe_user_id === cid).map(l => l.sub_user_id).sort(ordenar);
    const opcoes = livres(cid).map(u => `<option value="${escapeAttr(u.user_id)}">${escapeHtml(u.nome || u.email)}</option>`).join("");
    return `<div class="adm-eq">
      <div class="usr-pessoa"><div class="usr-av">${escapeHtml(usrIniciais(admEqNome(cid), ""))}</div><div><b>${escapeHtml(admEqNome(cid))}</b> <span class="usr-tag">Principal</span> <span class="muted">${subs.length} pré-posto${subs.length === 1 ? "" : "s"}</span></div>
        ${subs.length ? "" : `<button type="button" class="btn small outline" data-admeqdesfazer="${escapeAttr(cid)}">Remover equipe</button>`}</div>
      ${admEqPctHtml(cid)}
      <div class="adm-eq-subs">${subs.map(s => `<div class="adm-eq-sub"><span>${escapeHtml(admEqNome(s))}</span> <span class="usr-tag">Pré-posto</span><button type="button" class="btn small outline" data-admeqremover="${escapeAttr(s)}">Remover da equipe</button></div>`).join("")}</div>
      <div class="adm-eq-add"><select id="admEqSel-${escapeAttr(cid)}"><option value="">Adicionar pré-posto…</option>${opcoes}</select>
        <button type="button" class="btn small outline" data-admeqadd="${escapeAttr(cid)}">Adicionar</button></div></div>`;
  }).join("");
}

async function admEqClique(e) {
  const nova = e.target.closest("#admEqNova");
  if (nova) {
    const ocupados = new Set(admEq.linhas.map(l => l.sub_user_id).concat(admEq.linhas.map(l => l.chefe_user_id), admEq.vazias));
    const reps = usrState.lista.filter(u => usrEhRepresentante(u) && !ocupados.has(u.user_id));
    if (!reps.length) { toast("Não há representante livre para ser principal de uma nova equipe."); return; }
    const opcoes = reps.map(u => `<option value="${escapeAttr(u.user_id)}">${escapeHtml(u.nome || u.email)}</option>`).join("");
    const box = document.getElementById("admEqLista");
    if (document.getElementById("admEqNovoSel")) return;
    box.insertAdjacentHTML("afterbegin", `<div class="adm-eq-add" id="admEqNovoBox"><select id="admEqNovoSel"><option value="">Quem é o representante principal?</option>${opcoes}</select><button type="button" class="btn small primary" id="admEqNovoOk">Criar equipe</button></div>`);
    return;
  }
  if (e.target.closest("#admEqNovoOk")) {
    const v = document.getElementById("admEqNovoSel").value;
    if (!v) return;
    admEq.vazias.push(v);
    admEqRender();
    return;
  }
  const des = e.target.closest("[data-admeqdesfazer]");
  if (des) { admEq.vazias = admEq.vazias.filter(x => x !== des.dataset.admeqdesfazer); admEqRender(); return; }
  const pctBtn = e.target.closest("[data-admeqpct]");
  if (pctBtn) {
    const cid = pctBtn.dataset.admeqpct;
    const lido = (k) => parseFloat(String(document.getElementById("admEqPct-" + k + "-" + cid).value).replace(",", "."));
    const linha = { chefe_user_id: cid, pct_pre_posto: lido("pct_pre_posto"), pct_lider: lido("pct_lider"), pct_lider_proprio: lido("pct_lider_proprio"), updated_at: new Date().toISOString() };
    if ([linha.pct_pre_posto, linha.pct_lider, linha.pct_lider_proprio].some(n => !Number.isFinite(n) || n < 0 || n > 100)) { toast("Os percentuais precisam estar entre 0 e 100."); return; }
    const { error } = await sb.from("equipes_comissao").upsert(linha, { onConflict: "chefe_user_id" });
    if (error) { toast("Erro ao salvar: " + error.message); return; }
    admEq.pct.set(cid, linha);
    if (typeof carregarEquipesVenda === "function") carregarEquipesVenda();
    toast("Percentuais da equipe salvos. Valem para as vendas lançadas a partir de agora.");
    return;
  }
  const add = e.target.closest("[data-admeqadd]");
  if (add) {
    const cid = add.dataset.admeqadd;
    const sel = document.getElementById("admEqSel-" + cid);
    if (!sel || !sel.value) return;
    const { error } = await sb.from("equipes_representantes").insert({ sub_user_id: sel.value, chefe_user_id: cid });
    if (error) { toast("Erro ao adicionar: " + error.message); return; }
    admEq.linhas.push({ sub_user_id: sel.value, chefe_user_id: cid });
    admEq.vazias = admEq.vazias.filter(x => x !== cid);
    admEqRender();
    return;
  }
  const rem = e.target.closest("[data-admeqremover]");
  if (rem) {
    const sid = rem.dataset.admeqremover;
    const linha = admEq.linhas.find(l => l.sub_user_id === sid);
    const ok = await confirmModal("Remover da equipe?", `${admEqNome(sid)} deixa de ser pré-posto de ${admEqNome(linha.chefe_user_id)}. O principal para de ver o que ele faz; o histórico do pré-posto não muda.`);
    if (!ok) return;
    const { error } = await sb.from("equipes_representantes").delete().eq("sub_user_id", sid);
    if (error) { toast("Erro ao remover: " + error.message); return; }
    admEq.linhas = admEq.linhas.filter(l => l.sub_user_id !== sid);
    if (!admEq.linhas.some(l => l.chefe_user_id === linha.chefe_user_id)) admEq.vazias.push(linha.chefe_user_id);
    admEqRender();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const c = document.getElementById("admEqCard");
  if (c) c.addEventListener("click", admEqClique);
});
