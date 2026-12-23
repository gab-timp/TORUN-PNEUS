/* Administração > Listas e opções (só administrador). Sete listas, uma aba cada:
     previsto_status         status do Estoque Previsto (uma lista só para Varejo, Sem Venda e portal do representante)
     catalogo_regiao         regiões do Catálogo de preços, cada uma dizendo em quais tabelas aparece (Consumo/Frota/Revenda e/ou Indústria)
     catalogo_condicao       condições de pagamento do Catálogo (A VISTA é fixa)
     armazem                 armazéns do Sem Venda (nome do jeito que for digitado)
     sv_forma_pagamento      formas de pagamento da reserva e da venda do Sem Venda (BOLETO TRADEMASTER fica desativado e com o nome travado)
     motivo_declinio         motivos de declinar uma proposta, no portal do representante ("Outro" é fixo e fica no fim)
     motivo_negacao_credito  motivos de negar crédito, na análise do financeiro ("Outro" é fixo e fica no fim)
   Banco: sql/listas_opcoes.sql, sql/listas_opcoes_catalogo.sql, sql/listas_opcoes_armazens.sql, sql/listas_opcoes_motivos.sql,
   sql/listas_opcoes_sv_formas.sql (tabela listas_opcoes e as funções de uso, renomear e reordenar).
   As listas em si (PREVISTO_OPCOES, CATALOGO_*_OPCOES, SV_ARMAZENS_OPCOES, SV_FORMAS_OPCOES, MOTIVOS_DECLINIO_OPCOES,
   CREDITO_MOTIVOS_NEGA_OPCOES, colunas dos quadros, grades de preço) são montadas pelo app.js e pelo semvenda.js
   (previstoStatusAplicar, catalogoListasAplicar, svArmazensAplicar, svFormasAplicar, motivosListasAplicar); aqui fica só a tela de
   edição. Carrega ANTES do app.js e usa funções dele em tempo de execução. Nada é apagado: item em uso só é desativado. Renomear
   sempre passa por prévia; nos motivos o renomear muda só a lista (as propostas e os pedidos antigos guardam o texto da época). */

const LST_TODAS = ["previsto_status", "catalogo_regiao", "catalogo_condicao", "armazem", "sv_forma_pagamento", "motivo_declinio", "motivo_negacao_credito"];
const LST_ROTULO = { previsto_status: "status", catalogo_regiao: "região", catalogo_condicao: "condição", armazem: "armazém", sv_forma_pagamento: "forma de pagamento", motivo_declinio: "motivo", motivo_negacao_credito: "motivo" };
const LST_QUEM = { previsto_status: "um status", catalogo_regiao: "uma região", catalogo_condicao: "uma condição", armazem: "um armazém", sv_forma_pagamento: "uma forma de pagamento", motivo_declinio: "um motivo", motivo_negacao_credito: "um motivo" };
const LST_TBODY = { previsto_status: "lstStatusTbody", catalogo_regiao: "lstRegiaoTbody", catalogo_condicao: "lstCondicaoTbody", armazem: "lstArmazemTbody", sv_forma_pagamento: "lstFormaTbody", motivo_declinio: "lstMotivoDeclinioTbody", motivo_negacao_credito: "lstMotivoCreditoTbody" };
const LST_ERRO = { previsto_status: "lstErro", catalogo_regiao: "lstErroRegiao", catalogo_condicao: "lstErroCondicao", armazem: "lstErroArmazem", sv_forma_pagamento: "lstErroForma", motivo_declinio: "lstErroMotivoDeclinio", motivo_negacao_credito: "lstErroMotivoCredito" };
// formas cujo nome o código usa (a venda pede o valor recebido do BOLETO TRADEMASTER): ligar e desligar pode, renomear não
const LST_FORMA_NOME_TRAVADO = ["BOLETO TRADEMASTER"];
// os nomes dos armazéns e os motivos ficam do jeito que a pessoa digitou (Nguedes, RF, ZF, Multilog, "Prazo de entrega"); as outras listas são sempre em maiúsculas
const LST_MANTEM_MAIUSCULA = { armazem: true, motivo_declinio: true, motivo_negacao_credito: true };
// as duas listas de motivos: cada uma tem a sua tabela da tela, o campo de novo item e o que conta na coluna "Em uso"
const LST_MOTIVOS = {
  motivo_declinio: { fixos: "lstMotivoDeclinioFixos", form: "lstMotivoDeclinioForm", campo: "lstNovoMotivoDeclinio", botao: "lstBtnAdicionarMotivoDeclinio", unidade: ["proposta declinada", "propostas declinadas"], onde: "ao declinar uma proposta" },
  motivo_negacao_credito: { fixos: "lstMotivoCreditoFixos", form: "lstMotivoCreditoForm", campo: "lstNovoMotivoCredito", botao: "lstBtnAdicionarMotivoCredito", unidade: ["pedido", "pedidos"], onde: "ao negar um crédito" }
};

const lstUi = {
  uso: {}, usoCat: {}, usoArm: {}, usoMot: {}, usoForma: {}, semBanco: false, catSemBanco: false, armSemBanco: false, motSemBanco: false, formaSemBanco: false, sortables: {},
  renomeando: null, previa: null, ocupado: false,
  novaCor: "cinza" // cor do "Novo status": nome da paleta ou código escolhido no seletor
};

const lstEl = id => document.getElementById(id);

// o nome como o banco guarda: sem espaço sobrando e, nas listas em maiúsculas, em maiúsculas (manter = deixa a maiúscula como veio)
function lstNomeNormalizado(s, manter) {
  const limpo = String(s || "").trim().replace(/\s+/g, " ");
  return manter ? limpo : limpo.toUpperCase();
}

// a linha nova entra depois da última não fixa (os status fixos ficam no fim, A VISTA fica no topo com ordem 0)
function lstProximaOrdem(opcoes) {
  const ordens = opcoes.filter(o => !o.fixo).map(o => o.ordem);
  return (ordens.length ? Math.max(...ordens) : 0) + 10;
}

// sobra outro status ativo (fora os fixos) para oferecer em processo novo?
function lstPodeDesativar(opcoes, valor) {
  return opcoes.some(o => !o.fixo && o.ativo && o.valor !== valor);
}

// cada tabela de preço (NORMAL = Consumo/Frota/Revenda e INDUSTRIA) precisa de pelo menos uma região ativa, senão a grade fica sem coluna
function lstRegioesFicamValidas(regioes) {
  return ["NORMAL", "INDUSTRIA"].every(t => regioes.some(r => r.ativo && r.tabelas.includes(t)));
}

