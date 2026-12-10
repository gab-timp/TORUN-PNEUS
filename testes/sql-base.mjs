// Monta um Postgres local (PGlite) com o CRM do jeito que está nos arquivos de sql/, para testar o SQL sem tocar no Supabase.
// Os stubs (auth.uid, clientes, user_roles base) imitam só o que o Supabase já oferece.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// PGlite (Postgres dentro do Node) fica na pasta de testes do SQL de migração, que já o instala (npm install lá). Dá para apontar
// outro com a variável PGLITE (caminho de dist/index.js).
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PGLITE = process.env.PGLITE || path.join(AQUI, "..", "sql", "migracao_codigos", "testes", "node_modules", "@electric-sql", "pglite", "dist", "index.js");
if (!fs.existsSync(PGLITE)) { console.error("PGlite não encontrado em " + PGLITE + "\nRode: cd sql/migracao_codigos/testes && npm install"); process.exit(2); }
const { PGlite } = await import(pathToFileURL(PGLITE).href);

export const SQL_DIR = path.join(AQUI, "..", "sql") + path.sep;
export const lerSql = (f) => fs.readFileSync(SQL_DIR + f, "utf8");

export async function montar() {
  const db = new PGlite();
  await db.exec(`
    create role authenticated nologin;
    create role anon nologin;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table clientes (nome text primary key, tipo_pessoa text, documento text, razao_social text, contato text, telefone text, email text, cep text, endereco text, cidade text, estado text, limite_credito numeric);
    create table user_roles (user_id uuid primary key, nome text, email text, role text default 'editor', is_admin boolean not null default false);
    create function current_user_role() returns text language sql stable security definer as $$ select role from user_roles where user_id = auth.uid() $$;
  `);
  const ordem = [
    "crm_nucleo.sql", "crm_executivo_dois_sistemas.sql", "crm_gestao_carteira_propria.sql", "crm_cliente_nos_dois_sistemas.sql",
    "crm_perfil_cliente.sql", "crm_clientes.sql", "crm_prospects.sql", "crm_representantes.sql",
    "crm_faturamento.sql", "crm_faturamento_correcao.sql", "crm_representante_painel.sql", "crm_negociacoes.sql", "crm_editar_cliente.sql", "crm_metas.sql", "crm_metas_comissoes.sql"
  ];
  const erros = [];
  for (const f of ordem) {
    try { await db.exec(lerSql(f)); } catch (e) { erros.push(f + ": " + e.message); }
  }
  await db.exec(`grant usage on schema public, auth to authenticated; grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated;`);
  return { db, erros };
}

// roda uma consulta como a pessoa logada (RLS vale); devolve { rows } ou { erro }
export async function como(db, uid, sql, params) {
  await db.exec(`set role authenticated; select set_config('test.uid', '${uid || ""}', false);`);
  try { const r = await db.query(sql, params); return { rows: r.rows }; }
  catch (e) { return { erro: e.message }; }
  finally { await db.exec(`reset role;`); }
}
