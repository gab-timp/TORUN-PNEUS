// Gera mockups/sv-dashboard-gavetas.html a partir do mockup de três seções (sv-dashboard-ordem-organizada.html),
// com o CSS real do sistema embutido. Mudanças: faixa de gavetas no topo, meta com progresso, vendas sem preço visíveis,
// período explicado em cada bloco, Estoque antes de Processos.
const fs = require("fs"), path = require("path");
const mk = path.join(__dirname, "..");
const site = path.join(mk, "..", "site");
let h = fs.readFileSync(path.join(mk, "sv-dashboard-ordem-organizada.html"), "utf8");

// CSS real embutido no lugar dos <link>
const css = ["styles.css", "semvenda.css", "seletores-dash.css"].map(f => fs.readFileSync(path.join(site, f), "utf8")).join("\n");
h = h.replace(/<link rel="stylesheet" href="(styles|semvenda|seletores-dash)\.css">\s*/g, "");
h = h.replace("<title>Dashboard Sem Venda: Ordem</title>", "<title>Dashboard Sem Venda: Gavetas</title>");

// separa as 3 seções
const m = h.match(/(  <!-- 1 VENDAS -->[\s\S]*?<\/section>)\s*(  <!-- 2 PROCESSOS -->[\s\S]*?<\/section>)\s*(  <!-- 3 ESTOQUE -->[\s\S]*?<\/section>)/);
if (!m) throw new Error("seções não encontradas");
let [, vendas, processos, estoque] = m;

const embrulhar = (sec, id, selo) => sec
  .replace('<section class="secao">', `<section class="secao gav" id="${id}">`)
  .replace(/(<div class="sec-head">[\s\S]*?<\/h2>)/, `$1${selo}`)
  .replace(/(<div class="sec-head">[^\n]*\n)/, `$1    <div class="gav-corpo">\n`)
  .replace(/  <\/section>$/, "    </div>\n  </section>");

// selos "segue o período" / "foto de hoje"
const seloPeriodo = '<span class="selo selo-periodo">segue o período</span>';
const seloFoto = '<span class="selo selo-foto">foto de hoje · o período não muda</span>';
// o selo precisa ficar dentro do h2? não: depois do h2, dentro do bloco de título
vendas = vendas.replace(/(<div class="sec-head">[^\n]*)\n      <div class="field">[^\n]*\n/, "$1</div>\n"); // tira o seletor de período daqui: fica na faixa
vendas = embrulhar(vendas, "g-vendas", "");
processos = embrulhar(processos, "g-proc", "");
estoque = embrulhar(estoque, "g-est", "");
vendas = vendas.replace("<h2>Vendas</h2>", `<h2>Vendas</h2>${seloPeriodo}`);
processos = processos.replace("<h2>Processos de importação</h2>", `<h2>Processos de importação</h2>${seloFoto}`);
estoque = estoque.replace("<h2>Estoque parado</h2>", `<h2>Estoque parado</h2>${seloFoto}`);

// meta com progresso + vendedores + vendas sem preço
const metaNova = `    <div class="kpis k3 meta-linha">
      <div class="kpi meta-card">
        <div class="meta-topo">
          <div><div class="lbl">Meta do mês</div><div class="meta-pct">44,8%<small> atingido</small></div></div>
          <div class="meta-nums">
            <div><span>Valor vendido</span><b>R$ 671.940,00</b></div>
            <div><span>Meta (valor fixo)</span><b>R$ 1.500.000,00</b></div>
            <div><span>Falta</span><b class="falta">R$ 828.060,00</b></div>
          </div>
        </div>
        <div class="meta-trilho"><div class="meta-feito" style="width:44.8%"></div><div class="meta-ritmo" style="left:35.5%" title="Onde deveria estar hoje: dia 11 de 31"></div></div>
        <div class="meta-leg"><span><i class="d feito"></i>vendido</span><span><i class="d ritmo"></i>ritmo esperado hoje (dia 11 de 31 = 35,5%)</span><span class="ok">À frente do ritmo</span></div>
        <div class="muted sv-sub sv-kpi-nota">6 vendas confirmadas no mês</div>
      </div>
      <div class="kpi"><div class="lbl">Vendedores</div><div class="val">3</div><div class="muted sv-sub sv-kpi-nota">com venda confirmada no mês</div></div>
    </div>
    <div class="semp">
      <button type="button" class="semp-btn" onclick="this.parentNode.classList.toggle('aberto')"><span class="semp-ico">!</span> <b>2 vendas sem preço</b> ficaram fora da soma · <u>Ver quais</u> <span class="semp-seta"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></button>
      <div class="semp-lista">
        <div class="note" style="margin-bottom:8px">Vendas confirmadas sem preço gravado e sem preço de proposta no produto. Informe o preço e elas entram na soma.</div>
        <div class="table-wrap"><table>
          <thead><tr><th>Dia</th><th>Cliente</th><th>Produto</th><th class="sv-num">Qtd</th><th>Vendedor</th><th></th></tr></thead>
          <tbody>
            <tr><td class="mono">03/12</td><td>FM PNEUS</td><td>295/80R22.5 AT557</td><td class="sv-num">120</td><td>Angela</td><td><button class="btn small" type="button">Informar preço</button></td></tr>
            <tr><td class="mono">07/12</td><td>TERRAPLAN</td><td>175/70R13 HP406</td><td class="sv-num">400</td><td>Amanda</td><td><button class="btn small" type="button">Informar preço</button></td></tr>
          </tbody>
        </table></div>
      </div>
    </div>
`;
vendas = vendas.replace(/    <div class="kpis k3">[\s\S]*?<\/div>\n    <\/div>\n/, () => metaNova);
if (!vendas.includes("meta-card")) throw new Error("bloco de KPIs de vendas não substituído");