// motivo pelo qual o nome não serve (ou "" se está bom): vazio, longo demais ou já existente. "quem" é como a lista chama o item
// na frase ("um status", "uma região", "uma condição").
function lstProblemaNoNome(opcoes, nome, valorAtual, quem) {
  if (!nome) return "Digite o nome.";
  if (nome.length > 60) return "O nome pode ter até 60 caracteres.";
  if (valorAtual && nome === valorAtual) return "O nome novo é igual ao atual.";
  // sem diferenciar maiúscula (zf x ZF); trocar só a maiúscula do próprio item (ZF para Zf) é permitido
  if (opcoes.some(o => o.valor !== valorAtual && String(o.valor).toLowerCase() === nome.toLowerCase())) return `Já existe ${quem || "um item"} com o nome "${nome}".`;
  return "";
}

function lstMostrarErro(lista, txt) {
  const e = lstEl(LST_ERRO[lista]);
  if (!e) return;
  e.style.display = txt ? "" : "none";
  e.textContent = txt || "";
}

function lstOpcoesDa(lista) {
  if (lista === "catalogo_regiao") return CATALOGO_REGIOES_OPCOES;
  if (lista === "catalogo_condicao") return CATALOGO_CONDICOES_OPCOES;
  if (lista === "armazem") return SV_ARMAZENS_OPCOES;
  if (lista === "sv_forma_pagamento") return SV_FORMAS_OPCOES;
  if (lista === "motivo_declinio") return MOTIVOS_DECLINIO_OPCOES;
  if (lista === "motivo_negacao_credito") return CREDITO_MOTIVOS_NEGA_OPCOES;
  return PREVISTO_OPCOES;
}

