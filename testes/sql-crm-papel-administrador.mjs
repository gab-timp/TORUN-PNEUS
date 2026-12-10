/* Testa sql/crm_papel_administrador.sql num Postgres local (PGlite) com o CRM dos arquivos de sql/.
 *
 * Rodar:  node testes/sql-crm-papel-administrador.mjs   (na pasta controle-estoque; precisa do npm install em sql/migracao_codigos/testes)
 *
 * Monta o CRM, roda o script do Administrador DUAS vezes (tem que ser repetível), confere a regra de papéis, quem registra ligação,
 * quem lança faturamento e comissão e a lista de responsáveis. Se mudar uma regra de propósito, mude o teste junto.
 */
import { montar, como, lerSql } from "./sql-base.mjs";

const { db, erros } = await montar();
if (erros.length) { console.log("ERRO AO MONTAR:", erros); process.exit(1); }

let ok = 0; const falhas = [];
const t = (nome, cond, detalhe) => { if (cond) ok++; else { falhas.push(nome + (detalhe !== undefined ? "  -> " + JSON.stringify(detalhe) : "")); } };

const U = {
  GERAL: "00000000-0000-0000-0000-00000000a001", // administrador geral, sem papel
  ADM:   "00000000-0000-0000-0000-00000000a002", // papel Administrador (não é admin geral)
  ADMC:  "00000000-0000-0000-0000-00000000a003", // Administrador com carteira própria
  VIEW:  "00000000-0000-0000-0000-00000000a004", // Administrador, mas role viewer (somente leitura)
  FIN:   "00000000-0000-0000-0000-00000000f001",
  GES:   "00000000-0000-0000-0000-00000000b001",
  GESC:  "00000000-0000-0000-0000-00000000b002", // gestão com carteira própria
  E1:    "00000000-0000-0000-0000-00000000e001",
  E2:    "00000000-0000-0000-0000-00000000e002",
  GEXE:  "00000000-0000-0000-0000-00000000a005", // administrador geral com papel executivo marcado (teste)
  SEM:   "00000000-0000-0000-0000-00000000c001"  // sem linha em user_roles
};
await db.exec(`
  insert into user_roles (user_id, nome, email, role, is_admin) values
   ('${U.GERAL}', 'Geral', 'geral@x', 'editor', true),
   ('${U.ADM}', 'Adm', 'adm@x', 'editor', false),
   ('${U.ADMC}', 'AdmC', 'admc@x', 'editor', false),
   ('${U.VIEW}', 'AdmView', 'view@x', 'viewer', false),
   ('${U.FIN}', 'Fin', 'fin@x', 'editor', false),
   ('${U.GES}', 'Ges', 'ges@x', 'editor', false),
   ('${U.GESC}', 'GesC', 'gesc@x', 'editor', false),
   ('${U.E1}', 'Exe1', 'e1@x', 'editor', false),
   ('${U.E2}', 'Exe2', 'e2@x', 'editor', false),
   ('${U.GEXE}', 'GeralExe', 'gexe@x', 'editor', true);
  update user_roles set crm_papel = 'financeiro' where user_id = '${U.FIN}';
  update user_roles set crm_papel = 'gestao' where user_id = '${U.GES}';
  update user_roles set crm_papel = 'gestao', crm_tem_carteira = true where user_id = '${U.GESC}';
  update user_roles set crm_papel = 'executivo', crm_sistema = 'atacado', crm_sistemas = array['atacado'] where user_id in ('${U.E1}', '${U.E2}');
  update user_roles set crm_papel = 'executivo', crm_sistema = 'atacado', crm_sistemas = array['atacado'] where user_id = '${U.GEXE}';
  insert into crm_clientes (id, nome, origem) values ('c1','Cli E1','novo'),('c2','Cli E2','novo'),('c3','Cli GESC','novo'),('c4','Cli ADMC','novo'),('c5','Cli GEXE','novo');
  insert into crm_carteira (sistema, cliente, executivo_user_id, executivo_nome) values
   ('atacado','Cli E1','${U.E1}','Exe1'), ('atacado','Cli E2','${U.E2}','Exe2'), ('atacado','Cli GESC','${U.GESC}','GesC'),
   ('atacado','Cli ADMC','${U.E1}','Exe1'), ('atacado','Cli GEXE','${U.GEXE}','GeralExe');
`);

// ---------- ANTES do script: o banco não aceita o papel novo
const antes = await db.query(`update user_roles set crm_papel = 'admin' where user_id = '${U.ADM}'`).then(() => null, e => e.message);
t("antes do SQL: 'admin' é recusado pela regra de papéis", antes && /check|violat/i.test(antes), antes);

