/* Testa sql/pedido_pagamento_dividido.sql num Postgres local (PGlite): só o boleto consome limite.
 * Rodar:  node testes/sql-pagamento-dividido.mjs   (precisa do npm install em sql/migracao_codigos/testes) */
import fs from "node:fs";
import { PGlite } from "../sql/migracao_codigos/testes/node_modules/@electric-sql/pglite/dist/index.js";
const sql = f => fs.readFileSync(new URL("../sql/" + f, import.meta.url), "utf8");
const trecho = (f, de, ate) => { const s = sql(f), a = s.indexOf(de), b = s.indexOf(ate, a); if (a < 0 || b < 0) throw new Error("trecho " + de); return s.slice(a, b); };

const db = new PGlite();
await db.exec(`
  create role authenticated nologin; create role anon nologin; create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function current_user_role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
  create table clientes (nome text primary key, limite_credito numeric, validade_analise_credito date);
  create table vendas (cliente text, numero_nf_venda text, numero_pedido text);
  create table entregas (id text primary key, cliente text, itens jsonb, etapa text, forma_pagamento text, cancelado boolean, numero_nf text, numero_pedido text,
    credito_status text, credito_excede numeric, credito_decidido_em timestamptz, credito_decidido_por text, credito_motivo text, credito_obs text,
    credito_limite_novo numeric, credito_validade_nova date, credito_email_em timestamptz);
  create function saldo_em_aberto_clientes(p text[]) returns table(cliente text, saldo numeric) language sql as $$ select null::text, 0::numeric where false $$;
`);
await db.exec(sql("pedido_pagamento_dividido.sql"));
await db.exec(sql("pedido_pagamento_dividido.sql")); // repetível
await db.exec(trecho("credito_boleto_pedido_representante.sql", "create or replace function credito_boleto_cliente_bruto", "revoke all on function credito_boleto_cliente_bruto"));
await db.exec(`create trigger t before insert or update on entregas for each row execute function travar_boleto_credito_representante();
  insert into clientes values ('C', 500, current_date + 90)`);
await db.exec(`select set_config('test.role', 'representante', false)`);

let ok = 0, falhas = 0;
const t = (nome, cond, d) => { if (cond) ok++; else { falhas++; console.log("✗ " + nome, d ?? ""); } };
const itens = v => JSON.stringify([{ quantidade: 1, valorTotal: v }]);
const div = (pix, bol) => JSON.stringify([{ forma_pagamento: "PIX", valor: pix }, { forma_pagamento: "BOLETO", valor: bol }]);
const grava = async (id, total, forma, divisao) => {
  try { return (await db.query(`insert into entregas (id, cliente, itens, etapa, forma_pagamento, divisao_pagamento) values ($1,'C',$2,'ENTRADA',$3,$4) returning etapa, credito_status, credito_excede`, [id, itens(total), forma, divisao])).rows[0]; }
  catch (e) { return { erro: e.message }; }
};
let r = await grava("a", 1000, "BOLETO", div(600, 400));
t("boleto 400 cabe no limite 500, pedido de 1000", r.etapa === "ENTRADA" && !r.credito_status, r);
r = await db.query(`select valor from pedidos_boleto_nao_faturados(array['C'])`);
t("comprometido = só o boleto", Number(r.rows[0].valor) === 400, r.rows);
r = await grava("b", 1000, "BOLETO", div(800, 200));
t("200 não cabe nos 100 restantes: análise, excede 100", r.credito_status === "em_analise" && Number(r.credito_excede) === 100, r);
r = await grava("c", 1000, "BOLETO", div(100, 200));
t("soma diferente do total é barrada", /soma das formas/.test(r.erro || ""), r);
r = await grava("d", 1000, "PIX", null);
t("PIX sem divisão não consome", r.etapa === "ENTRADA" && !r.credito_status, r);
await db.exec(`update entregas set forma_pagamento = 'CARTÃO' where id = 'a'`);
r = (await db.query(`select divisao_pagamento from entregas where id = 'a'`)).rows[0];
t("trocar a forma por fora descarta a divisão velha", r.divisao_pagamento === null, r);
console.log(`${ok} de ${ok + falhas} conferências passaram.`);
process.exit(falhas ? 1 : 0);
