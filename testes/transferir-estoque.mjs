// Teste do SQL sql/transferir_estoque_varejo_sem_venda.sql num Postgres de verdade (PGlite), com tabelas de mentira.
// Rodar: "C:\Program Files\nodejs\node.exe" testes\transferir-estoque.mjs
import { PGlite } from "../sql/migracao_codigos/testes/node_modules/@electric-sql/pglite/dist/index.js";
import fs from "node:fs";

const sql = fs.readFileSync(new URL("../sql/transferir_estoque_varejo_sem_venda.sql", import.meta.url), "utf8");
const db = new PGlite();

await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select '11111111-1111-1111-1111-111111111111'::uuid $$;
create table ctx (papel text, admin boolean, sv boolean);
insert into ctx values ('editor', true, true);
create function current_user_role() returns text language sql as $$ select papel from ctx $$;
create function current_user_is_admin() returns boolean language sql as $$ select admin from ctx $$;
create function current_user_pode_acessar_sem_venda() returns boolean language sql as $$ select sv from ctx $$;
create table user_roles (user_id uuid, email text, nome text, is_admin boolean default true, pode_transferir_estoque boolean not null default false, pode_acessar_varejo boolean not null default true);
insert into user_roles (user_id, email, nome) values ('11111111-1111-1111-1111-111111111111', 'a@x.com', 'Angela');
create table produtos (codigo text primary key, medida text, marca text, modelo text, categoria text, carcaca text, situacao text, ic_iv text, pr text, cap_carga text);
create table sv_produtos (codigo text primary key, medida text not null, marca text, modelo text, categoria text, carcaca text, situacao text not null default 'ATIVO', ic_iv text, pr text, cap_carga text, created_by uuid);
create table movimentos (id text primary key, data date, tipo text, codigo text, quantidade numeric, numero text, pedido text, processo text, obs text, created_by uuid, created_at timestamptz default now());
create table sv_previsoes (id text primary key, numero_processo text not null, itens jsonb not null default '[]', data_chegada date, status text, armazem text, obs text, created_by uuid, created_at timestamptz default now(), transferencia jsonb, custo_total numeric);
create table sv_reservas (id text primary key, codigo text, quantidade int, armazem text, previsao_id text references sv_previsoes(id) on delete restrict, situacao text default 'ATIVA');
insert into produtos (codigo, medida, marca) values ('100388', '275/80R22.5', 'ROADTRACK'), ('100412', '295/80R22.5', 'ROADTRACK');
insert into movimentos (id, data, tipo, codigo, quantidade, numero, processo) values
  ('m1', '2026-10-01', 'entrada', '100388', 100, 'NF1', '3093-26'),
  ('m2', '2026-10-01', 'entrada', '100412', 50, 'NF2', '3044-26');