// ---------- roda o script (duas vezes: precisa ser repetível)
const res1 = await db.exec(lerSql("crm_papel_administrador.sql")).catch(e => ({ erro: e.message }));
t("script roda sem erro (1ª vez)", !res1.erro, res1.erro);
const confere1 = Array.isArray(res1) ? res1[res1.length - 1].rows[0] : null;
t("conferência da 1ª vez: tudo true", confere1 && Object.values(confere1).every(v => v === true), confere1);

await db.exec(`
  update user_roles set crm_papel = 'admin' where user_id in ('${U.ADM}', '${U.VIEW}');
  update user_roles set crm_papel = 'admin', crm_tem_carteira = true where user_id = '${U.ADMC}';
`);
const res2 = await db.exec(lerSql("crm_papel_administrador.sql")).catch(e => ({ erro: e.message }));
t("script roda sem erro (2ª vez)", !res2.erro, res2.erro);
const confere2 = Array.isArray(res2) ? res2[res2.length - 1].rows[0] : null;
t("conferência da 2ª vez: tudo true", confere2 && Object.values(confere2).every(v => v === true), confere2);

// não troca duas vezes
const dup = await db.query(`
  select proname, (length(prosrc) - length(replace(prosrc, 'not current_user_crm_admin()', ''))) / length('not current_user_crm_admin()') as n
  from pg_proc where proname in ('crm_salvar_lancamento','crm_atualizar_lancamento','crm_excluir_lancamento','crm_salvar_comissao_representante') order by 1`);
t("4 funções do faturamento, 1 ajuste cada (sem troca em dobro)", dup.rows.length === 4 && dup.rows.every(r => Number(r.n) === 1), dup.rows);
const dup2 = await db.query(`
  select proname, (length(prosrc) - length(replace(prosrc, 'nullif(u.crm_papel', ''))) / length('nullif(u.crm_papel') as n
  from pg_proc where prosrc like '%nullif(u.crm_papel%' order by 1`);
t("funções da lista de responsáveis ajustadas, 1 vez cada", dup2.rows.length >= 4 && dup2.rows.every(r => Number(r.n) === 1), dup2.rows);

// ---------- regra de papéis
const lixo2 = await db.query(`update user_roles set crm_papel = 'foo' where user_id = '${U.E2}'`).then(() => "sem erro", e => e.message);
t("papel inventado (linha existente) é recusado", /check|violat/i.test(lixo2), lixo2);

// ---------- papel efetivo
const papel = async (u) => (await como(db, u, `select current_user_crm_papel() as p, current_user_crm_admin() as a`)).rows[0];
const esperado = { ADM: ["gestao", true], ADMC: ["gestao", true], VIEW: ["gestao", true], FIN: ["financeiro", false], GES: ["gestao", false], GESC: ["gestao", false], E1: ["executivo", false], GERAL: ["gestao", false], GEXE: ["executivo", false], SEM: [null, false] };
for (const [k, [p, a]] of Object.entries(esperado)) {
  const r = await papel(U[k]);
  t(`papel efetivo de ${k} = ${p} / admin=${a}`, r && r.p === p && r.a === a, r);
}

// ---------- o Administrador enxerga e age como a gestão
const carteiraDe = async (u) => (await como(db, u, `select cliente from crm_carteira order by 1`)).rows.map(r => r.cliente);
t("Administrador lê toda a carteira", (await carteiraDe(U.ADM)).length === 5, await carteiraDe(U.ADM));
t("executivo só lê a própria carteira", JSON.stringify(await carteiraDe(U.E1)) === JSON.stringify(["Cli ADMC", "Cli E1"]), await carteiraDe(U.E1));
const redistribui = await como(db, U.ADM, `update crm_carteira set executivo_user_id = '${U.E2}', executivo_nome = 'Exe2' where cliente = 'Cli ADMC' returning cliente`);
t("Administrador redistribui carteira (como a gestão)", redistribui.rows && redistribui.rows.length === 1, redistribui);
await db.exec(`update crm_carteira set executivo_user_id = '${U.E1}', executivo_nome = 'Exe1' where cliente = 'Cli ADMC'`);
const exeRedistribui = await como(db, U.E1, `update crm_carteira set executivo_nome = 'x' where cliente = 'Cli E2' returning cliente`);
t("executivo NÃO mexe na carteira do outro", exeRedistribui.rows && exeRedistribui.rows.length === 0, exeRedistribui);

// ---------- ligação: quem registra em quem
const lig = (uid, cliente, quemId) => como(db, uid,
  `insert into crm_ligacoes (sistema, cliente, resultado, executivo_user_id, executivo_nome) values ('atacado', $1, 'Não atendeu', $2, 'x') returning id`, [cliente, quemId || uid]);
