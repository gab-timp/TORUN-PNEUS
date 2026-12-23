/* Testa sql/pode_dividir_pagamento.sql num Postgres local (PGlite): quem não está liberado não divide.
 * Rodar:  node testes/sql-pode-dividir.mjs   (precisa do npm install em sql/migracao_codigos/testes) */
import fs from "node:fs";
import { PGlite } from "../sql/migracao_codigos/testes/node_modules/@electric-sql/pglite/dist/index.js";
const sql = fs.readFileSync(new URL("../sql/pode_dividir_pagamento.sql", import.meta.url), "utf8");

const db = new PGlite();
await db.exec(`
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function current_user_role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
  create table user_roles (user_id uuid primary key);
  create table entregas (id text primary key, etapa text, obs text);
  insert into user_roles values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
`);
await db.exec(sql);
await db.exec(sql); // repetível
await db.exec(`update user_roles set pode_dividir_pagamento = true where user_id = '00000000-0000-0000-0000-000000000002'`);

let ok = 0, falhas = 0;
const t = (nome, cond, d) => { if (cond) ok++; else { falhas++; console.log("✗ " + nome, d ?? ""); } };
const como = (papel, n) => db.exec(`select set_config('test.role', '${papel}', false), set_config('test.uid', '00000000-0000-0000-0000-00000000000${n}', false)`);
const div = n => n === null ? null : JSON.stringify(Array.from({ length: n }, (_, i) => ({ forma_pagamento: i ? "BOLETO" : "PIX", valor: 10 + i })));
const tenta = async (q, p) => { try { await db.query(q, p); return ""; } catch (e) { return e.message; } };
const inserir = (id, n) => tenta(`insert into entregas (id, etapa, divisao_pagamento) values ($1, 'ENTRADA', $2)`, [id, div(n)]);
const dividir = (id, n) => tenta(`update entregas set divisao_pagamento = $2 where id = $1`, [id, div(n)]);
const barrado = m => /não está liberado/.test(m);

await como("representante", 1); // sem liberação
t("sem liberação: pedido de uma forma grava", await inserir("a", null) === "");
t("sem liberação: pedido já dividido não nasce", barrado(await inserir("b", 2)));
t("sem liberação: não divide pedido de uma forma", barrado(await dividir("a", 2)));

await como("editor", 1); // escritório divide pela janela do pedido
t("escritório divide mesmo sem a chave", await inserir("c", 3) === "");

await como("representante", 1);
t("já dividido: muda os valores", await tenta(`update entregas set divisao_pagamento = jsonb_set(divisao_pagamento, '{0,valor}', '99') where id = 'c'`) === "");
t("já dividido: mexer em outra coisa passa", await tenta(`update entregas set etapa = 'PRE_VENDA', obs = 'x' where id = 'c'`) === "");
t("já dividido: remove uma forma", await dividir("c", 2) === "");
t("já dividido: não acrescenta forma", barrado(await dividir("c", 3)));
t("já dividido: volta para uma forma só", await dividir("c", null) === "");
t("depois de voltar, não divide de novo", barrado(await dividir("c", 2)));

await como("representante", 2); // liberado
t("liberado: cria dividido", await inserir("d", 2) === "");
t("liberado: acrescenta forma", await dividir("d", 3) === "");

await como("", 1); // script / SQL Editor
t("sem papel (script) não é barrado", await inserir("e", 2) === "");

console.log(`${ok} de ${ok + falhas} conferências passaram.`);
process.exit(falhas ? 1 : 0);