`);
await db.exec(sql);

let falhas = 0, total = 0;
const ok = (cond, msg) => { total++; if (!cond) { falhas++; console.log("  FALHOU:", msg); } else console.log("  ok:", msg); };
const erro = async (fn) => { try { await fn(); return null; } catch (e) { return String(e.message || e); } };
const q = async (s, p) => (await db.query(s, p)).rows;
const saldoV = async (c) => Number((await q(`select coalesce(sum(case when tipo='entrada' then quantidade else -quantidade end),0) s from movimentos where codigo=$1`, [c]))[0].s);
const transferir = (sentido, itens, motivo = "teste de transferência") => q(`select transferir_estoque($1, $2::jsonb, $3) r`, [sentido, JSON.stringify(itens), motivo]);

console.log("1. Varejo -> Sem Venda");
let r = (await transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 30, armazem: "Nguedes" }]))[0].r;
ok(r.total === 30 && r.produtos_cadastrados === 1, "30 un. transferidas, produto cadastrado no Sem Venda");
ok(await saldoV("100388") === 70, "saldo do Varejo caiu de 100 para 70");
let procs = await q(`select * from sv_previsoes`);
ok(procs.length === 1 && procs[0].numero_processo === "3093-26" && procs[0].status === "FINALIZADO" && procs[0].armazem === "Nguedes" && procs[0].itens[0].quantidade === 30, "processo 3093-26 criado FINALIZADO no Nguedes com 30 un. (número do processo de origem)");
ok(procs[0].transferencia && procs[0].transferencia.de === "varejo" && procs[0].transferencia.por === "Angela", "ficha do processo guarda de onde veio e quem transferiu");
let mov = (await q(`select * from movimentos where tipo='transferencia'`))[0];
ok(mov && mov.codigo === "100388" && Number(mov.quantidade) === 30 && mov.processo === "3093-26", "saída tipo transferência no Varejo com o número do processo");

console.log("2. Soma no mesmo processo de transferência");
await transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 10, armazem: "Nguedes" }]);
procs = await q(`select * from sv_previsoes`);
ok(procs.length === 1 && procs[0].itens[0].quantidade === 40, "continua 1 processo, agora com 40 un.");
await transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 5, armazem: "RF" }]);
procs = await q(`select * from sv_previsoes order by armazem`);
ok(procs.length === 2, "outro armazém vira outro processo (mesmo número)");

console.log("3. Travas do Varejo -> Sem Venda");
let e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 999, armazem: "Nguedes" }]));
ok(e && e.includes("só 55 un. estão livres no Varejo"), "quantidade acima do saldo é barrada: " + e);
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "Nguedes" }], "  "));
ok(e && e.includes("motivo"), "motivo é obrigatório");
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1 }]));
ok(e && e.includes("armazém"), "armazém é obrigatório");
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }, { codigo: "100388", quantidade: 2, armazem: "ZF" }]));
ok(e && e.includes("repetido"), "produto repetido no mesmo armazém é barrado");
ok(await saldoV("100388") === 55, "nada foi gravado nas tentativas que falharam");
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100412", quantidade: 5, armazem: "ZF" }, { codigo: "100388", quantidade: 999, armazem: "ZF" }]));
ok(e && (await saldoV("100412")) === 50, "se a 2ª linha falha, a 1ª também não fica (tudo ou nada)");

console.log("4. Sem Venda -> Varejo com reserva");
await db.exec(`insert into sv_reservas (id, codigo, quantidade, armazem, previsao_id, situacao) values ('r1', '100388', 15, 'Nguedes', null, 'ATIVA'), ('r2', '100388', 99, 'Nguedes', null, 'CANCELADA')`);
e = await erro(() => transferir("sv_para_varejo", [{ codigo: "100388", quantidade: 30, armazem: "Nguedes" }]));
ok(e && e.includes("só 25 un. estão livres") && e.includes("15 reservada"), "só o livre sai (40 - 15 reservadas = 25): " + e);
r = (await transferir("sv_para_varejo", [{ codigo: "100388", quantidade: 25, armazem: "Nguedes" }]))[0].r;
ok(r.total === 25, "25 un. voltam para o Varejo");
ok(await saldoV("100388") === 80, "saldo do Varejo subiu de 55 para 80");
let ent = (await q(`select * from movimentos where tipo='entrada' and obs like 'Transferência do Sem Venda%'`))[0];
ok(ent && Number(ent.quantidade) === 25 && ent.processo === "3093-26", "entrada no Varejo com o número do processo do Sem Venda");
procs = await q(`select * from sv_previsoes where armazem='Nguedes'`);
ok(procs.length === 1 && procs[0].itens[0].quantidade === 15, "o processo do Nguedes ficou com as 15 reservadas");

console.log("5. Reserva ligada ao processo + vários processos");
await db.exec(`
  insert into sv_previsoes (id, numero_processo, itens, data_chegada, status, armazem) values
    ('pA', 'P-ANTIGO', '[{"codigo":"100412","quantidade":10,"custoUnitario":100}]', '2026-01-01', 'FINALIZADO', 'ZF'),
    ('pB', 'P-NOVO',   '[{"codigo":"100412","quantidade":20}]', '2026-06-01', 'FINALIZADO', 'ZF'),
    ('pC', 'P-A-CAMINHO', '[{"codigo":"100412","quantidade":500}]', '2026-12-30', 'AGUARDANDO EMBARQUE', 'ZF');
  insert into sv_produtos (codigo, medida) values ('100412', '295/80R22.5') on conflict do nothing;
  insert into sv_reservas (id, codigo, quantidade, armazem, previsao_id, situacao) values ('r3', '100412', 8, null, 'pA', 'ATIVA'), ('r4', '100412', 100, null, 'pC', 'ATIVA');