const permitida = r => !!(r.rows && r.rows.length === 1);
t("Administrador registra ligação em cliente de executivo", permitida(await lig(U.ADM, "Cli E1")));
t("Administrador registra em cliente de OUTRO executivo (E2)", permitida(await lig(U.ADM, "Cli E2")));
t("Administrador registra em cliente da gestão com carteira", permitida(await lig(U.ADM, "Cli GESC")));
t("Administrador com carteira própria também registra em qualquer cliente", permitida(await lig(U.ADMC, "Cli E2")));
t("Administrador NÃO registra no nome de outra pessoa", !permitida(await lig(U.ADM, "Cli E1", U.E1)), await lig(U.ADM, "Cli E1", U.E1));
t("Administrador NÃO registra em cliente que não existe na carteira", !permitida(await lig(U.ADM, "Cli Fantasma")));
t("Administrador somente leitura (viewer) NÃO registra", !permitida(await lig(U.VIEW, "Cli E1")));
t("executivo registra no cliente dele", permitida(await lig(U.E1, "Cli E1")));
t("executivo NÃO registra no cliente do outro", !permitida(await lig(U.E1, "Cli E2")));
t("gestão sem carteira própria NÃO registra", !permitida(await lig(U.GES, "Cli E1")));
t("gestão com carteira própria registra no cliente dela", permitida(await lig(U.GESC, "Cli GESC")));
t("gestão com carteira própria NÃO registra no cliente de outro", !permitida(await lig(U.GESC, "Cli E1")));
t("financeiro NÃO registra", !permitida(await lig(U.FIN, "Cli E1")));
t("administrador geral SEM papel marcado NÃO registra no cliente dos outros (continua gestão)", !permitida(await lig(U.GERAL, "Cli E1")));
t("administrador geral com papel executivo marcado age como executivo (no cliente dele)", permitida(await lig(U.GEXE, "Cli GEXE")));
t("administrador geral com papel executivo marcado NÃO registra no cliente dos outros", !permitida(await lig(U.GEXE, "Cli E1")));
const gravadas = await como(db, U.GES, `select executivo_user_id from crm_ligacoes where cliente = 'Cli E2'`);
t("a ligação do Administrador no cliente da E2 fica no nome do Administrador", gravadas.rows && gravadas.rows.some(r => r.executivo_user_id === U.ADM) && gravadas.rows.every(r => r.executivo_user_id !== U.E2), gravadas);

// ---------- kanban: o Administrador mexe em contatos e etapas (como a gestão)
const neg = await como(db, U.ADM, `insert into crm_negociacoes (sistema, cliente, numero, etapa) values ('atacado','Cli E2', 1, 'Primeiro contato') returning id`);
t("Administrador cria contato (cartão) do kanban em cliente de outro", permitida(neg), neg);
const hist = await como(db, U.ADM, `insert into crm_etapa_historico (sistema, cliente, de, para, origem, por_user_id, por_nome) values ('atacado','Cli E2', null, 'Em negociação', 'kanban', '${U.ADM}', 'Adm') returning id`);
t("Administrador grava histórico de etapa", permitida(hist), hist);

