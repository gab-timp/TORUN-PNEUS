// Gera mockups/portal-relatorio-equipe.html com o CSS/ícones REAIS do portal do representante (site/).
const fs = require("fs"), path = require("path");
const raiz = path.join(__dirname, "..", "..");
const lerSite = f => fs.readFileSync(path.join(raiz, "site", f), "utf8");
const css = ["styles.css", "usuarios.css", "pedido-representante.css"].map(lerSite).join("\n").replace(/url\((['"]?)assets\//g, "url($1data:,");
const idx = lerSite("pedido-representante.html");
const sprite = idx.slice(idx.indexOf('<svg style="display:none"'), idx.indexOf("</svg>", idx.indexOf("</defs>")) + 6);
const ic = n => `<svg class="ic" viewBox="0 0 20 20"><use href="#i-${n}"/></svg>`;
const item = (n, t, on) => `<button type="button" class="nav-item${on ? " active" : ""}">${ic(n)} ${t}</button>`;
const nav = on => `<nav class="nav">${item("dashboard", "Meu Desempenho")}${item("invoice", "Novo Pedido")}${item("invoice", "Nova Proposta")}${item("image", "Catálogo")}${item("report", "Relatórios", on === "rel")}${item("truck", "Status do Pedido")}${item("report", "Minhas Propostas")}${item("calendar", "Estoque Previsto")}${item("users", "Clientes")}${item("users", "Pré-cadastro de Cliente")}${item("report", "Faturamento", on === "fat")}</nav>`;
const kpi = (l, v, ac) => `<div class="kpi ${ac ? "accent" : ""}"><div class="lbl">${l}</div><div class="val">${v}</div></div>`;
const tabs = ativa => `<div class="rep-rel-tabs" role="tablist">${[["preco","Preço"],["estoque","Estoque"],["previsto","Estoque Previsto"],["equipe","Comissão da equipe"]].map(t => `<button type="button" class="rep-rel-tab${t[0]===ativa?" active":""}" role="tab">${t[1]}</button>`).join("")}</div>`;
const cab = `<div class="rep-section-card"><h2>Relatórios</h2><div class="note">Gere PDF ou Excel para mandar ao cliente. Nenhum relatório leva logo.</div></div>`;

const filtros = (pp) => `<div class="rep-section-card"><h2>Relatório de Comissão da Equipe</h2>
<div class="note">Gera um PDF ou Excel com o que cada pré-posto da sua equipe vendeu e ganhou, e quanto você ganha em cima de cada um. Só aparece para quem tem equipe.</div>
<div class="form-row">
<div class="field"><label>Vendas de</label><input type="date" value="2026-12-01"></div>
<div class="field"><label>Até</label><input type="date" value="2026-12-31"></div>
<div class="field"><label>Pré-posto</label><select><option>Todos</option><option${pp?" selected":""}>Ana Souza</option><option>Bruno Lima</option><option>Carla Dias</option></select></div></div>
<div class="rep-rel-botoes"><button type="button" class="btn primary">Gerar PDF</button><button type="button" class="btn">Gerar Excel</button></div></div>`;

const tela1 = cab + tabs("equipe") + filtros(false);

const linhas = [["Ana Souza",6,"412.000,00","10.300,00","6.180,00"],["Bruno Lima",4,"268.500,00","6.712,50","4.027,50"],["Carla Dias",3,"151.200,00","3.780,00","2.268,00"]];
const papel = (sub, corpo) => `<div style="background:#e9e9ec;padding:22px;border-radius:10px"><div style="background:#fff;max-width:880px;margin:0 auto;padding:22px;box-shadow:0 2px 14px rgba(0,0,0,.15)">${corpo}</div></div>`;
const cabPdf = (t, s) => `<div class="print-report"><div class="print-report-header"><div class="print-report-meta"><h1>${t}</h1><div class="print-report-sub">${s}</div><div class="print-report-sub">Gerado em 18/12/2026 às 09:42:10</div></div></div>`;
const tela2 = `<div class="rep-section-card"><h2>Como o PDF sai (líder: Márcio, todos os pré-postos)</h2><div class="note">É exatamente a folha que abre para imprimir ou salvar em PDF. O Excel traz as mesmas linhas e colunas.</div></div>` + papel(0, cabPdf("Relatório de Comissão da Equipe", "Equipe do Márcio · Vendas de 01/12/2026 até 31/12/2026") + `
<table class="print-report-table"><thead><tr><th>Quem vendeu</th><th style="text-align:right">Vendas</th><th style="text-align:right">Faturamento</th><th style="text-align:right">Comissão dele</th><th style="text-align:right">Você em cima</th></tr></thead><tbody>
${linhas.map(l => `<tr><td>${l[0]}</td><td class="num">${l[1]}</td><td class="num">R$ ${l[2]}</td><td class="num">R$ ${l[3]}</td><td class="num">R$ ${l[4]}</td></tr>`).join("")}
<tr><td><b>Subtotal dos pré-postos</b></td><td class="num"><b>13</b></td><td class="num"><b>R$ 831.700,00</b></td><td class="num"><b>R$ 20.792,50</b></td><td class="num"><b>R$ 12.475,50</b></td></tr>
<tr><td>Márcio (vendas próprias)</td><td class="num">5</td><td class="num">R$ 295.000,00</td><td class="num">R$ 11.800,00</td><td class="num">—</td></tr>
</tbody></table>
<div class="print-report-summary"><div class="print-report-summary-row"><span>Faturamento da equipe</span><span>R$ 1.126.700,00</span></div><div class="print-report-summary-row"><span>Você sobre os pré-postos</span><span>R$ 12.475,50</span></div><div class="print-report-summary-row"><span>Suas vendas próprias</span><span>R$ 11.800,00</span></div><div class="print-report-summary-row total"><span>Total que você ganha</span><span>R$ 24.275,50</span></div></div></div>`);

const tela3 = `<div class="rep-section-card"><h2>Mesmo relatório com o filtro Pré-posto: Ana Souza</h2><div class="note">Lista as vendas dela, uma a uma.</div></div>` + papel(0, cabPdf("Relatório de Comissão da Equipe", "Ana Souza · Vendas de 01/12/2026 até 31/12/2026") + `
<table class="print-report-table"><thead><tr><th>Data</th><th>Cliente</th><th>NF</th><th style="text-align:right">Valor</th><th style="text-align:right">Comissão dela</th><th style="text-align:right">Você em cima</th></tr></thead><tbody>
<tr><td>03/12/2026</td><td>Transportes Rio Verde</td><td>48213</td><td class="num">R$ 80.000,00</td><td class="num">R$ 2.000,00 (2,5%)</td><td class="num">R$ 1.200,00 (1,5%)</td></tr>
<tr><td>07/12/2026</td><td>Pneus Sul Ltda</td><td>48290</td><td class="num">R$ 62.000,00</td><td class="num">R$ 1.550,00 (2,5%)</td><td class="num">R$ 930,00 (1,5%)</td></tr>
<tr><td>12/12/2026</td><td>Frota Norte</td><td>48377</td><td class="num">R$ 120.000,00</td><td class="num">R$ 3.000,00 (2,5%)</td><td class="num">R$ 1.800,00 (1,5%)</td></tr>
<tr><td colspan="6" style="color:#888">… mais 3 vendas no mês</td></tr></tbody></table>
<div class="print-report-summary"><div class="print-report-summary-row"><span>Vendas</span><span>6</span></div><div class="print-report-summary-row"><span>Faturamento dela</span><span>R$ 412.000,00</span></div><div class="print-report-summary-row"><span>Comissão dela</span><span>R$ 10.300,00</span></div><div class="print-report-summary-row total"><span>Você em cima</span><span>R$ 6.180,00</span></div></div></div>`);

const tela4 = `<div class="rep-section-card"><h2>Faturamento (aba que já existe)</h2><div class="note">Minhas vendas e comissão. Hoje, com "Vendas de: equipe", cada venda de pré-posto já mostra a SUA comissão de 1,5%. Nada muda aqui, só ganha o resumo abaixo.</div>
<div class="form-row"><div class="field"><label>Vendas de</label><select><option>Minhas e da equipe</option><option>Só minhas</option><optgroup label="Um pré-posto por vez"><option>Ana Souza</option></optgroup></select></div><div class="field"><label>Mês</label><select><option>Dez de 2026</option></select></div></div></div>
<div class="kpis">${kpi("Faturamento no período","R$ 1.126.700,00",true)}${kpi("Pneus vendidos","11.260")}${kpi("Total de comissão","R$ 24.275,50")}</div>
<div class="rep-section-card"><div style="display:flex;justify-content:space-between;align-items:baseline"><h2 style="margin:0">Minhas vendas</h2><div class="note" style="margin:0">3 vendas</div></div>
<div class="rep-itens-table-wrap"><table class="rep-itens-table"><thead><tr><th>Data</th><th>Cliente</th><th>NF / Pedido</th><th class="num">Pneus</th><th class="num">Valor</th><th class="num">Comissão</th></tr></thead><tbody>
<tr><td class="mono">12/12/2026</td><td>Frota Norte<div class="note" style="margin:0">Vendedor: Ana Souza (pré-posto)</div></td><td class="mono">48377</td><td class="num mono">60</td><td class="num mono">R$ 120.000,00</td><td class="num mono">R$ 1.800,00</td></tr>
<tr><td class="mono">07/12/2026</td><td>Pneus Sul Ltda<div class="note" style="margin:0">Vendedor: Ana Souza (pré-posto)</div></td><td class="mono">48290</td><td class="num mono">31</td><td class="num mono">R$ 62.000,00</td><td class="num mono">R$ 930,00</td></tr>
<tr><td class="mono">05/12/2026</td><td>Rodovia Cargas</td><td class="mono">48244</td><td class="num mono">25</td><td class="num mono">R$ 100.000,00</td><td class="num mono">R$ 4.000,00</td></tr></tbody></table></div></div>`;

const telas = [["Relatórios · aba Comissão da equipe","rel",tela1],["PDF · todos os pré-postos","rel",tela2],["PDF · um pré-posto","rel",tela3],["Faturamento (já existe)","fat",tela4]];
const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Portal do representante: relatório da equipe</title>
<meta name="claude:search" content="Mockup fiel do portal do representante: nova aba de relatório de comissão da equipe para o representante líder e a folha do PDF.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Mono:wght@400;700&display=swap">
<style>
${css}
.mk-abas{display:flex;gap:6px;flex-wrap:wrap;margin:14px 16px 0}
.mk-abas button{border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:8px 16px;border-radius:999px;font:700 12.5px Inter,sans-serif;cursor:pointer}
.mk-abas button.on{background:var(--black);border-color:var(--black);color:#fff}
.shell.mk-shell{border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:12px 16px 40px;min-height:0}
.mk-side{height:auto;position:static}
.mk-tela{display:none}.mk-tela.on{display:block}
td.num,th.num{text-align:right}
.print-report-table td.num{text-align:right}
.print-report-summary{margin-top:14px;max-width:360px;margin-left:auto}
@media(max-width:800px){.shell.mk-shell{flex-direction:column}.mk-side{display:none}}
</style></head><body>
${sprite}
<div class="mk-abas" role="group">${telas.map((t, i) => `<button type="button" data-i="${i}" class="${i ? "" : "on"}">${i + 1}. ${t[0]}</button>`).join("")}</div>
${telas.map((t, i) => `<div class="mk-tela ${i ? "" : "on"}" id="mk${i}"><div class="shell mk-shell"><aside class="sidebar mk-side"><div class="brand"><span class="brand-sub">Pedido de Compra</span></div>${nav(t[1])}</aside><div class="rep-main"><div class="rep-page rep-page-wide">${t[2]}</div></div></div></div>`).join("")}
<script>
document.querySelectorAll(".mk-abas button").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".mk-abas button").forEach(x=>x.classList.toggle("on",x===b));document.querySelectorAll(".mk-tela").forEach((t,i)=>t.classList.toggle("on",i==b.dataset.i));}));
</script></body></html>`;
fs.writeFileSync(path.join(raiz, "mockups", "portal-relatorio-equipe.html"), html);
console.log("ok", html.length);