`);
r = (await transferir("sv_para_varejo", [{ codigo: "100412", quantidade: 22, armazem: "ZF" }]))[0].r;
ok(r.total === 22 && r.itens.length === 2, "22 un. saem de 2 processos");
const pa = (await q(`select itens from sv_previsoes where id='pA'`))[0].itens, pb = await q(`select itens from sv_previsoes where id='pB'`);
ok(pa[0].quantidade === 8, "processo antigo fica com as 8 reservadas ligadas a ele (tirou 2)");
ok(pb.length === 0, "processo novo cedeu as 20 un. que sobravam, ficou sem itens e sem reserva, então sumiu");
const entradas = await q(`select processo, quantidade from movimentos where tipo='entrada' and codigo='100412' and obs like 'Transferência%' order by processo`);
ok(entradas.length === 2, "duas entradas no Varejo, uma por processo: " + JSON.stringify(entradas));
e = await erro(() => transferir("sv_para_varejo", [{ codigo: "100412", quantidade: 1, armazem: "ZF" }]));
ok(e && e.includes("só 0 un."), "reserva ligada ao processo e processo a caminho não contam como livre: " + e);

console.log("6. Permissões");
await db.exec(`update ctx set papel='editor', admin=false`);
const hist = await q(`select id from transferencias_estoque where sentido='varejo_para_sv' order by created_at limit 1`);
e = await erro(() => q(`select desfazer_transferencia_estoque($1::uuid, 'x')`, [hist[0].id]));
ok(e && e.includes("administrador"), "editor que não é administrador não desfaz");

console.log("6b. Permissão 'Transferir estoque' (liberada pelo administrador)");
await db.exec(`update ctx set papel='editor', admin=false; update user_roles set is_admin=false, pode_transferir_estoque=false`);
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]));
ok(e && e.includes("liberar em Usuários e acessos"), "editor sem a chave é recusado: " + e);
await db.exec(`update user_roles set pode_transferir_estoque=true`);
await transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]);
ok(true, "editor com a chave consegue transferir");
// o sentido segue o acesso (sem exigir papel Editor)
await db.exec(`update ctx set papel='viewer', sv=false; update user_roles set pode_transferir_estoque=true, pode_acessar_varejo=true`);
await transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]);
ok(true, "quem só tem Varejo transfere do Varejo para o Sem Venda");
e = await erro(() => transferir("sv_para_varejo", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]));
ok(e && e.includes("Sem Venda para o Varejo"), "quem só tem Varejo NÃO transfere do Sem Venda para o Varejo: " + e);
await db.exec(`update ctx set sv=true; update user_roles set pode_acessar_varejo=false`);
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]));
ok(e && e.includes("Varejo para o Sem Venda"), "quem só tem Sem Venda NÃO transfere do Varejo para o Sem Venda: " + e);
await transferir("sv_para_varejo", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]);
ok(true, "quem só tem Sem Venda transfere do Sem Venda para o Varejo");
await db.exec(`update ctx set papel='editor'; update user_roles set pode_acessar_varejo=true, pode_transferir_estoque=false`);
e = await erro(() => transferir("varejo_para_sv", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]));
ok(e && e.includes("liberar em Usuários e acessos"), "sem a chave continua recusado");
await db.exec(`update user_roles set pode_transferir_estoque=false, is_admin=true`);
await transferir("sv_para_varejo", [{ codigo: "100388", quantidade: 1, armazem: "ZF" }]);
ok(true, "administrador transfere mesmo sem a chave");
await db.exec(`update ctx set admin=false`);

console.log("7. Desfazer (administrador)");
await db.exec(`update ctx set admin=true`);
const ultima = (await q(`select id, total_unidades from transferencias_estoque where sentido='sv_para_varejo' and total_unidades=25 and itens @> '[{"codigo":"100388"}]' order by created_at desc limit 1`))[0];
const antesV = await saldoV("100388");
await q(`select desfazer_transferencia_estoque($1::uuid, 'lancei errado')`, [ultima.id]);
ok(await saldoV("100388") === antesV - 25, "desfazer a volta de 25 un. tira 25 do Varejo de novo");
const orig = (await q(`select * from transferencias_estoque where id=$1`, [ultima.id]))[0];
ok(orig.desfeita_em && orig.desfeita_por === "Angela" && orig.desfeita_motivo === "lancei errado", "original marcada como desfeita, com quem e por quê");
e = await erro(() => q(`select desfazer_transferencia_estoque($1::uuid, 'de novo')`, [ultima.id]));
ok(e && e.includes("já foi desfeita"), "não desfaz duas vezes");
const desf = (await q(`select id from transferencias_estoque where desfazimento_de=$1`, [ultima.id]))[0];
e = await erro(() => q(`select desfazer_transferencia_estoque($1::uuid, 'desfazer o desfazer')`, [desf.id]));
ok(e && e.includes("já é um desfazimento"), "o desfazimento em si não é desfeito");
// a 1ª transferência (30 un. para o Nguedes) já teve parte do saldo reservada/usada: não deve conseguir voltar tudo
const primeira = hist[0].id;
e = await erro(() => q(`select desfazer_transferencia_estoque($1::uuid, 'voltar')`, [primeira]));
ok(e && e.includes("estão livres"), "desfazer com saldo já usado dá erro claro: " + e);
ok((await q(`select desfeita_em from transferencias_estoque where id=$1`, [primeira]))[0].desfeita_em === null, "e a original continua valendo");

console.log(`\n${total - falhas} de ${total} conferências passaram.`);
process.exit(falhas ? 1 : 0);
