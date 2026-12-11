/* Testa sql/crm_faturamento_melhorias.sql num Postgres local (PGlite) com o CRM dos arquivos de sql/.
 *
 * Rodar:  node testes/sql-crm-faturamento-melhorias.mjs   (na pasta controle-estoque; precisa do npm install em sql/migracao_codigos/testes)
 *
 * Confere: "Salvar percentuais" (quem pode, limites, repetir sem duplicar), o faturamento de referência da comissão do
 * representante (guarda o faturamento de cada cliente na hora de salvar, acompanha correção/exclusão só quando marcado de novo,
 * preenche o que já estava salvo) e que o script roda duas vezes sem erro. Se mudar uma regra de propósito, mude o teste junto.
 */
import { montar, como, lerSql } from "./sql-base.mjs";

const { db, erros } = await montar();
if (erros.length) { console.log("ERRO AO MONTAR:", erros); process.exit(1); }

let ok = 0; const falhas = [];
const t = (nome, cond, detalhe) => { if (cond) ok++; else { falhas.push(nome + (detalhe !== undefined ? "  -> " + JSON.stringify(detalhe) : "")); } };

const U = {
  FIN:  "00000000-0000-0000-0000-00000000f001",
  ADM:  "00000000-0000-0000-0000-00000000a002", // papel Administrador do CRM
  VIEW: "00000000-0000-0000-0000-00000000a004", // Administrador, mas viewer (somente leitura)
  GES:  "00000000-0000-0000-0000-00000000b001",
  E1:   "00000000-0000-0000-0000-00000000e001",
  E2:   "00000000-0000-0000-0000-00000000e002"
};
await db.exec(`
  insert into user_roles (user_id, nome, email, role, is_admin) values
   ('${U.FIN}', 'Fin', 'fin@x', 'editor', false), ('${U.ADM}', 'Adm', 'adm@x', 'editor', false),
   ('${U.VIEW}', 'AdmView', 'view@x', 'viewer', false), ('${U.GES}', 'Ges', 'ges@x', 'editor', false),
   ('${U.E1}', 'Exe1', 'e1@x', 'editor', false), ('${U.E2}', 'Exe2', 'e2@x', 'editor', false);
  update user_roles set crm_papel = 'financeiro' where user_id = '${U.FIN}';
  update user_roles set crm_papel = 'gestao' where user_id = '${U.GES}';
  update user_roles set crm_papel = 'executivo', crm_sistema = 'atacado', crm_sistemas = array['atacado'] where user_id in ('${U.E1}', '${U.E2}');
`);

// pré-requisitos que a montagem base não roda: % por sistema e o papel Administrador
for (const f of ["crm_metas_mensais.sql", "crm_metas_por_sistema.sql", "crm_papel_administrador.sql"]) {
  const r = await db.exec(lerSql(f)).catch(e => ({ erro: e.message }));
  if (r && r.erro) { console.log("ERRO no pré-requisito " + f + ": " + r.erro); process.exit(1); }
}
await db.exec(`update user_roles set crm_papel = 'admin' where user_id in ('${U.ADM}', '${U.VIEW}')`);

// carteira: um representante (Rep Vale) com 2 clientes e 1 cliente solto
await db.exec(`
  insert into crm_clientes (id, nome, origem, tipo) values
    ('r1', 'Rep Vale', 'novo', 'representante'), ('c1', 'Cli Solto', 'novo', 'cliente'), ('c2', 'Cli A', 'novo', 'cliente'), ('c3', 'Cli B', 'novo', 'cliente');
  update crm_clientes set representante = 'Rep Vale' where nome in ('Cli A', 'Cli B');
  insert into crm_carteira (sistema, cliente, executivo_user_id, executivo_nome) values
    ('atacado', 'Cli Solto', '${U.E1}', 'Exe1'), ('atacado', 'Cli A', '${U.E1}', 'Exe1'), ('atacado', 'Cli B', '${U.E1}', 'Exe1');
`);