// ---------- faturamento e comissão
const lanc = (u, cli) => como(db, u, `select crm_salvar_lancamento('atacado', '2026-12-01', '2026-12-05', $1::jsonb, null) as id`, [JSON.stringify([{ cliente: cli, valor: 1000 }])]);
const fin = await lanc(U.FIN, "Cli E1");
t("financeiro lança faturamento (como sempre)", fin.rows && fin.rows[0].id, fin);
const adm = await lanc(U.ADM, "Cli E2");
t("Administrador lança faturamento", adm.rows && adm.rows[0].id, adm);
const admc = await lanc(U.ADMC, "Cli GESC");
t("Administrador com carteira lança faturamento", admc.rows && admc.rows[0].id, admc);
for (const [k, u] of [["gestão", U.GES], ["gestão com carteira", U.GESC], ["executivo", U.E1], ["administrador geral sem papel", U.GERAL], ["Administrador somente leitura", U.VIEW]]) {
  const r = await lanc(u, "Cli E1");
  t(`${k} NÃO lança faturamento`, !!r.erro, r);
  if (k !== "Administrador somente leitura") t(`${k}: erro é o da regra ("Só o financeiro lança")`, r.erro && /Só o financeiro lança o faturamento/.test(r.erro), r.erro);
}
// corrigir e excluir
const idAdm = adm.rows && adm.rows[0] ? adm.rows[0].id : "00000000-0000-0000-0000-000000000000";
const corr = await como(db, U.ADM, `select crm_atualizar_lancamento($1::uuid, '2026-12-01', '2026-12-06', $2::jsonb, null)`, [idAdm, JSON.stringify([{ cliente: "Cli E2", valor: 1500 }])]);
t("Administrador corrige lançamento", !corr.erro, corr);
const corrGes = await como(db, U.GES, `select crm_atualizar_lancamento($1::uuid, '2026-12-01', '2026-12-06', $2::jsonb, null)`, [idAdm, JSON.stringify([{ cliente: "Cli E2", valor: 1 }])]);
t("gestão NÃO corrige lançamento", corrGes.erro && /Só o financeiro/.test(corrGes.erro), corrGes);
const exclGes = await como(db, U.GES, `select crm_excluir_lancamento($1::uuid)`, [idAdm]);
t("gestão NÃO exclui lançamento", exclGes.erro && /Só o financeiro/.test(exclGes.erro), exclGes);
const excl = await como(db, U.ADM, `select crm_excluir_lancamento($1::uuid)`, [idAdm]);
t("Administrador exclui lançamento", !excl.erro, excl);
// leitura do faturamento: a gestão e o Administrador leem
const leGes = await como(db, U.ADM, `select count(*) as n from crm_faturamento_lancamentos`);
t("Administrador lê os lançamentos", leGes.rows && Number(leGes.rows[0].n) >= 1, leGes);
// comissão do representante: o Administrador passa da trava de papel (o erro, se houver, é de outro assunto)
const com = (u) => como(db, u, `select crm_salvar_comissao_representante('atacado', 'Rep Inexistente', '2026-12-01', 5, '[]'::jsonb)`);
const comAdm = await com(U.ADM), comGes = await com(U.GES), comFin = await com(U.FIN);
t("comissão do representante: gestão barrada pela regra do papel", comGes.erro && /Só o financeiro lança a comissão/.test(comGes.erro), comGes);
t("comissão do representante: Administrador passa da regra do papel", comAdm.erro ? !/Só o financeiro/.test(comAdm.erro) : true, comAdm);
t("comissão do representante: financeiro passa da regra do papel", comFin.erro ? !/Só o financeiro/.test(comFin.erro) : true, comFin);

// ---------- lista de responsáveis (gestão com carteira própria inclui o Administrador com a chave)
const resp = async (u, fn, arg) => (await como(db, u, `select nome from ${fn}('${arg}') order by 1`)).rows.map(r => r.nome);
const r1 = await resp(U.ADM, "crm_executivos", "atacado");
t("responsáveis: inclui executivos, gestão com carteira e Administrador com carteira", ["AdmC", "Exe1", "Exe2", "GesC"].every(n => r1.includes(n)), r1);
t("responsáveis: NÃO inclui Administrador/gestão/financeiro sem carteira", !["Adm", "AdmView", "Ges", "Fin", "Geral"].some(n => r1.includes(n)), r1);
const r2 = await como(db, U.ADM, `select * from crm_executivos_outro_sistema('encomenda')`);
t("outro sistema: lista sem erro para o Administrador", !r2.erro, r2);
const r2b = await como(db, U.ADM, `select nome from crm_executivos_outro_sistema('atacado')`);
t("outro sistema (destino encomenda): Administrador com carteira aparece", !r2b.erro && r2b.rows.some(r => r.nome === "AdmC"), r2b);
const meta = async (u) => (await como(db, U.GES, `select crm_recebe_meta('${u}') as b`)).rows[0].b;
t("recebe meta: Administrador com carteira sim", (await meta(U.ADMC)) === true);
t("recebe meta: Administrador sem carteira não", (await meta(U.ADM)) === false);
t("recebe meta: gestão sem carteira não (como antes)", (await meta(U.GES)) === false);
const metas = await como(db, U.ADM, `select nome from crm_executivos_metas()`);
t("tela de metas: Administrador abre (conta como gestão) e vê quem recebe meta", !metas.erro && metas.rows.some(r => r.nome === "AdmC"), metas);

// ---------- troca de executivo (usa a mesma lista)
const troca = await como(db, U.ADM, `select crm_trocar_executivo('atacado', 'Cli E1', '${U.ADMC}')`);
t("Administrador troca o executivo para um Administrador com carteira", !troca.erro, troca);
const troca2 = await como(db, U.ADM, `select crm_trocar_executivo('atacado', 'Cli E1', '${U.ADM}')`);
t("Administrador SEM carteira não pode ser escolhido como responsável", !!troca2.erro, troca2);

console.log(`${ok} conferências passaram.`);
if (falhas.length) { console.log("FALHARAM " + falhas.length + ":\n - " + falhas.join("\n - ")); process.exit(1); }
console.log("Tudo certo.");