// Lê as listas e o uso de cada item, e monta as listas do sistema (colunas, cores, seletores, grades de preço).
// Sem as tabelas no banco (SQL não rodado) a tela mostra as listas padrão do código, só para leitura.
async function lstCarregar() {
  const [lst, uso, usoCat, usoArm, usoMot, usoForma] = await Promise.all([
    sb.from("listas_opcoes").select("lista, valor, ordem, ativo, cor, fixo, extra").in("lista", LST_TODAS).then(r => r, () => ({ data: null, error: true })),
    sb.rpc("previsto_status_em_uso").then(r => r, () => ({ data: null, error: true })),
    sb.rpc("catalogo_em_uso").then(r => r, () => ({ data: null, error: true })),
    sb.rpc("armazem_em_uso").then(r => r, () => ({ data: null, error: true })),
    sb.rpc("motivo_em_uso").then(r => r, () => ({ data: null, error: true })),
    sb.rpc("sv_forma_em_uso").then(r => r, () => ({ data: null, error: true }))
  ]);
  const linhas = !lst.error && Array.isArray(lst.data) ? lst.data : [];
  const status = linhas.filter(l => l.lista === "previsto_status");
  lstUi.semBanco = !status.some(l => l.valor === "FINALIZADO");
  lstUi.catSemBanco = !(linhas.some(l => l.lista === "catalogo_condicao" && l.valor === "A VISTA") && linhas.some(l => l.lista === "catalogo_regiao"));
  lstUi.armSemBanco = !linhas.some(l => l.lista === "armazem");
  lstUi.motSemBanco = !(linhas.some(l => l.lista === "motivo_declinio" && l.fixo) && linhas.some(l => l.lista === "motivo_negacao_credito" && l.fixo));
  lstUi.formaSemBanco = !linhas.some(l => l.lista === "sv_forma_pagamento");
  lstUi.usoForma = {};
  if (!usoForma.error && Array.isArray(usoForma.data)) usoForma.data.forEach(r => { lstUi.usoForma[r.valor] = Number(r.reservas) || 0; });
  lstUi.usoMot = {};
  if (!usoMot.error && Array.isArray(usoMot.data)) usoMot.data.forEach(r => { lstUi.usoMot[r.lista + ":" + r.valor] = Number(r.registros) || 0; });
  lstUi.usoArm = {};
  if (!usoArm.error && Array.isArray(usoArm.data)) usoArm.data.forEach(r => { lstUi.usoArm[r.valor] = { processos: Number(r.processos) || 0, reservas: Number(r.reservas) || 0, transferencias: Number(r.transferencias) || 0 }; });
  lstUi.uso = {};
  if (!uso.error && Array.isArray(uso.data)) uso.data.forEach(r => { lstUi.uso[r.valor] = { varejo: Number(r.varejo) || 0, sem_venda: Number(r.sem_venda) || 0 }; });
  lstUi.usoCat = {};
  if (!usoCat.error && Array.isArray(usoCat.data)) usoCat.data.forEach(r => { lstUi.usoCat[r.tipo + ":" + r.valor] = { precos: Number(r.precos) || 0, pedidos: Number(r.pedidos) || 0 }; });
  const emUso = chave => new Set(Object.keys(lstUi.uso).filter(k => lstUi.uso[k][chave] > 0));
  previstoStatusAplicar(lstUi.semBanco ? null : status, emUso("varejo"), emUso("sem_venda"));
  catalogoListasAplicar(lstUi.catSemBanco ? null : linhas);
  svArmazensAplicar(lstUi.armSemBanco ? null : linhas);
  svFormasAplicar(lstUi.formaSemBanco ? null : linhas);
  motivosListasAplicar(lstUi.motSemBanco ? null : linhas);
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

// preços cadastrados e pedidos antigos que guardam o nome (o pedido é só histórico: não muda ao renomear)
function lstTextoUsoCat(tipo, valor) {
  const u = lstUi.usoCat[tipo + ":" + valor];
  if (!u || (!u.precos && !u.pedidos)) return '<span class="muted">Sem preços</span>';
  const partes = [];
  if (u.precos) partes.push(`${u.precos.toLocaleString("pt-BR")} ${u.precos === 1 ? "preço" : "preços"}`);
  if (u.pedidos) partes.push(`${u.pedidos.toLocaleString("pt-BR")} ${u.pedidos === 1 ? "pedido" : "pedidos"}`);
  return escapeHtml(partes.join(" · "));
}

// processos, reservas e registros do histórico de transferências que guardam o nome do armazém
function lstTextoUsoArm(valor) {
  const u = lstUi.usoArm[valor];
  if (!u || (!u.processos && !u.reservas && !u.transferencias)) return '<span class="muted">Sem uso</span>';
  const plural = (n, um, varios) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
  const partes = [];
  if (u.processos) partes.push(plural(u.processos, "processo", "processos"));
  if (u.reservas) partes.push(plural(u.reservas, "reserva", "reservas"));
  if (u.transferencias) partes.push(plural(u.transferencias, "transferência", "transferências"));
  return escapeHtml(partes.join(" · "));
}

// reservas do Sem Venda que guardam a forma (na forma única ou na divisão do pagamento de uma venda)
function lstTextoUsoForma(valor) {
  const n = lstUi.usoForma[valor] || 0;
  if (!n) return '<span class="muted">Sem uso</span>';
  return escapeHtml(`${n.toLocaleString("pt-BR")} ${n === 1 ? "reserva" : "reservas"}`);
}

// propostas declinadas ou pedidos que guardam o texto do motivo (a coluna "Em uso" dos motivos)
function lstTextoUsoMot(lista, valor) {
  const n = lstUi.usoMot[lista + ":" + valor] || 0;
  if (!n) return '<span class="muted">Sem uso</span>';
  const un = LST_MOTIVOS[lista].unidade;
  return escapeHtml(`${n.toLocaleString("pt-BR")} ${n === 1 ? un[0] : un[1]}`);
}

function lstSelo(o, extra) {
  return (o.fixo ? ` <span class="lst-selo" title="O sistema usa este nome: não pode ser mudado">Fixo</span>` : "")
    + (extra || "") + (!o.ativo ? ` <span class="lst-selo lst-selo-off">Desativado</span>` : "");
}

// o título da coluna como o quadro do Estoque Previsto vai mostrar
function lstPillCor(cor, texto) {
  const c = corStatusDe(cor, PREVISTO_PALETA);
  return `<span class="lst-pill" style="--col-accent:${c.accent};--col-deep:${c.deep};--col-pale:${c.pale}">${escapeHtml(texto)}</span>`;
}

// botão que abre o seletor de cor; comCodigo mostra o código ao lado da bolinha (no "Novo status")
function lstGatilhoCorHtml(cor, comCodigo) {
  const hex = corStatusDe(cor, PREVISTO_PALETA).accent;
  return `<span class="lst-bolinha lst-bolinha-grande" style="background:${hex}"></span>${comCodigo ? `<span class="lst-cor-codigo">${hex}</span>` : ""}<span class="lst-seta" aria-hidden="true">▼</span>`;
}

function lstNomeNovoStatus() { return lstNomeNormalizado(lstEl("lstNovoNome").value) || "NOVO STATUS"; }

function lstPintarNovaCor() {
  lstEl("lstNovaCor").innerHTML = lstGatilhoCorHtml(lstUi.novaCor, true);
  lstEl("lstNovaPrevia").innerHTML = lstPillCor(lstUi.novaCor, lstNomeNovoStatus());
}

// valor = o status da linha; sem valor = o campo de cor do "Novo status"
function lstAbrirCor(botao, valor) {
  const atual = valor ? (PREVISTO_OPCOES.find(o => o.valor === valor) || {}).cor : lstUi.novaCor;
  const hexAtual = corStatusDe(atual, PREVISTO_PALETA).accent;
  seletorCorAbrir({
    botao,
    cor: hexAtual,
    // sem mexer na cor, a prévia mostra os tons que ela já tem
    previa: hex => lstPillCor(hex === hexAtual ? atual : hex, valor || lstNomeNovoStatus()),
    aoUsar: hex => {
      if (valor) { lstAoMudarCor(valor, hex); return; }
      lstUi.novaCor = hex;
      lstPintarNovaCor();
    }
  });
}

function lstLinhaStatusHtml(o, travado) {
  const pal = corStatusDe(o.cor, PREVISTO_PALETA);
  const bolinha = `<span class="lst-bolinha" style="background:${pal.accent}"></span>`;
  const nome = `<b>${escapeHtml(o.valor)}</b>` + lstSelo(o, o.soSemVenda ? ` <span class="lst-selo">Só Sem Venda</span>` : "");
  const titulo = `<td>${lstPillCor(o.cor, o.valor)}</td>`;
  if (o.fixo) {
    return `<tr class="lst-fixo" data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"></td><td>${nome}</td><td><div class="lst-cor-caixa">${bolinha}${escapeHtml(pal.rotulo || pal.accent)}</div></td>${titulo}<td>${lstTextoUso(o.valor)}</td><td class="muted">Sempre</td><td></td></tr>`;
  }
  const dis = travado ? " disabled" : "";
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td>${nome}</td>`
    + `<td><button type="button" class="cor-gatilho" data-lstcor="${escapeAttr(o.valor)}" aria-label="Escolher a cor de ${escapeAttr(o.valor)}" title="Escolher a cor" aria-haspopup="dialog" aria-expanded="false"${dis}>${lstGatilhoCorHtml(o.cor, false)}</button></td>`
    + titulo
    + `<td>${lstTextoUso(o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lista="previsto_status" data-lstativo="${escapeAttr(o.valor)}" aria-label="Oferecer ${escapeAttr(o.valor)} em processos novos"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lista="previsto_status" data-lstren="${escapeAttr(o.valor)}"${dis}>Renomear</button></td></tr>`;
}

function lstLinhaRegiaoHtml(o, travado) {
  const dis = travado ? " disabled" : "";
  const caixa = (tabela, rotulo) => `<input type="checkbox" data-lsttabela="${tabela}" data-lstvalor="${escapeAttr(o.valor)}" aria-label="${escapeAttr(o.valor)} aparece em ${rotulo}"${o.tabelas.includes(tabela) ? " checked" : ""}${dis}>`;
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td><b>${escapeHtml(o.valor)}</b>${lstSelo(o)}</td>`
    + `<td class="lst-centro">${caixa("NORMAL", "Consumo, Frota e Revenda")}</td>`
    + `<td class="lst-centro">${caixa("INDUSTRIA", "Indústria")}</td>`
    + `<td>${lstTextoUsoCat("regiao", o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lista="catalogo_regiao" data-lstativo="${escapeAttr(o.valor)}" aria-label="Região ${escapeAttr(o.valor)} ativa"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lista="catalogo_regiao" data-lstren="${escapeAttr(o.valor)}"${dis}>Renomear</button></td></tr>`;
}

function lstLinhaCondicaoHtml(o, travado) {
  const dis = travado ? " disabled" : "";
  if (o.fixo) {
    return `<tr class="lst-fixo" data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"></td><td><b>${escapeHtml(o.valor)}</b>${lstSelo(o)}</td><td>${lstTextoUsoCat("condicao", o.valor)}</td><td class="muted">Sempre</td><td></td></tr>`;
  }
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td><b>${escapeHtml(o.valor)}</b>${lstSelo(o)}</td>`
    + `<td>${lstTextoUsoCat("condicao", o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lista="catalogo_condicao" data-lstativo="${escapeAttr(o.valor)}" aria-label="Condição ${escapeAttr(o.valor)} ativa"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lista="catalogo_condicao" data-lstren="${escapeAttr(o.valor)}"${dis}>Renomear</button></td></tr>`;
}

function lstLinhaArmazemHtml(o, travado) {
  const dis = travado ? " disabled" : "";
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td><b class="lst-nome-real">${escapeHtml(o.valor)}</b>${lstSelo(o)}</td>` // as tabelas do sistema mostram tudo em maiúsculas; aqui o nome aparece como está gravado
    + `<td>${lstTextoUsoArm(o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lista="armazem" data-lstativo="${escapeAttr(o.valor)}" aria-label="Armazém ${escapeAttr(o.valor)} ativo"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lista="armazem" data-lstren="${escapeAttr(o.valor)}"${dis}>Renomear</button></td></tr>`;
}

// forma de pagamento do Sem Venda. Duas observações aparecem sob o nome: o BOLETO PRÓPRIO é mostrado como BOLETO nas telas do
// Sem Venda, e o BOLETO TRADEMASTER tem o nome travado (a venda usa esse nome para pedir o valor recebido)
function lstLinhaFormaHtml(o, travado) {
  const dis = travado ? " disabled" : "";
  const nomeTravado = LST_FORMA_NOME_TRAVADO.includes(o.valor);
  const rotulo = svRotuloForma(o.valor);
  const nota = nomeTravado ? "A venda pede o valor recebido (deságio da financeira) com esta forma."
    : rotulo !== o.valor ? `Aparece como ${rotulo} nas telas do Sem Venda.` : "";
  const selo = nomeTravado ? ` <span class="lst-selo" title="A venda usa este nome: não pode ser renomeado">Nome travado</span>` : "";
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td><b>${escapeHtml(o.valor)}</b>${lstSelo(o, selo)}${nota ? `<div class="muted lst-nota">${escapeHtml(nota)}</div>` : ""}</td>`
    + `<td>${lstTextoUsoForma(o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lista="sv_forma_pagamento" data-lstativo="${escapeAttr(o.valor)}" aria-label="Forma ${escapeAttr(o.valor)} ativa"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lista="sv_forma_pagamento" data-lstren="${escapeAttr(o.valor)}"${dis || (nomeTravado ? " disabled" : "")}${nomeTravado ? ' title="A venda usa este nome: não pode ser renomeado"' : ""}>Renomear</button></td></tr>`;
}

// motivo de declínio ou de negação de crédito; o "Outro" fixo fica numa tabela à parte, sempre depois dos outros
function lstLinhaMotivoHtml(lista, o, travado) {
  const dis = travado ? " disabled" : "";
  if (o.fixo) {
    return `<tr class="lst-fixo" data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"></td><td><b class="lst-nome-real">${escapeHtml(o.valor)}</b>${lstSelo(o)}</td><td>${lstTextoUsoMot(lista, o.valor)}</td><td class="muted">Sempre</td><td></td></tr>`;
  }
  return `<tr data-valor="${escapeAttr(o.valor)}"><td class="lst-col-alca"><span class="lst-alca" title="Arraste para mudar a ordem" aria-hidden="true">⋮⋮</span></td>`
    + `<td><b class="lst-nome-real">${escapeHtml(o.valor)}</b>${lstSelo(o)}</td>` // aparece como está gravado (as tabelas do sistema mostram tudo em maiúsculas)
    + `<td>${lstTextoUsoMot(lista, o.valor)}</td>`
    + `<td><input type="checkbox" class="adm-sw" data-lista="${lista}" data-lstativo="${escapeAttr(o.valor)}" aria-label="Motivo ${escapeAttr(o.valor)} ativo"${o.ativo ? " checked" : ""}${dis}></td>`
    + `<td><button type="button" class="btn small outline" data-lista="${lista}" data-lstren="${escapeAttr(o.valor)}"${dis}>Renomear</button></td></tr>`;
}

function lstArrastavel(lista, travado) {
  if (lstUi.sortables[lista]) { lstUi.sortables[lista].destroy(); lstUi.sortables[lista] = null; }
  if (!travado && typeof Sortable !== "undefined") {
    lstUi.sortables[lista] = Sortable.create(lstEl(LST_TBODY[lista]), { handle: ".lst-alca", animation: 150, onEnd: () => lstAoReordenar(lista) });
  }
}

function lstRender() {
  // status
  seletorCorFechar(); // as linhas são refeitas: o botão que abriu o seletor deixa de existir
  let travado = lstUi.semBanco;
  lstMostrarErro("previsto_status", travado ? "A lista ainda não está no banco: rode sql/listas_opcoes.sql no Supabase para poder editar. Enquanto isso o sistema usa a lista padrão." : "");
  lstEl("lstStatusTbody").innerHTML = PREVISTO_OPCOES.filter(o => !o.fixo).map(o => lstLinhaStatusHtml(o, travado)).join("");
  lstEl("lstStatusFixos").innerHTML = PREVISTO_OPCOES.filter(o => o.fixo).map(o => lstLinhaStatusHtml(o, travado)).join("");
  lstPintarNovaCor();
  ["lstNovoNome", "lstNovaCor", "lstBtnAdicionar"].forEach(id => { lstEl(id).disabled = travado; });
  lstArrastavel("previsto_status", travado);

  // regiões e condições do catálogo
  travado = lstUi.catSemBanco;
  const msg = travado ? "As listas do catálogo ainda não estão no banco: rode sql/listas_opcoes_catalogo.sql no Supabase para poder editar. Enquanto isso o sistema usa as listas padrão." : "";
  lstMostrarErro("catalogo_regiao", msg);
  lstMostrarErro("catalogo_condicao", msg);
  lstEl("lstRegiaoTbody").innerHTML = CATALOGO_REGIOES_OPCOES.map(o => lstLinhaRegiaoHtml(o, travado)).join("");
  lstEl("lstCondicaoFixos").innerHTML = CATALOGO_CONDICOES_OPCOES.filter(o => o.fixo).map(o => lstLinhaCondicaoHtml(o, travado)).join("");
  lstEl("lstCondicaoTbody").innerHTML = CATALOGO_CONDICOES_OPCOES.filter(o => !o.fixo).map(o => lstLinhaCondicaoHtml(o, travado)).join("");
  ["lstNovaRegiao", "lstNovaRegiaoNormal", "lstNovaRegiaoIndustria", "lstBtnAdicionarRegiao", "lstNovaCondicao", "lstBtnAdicionarCondicao"].forEach(id => { lstEl(id).disabled = travado; });
  lstArrastavel("catalogo_regiao", travado);
  lstArrastavel("catalogo_condicao", travado);

  // armazéns do Sem Venda
  travado = lstUi.armSemBanco;
  lstMostrarErro("armazem", travado ? "A lista de armazéns ainda não está no banco: rode sql/listas_opcoes_armazens.sql no Supabase para poder editar. Enquanto isso o sistema usa os armazéns de sempre." : "");
  lstEl("lstArmazemTbody").innerHTML = SV_ARMAZENS_OPCOES.map(o => lstLinhaArmazemHtml(o, travado)).join("");
  ["lstNovoArmazem", "lstBtnAdicionarArmazem"].forEach(id => { lstEl(id).disabled = travado; });
  lstArrastavel("armazem", travado);

  // formas de pagamento do Sem Venda
  travado = lstUi.formaSemBanco;
  lstMostrarErro("sv_forma_pagamento", travado ? "A lista de formas de pagamento ainda não está no banco: rode sql/listas_opcoes_sv_formas.sql no Supabase para poder editar. Enquanto isso o sistema usa as formas de sempre." : "");
  lstEl("lstFormaTbody").innerHTML = SV_FORMAS_OPCOES.map(o => lstLinhaFormaHtml(o, travado)).join("");
  ["lstNovaForma", "lstBtnAdicionarForma"].forEach(id => { lstEl(id).disabled = travado; });
  lstArrastavel("sv_forma_pagamento", travado);

  // motivos de declínio e de negação de crédito
  travado = lstUi.motSemBanco;
  Object.keys(LST_MOTIVOS).forEach(lista => {
    const m = LST_MOTIVOS[lista];
    const opcoes = lstOpcoesDa(lista);
    lstMostrarErro(lista, travado ? "As listas de motivos ainda não estão no banco: rode sql/listas_opcoes_motivos.sql no Supabase para poder editar. Enquanto isso o sistema usa os motivos de sempre." : "");
    lstEl(LST_TBODY[lista]).innerHTML = opcoes.filter(o => !o.fixo).map(o => lstLinhaMotivoHtml(lista, o, travado)).join("");
    lstEl(m.fixos).innerHTML = opcoes.filter(o => o.fixo).map(o => lstLinhaMotivoHtml(lista, o, travado)).join("");
    [m.campo, m.botao].forEach(id => { lstEl(id).disabled = travado; });
    lstArrastavel(lista, travado);
  });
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

async function lstAoReordenar(lista) {
  const valores = [...lstEl(LST_TBODY[lista]).querySelectorAll("tr")].map(tr => tr.dataset.valor);
  // os status já tinham a sua função (listas_opcoes.sql); a genérica vem com listas_opcoes_catalogo.sql (que os armazéns também exigem).
  // Sem esse SQL ainda, os status seguem pela antiga
  const { error } = lista === "previsto_status" && lstUi.catSemBanco
    ? await sb.rpc("reordenar_previsto_status", { p_valores: valores })
    : await sb.rpc("reordenar_lista_opcoes", { p_lista: lista, p_valores: valores });
  if (error) { toast("Erro ao reordenar: " + error.message); await listasAoAbrir(); return; }
  await lstDepoisDeMudar("Ordem salva.");
}

async function lstAoMudarAtivo(lista, valor, ativo) {
  if (!ativo) {
    if (lista === "previsto_status" && !lstPodeDesativar(PREVISTO_OPCOES, valor)) {
      toast("Deixe pelo menos um status ativo para processos novos.");
      await listasAoAbrir();
      return;
    }
    if (lista === "armazem" && !lstPodeDesativar(SV_ARMAZENS_OPCOES, valor)) {
      toast("Deixe pelo menos um armazém ativo para receber estoque.");
      await listasAoAbrir();
      return;
    }
    if (lista === "sv_forma_pagamento" && !lstPodeDesativar(SV_FORMAS_OPCOES, valor)) {
      toast("Deixe pelo menos uma forma de pagamento ativa para reservas e vendas novas.");
      await listasAoAbrir();
      return;
    }
    if (lista === "catalogo_regiao" && !lstRegioesFicamValidas(CATALOGO_REGIOES_OPCOES.map(r => r.valor === valor ? Object.assign({}, r, { ativo: false }) : r))) {
      toast("Cada tabela de preço precisa de pelo menos uma região ativa.");
      await listasAoAbrir();
      return;
    }
  }
  const { error } = await sb.from("listas_opcoes").update({ ativo }).eq("lista", lista).eq("valor", valor);
  if (error) { toast("Erro ao salvar: " + error.message); await listasAoAbrir(); return; }
  const aviso = {
    previsto_status: ativo ? `${valor} volta a ser oferecido em processos novos.` : `${valor} não é mais oferecido em processos novos.`,
    catalogo_regiao: ativo ? `${valor} volta às grades de preço e aos seletores.` : `${valor} saiu das grades de preço e dos seletores. Os preços continuam guardados.`,
    catalogo_condicao: ativo ? `${valor} volta às grades de preço e aos seletores.` : `${valor} saiu das grades de preço e dos seletores. Os preços continuam guardados.`,
    armazem: ativo ? `${valor} volta a ser oferecido em processo novo, reserva nova e transferência.` : `${valor} não é mais oferecido para receber estoque novo. O que já está nele continua aparecendo.`,
    sv_forma_pagamento: ativo ? `${valor} volta a ser oferecida na reserva e na venda do Sem Venda.` : `${valor} não é mais oferecida na reserva e na venda do Sem Venda. As reservas que já a usam continuam mostrando.`
  };
  if (LST_MOTIVOS[lista]) {
    const onde = LST_MOTIVOS[lista].onde;
    aviso[lista] = ativo ? `O motivo "${valor}" volta a ser oferecido ${onde}.` : `O motivo "${valor}" não é mais oferecido ${onde}. O que já foi gravado com ele continua escrito assim.`;
  }
  await lstDepoisDeMudar(aviso[lista]);
}

async function lstAoMudarCor(valor, cor) {
  const { error } = await sb.from("listas_opcoes").update({ cor }).eq("lista", "previsto_status").eq("valor", valor);
  if (error) { toast("Erro ao salvar: " + error.message); await listasAoAbrir(); return; }
  await lstDepoisDeMudar("Cor salva.");
}

// marcar/desmarcar em qual tabela de preço a região aparece (grava extra.tabelas)
async function lstAoMudarTabela(valor, tabela, marcada) {
  const regiao = CATALOGO_REGIOES_OPCOES.find(r => r.valor === valor);
  if (!regiao) return;
  const tabelas = marcada ? [...new Set([...regiao.tabelas, tabela])] : regiao.tabelas.filter(t => t !== tabela);
  const depois = CATALOGO_REGIOES_OPCOES.map(r => r.valor === valor ? Object.assign({}, r, { tabelas }) : r);
  if (!marcada && !lstRegioesFicamValidas(depois)) {
    toast("Cada tabela de preço precisa de pelo menos uma região ativa.");
    await listasAoAbrir();
    return;
  }
  const { error } = await sb.from("listas_opcoes").update({ extra: { tabelas } }).eq("lista", "catalogo_regiao").eq("valor", valor);
  if (error) { toast("Erro ao salvar: " + error.message); await listasAoAbrir(); return; }
  await lstDepoisDeMudar(`${valor} ${marcada ? "passa a aparecer" : "deixa de aparecer"} na tabela ${tabela === "INDUSTRIA" ? "Indústria" : "Consumo, Frota e Revenda"}.`);
}

async function lstAoAdicionarArmazem(e) {
  e.preventDefault();
  const nome = lstNomeNormalizado(lstEl("lstNovoArmazem").value, LST_MANTEM_MAIUSCULA.armazem);
  if (await lstInserir("armazem", nome, {}, null, `${nome} adicionado. Já pode ser escolhido em processo novo, reserva e transferência.`)) lstEl("lstNovoArmazem").value = "";
}

async function lstAoAdicionarForma(e) {
  e.preventDefault();
  const nome = lstNomeNormalizado(lstEl("lstNovaForma").value);
  if (await lstInserir("sv_forma_pagamento", nome, {}, null, `${nome} adicionada. Já pode ser escolhida na reserva e na venda do Sem Venda.`)) lstEl("lstNovaForma").value = "";
}

async function lstAoAdicionarMotivo(lista, e) {
  e.preventDefault();
  const m = LST_MOTIVOS[lista];
  const nome = lstNomeNormalizado(lstEl(m.campo).value, LST_MANTEM_MAIUSCULA[lista]);
  if (await lstInserir(lista, nome, {}, null, `Motivo "${nome}" adicionado. Já pode ser escolhido ${m.onde}, antes do Outro.`)) lstEl(m.campo).value = "";
}

async function lstInserir(lista, nome, extra, cor, mensagem) {
  if (lstUi.ocupado) return false;
  const problema = lstProblemaNoNome(lstOpcoesDa(lista), nome, "", LST_QUEM[lista]);
  if (problema) { toast(problema); return false; }
  lstUi.ocupado = true;
  try {
    const { error } = await sb.from("listas_opcoes").insert({
      lista, valor: nome, ordem: lstProximaOrdem(lstOpcoesDa(lista)), ativo: true, cor: cor || null, fixo: false, extra: extra || {}
    });
    if (error) { toast("Erro ao adicionar: " + error.message); return false; }
    await lstDepoisDeMudar(mensagem);
    return true;
  } finally { lstUi.ocupado = false; }
}

async function lstAoAdicionarStatus(e) {
  e.preventDefault();
  const nome = lstNomeNormalizado(lstEl("lstNovoNome").value);
  if (await lstInserir("previsto_status", nome, {}, lstUi.novaCor, `${nome} adicionado. Entra como a última coluna antes de FINALIZADO.`)) {
    lstEl("lstNovoNome").value = "";
    lstUi.novaCor = "cinza";
    lstPintarNovaCor();
  }
}

async function lstAoAdicionarRegiao(e) {
  e.preventDefault();
  const nome = lstNomeNormalizado(lstEl("lstNovaRegiao").value);
  const tabelas = [lstEl("lstNovaRegiaoNormal").checked ? "NORMAL" : null, lstEl("lstNovaRegiaoIndustria").checked ? "INDUSTRIA" : null].filter(Boolean);
  if (!tabelas.length) { toast("Marque em qual tabela de preço a região aparece."); return; }
  if (await lstInserir("catalogo_regiao", nome, { tabelas }, null, `${nome} adicionada. Os preços dela entram pela tela do Catálogo (coluna ${nome}).`)) lstEl("lstNovaRegiao").value = "";
}

async function lstAoAdicionarCondicao(e) {
  e.preventDefault();
  const nome = lstNomeNormalizado(lstEl("lstNovaCondicao").value);
  if (await lstInserir("catalogo_condicao", nome, {}, null, `${nome} adicionada. Os preços dela entram pela tela do Catálogo (linha ${nome}).`)) lstEl("lstNovaCondicao").value = "";
}

/* ---- renomear com prévia: o banco atualiza o que usa o nome, tudo de uma vez ---- */

function lstAbrirRenomear(lista, valor) {
  lstUi.renomeando = { lista, valor };
  lstUi.previa = null;
  const rotulo = LST_ROTULO[lista];
  lstEl("lstRenTitulo").textContent = `Renomear ${rotulo}`;
  lstEl("lstRenSub").textContent = `${rotulo.charAt(0).toUpperCase() + rotulo.slice(1)} atual: ${valor}`;
  lstEl("lstRenNome").value = valor;
  lstEl("lstRenDica").textContent = LST_MANTEM_MAIUSCULA[lista] ? "O nome é gravado do jeito que você digitar." : "O nome é gravado em letras maiúsculas.";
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

// o texto da prévia dos status: quantos processos mudam de nome
function lstTextoPrevia(de, para, varejo, semVenda) {
  const total = varejo + semVenda;
  if (!total) return `Nenhum processo usa <b>${escapeHtml(de)}</b> agora. Só o nome na lista muda para <b>${escapeHtml(para)}</b>.`;
  const partes = [];
  if (varejo) partes.push(`<b>${varejo} ${varejo === 1 ? "processo" : "processos"} do Varejo</b>`);
  if (semVenda) partes.push(`<b>${semVenda} ${semVenda === 1 ? "processo" : "processos"} do Sem Venda</b>`);
  return `${partes.join(" e ")} ${total === 1 ? "passa" : "passam"} de <b>${escapeHtml(de)}</b> para <b>${escapeHtml(para)}</b>. O portal do representante também passa a mostrar o nome novo.`;
}

// a prévia de região e condição: quantos preços do catálogo mudam, e quantos pedidos antigos continuam com o nome velho
function lstTextoPreviaCat(de, para, precos, pedidos) {
  const nPrecos = precos === 1 ? "1 preço" : `${precos.toLocaleString("pt-BR")} preços`;
  const hist = pedidos ? ` ${pedidos === 1 ? "1 pedido ou proposta antigo continua escrito" : `${pedidos.toLocaleString("pt-BR")} pedidos e propostas antigos continuam escritos`} com <b>${escapeHtml(de)}</b>: fica como histórico da tabela usada na época.` : "";
  if (!precos) return `Nenhum preço do catálogo usa <b>${escapeHtml(de)}</b> agora. Só o nome na lista muda para <b>${escapeHtml(para)}</b>.${hist}`;
  return `<b>${nPrecos} do catálogo</b> ${precos === 1 ? "passa" : "passam"} de <b>${escapeHtml(de)}</b> para <b>${escapeHtml(para)}</b>.${hist}`;
}

// a prévia do armazém: quantos processos, reservas e registros do histórico de transferências passam a ter o nome novo
function lstTextoPreviaArm(de, para, processos, reservas, transferencias) {
  const plural = (n, um, varios) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
  const partes = [];
  if (processos) partes.push(`<b>${plural(processos, "processo", "processos")}</b>`);
  if (reservas) partes.push(`<b>${plural(reservas, "reserva", "reservas")}</b>`);
  if (transferencias) partes.push(`<b>${plural(transferencias, "transferência de estoque", "transferências de estoque")}</b> no histórico`);
  if (!partes.length) return `Nenhum processo, reserva ou transferência usa <b>${escapeHtml(de)}</b> agora. Só o nome na lista muda para <b>${escapeHtml(para)}</b>.`;
  const junto = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
  const total = processos + reservas + transferencias;
  return `${junto} ${total === 1 ? "passa" : "passam"} de <b>${escapeHtml(de)}</b> para <b>${escapeHtml(para)}</b>. O Desfazer de uma transferência antiga continua devolvendo o estoque ao armazém certo.`;
}

// a prévia da forma de pagamento: quantas reservas do Sem Venda (na forma única ou na divisão do pagamento) passam a ter o nome novo
function lstTextoPreviaForma(de, para, reservas) {
  if (!reservas) return `Nenhuma reserva do Sem Venda usa <b>${escapeHtml(de)}</b> agora. Só o nome na lista muda para <b>${escapeHtml(para)}</b>.`;
  return `<b>${reservas.toLocaleString("pt-BR")} ${reservas === 1 ? "reserva" : "reservas"} do Sem Venda</b> ${reservas === 1 ? "passa" : "passam"} de <b>${escapeHtml(de)}</b> para <b>${escapeHtml(para)}</b>, na forma de pagamento e na divisão do pagamento de cada venda.`;
}

// a prévia do motivo: só a lista muda; as propostas ou os pedidos que já guardam o texto continuam escritos como estão (histórico)
function lstTextoPreviaMot(lista, de, para, registros) {
  const un = LST_MOTIVOS[lista].unidade;
  const escrito = lista === "motivo_declinio" ? "escrita" : "escrito"; // proposta (feminino) x pedido (masculino)
  const hist = registros
    ? ` ${registros.toLocaleString("pt-BR")} ${registros === 1 ? un[0] : un[1]} ${registros === 1 ? "continua" : "continuam"} ${registros === 1 ? escrito : escrito + "s"} com <b>${escapeHtml(de)}</b>: fica como histórico do que foi escolhido na época.`
    : "";
  return `O nome na lista passa de <b>${escapeHtml(de)}</b> para <b>${escapeHtml(para)}</b>, e é o que será oferecido ${LST_MOTIVOS[lista].onde} daqui pra frente.${hist}`;
}

async function lstChamarRenomear(lista, de, para, confirmar) {
  if (lista === "previsto_status") return sb.rpc("renomear_previsto_status", { p_de: de, p_para: para, p_confirmar: confirmar });
  if (lista === "armazem") return sb.rpc("renomear_armazem", { p_de: de, p_para: para, p_confirmar: confirmar });
  if (lista === "sv_forma_pagamento") return sb.rpc("renomear_forma_pagamento_sv", { p_de: de, p_para: para, p_confirmar: confirmar });
  if (LST_MOTIVOS[lista]) return sb.rpc("renomear_motivo", { p_lista: lista, p_de: de, p_para: para, p_confirmar: confirmar });
  return sb.rpc("renomear_item_catalogo", { p_lista: lista, p_de: de, p_para: para, p_confirmar: confirmar });
}

async function lstVerPrevia() {
  if (lstUi.ocupado || !lstUi.renomeando) return;
  const { lista, valor: de } = lstUi.renomeando;
  const para = lstNomeNormalizado(lstEl("lstRenNome").value, LST_MANTEM_MAIUSCULA[lista]);
  const problema = lstProblemaNoNome(lstOpcoesDa(lista), para, de, LST_QUEM[lista]);
  if (problema) { lstErroRenomear(problema); return; }
  lstErroRenomear("");
  lstUi.ocupado = true;
  try {
    const { data, error } = await lstChamarRenomear(lista, de, para, false);
    if (error) { lstErroRenomear(error.message); return; }
    let total, texto;
    if (lista === "previsto_status") {
      const varejo = Number(data && data.varejo) || 0, semVenda = Number(data && data.sem_venda) || 0;
      total = varejo + semVenda;
      texto = lstTextoPrevia(de, para, varejo, semVenda);
    } else if (lista === "armazem") {
      const proc = Number(data && data.processos) || 0, res = Number(data && data.reservas) || 0, tr = Number(data && data.transferencias) || 0;
      total = proc + res + tr;
      texto = lstTextoPreviaArm(de, para, proc, res, tr);
    } else if (lista === "sv_forma_pagamento") {
      total = Number(data && data.reservas) || 0;
      texto = lstTextoPreviaForma(de, para, total);
    } else if (LST_MOTIVOS[lista]) {
      total = 0; // nenhum registro é atualizado: o botão fica só "Renomear"
      texto = lstTextoPreviaMot(lista, de, para, Number(data && data.registros) || 0);
    } else {
      total = Number(data && data.precos) || 0;
      texto = lstTextoPreviaCat(de, para, total, Number(data && data.pedidos) || 0);
    }
    lstUi.previa = { lista, de, para, total };
    const caixa = lstEl("lstRenPrevia");
    caixa.innerHTML = texto;
    caixa.style.display = "";
    const btn = lstEl("lstRenConfirmar");
    btn.disabled = false;
    const unidade = lista === "previsto_status" ? ["processo", "processos"] : lista === "armazem" ? ["registro", "registros"] : lista === "sv_forma_pagamento" ? ["reserva", "reservas"] : ["preço", "preços"];
    btn.textContent = total ? `Renomear e atualizar ${total.toLocaleString("pt-BR")} ${total === 1 ? unidade[0] : unidade[1]}` : "Renomear";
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

// Os preços do catálogo carregados nesta tela ficam com o nome velho da região ou da condição depois de renomear: recarrega.
async function lstRecarregarPrecos() {
  try {
    const r = await selectTudoPaginado("produtos_precos", "id");
    if (!r.error && Array.isArray(r.data)) state.produtos_precos = r.data.map(precoFromRow);
  } catch (_) { /* a tela mostra os preços velhos até recarregar a página */ }
}

async function lstConfirmarRenomear() {
  const p = lstUi.previa;
  if (lstUi.ocupado || !p) return;
  lstUi.ocupado = true;
  lstEl("lstRenConfirmar").disabled = true;
  try {
    const { data, error } = await lstChamarRenomear(p.lista, p.de, p.para, true);
    if (error) { lstErroRenomear(error.message); lstEl("lstRenConfirmar").disabled = false; return; }
    lstFecharRenomear();
    let mensagem;
    if (p.lista === "previsto_status") {
      await lstRecarregarProcessos();
      const n = (Number(data && data.varejo) || 0) + (Number(data && data.sem_venda) || 0);
      mensagem = n ? `Renomeado. ${n} ${n === 1 ? "processo atualizado" : "processos atualizados"}.` : "Renomeado.";
    } else if (p.lista === "armazem") {
      try { if (typeof svCarregarDados === "function") await svCarregarDados(true); } catch (_) { /* a tela mostra o nome velho até recarregar a página */ }
      const n = (Number(data && data.processos) || 0) + (Number(data && data.reservas) || 0) + (Number(data && data.transferencias) || 0);
      mensagem = n ? `Renomeado. ${n.toLocaleString("pt-BR")} ${n === 1 ? "registro atualizado" : "registros atualizados"}.` : "Renomeado.";
    } else if (p.lista === "sv_forma_pagamento") {
      try { if (typeof svCarregarDados === "function") await svCarregarDados(true); } catch (_) { /* a tela mostra o nome velho até recarregar a página */ }
      const n = Number(data && data.reservas) || 0;
      mensagem = n ? `Renomeado. ${n.toLocaleString("pt-BR")} ${n === 1 ? "reserva atualizada" : "reservas atualizadas"}.` : "Renomeado.";
    } else if (LST_MOTIVOS[p.lista]) {
      mensagem = "Renomeado. O que já foi gravado com o nome antigo continua escrito assim.";
    } else {
      await lstRecarregarPrecos();
      const n = Number(data && data.precos) || 0;
      mensagem = n ? `Renomeado. ${n.toLocaleString("pt-BR")} ${n === 1 ? "preço atualizado" : "preços atualizados"}.` : "Renomeado.";
    }
    await lstDepoisDeMudar(mensagem);
  } finally { lstUi.ocupado = false; }
}

function initListasOpcoes() {
  const wrap = lstEl("listasWrap");
  if (!wrap) return;
  lstEl("lstStatusForm").addEventListener("submit", lstAoAdicionarStatus);
  lstEl("lstRegiaoForm").addEventListener("submit", lstAoAdicionarRegiao);
  lstEl("lstCondicaoForm").addEventListener("submit", lstAoAdicionarCondicao);
  lstEl("lstArmazemForm").addEventListener("submit", lstAoAdicionarArmazem);
  lstEl("lstFormaForm").addEventListener("submit", lstAoAdicionarForma);
  Object.keys(LST_MOTIVOS).forEach(lista => lstEl(LST_MOTIVOS[lista].form).addEventListener("submit", (e) => lstAoAdicionarMotivo(lista, e)));
  lstEl("lstAbas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lsttab]");
    if (!b) return;
    admUi.lstTab = b.dataset.lsttab;
    admAplicarSecao();
  });
  wrap.addEventListener("change", (e) => {
    const sw = e.target.closest("[data-lstativo]");
    if (sw) { lstAoMudarAtivo(sw.dataset.lista, sw.dataset.lstativo, sw.checked); return; }
    const tab = e.target.closest("[data-lsttabela]");
    if (tab) lstAoMudarTabela(tab.dataset.lstvalor, tab.dataset.lsttabela, tab.checked);
  });
  lstEl("lstNovoNome").addEventListener("input", () => { lstEl("lstNovaPrevia").innerHTML = lstPillCor(lstUi.novaCor, lstNomeNovoStatus()); });
  lstEl("lstNovaCor").addEventListener("click", (e) => lstAbrirCor(e.currentTarget, ""));
  wrap.addEventListener("click", (e) => {
    const cor = e.target.closest("[data-lstcor]");
    if (cor) { lstAbrirCor(cor, cor.dataset.lstcor); return; }
    const ren = e.target.closest("[data-lstren]");
    if (ren && !ren.disabled) lstAbrirRenomear(ren.dataset.lista, ren.dataset.lstren);
  });
  lstEl("lstRenNome").addEventListener("input", (e) => {
    // o campo é "sem maiúsculo automático" (armazém mantém a maiúscula digitada); nas outras listas ele passa a maiúsculas aqui
    const campo = e.target;
    if (lstUi.renomeando && !LST_MANTEM_MAIUSCULA[lstUi.renomeando.lista] && campo.value !== campo.value.toUpperCase()) {
      const ini = campo.selectionStart, fim = campo.selectionEnd;
      campo.value = campo.value.toUpperCase();
      try { campo.setSelectionRange(ini, fim); } catch (_) { /* sem seleção */ }
    }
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