// ---------- o script roda duas vezes (repetível) e a conferência final dá tudo true
const r1 = await db.exec(lerSql("crm_faturamento_melhorias.sql")).catch(e => ({ erro: e.message }));
t("script roda sem erro (1ª vez)", !r1.erro, r1.erro);
const c1 = Array.isArray(r1) ? r1[r1.length - 1].rows[0] : null;
t("conferência da 1ª vez: tudo true", c1 && Object.values(c1).every(v => v === true), c1);

// ---------- Salvar percentuais
const pct = (u, sist, mes, lista) => como(db, u, `select crm_salvar_percentuais_comissao($1, $2::date, $3::jsonb)`, [sist, mes, JSON.stringify(lista)]);
const doMes = async (mes) => (await db.query(`select executivo_user_id as e, percentual::float as p from crm_comissao_percentual where sistema = 'atacado' and mes = $1::date order by e`, [mes])).rows;

const a = await pct(U.FIN, "atacado", "2026-12-17", [{ executivo_user_id: U.E1, percentual: 1.5 }, { executivo_user_id: U.E2, percentual: 2 }]);
t("financeiro salva os percentuais do mês", !a.erro, a.erro);
t("grava no 1º dia do mês, um por executivo", JSON.stringify(await doMes("2026-12-01")) === JSON.stringify([{ e: U.E1, p: 1.5 }, { e: U.E2, p: 2 }]), await doMes("2026-12-01"));
const b = await pct(U.FIN, "atacado", "2026-12-01", [{ executivo_user_id: U.E1, percentual: 1.8 }]);
t("salvar de novo troca só o % do executivo enviado (sem duplicar)", !b.erro && JSON.stringify(await doMes("2026-12-01")) === JSON.stringify([{ e: U.E1, p: 1.8 }, { e: U.E2, p: 2 }]), { b, linhas: await doMes("2026-12-01") });
const c = await pct(U.ADM, "atacado", "2026-12-01", [{ executivo_user_id: U.E2, percentual: 2.5 }]);
t("Administrador do CRM salva os percentuais", !c.erro, c.erro);
t("Administrador do CRM: valor gravado", (await doMes("2026-12-01")).some(x => x.e === U.E2 && x.p === 2.5), await doMes("2026-12-01"));
const semLancamento = await db.query(`select count(*)::int as n from crm_faturamento_lancamentos`);
t("salvar percentuais NÃO cria lançamento", semLancamento.rows[0].n === 0, semLancamento.rows);
const outroSistema = await pct(U.FIN, "encomenda", "2026-12-01", [{ executivo_user_id: U.E1, percentual: 3 }]);
t("o % vale só para o sistema pedido (encomenda não mexe no atacado)", !outroSistema.erro && (await doMes("2026-12-01")).find(x => x.e === U.E1).p === 1.8, outroSistema);

for (const [k, u] of [["gestão", U.GES], ["executivo", U.E1], ["Administrador somente leitura (viewer)", U.VIEW]]) {
  const r = await pct(u, "atacado", "2026-12-01", [{ executivo_user_id: U.E1, percentual: 9 }]);
  t(`${k} NÃO salva percentuais`, !!r.erro, r);
}
t("gestão: erro é o da regra do papel", /Só o financeiro salva o percentual/.test((await pct(U.GES, "atacado", "2026-12-01", [{ executivo_user_id: U.E1, percentual: 9 }])).erro || ""));
t("nada foi gravado pelos barrados", (await doMes("2026-12-01")).find(x => x.e === U.E1).p === 1.8, await doMes("2026-12-01"));

