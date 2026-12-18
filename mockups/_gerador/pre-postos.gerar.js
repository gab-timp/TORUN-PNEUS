// Gera mockups/pre-postos-comissao.html com o CSS e os ícones REAIS do sistema (site/), classes reais nas telas.
const fs = require("fs"), path = require("path");
const raiz = path.join(__dirname, "..", "..");
const lerSite = f => fs.readFileSync(path.join(raiz, "site", f), "utf8");
const css = ["styles.css", "usuarios.css"].map(lerSite).join("\n").replace(/url\((['"]?)assets\//g, "url($1data:,");
const idx = lerSite("index.html");
const sprite = idx.slice(idx.indexOf('<svg style="display:none"'), idx.indexOf("</svg>", idx.indexOf("</defs>")) + 6);
const ic = n => `<svg class="ic" viewBox="0 0 20 20"><use href="#i-${n}"/></svg>`;
const item = (n, t, on) => `<button class="nav-item${on ? " active" : ""}">${ic(n)} ${t}</button>`;

const navAdmin = on => `<nav class="nav"><div class="nav-group"><button type="button" class="nav-label">Pessoas ${ic("chevron").replace('class="ic"', 'class="ic nav-label-chevron"')}</button>
  ${item("users", "Usuários e acessos")}${item("lock", "Telas e permissões")}${item("truck", "Representantes e pneus")}${item("users", "Equipes de representantes", on)}</div></nav>`;
const navVarejo = on => `<nav class="nav">${item("dashboard", "Dashboard")}
  <div class="nav-group"><button type="button" class="nav-label">Vendas ${ic("chevron").replace('class="ic"', 'class="ic nav-label-chevron"')}</button>
  ${item("coins", "Faturamento", on === "fat")}${item("report", "Relatórios", on === "rel")}</div></nav>`;

const kpi = (l, v, ac, sub) => `<div class="kpi ${ac ? "accent" : ""}"><div class="lbl">${l}</div><div class="val" style="font-size:19px;">${v}</div>${sub ? `<div class="delta neutral">${sub}</div>` : ""}</div>`;

const tela1 = `
<div class="page-head"><div><div class="adm-crumb">Administração</div><h1>Equipes de representantes</h1>
<div class="sub">Monte a equipe de um representante principal com os pré-postos dele. O principal passa a ver o que os pré-postos fazem; o pré-posto não vê nada do principal.</div></div></div>
<div class="card usr-view"><div class="card-head"><h2>Equipes montadas</h2><button type="button" class="btn small primary">+ Nova equipe</button></div>
<div class="adm-eq">
  <div class="usr-pessoa"><div class="usr-av">MA</div><div><b>Márcio</b> <span class="usr-tag">Principal</span> <span class="muted">3 pré-postos</span></div></div>
  <div class="form-row" style="margin:10px 0 0 40px;">
    <div class="field"><label>Comissão do pré-posto (%)</label><input type="number" value="2.5" step="0.01"></div>
    <div class="field"><label>Comissão do Márcio sobre cada venda de pré-posto (%)</label><input type="number" value="1.5" step="0.01"></div>
    <div class="field"><label>Comissão do Márcio em venda própria (%)</label><input type="number" value="4" step="0.01"></div>
    <div class="field" style="flex:0 0 auto;justify-content:flex-end;"><button type="button" class="btn small primary" style="width:auto;">Salvar percentuais</button></div>
  </div>
  <div class="adm-eq-subs">
    <div class="adm-eq-sub"><span>Ana Souza</span> <span class="usr-tag">Pré-posto</span><button type="button" class="btn small outline">Remover da equipe</button></div>
    <div class="adm-eq-sub"><span>Bruno Lima</span> <span class="usr-tag">Pré-posto</span><button type="button" class="btn small outline">Remover da equipe</button></div>
    <div class="adm-eq-sub"><span>Carla Dias</span> <span class="usr-tag">Pré-posto</span><button type="button" class="btn small outline">Remover da equipe</button></div>
  </div>
  <div class="adm-eq-add"><select><option>Adicionar pré-posto…</option><option>Diego Rocha</option></select><button type="button" class="btn small outline">Adicionar</button></div>
</div></div>
<div class="adm-dica">Os percentuais valem para as vendas lançadas a partir de agora. Vendas já lançadas guardam o percentual da época. O principal enxerga vendas, comissão, pedidos, propostas e clientes dos pré-postos dele, somente para consulta. Um pré-posto tem um único responsável.</div>`;

const tela2 = `
<div class="page-head"><div><h1>Faturamento</h1><div class="sub">Vendas, comissão, frete e faturamento por representante, estado, transportadora e cliente.</div></div></div>
<div class="card"><div class="card-head"><h2 id="venFormTitle">Nova venda</h2></div>
<div class="card-body"><form onsubmit="return false">
  <div class="form-row">
    <div class="field"><label>Data</label><input type="date" value="2026-12-18"></div>
    <div class="field"><label>Nº do pedido (opcional)</label><input type="text" value="152"></div>
    <div class="field"><label>Nº NF de venda</label><input type="text" value="48213"></div>
    <div class="field grow"><label>Cliente</label><input type="text" value="Transportes Rio Verde"></div>
  </div>
  <div class="form-row">
    <div class="field"><label>Quantidade de pneus</label><input type="number" value="40"></div>
    <div class="field"><label>Valor da venda (R$)</label><input type="number" id="venValor" value="80000" step="0.01"></div>
    <div class="field"><label>Forma de pagamento</label><select><option>BOLETO</option></select></div>
  </div>
  <div class="form-row">
    <div class="field"><label>Representante</label>
      <select id="venVendedor"><option value="p">Ana Souza</option><option value="l">Márcio</option><option value="o">Rogério (sem equipe)</option></select></div>
    <div class="field"><label>Comissão (%, opcional)</label><input type="number" id="venPct" value="2.5" disabled></div>
    <div class="field"><label for="venComissaoCalc">Comissão (R$)</label><input type="text" id="venComissaoCalc" value="R$ 2.000,00" disabled>
      <div class="sub" id="venComissaoEstado" style="margin-top:6px; font-size:11.5px;">Regra da equipe do Márcio: pré-posto 2,5%.</div></div>
  </div>
  <div id="venLider" class="field" style="margin-bottom:12px;">
    <div class="divisao-pagamento-box" style="display:block;">
      <div class="sub" style="margin-bottom:8px;"><b>Equipe do Márcio.</b> Ana Souza é pré-posto dele, então o Márcio entra sozinho na venda com a comissão da equipe. A venda conta inteira no faturamento dos dois.</div>
      <div class="item-row sub-row"><select class="sub-nome" disabled><option>Márcio (líder da equipe)</option></select>
        <input type="number" class="sub-pct" id="liderPct" value="1.5" disabled><input type="text" class="sub-valor" id="liderVal" value="R$ 1.200,00" disabled></div>
      <label style="display:flex;align-items:center;gap:6px;font-weight:600;text-transform:none;letter-spacing:0;font-size:13px;color:var(--ink);margin-top:10px;"><input type="checkbox" style="width:auto;"> Ajustar os percentuais só desta venda</label>
      <div class="divisao-pagamento-resumo" id="venSubResumo">Comissão total da venda: <b>R$ 3.200,00</b> <span class="muted">· pré-posto R$ 2.000,00 · líder R$ 1.200,00</span></div>
    </div>
  </div>
  <div class="field" style="flex:0 0 auto; margin-bottom:12px;">
    <label style="display:flex;align-items:center;gap:6px;font-weight:600;text-transform:none;letter-spacing:0;font-size:13px;color:var(--ink);"><input type="checkbox" style="width:auto;"> Essa venda tem pré-posto? (mais de um representante)</label>
  </div>
  <div class="form-actions"><button type="button" class="btn outline">Limpar</button><button type="button" class="btn primary">Registrar venda</button></div>
</form></div></div>`;

const linhas = [
  ["Ana Souza", "pre", 6, "412.000,00", "10.300,00", "6.180,00"],
  ["Bruno Lima", "pre", 4, "268.500,00", "6.712,50", "4.027,50"],
  ["Carla Dias", "pre", 3, "151.200,00", "3.780,00", "2.268,00"],
];
const tela3 = `
<div class="page-head"><div><h1>Relatórios</h1><div class="sub">Gere relatórios em PDF ou Excel a partir dos dados atuais.</div></div></div>
<div class="report-grid"><div class="card report-card"><div class="card-head"><h2>Comissão por equipe</h2></div>
<div class="note">Quanto cada pré-posto vendeu e ganhou, e quanto o líder ganha em cima da equipe dele.</div>
<div class="form-row report-daterange">
  <div class="field"><label>De</label><input type="date" value="2026-12-01"></div>
  <div class="field"><label>Até</label><input type="date" value="2026-12-31"></div>
  <div class="field"><label>Equipe</label><select><option>Márcio</option><option>Todas as equipes</option></select></div>
  <div class="field"><label>Pré-posto</label><select><option>Todos</option><option>Ana Souza</option><option>Bruno Lima</option><option>Carla Dias</option></select></div>
</div>
<div class="form-actions"><button type="button" class="btn outline">Gerar PDF</button><button type="button" class="btn primary">Gerar Excel</button></div></div></div>
<h2 style="margin:22px 0 10px;font-size:15px;">Como o relatório sai (equipe do Márcio, dezembro/2026)</h2>
<div class="kpis">${kpi("Faturamento da equipe", "R$ 1.126.700,00", true)}${kpi("Comissão dos pré-postos", "R$ 20.792,50")}${kpi("Márcio sobre os pré-postos", "R$ 12.475,50")}${kpi("Márcio no total", "R$ 24.275,50", false, "inclui R$ 11.800,00 de vendas próprias")}</div>
<div class="card"><div class="table-wrap"><table>
<thead><tr><th>Quem vendeu</th><th class="num">Vendas</th><th class="num">Faturamento</th><th class="num">Comissão dele</th><th class="num">Márcio em cima</th></tr></thead><tbody>
${linhas.map(l => `<tr><td>${l[0]} <span class="usr-tag">Pré-posto</span></td><td class="num">${l[2]}</td><td class="num">R$ ${l[3]}</td><td class="num">R$ ${l[4]}</td><td class="num">R$ ${l[5]}</td></tr>`).join("")}
<tr><td><b>Subtotal dos pré-postos</b></td><td class="num"><b>13</b></td><td class="num"><b>R$ 831.700,00</b></td><td class="num"><b>R$ 20.792,50</b></td><td class="num"><b>R$ 12.475,50</b></td></tr>
<tr><td>Márcio, vendas próprias <span class="usr-tag">Principal</span></td><td class="num">5</td><td class="num">R$ 295.000,00</td><td class="num">R$ 11.800,00 (4%)</td><td class="num">—</td></tr>
<tr><td><b>Total da equipe</b></td><td class="num"><b>18</b></td><td class="num"><b>R$ 1.126.700,00</b></td><td class="num" colspan="2"><b>Márcio: R$ 24.275,50</b></td></tr>
</tbody></table></div></div>`;

const tela4 = `
<div class="page-head"><div><h1>Relatórios</h1><div class="sub">Mesmo relatório com o filtro Pré-posto: Ana Souza. É o que a Ana vê no portal dela, sem a comissão do Márcio.</div></div></div>
<div class="kpis">${kpi("Faturamento", "R$ 412.000,00", true)}${kpi("Comissão da Ana (2,5%)", "R$ 10.300,00")}${kpi("Vendas", "6")}</div>
<div class="card"><div class="table-wrap"><table>
<thead><tr><th>Data</th><th>Cliente</th><th>NF</th><th class="num">Valor</th><th class="num">Comissão (2,5%)</th><th>Pagamento</th></tr></thead><tbody>
<tr><td>03/12</td><td>Transportes Rio Verde</td><td>48213</td><td class="num">R$ 80.000,00</td><td class="num">R$ 2.000,00</td><td><span class="status-pill pill-normal">Pago</span></td></tr>
<tr><td>07/12</td><td>Pneus Sul Ltda</td><td>48290</td><td class="num">R$ 62.000,00</td><td class="num">R$ 1.550,00</td><td><span class="status-pill pill-normal">Pago</span></td></tr>
<tr><td>12/12</td><td>Frota Norte</td><td>48377</td><td class="num">R$ 120.000,00</td><td class="num">R$ 3.000,00</td><td><span class="status-pill pill-atencao">A receber</span></td></tr>
<tr><td colspan="6" class="muted">… mais 3 vendas no mês (somando R$ 150.000,00)</td></tr>
</tbody></table></div></div>`;

const telas = [
  ["Administração · Equipes", "Administração", navAdmin(true), tela1],
  ["Faturamento · Nova venda", "Controle de Estoque", navVarejo("fat"), tela2],
  ["Relatórios · Comissão por equipe", "Controle de Estoque", navVarejo("rel"), tela3],
  ["Relatório de um pré-posto", "Controle de Estoque", navVarejo("rel"), tela4],
];
const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Pré-postos e comissão da equipe</title>
<meta name="claude:search" content="Mockup fiel de quatro telas de um sistema de controle de estoque e vendas: cadastro dos percentuais de comissão da equipe, lançamento de venda com a comissão do pré-posto e do líder, e relatórios por equipe e por pré-posto. Usa o visual real do sistema, claro, com laranja e Space Mono nos números.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Mono:wght@400;700&display=swap">
<style>
${css}
.mk-abas{display:flex;gap:6px;flex-wrap:wrap;margin:14px 16px 0}
.mk-abas button{border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:8px 16px;border-radius:999px;font:700 12.5px Inter,sans-serif;cursor:pointer}
.mk-abas button.on{background:var(--black);border-color:var(--black);color:#fff}
.shell.mk-shell{border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:12px 16px 40px;min-height:0}
.mk-side{height:auto;position:static}
.mk-tela{display:none}.mk-tela.on{display:block}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
@media(max-width:800px){.shell.mk-shell{flex-direction:column}.mk-side{display:none}.main{padding:16px 14px}}
</style></head><body>
${sprite}
<div class="mk-abas" role="group">${telas.map((t, i) => `<button type="button" data-i="${i}" class="${i ? "" : "on"}">${i + 1}. ${t[0]}</button>`).join("")}</div>
${telas.map((t, i) => `<div class="mk-tela ${i ? "" : "on"}" id="mk${i}"><div class="shell mk-shell"><aside class="sidebar mk-side"><div class="brand"><span class="brand-sub">${t[1]}</span></div>${t[2]}</aside><main class="main">${t[3]}</main></div></div>`).join("")}
<script>
document.querySelectorAll(".mk-abas button").forEach(b=>b.addEventListener("click",()=>{
  document.querySelectorAll(".mk-abas button").forEach(x=>x.classList.toggle("on",x===b));
  document.querySelectorAll(".mk-tela").forEach((t,i)=>t.classList.toggle("on",i==b.dataset.i));
}));
const brl=n=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
function calc(){
  const v=parseFloat(document.getElementById("venValor").value)||0, r=document.getElementById("venVendedor").value;
  const box=document.getElementById("venLider"), pct=document.getElementById("venPct"), est=document.getElementById("venComissaoEstado");
  const set=(p,txt)=>{pct.value=p;document.getElementById("venComissaoCalc").value=brl(v*p/100);est.textContent=txt;};
  if(r==="p"){set(2.5,"Regra da equipe do Márcio: pré-posto 2,5%.");box.style.display="";
    document.getElementById("liderVal").value=brl(v*.015);
    document.getElementById("venSubResumo").innerHTML="Comissão total da venda: <b>"+brl(v*.04)+"</b> <span class='muted'>· pré-posto "+brl(v*.025)+" · líder "+brl(v*.015)+"</span>";}
  else if(r==="l"){set(4,"Venda do próprio Márcio, sem pré-posto: 4%.");box.style.display="none";}
  else{pct.value="";pct.disabled=false;document.getElementById("venComissaoCalc").value="R$ 0,00";est.textContent="Representante sem equipe: vale a regra de estado e cliente, como hoje.";box.style.display="none";}
  if(r!=="o")pct.disabled=true;
}
document.getElementById("venValor").addEventListener("input",calc);document.getElementById("venVendedor").addEventListener("change",calc);calc();
</script></body></html>`;
fs.writeFileSync(path.join(raiz, "mockups", "pre-postos-comissao.html"), html);
console.log("ok", Math.round(html.length / 1024) + " KB");