// faixa de gavetas
const faixa = `  <div class="gav-faixa">
    <div class="gav-periodo"><span class="lbl">Período</span><div class="gav-per-btn">Dezembro/2026 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></div><span class="note">muda só <b>Vendas</b></span></div>
    <div class="gav-lista">
      <button type="button" class="gav-aba aberta" data-alvo="g-vendas"><span class="gav-top"><span class="gav-nome">Vendas</span><span class="gav-estado"><span class="gav-estado-txt">Aberta</span><svg class="gav-seta" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></span><span class="gav-num">R$ 671.940</span><span class="gav-mini"><i style="width:44.8%"></i></span><span class="gav-sub">44,8% da meta de R$ 1,5 mi</span><span class="gav-tag">segue o período</span></button>
      <button type="button" class="gav-aba aberta" data-alvo="g-est"><span class="gav-top"><span class="gav-nome">Estoque parado</span><span class="gav-estado"><span class="gav-estado-txt">Aberta</span><svg class="gav-seta" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></span><span class="gav-num">210 un.</span><span class="gav-mini vazio"></span><span class="gav-sub">70 dias parado em média</span><span class="gav-tag">foto de hoje</span></button>
      <button type="button" class="gav-aba aberta" data-alvo="g-proc"><span class="gav-top"><span class="gav-nome">Processos de importação</span><span class="gav-estado"><span class="gav-estado-txt">Aberta</span><svg class="gav-seta" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></span><span class="gav-num">103</span><span class="gav-mini vazio"></span><span class="gav-sub">159.735 pneus em 12 marcas</span><span class="gav-tag">foto de hoje</span></button>
    </div>
  </div>
`;

h = h.replace(m[0], `${vendas}\n\n${estoque}\n\n${processos}`);
h = h.replace('  <div class="page-head"><div><h1>Dashboard</h1><div class="sub">Visão geral do estoque comprado a mais, ainda sem venda.</div></div></div>',
  '  <div class="page-head"><div><h1>Dashboard</h1><div class="sub">Visão geral do estoque comprado a mais, ainda sem venda.</div></div></div>\n' + faixa);