const acima = await pct(U.FIN, "atacado", "2026-12-01", [{ executivo_user_id: U.E1, percentual: 100.01 }]);
t("percentual acima de 100 é recusado", acima.erro && /entre 0 e 100/.test(acima.erro), acima);
const negativo = await pct(U.FIN, "atacado", "2026-12-01", [{ executivo_user_id: U.E1, percentual: -1 }]);
t("percentual negativo é recusado", negativo.erro && /entre 0 e 100/.test(negativo.erro), negativo);
const zero = await pct(U.FIN, "atacado", "2026-11-01", [{ executivo_user_id: U.E1, percentual: 0 }]);
t("percentual 0 é aceito", !zero.erro, zero);
const e100 = await pct(U.FIN, "atacado", "2026-11-01", [{ executivo_user_id: U.E2, percentual: 100 }]);
t("percentual 100 é aceito", !e100.erro, e100);
const vazio = await pct(U.FIN, "atacado", "2026-12-01", []);
t("lista vazia é recusada", vazio.erro && /pelo menos um executivo/.test(vazio.erro), vazio);
const sistemaRuim = await pct(U.FIN, "varejo", "2026-12-01", [{ executivo_user_id: U.E1, percentual: 1 }]);
t("sistema inválido é recusado", sistemaRuim.erro && /Sistema inválido/.test(sistemaRuim.erro), sistemaRuim);
const semMes = await como(db, U.FIN, `select crm_salvar_percentuais_comissao('atacado', null, '[{"executivo_user_id":"${U.E1}","percentual":1}]'::jsonb)`);
t("sem mês é recusado", semMes.erro && /Informe o mês/.test(semMes.erro), semMes);
const duasLinhas = await pct(U.FIN, "atacado", "2026-10-01", [{ executivo_user_id: U.E1, percentual: 1 }, { executivo_user_id: U.E2, percentual: 200 }]);
t("um % inválido na lista desfaz tudo (nada fica pela metade)", duasLinhas.erro && (await doMes("2026-10-01")).length === 0, { duasLinhas, linhas: await doMes("2026-10-01") });

// ---------- faturamento de referência da comissão do representante
const lanc = (u, itens) => como(db, u, `select crm_salvar_lancamento('atacado', '2026-12-01', '2026-12-05', $1::jsonb, null) as id`, [JSON.stringify(itens)]);
const L1 = await lanc(U.FIN, [{ cliente: "Cli A", valor: 5000 }, { cliente: "Cli Solto", valor: 700 }]);
t("lançamento criado para o teste", L1.rows && L1.rows[0].id, L1);
const idL1 = L1.rows[0].id;
const salvaRep = (u, itens) => como(db, u, `select crm_salvar_comissao_representante('atacado', 'Rep Vale', '2026-12-01', 2, $1::jsonb)`, [JSON.stringify(itens)]);
const marca = (u, mes) => como(db, u, `select crm_marcar_base_comissao_representante('atacado', 'Rep Vale', $1::date)`, [mes || "2026-12-01"]);
const bases = async () => (await db.query(`select cliente, valor::float as valor, faturamento_base::float as base from crm_representante_comissao where representante = 'Rep Vale' and mes = '2026-12-01' order by cliente`)).rows;

const s1 = await salvaRep(U.FIN, [{ cliente: "Cli A", valor: 100, ajustado: false }, { cliente: "Cli B", valor: 0, ajustado: false }]);
t("comissão do representante salva (função que já existia)", !s1.erro, s1);
t("recém salva, a referência ainda está vazia (a tela marca em seguida)", (await bases()).every(x => x.base === null), await bases());
const m1 = await marca(U.FIN);
t("financeiro marca a referência", !m1.erro, m1);
t("referência = faturamento do cliente no mês (Cli A 5000, Cli B sem lançamento = 0)", JSON.stringify(await bases()) === JSON.stringify([{ cliente: "Cli A", valor: 100, base: 5000 }, { cliente: "Cli B", valor: 0, base: 0 }]), await bases());

