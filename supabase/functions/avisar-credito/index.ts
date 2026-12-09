// Função do Supabase (Edge Function) "avisar-credito": manda ao representante, por e-mail, a decisão do financeiro sobre a
// análise de crédito de um pedido (aprovado, aprovado com majoração ou negado). O site chama depois de gravar a decisão
// (decidir_credito_pedido): sb.functions.invoke("avisar-credito", { body: { entrega_id } }). A decisão já está gravada e o
// representante vê a resposta no portal de qualquer jeito; o e-mail é o aviso extra.
//
// Quem pode chamar: qualquer login do escritório (papel diferente de "representante"). A função confere pelo login de quem chamou.
// Só manda para pedido de origem "representante", só se a decisão já foi gravada e só uma vez por decisão (entregas.credito_email_em).
//
// Segredos (Supabase > Edge Functions > Secrets): RESEND_API_KEY (obrigatório) e MAIL_FROM (ex.: "TimpTrade <nao-responda@seudominio.com.br>",
// um remetente de domínio verificado no Resend). Sem RESEND_API_KEY a função responde { enviado: false } e o site avisa o financeiro.
// Como publicar: veja o LEIAME.md desta pasta.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const dinheiro = (v: unknown) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: unknown) => (typeof iso === "string" && iso.length >= 10) ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "—";
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export function montarEmail(e: any): { assunto: string; texto: string; html: string } | null {
  const num = e.numero_pedido || e.id;
  const cli = e.cliente || "o cliente";
  const total = (e.itens || []).reduce((a: number, it: any) => a + (Number(it.valorTotal) || (Number(it.quantidade) * Number(it.valorUnitario)) || 0), 0);
  const base = `pedido ${num} (${cli}, ${dinheiro(total)}).`;
  let assunto = "", corpo = "";
  if (e.credito_status === "aprovado") {
    assunto = `Crédito aprovado: pedido ${num}`;
    corpo = `O financeiro aprovou o crédito do ${base} O limite do cliente não mudou. O pedido segue para confirmação.`;
  } else if (e.credito_status === "majorado") {
    assunto = `Crédito aprovado e limite aumentado: pedido ${num}`;
    corpo = `O financeiro aprovou o ${base} O limite de ${cli} foi aumentado para ${dinheiro(e.credito_limite_novo)}, válido até ${dataBR(e.credito_validade_nova)}. O pedido segue para confirmação.`;
  } else if (e.credito_status === "negado") {
    assunto = `Crédito negado: pedido ${num} voltou para você`;
    corpo = `O financeiro negou o crédito do ${base}${e.credito_motivo ? " Motivo: " + e.credito_motivo + "." : ""}${e.credito_obs ? " " + e.credito_obs : ""} O pedido voltou para a sua lista: reduza os itens ou troque a forma de pagamento. O valor já saiu do limite comprometido do cliente.`;
  } else return null;
  const rodape = "Abra o portal do representante (Status do Pedido) para ver o pedido.";
  return { assunto, texto: corpo + "\n\n" + rodape, html: `<p>${esc(corpo)}</p><p>${esc(rodape)}</p>` };
}

// @ts-ignore: Deno só existe no servidor do Supabase
if (typeof Deno !== "undefined") {
  // @ts-ignore
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  // @ts-ignore
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const responder = (status: number, corpo: Record<string, unknown>) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

  // @ts-ignore
  Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return responder(405, { erro: "Use POST." });
    let corpo: any;
    try { corpo = await req.json(); } catch (_e) { return responder(400, { erro: "Pedido inválido." }); }
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return responder(401, { erro: "Faça login de novo e tente outra vez." });
    try {
      const { data: quem, error: errQuem } = await admin.auth.getUser(token);
      if (errQuem || !quem || !quem.user) return responder(401, { erro: "Seu login expirou." });
      const { data: papel } = await admin.from("user_roles").select("role").eq("user_id", quem.user.id).maybeSingle();
      if (!papel || papel.role === "representante") return responder(403, { erro: "Só o escritório pode enviar este aviso." });

      const id = typeof corpo.entrega_id === "string" ? corpo.entrega_id : "";
      const { data: e } = await admin.from("entregas").select("*").eq("id", id).maybeSingle();
      if (!e) return responder(404, { erro: "Pedido não encontrado." });
      if (e.origem !== "representante" || !e.created_by) return responder(200, { enviado: false, motivo: "pedido não foi lançado por representante." });
      if (e.credito_email_em) return responder(200, { enviado: false, motivo: "o e-mail desta decisão já foi enviado." });
      const email = montarEmail(e);
      if (!email) return responder(200, { enviado: false, motivo: "o pedido ainda não tem decisão de crédito." });

      // @ts-ignore
      const chave = Deno.env.get("RESEND_API_KEY");
      // @ts-ignore
      const de = Deno.env.get("MAIL_FROM");
      if (!chave || !de) return responder(200, { enviado: false, motivo: "RESEND_API_KEY ou MAIL_FROM não configurados na função." });

      const { data: u } = await admin.auth.admin.getUserById(e.created_by);
      const para = u && u.user && u.user.email;
      if (!para) return responder(200, { enviado: false, motivo: "não achei o e-mail do representante." });

      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": "Bearer " + chave, "Content-Type": "application/json" },
        body: JSON.stringify({ from: de, to: [para], subject: email.assunto, text: email.texto, html: email.html })
      });
      if (!r.ok) {
        console.error("avisar-credito: Resend respondeu", r.status);
        return responder(200, { enviado: false, motivo: "o serviço de e-mail recusou o envio (código " + r.status + ")." });
      }
      await admin.from("entregas").update({ credito_email_em: new Date().toISOString() }).eq("id", e.id);
      return responder(200, { enviado: true });
    } catch (err) {
      console.error("avisar-credito:", err instanceof Error ? err.message : String(err));
      return responder(500, { erro: "Erro inesperado na função. Tente de novo." });
    }
  });
}