const extraCss = `
.mk .gav-faixa{position:sticky;top:0;z-index:20;background:var(--paper);padding:10px 0 12px;margin-bottom:6px;border-bottom:1px solid var(--line);display:flex;gap:14px;align-items:stretch;flex-wrap:wrap}
.mk .gav-periodo{display:flex;flex-direction:column;gap:3px;justify-content:center;min-width:150px}
.mk .gav-periodo .lbl{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-soft)}
.mk .gav-per-btn{padding:8px 14px;border:1px solid var(--line);border-radius:10px;background:var(--surface);font-size:13px;font-weight:600}
.mk .gav-periodo .note{font-size:11px;color:var(--ink-soft)}
.mk .gav-lista{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;flex:1;min-width:0}
@media(max-width:760px){.mk .gav-lista{grid-template-columns:1fr}}
.mk .gav-aba{font:inherit;color:inherit;text-align:left;display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);cursor:pointer;border-bottom:3px solid var(--orange);transition:.15s}
.mk .gav-aba:hover{box-shadow:0 2px 10px rgba(0,0,0,.08)}
.mk .gav-aba:not(.aberta){opacity:.6;border-bottom-color:var(--line);background:transparent}
.mk .gav-ic{font-size:20px}
.mk .gav-txt{display:flex;flex-direction:column;min-width:0;flex:1}
.mk .gav-txt b{font-size:13px}.mk .gav-txt small{font-size:11.5px;color:var(--ink-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mk .gav-seta{transition:transform .2s;color:var(--ink-soft)}
.mk .gav-aba:not(.aberta) .gav-seta{transform:rotate(-90deg)}
.mk .gav.fechada{display:none}
.mk .secao{scroll-margin-top:90px}
.mk .selo{font-size:11px;font-weight:600;padding:3px 9px;border-radius:99px;border:1px solid var(--line);color:var(--ink-soft);margin-left:6px}
.mk .selo-periodo{background:rgba(234,88,12,.1);color:var(--orange);border-color:rgba(234,88,12,.35)}
.mk .sec-head h2{flex-wrap:wrap}
.mk .meta-linha{grid-template-columns:2fr 1fr}
@media(max-width:760px){.mk .meta-linha{grid-template-columns:1fr}}
.mk .meta-card{padding:16px 18px}
.mk .meta-topo{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;align-items:flex-end}
.mk .meta-pct{font-size:34px;font-weight:800;line-height:1.1;color:var(--orange)}.mk .meta-pct small{font-size:13px;font-weight:600;color:var(--ink-soft)}
.mk .meta-nums{display:flex;gap:22px;flex-wrap:wrap}
.mk .meta-nums span{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft)}
.mk .meta-nums b{font-family:'Space Mono',monospace;font-size:14px}.mk .meta-nums .falta{color:var(--ink-soft)}
.mk .meta-trilho{position:relative;height:16px;border-radius:99px;background:var(--line);margin:14px 0 8px;overflow:visible}
.mk .meta-feito{height:100%;border-radius:99px;background:linear-gradient(90deg,#EA580C,#FB923C)}
.mk .meta-ritmo{position:absolute;top:-4px;width:3px;height:24px;border-radius:2px;background:var(--ink,#111)}
.mk .meta-leg{display:flex;gap:16px;flex-wrap:wrap;font-size:11.5px;color:var(--ink-soft)}
.mk .meta-leg .d{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.mk .meta-leg .d.feito{background:#EA580C}.mk .meta-leg .d.ritmo{background:var(--ink,#111);width:3px;border-radius:1px}
.mk .meta-leg .ok{color:#059669;font-weight:700;margin-left:auto}
.mk .semp{margin-top:12px}
.mk .semp-btn{font:inherit;font-size:12.5px;cursor:pointer;width:100%;text-align:left;padding:9px 14px;border-radius:10px;border:1px solid rgba(180,83,9,.4);background:rgba(245,158,11,.1);color:inherit}
.mk .semp-seta{float:right;transition:transform .2s}.mk .semp.aberto .semp-seta{transform:rotate(180deg)}
.mk .semp-lista{display:none;margin-top:8px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.mk .semp.aberto .semp-lista{display:block}

.mk .gav-aba{display:flex;flex-direction:column;align-items:stretch;gap:0;padding:12px 14px 11px;border:1px solid var(--line);border-top:3px solid var(--orange);border-bottom:1px solid var(--line);border-radius:12px;background:var(--surface);min-width:0}
.mk .gav-aba:not(.aberta){opacity:1;background:transparent;border-top-color:var(--line)}
.mk .gav-aba:not(.aberta) .gav-num{color:var(--ink-soft)}
.mk .gav-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
.mk .gav-nome{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mk .gav-estado{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:600;color:var(--ink-soft);flex:0 0 auto}
.mk .gav-seta{transition:transform .2s}
.mk .gav-aba:not(.aberta) .gav-seta{transform:rotate(-90deg)}
.mk .gav-num{font-family:'Space Mono',monospace;font-size:22px;font-weight:700;line-height:1.15;margin-top:6px}
.mk .gav-mini{display:block;height:5px;border-radius:99px;background:var(--line);margin:8px 0 6px;overflow:hidden}
.mk .gav-mini i{display:block;height:100%;background:var(--orange);border-radius:99px}
.mk .gav-mini.vazio{background:transparent}
.mk .gav-sub{font-size:11.5px;color:var(--ink-soft)}
.mk .gav-tag{align-self:flex-start;margin-top:8px;font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;padding:2px 8px;border-radius:99px;border:1px solid var(--line);color:var(--ink-soft)}
.mk .gav-aba:first-child .gav-tag{color:var(--orange);border-color:rgba(234,88,12,.4);background:rgba(234,88,12,.08)}
.mk .semp-ico{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;background:#B45309;color:#fff;font-size:11px;font-weight:800;margin-right:4px}
.mk .semp-seta{display:inline-block;float:right}
.mk .semp-seta svg{vertical-align:middle}
.mk .gav-per-btn{display:flex;justify-content:space-between;align-items:center;gap:8px}
`;
h = h.replace("</style>", extraCss + "</style>");
h = h.replace("<style>", `<style>\n${css}\n</style>\n<style>`);

const extraJs = `
document.querySelectorAll('.gav-aba').forEach(b=>b.addEventListener('click',()=>{
  const sec=document.getElementById(b.dataset.alvo);
  const abrir=sec.classList.contains('fechada');
  sec.classList.toggle('fechada',!abrir);b.classList.toggle('aberta',abrir);b.querySelector('.gav-estado-txt').textContent=abrir?'Aberta':'Fechada';
  if(abrir)setTimeout(()=>sec.querySelectorAll('canvas').forEach(c=>{const ch=Chart.getChart(c);if(ch)ch.resize()}),30);
}));
`;
h = h.replace("</script>\n</body>", extraJs + "</script>\n</body>");
h = h.split("sub-head").join("subtit"); // evita choque com classe do styles.css
fs.writeFileSync(path.join(mk, "sv-dashboard-gavetas.html"), h);
console.log("ok", h.length);