// um lançamento corrigido depois NÃO muda a referência (é isso que a tela compara para avisar)
const corr = await como(db, U.FIN, `select crm_atualizar_lancamento($1::uuid, '2026-12-01', '2026-12-05', $2::jsonb, null)`, [idL1, JSON.stringify([{ cliente: "Cli A", valor: 6100 }, { cliente: "Cli Solto", valor: 700 }])]);
t("lançamento corrigido para 6.100", !corr.erro, corr);
t("depois da correção a referência continua 5.000 (o faturamento de hoje é outro)", (await bases()).find(x => x.cliente === "Cli A").base === 5000, await bases());
const hoje = (await db.query(`select coalesce(sum(i.valor),0)::float as v from crm_faturamento_itens i join crm_faturamento_lancamentos l on l.id = i.lancamento_id where i.cliente = 'Cli A' and l.periodo_de >= '2026-12-01' and l.periodo_de < '2027-01-01'`)).rows[0].v;
t("o faturamento de hoje do Cli A é 6.100 (diferente da referência: a tela avisa)", hoje === 6100, hoje);
// salvar de novo e marcar de novo: a referência acompanha
await salvaRep(U.FIN, [{ cliente: "Cli A", valor: 122, ajustado: false }, { cliente: "Cli B", valor: 0, ajustado: false }]);
t("salvar a comissão de novo zera a referência até marcar (função de salvar apaga e regrava as linhas)", (await bases()).every(x => x.base === null), await bases());
await marca(U.FIN);
t("marcar de novo pega o faturamento de agora (6.100)", (await bases()).find(x => x.cliente === "Cli A").base === 6100, await bases());
// exclusão: o faturamento cai para 0
const excl = await como(db, U.FIN, `select crm_excluir_lancamento($1::uuid)`, [idL1]);
t("lançamento excluído", !excl.erro, excl);
await marca(U.ADM);
t("Administrador do CRM marca a referência (depois da exclusão: tudo 0)", (await bases()).every(x => x.base === 0), await bases());
t("marcar não mexe no valor nem na data do salvamento", (await db.query(`select count(*)::int as n from crm_representante_comissao where representante = 'Rep Vale' and mes = '2026-12-01' and valor in (122, 0)`)).rows[0].n === 2);

for (const [k, u] of [["gestão", U.GES], ["executivo", U.E1], ["Administrador somente leitura (viewer)", U.VIEW]]) {
  const r = await marca(u);
  t(`${k} NÃO marca a referência`, !!r.erro, r);
}
const mesRuim = await marca(U.FIN, "2026-12-15");
t("mês que não é dia 1 é recusado", mesRuim.erro && /Mês inválido/.test(mesRuim.erro), mesRuim);
const marcaSistemaRuim = await como(db, U.FIN, `select crm_marcar_base_comissao_representante('varejo', 'Rep Vale', '2026-12-01')`);
t("sistema inválido é recusado ao marcar", marcaSistemaRuim.erro && /Sistema inválido/.test(marcaSistemaRuim.erro), marcaSistemaRuim);

// ---------- o que já estava salvo antes do script ganha a referência na 2ª rodada (só onde está vazio)
await db.exec(`update crm_representante_comissao set faturamento_base = null where representante = 'Rep Vale'`);
const L2 = await lanc(U.FIN, [{ cliente: "Cli A", valor: 2500 }]);
t("novo lançamento para o teste da 2ª rodada", L2.rows && L2.rows[0].id, L2);
await db.exec(`update crm_representante_comissao set faturamento_base = 123.45 where representante = 'Rep Vale' and cliente = 'Cli B'`);
const r2 = await db.exec(lerSql("crm_faturamento_melhorias.sql")).catch(e => ({ erro: e.message }));
t("script roda sem erro (2ª vez)", !r2.erro, r2.erro);
t("2ª rodada: preenche o que estava vazio (Cli A = 2.500)", (await bases()).find(x => x.cliente === "Cli A").base === 2500, await bases());
t("2ª rodada: NÃO sobrescreve o que já tinha referência (Cli B continua 123,45)", (await bases()).find(x => x.cliente === "Cli B").base === 123.45, await bases());
const c2 = Array.isArray(r2) ? r2[r2.length - 1].rows[0] : null;
t("conferência da 2ª vez: tudo true", c2 && Object.values(c2).every(v => v === true), c2);

// ---------- ninguém, fora quem lança, lê/escreve direto nas tabelas
const direto = await como(db, U.E1, `update crm_comissao_percentual set percentual = 99 returning 1`);
t("executivo não altera o % direto na tabela (sem política de escrita)", !direto.rows || direto.rows.length === 0 || !!direto.erro, direto);

console.log(`${ok} conferências passaram.`);
if (falhas.length) { console.log("FALHARAM " + falhas.length + ":\n - " + falhas.join("\n - ")); process.exit(1); }
console.log("Tudo certo.");
