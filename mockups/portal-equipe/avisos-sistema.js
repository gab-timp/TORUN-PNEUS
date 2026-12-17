/* Aviso geral do sistema (sql/avisos_sistema.sql).
   - O administrador escreve e publica em Administração > Aviso geral.
   - Quem está com o sistema aberto (e faz parte dos grupos escolhidos) recebe o aviso na hora, no canto inferior esquerdo,
     e ele fica na tela até a pessoa fechar ou até a validade acabar. Só recebe quem está com a página aberta no momento
     da publicação; quem abrir depois já carrega a versão nova.
   - A tela "Qual sistema você quer acessar?" mostra as 2 últimas novidades.
   Carregado no sistema principal (index.html) e no portal do representante (pedido-representante.html): usa o `sb`
   (cliente Supabase) que cada página já cria e lê o próprio perfil, sem depender das variáveis de cada tela. */
(function () {
  "use strict";

  const PUBLICOS = [
    ["todos", "Todos"], ["executivos", "Executivos"], ["gestores", "Gestores"],
    ["administradores", "Administradores"], ["representantes", "Representantes"], ["varejo", "Varejo"]
  ];
  const TIPOS = {
    informativo: { rot: "Informativo", cls: "info", ic: "i" },
    atualizacao: { rot: "Atualização", cls: "", ic: "↻" },
    urgente: { rot: "Urgente", cls: "urg", ic: "!" }
  };
  const VALIDADES = [[30, "30 minutos"], [60, "1 hora"], [120, "2 horas (padrão)"], [240, "4 horas"], [0, "Só quando a pessoa fechar"]];
  const MODELOS = {
    atualizado: { rot: "Sistema atualizado", tipo: "atualizacao", titulo: "O sistema foi atualizado", itens: "Atualização no visual do estoque previsto (SEM VENDA)", recarga: true, validade: 120 },
    manutencao: { rot: "Manutenção programada", tipo: "informativo", titulo: "Manutenção programada hoje às 18h", itens: "O sistema pode ficar fora do ar por alguns minutos", recarga: false, validade: 240 },
    urgente: { rot: "Salvar o trabalho (urgente)", tipo: "urgente", titulo: "Salve o que estiver fazendo", itens: "O sistema vai ser atualizado em instantes", recarga: true, validade: 30 },
    recado: { rot: "Recado em branco", tipo: "informativo", titulo: "", itens: "", recarga: false, validade: 120 }
  };
  const NOVIDADES_VISTO_KEY = "avs_novidades_visto_em";

  let userId = null;
  let grupos = [];
  let iniciado = false;
  let iniciando = false;
  let canalAvisos = null;
  let canalPresenca = null;
  let presencaPronta = false;
  let tentativasCanal = 0;
  let perfilNome = "", perfilPapel = "";
  let ultimaAtividade = Date.now();
  const desdeISO = new Date().toISOString();
  let tickTimer = null, renderTimer = null, ultimoTrack = "";
  let prontoRes;
  const pronto = new Promise(r => { prontoRes = r; });
  const naTela = new Map(); // id do aviso -> { el, timer }

  const $ = (id) => document.getElementById(id);
  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function dataHora(iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function plural(n, um, varios) { return n === 1 ? um : varios; }

  /* ---------- quem a pessoa é (mesmas regras do cadastro de usuários) ---------- */

  function gruposDoPerfil(r) {
    const g = [];
    const papel = r.crm_papel || null;
    const ehRep = r.role === "representante" || r.pode_acessar_portal_representante === true;
    if (r.is_admin) g.push("administradores");
    if (papel === "executivo") g.push("executivos");
    // administrador sem papel no CRM conta como gestão (mesma regra do banco)
    if (papel === "gestao" || papel === "admin" || (!papel && r.is_admin)) g.push("gestores");
    if (ehRep) g.push("representantes");
    if ((r.role === "editor" || r.role === "viewer") && !r.is_admin && !ehRep && r.pode_acessar_varejo !== false) g.push("varejo");
    return g;
  }
  function papelRotulo(r) {
    const p = [];
    if (r.is_admin) p.push("Administrador");
    if (r.crm_papel === "executivo") p.push("Executivo");
    else if (r.crm_papel === "gestao") p.push("Gestão");
    else if (r.crm_papel === "financeiro") p.push("Financeiro");
    else if (r.crm_papel === "admin") p.push("Administrador CRM");
    if (r.role === "representante" || r.pode_acessar_portal_representante === true) p.push("Representante");
    else if (r.role === "viewer" && !r.is_admin) p.push("Visualizador · Varejo");
    else if (r.role === "editor" && !r.is_admin && r.pode_acessar_varejo !== false) p.push("Editor · Varejo");
    return p.join(" · ");
  }
  function paraGrupos(publico, meusGrupos) {
    const lista = Array.isArray(publico) && publico.length ? publico : ["todos"];
    return lista.includes("todos") || lista.some(p => meusGrupos.includes(p));
  }
  function paraMim(publico) { return paraGrupos(publico, grupos); }

  /* ---------- o aviso na tela ---------- */

  function pilha() {
    let p = $("avsPilha");
    if (!p) {
      p = el("div", "avs avs-pilha");
      p.id = "avsPilha";
      p.setAttribute("aria-live", "polite");
      document.body.appendChild(p);
    }
    return p;
  }
  function textoValidade(a) {
    if (!a.validade_min) return "";
    const falta = new Date(a.created_at).getTime() + a.validade_min * 60000 - Date.now();
    if (falta <= 0) return "";
    const min = Math.ceil(falta / 60000);
    return min >= 60 ? `some em ${Math.floor(min / 60)} h${min % 60 ? " " + (min % 60) + " min" : ""}` : `some em ${min} min`;
  }
  // monta o cartão do aviso (usado na tela de todos e na prévia da Administração)
  function montarAviso(a, opcoes) {
    const t = TIPOS[a.tipo] || TIPOS.atualizacao;
    const caixa = el("div", "avs-aviso" + (t.cls ? " " + t.cls : ""));
    const top = el("div", "avs-top");
    top.appendChild(el("span", "avs-ic", t.ic));
    top.appendChild(el("span", "avs-tt", a.titulo || "(sem título)"));
    const x = el("button", "avs-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Fechar");
    top.appendChild(x);
    caixa.appendChild(top);
    const itens = (a.itens || []).filter(Boolean);
    if (itens.length) {
      const ul = el("ul", "avs-lista");
      itens.forEach(i => ul.appendChild(el("li", null, i)));
      caixa.appendChild(ul);
    }
    const quando = opcoes && opcoes.validadeTxt != null ? opcoes.validadeTxt : textoValidade(a);
    if (a.pedir_recarga || quando) {
      const ac = el("div", "avs-acoes");
      if (a.pedir_recarga) {
        const b = el("button", "btn primary small", "Recarregar agora");
        b.type = "button";
        b.dataset.avsRecarregar = "1";
        ac.appendChild(b);
      }
      if (quando) ac.appendChild(el("span", "avs-quando", quando));
      caixa.appendChild(ac);
    }
    return caixa;
  }

  function mostrarAviso(a) {
    if (naTela.has(a.id)) return;
    let timer = null;
    if (a.validade_min) {
      const ms = new Date(a.created_at).getTime() + a.validade_min * 60000 - Date.now();
      if (ms <= 0) return;
      timer = setTimeout(() => tirarDaTela(a.id), Math.min(ms, 2147483000));
    }
    const caixa = montarAviso(a);
    caixa.dataset.avsId = a.id;
    caixa.querySelector(".avs-x").addEventListener("click", () => fecharAviso(a.id));
    const rec = caixa.querySelector("[data-avs-recarregar]");
    if (rec) rec.addEventListener("click", pedirRecarga);
    pilha().appendChild(caixa);
    naTela.set(a.id, { el: caixa, timer });
  }
  function tirarDaTela(id) {
    const n = naTela.get(id);
    if (!n) return;
    clearTimeout(n.timer);
    n.el.remove();
    naTela.delete(id);
  }
  function fecharAviso(id) {
    tirarDaTela(id);
    if (!userId) return;
    sb.from("avisos_sistema_leituras").update({ fechado_em: new Date().toISOString() })
      .eq("aviso_id", id).eq("user_id", userId).then(() => {}, () => {});
  }

  // "Recarregar agora": se houver janela de edição aberta, pede confirmação antes (recarregar perde o que não foi salvo)
  function pedirRecarga() {
    if (!document.querySelector(".modal-overlay.show")) { window.location.reload(); return; }
    if ($("avsDlg")) return;
    const dlg = el("div", "avs avs-dlg");
    dlg.id = "avsDlg";
    const box = el("div", "avs-dlg-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.appendChild(el("h4", null, "Você tem uma janela aberta"));
    box.appendChild(el("p", null, "Se recarregar agora, o que você digitou e ainda não salvou pode ser perdido. Salve primeiro, ou recarregue quando terminar."));
    const ac = el("div", "avs-dlg-acoes");
    const voltar = el("button", "btn outline small", "Voltar e salvar");
    voltar.type = "button";
    const mesmo = el("button", "btn danger small", "Recarregar mesmo");
    mesmo.type = "button";
    voltar.addEventListener("click", () => dlg.remove());
    mesmo.addEventListener("click", () => window.location.reload());
    ac.append(voltar, mesmo);
    box.appendChild(ac);
    dlg.appendChild(box);
    document.body.appendChild(dlg);
    voltar.focus();
  }

  /* ---------- chegada em tempo real ---------- */

  function chegou(a) {
    if (!a || a.retirado_em || naTela.has(a.id)) return;
    if (a.destinatario_id) { if (a.destinatario_id !== userId) return; } // aviso individual
    else if (!paraMim(a.publico)) return;
    if (a.validade_min && new Date(a.created_at).getTime() + a.validade_min * 60000 <= Date.now()) return;
    // avisa o banco que esta pessoa recebeu (a Administração conta "N receberam")
    sb.from("avisos_sistema_leituras").upsert({ aviso_id: a.id, user_id: userId }, { onConflict: "aviso_id,user_id", ignoreDuplicates: true })
      .then(() => {}, () => {});
    mostrarAviso(a);
  }

  function assinarAvisos() {
    if (canalAvisos) { try { sb.removeChannel(canalAvisos); } catch (e) { /* canal já caiu */ } canalAvisos = null; }
    const canal = sb.channel("rt-avisos-sistema");
    canal.on("postgres_changes", { event: "*", schema: "public", table: "avisos_sistema" }, (p) => {
      if (p.eventType === "INSERT") chegou(p.new);
      else if (p.eventType === "UPDATE" && p.new && p.new.retirado_em) tirarDaTela(p.new.id);
    });
    canalAvisos = canal;
    canal.subscribe((status) => {
      if (canalAvisos !== canal) return;
      if (status === "SUBSCRIBED") tentativasCanal = 0;
      else if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") && iniciado) {
        const espera = Math.min(60000, 5000 * (++tentativasCanal));
        setTimeout(() => { if (iniciado && canalAvisos === canal) assinarAvisos(); }, espera);
      }
    });
  }

  // presença: quem está com o sistema aberto, em qual sistema e tela, e se está mexendo ou parado.
  // Serve ao painel "Quem está online" e à estimativa de alcance de um aviso.
  function sistemaAtual() {
    const tela = $("sistemaScreen");
    if (tela && tela.style.display === "flex") return "Escolhendo o sistema";
    if ($("repTabPedido")) return "Portal do representante"; // pedido-representante.html
    const b = document.body.classList;
    if (b.contains("sistema-admin")) return "Administração";
    if (b.contains("sistema-semvenda")) return "Sem Venda";
    if (b.contains("sistema-crm")) { const s = $("brandSub"); return (s && s.textContent.trim()) || "CRM"; }
    return "Torun (Varejo)";
  }
  function telaAtual() {
    const b = [...document.querySelectorAll(".nav-item.active")].find(x => { const n = x.closest(".nav"); return !n || n.style.display !== "none"; });
    return b ? (b.dataset.label || b.textContent || "").replace(/\s+/g, " ").trim() : "";
  }
  function estadoAtual() {
    const ocioso = Date.now() - ultimaAtividade;
    if (document.hidden || ocioso > 15 * 60000) return "ausente";
    return ocioso > 2 * 60000 ? "parado" : "ativo";
  }
  function tick() {
    if (!canalPresenca || !presencaPronta || !userId) return;
    const p = { uid: userId, nome: perfilNome, papel: perfilPapel, grupos, sistema: sistemaAtual(), tela: telaAtual(), estado: estadoAtual(), desde: desdeISO };
    const chave = JSON.stringify(p);
    if (chave === ultimoTrack) return; // só avisa o servidor quando algo mudou
    ultimoTrack = chave;
    canalPresenca.track(p).catch(() => { ultimoTrack = ""; });
  }
  ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach(ev =>
    window.addEventListener(ev, () => { ultimaAtividade = Date.now(); }, { passive: true, capture: true }));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ultimaAtividade = Date.now(); tick(); });

  function assinarPresenca() {
    if (canalPresenca) { try { sb.removeChannel(canalPresenca); } catch (e) { /* idem */ } canalPresenca = null; }
    presencaPronta = false;
    ultimoTrack = "";
    const canal = sb.channel("presenca-sistema", { config: { presence: { key: userId } } });
    canalPresenca = canal;
    canal.on("presence", { event: "sync" }, () => { if (onlineVisivel()) renderOnline(); });
    canal.subscribe((status) => {
      if (canalPresenca !== canal) return;
      if (status === "SUBSCRIBED") { presencaPronta = true; ultimoTrack = ""; tick(); }
    });
    clearInterval(tickTimer);
    tickTimer = setInterval(tick, 5000);
  }
  function onlineParaPublico(publico) {
    if (!canalPresenca || !presencaPronta) return null;
    const estado = canalPresenca.presenceState();
    let n = 0;
    Object.keys(estado).forEach(chave => {
      const metas = estado[chave] || [];
      const g = metas.length && Array.isArray(metas[metas.length - 1].grupos) ? metas[metas.length - 1].grupos : [];
      if (paraGrupos(publico, g)) n++;
    });
    return n;
  }

  /* ---------- início e fim ---------- */

  async function iniciar() {
    if (iniciado || iniciando || typeof sb === "undefined") return;
    iniciando = true;
    try {
      const { data: s } = await sb.auth.getSession();
      if (!s || !s.session) return;
      userId = s.session.user.id;
      const { data, error } = await sb.from("user_roles")
        .select("role, is_admin, nome, crm_papel, pode_acessar_portal_representante, pode_acessar_varejo")
        .eq("user_id", userId).maybeSingle();
      if (error || !data) { prontoRes(); return; }
      grupos = gruposDoPerfil(data);
      perfilNome = data.nome || s.session.user.email || "";
      perfilPapel = papelRotulo(data);
      iniciado = true;
      assinarAvisos();
      assinarPresenca();
      prontoRes();
    } catch (e) {
      prontoRes();
    } finally {
      iniciando = false;
    }
  }
  function parar() {
    iniciado = false;
    clearInterval(tickTimer);
    clearInterval(renderTimer);
    userId = null;
    grupos = [];
    [...naTela.keys()].forEach(tirarDaTela);
    if (canalAvisos) { try { sb.removeChannel(canalAvisos); } catch (e) { /* idem */ } canalAvisos = null; }
    if (canalPresenca) { try { sb.removeChannel(canalPresenca); } catch (e) { /* idem */ } canalPresenca = null; }
  }

  function arrancar() {
    if (typeof sb === "undefined") return;
    // não faz consulta dentro do callback do auth (trava o cliente): adia pra fora dele
    sb.auth.onAuthStateChange((evento, sessao) => {
      if (evento === "SIGNED_OUT") setTimeout(parar, 0);
      else if (sessao && !iniciado) setTimeout(iniciar, 0);
    });
    iniciar();
  }
  window.addEventListener("load", arrancar);

  /* ---------- Novidades (tela de escolha de sistema) ---------- */

  function novidadesVisto() { try { return localStorage.getItem(NOVIDADES_VISTO_KEY) || ""; } catch (e) { return ""; } }
  function marcarNovidadesVistas() { try { localStorage.setItem(NOVIDADES_VISTO_KEY, new Date().toISOString()); } catch (e) { /* sem localStorage: o selo volta na próxima vez */ } }

  window.avisosNovidadesMostrar = async function () {
    const caixa = $("avsNovidades");
    if (!caixa || typeof sb === "undefined") return;
    caixa.style.display = "none";
    await Promise.race([pronto, new Promise(r => setTimeout(r, 4000))]);
    if (!iniciado) return;
    const { data, error } = await sb.from("avisos_sistema").select("*").is("retirado_em", null)
      .order("created_at", { ascending: false }).limit(10);
    if (error || !data) return;
    const visto = novidadesVisto();
    const entradas = [];
    data.filter(a => !a.destinatario_id && paraMim(a.publico)).forEach(a => {
      const linhas = (a.itens || []).filter(Boolean);
      (linhas.length ? linhas : [a.titulo]).forEach(texto => entradas.push({ a, texto }));
    });
    const duas = entradas.slice(0, 2); // só as 2 últimas, pra não ocupar a tela
    if (!duas.length) return;
    const novas = duas.filter(e => !visto || e.a.created_at > visto).length;
    caixa.className = "avs avs-nov";
    caixa.replaceChildren();
    const cab = el("div", "avs-nov-cab");
    cab.appendChild(el("b", null, "Novidades"));
    if (novas) cab.appendChild(el("span", "avs-nov-n", novas + " " + plural(novas, "nova", "novas")));
    caixa.appendChild(cab);
    duas.forEach(e => {
      const t = TIPOS[e.a.tipo] || TIPOS.atualizacao;
      const novo = !visto || e.a.created_at > visto;
      const item = el("div", "avs-nov-item" + (t.cls ? " " + t.cls : "") + (novo ? " novo" : ""));
      item.appendChild(el("span", "avs-nov-dt", dataHora(e.a.created_at)));
      item.appendChild(el("span", "avs-nov-pt"));
      item.appendChild(el("span", "avs-nov-txt", e.texto));
      caixa.appendChild(item);
    });
    caixa.style.display = "";
  };
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("#sistemaCards")) marcarNovidadesVistas();
  });

  /* ---------- cartão da Administração ---------- */

  let admMontado = false;
  const f = {}; // campos do formulário

  function montarCartaoAdmin() {
    const raiz = $("avisoGeralCard");
    if (!raiz || admMontado) return;
    admMontado = true;
    raiz.classList.add("avs");
    raiz.innerHTML = `
      <div class="avs-adm">
        <div>
          <h3 style="margin:0 0 2px;">Aviso geral</h3>
          <p class="sub">Aparece na hora, no canto inferior esquerdo, pra quem está com o sistema aberto e faz parte dos grupos escolhidos. Quem abrir o sistema depois já carrega a versão nova e não recebe.</p>
          <div class="avs-cmp"><span class="avs-rot">Começar de um modelo</span><div class="avs-fichas" id="avsModelos">
            ${Object.keys(MODELOS).map(k => `<button type="button" class="avs-modelo" data-modelo="${k}">${esc(MODELOS[k].rot)}</button>`).join("")}</div></div>
          <div class="avs-cmp"><span class="avs-rot">Tipo</span><div class="avs-fichas tipo" id="avsTipos">
            ${Object.keys(TIPOS).map(k => `<label class="avs-ficha" data-t="${k}"><input type="radio" name="avsTipo" value="${k}">${esc(TIPOS[k].rot)}</label>`).join("")}</div></div>
          <div class="avs-cmp"><span class="avs-rot">Quem recebe <small>(pode marcar mais de um)</small></span><div class="avs-fichas" id="avsPublicos">
            ${PUBLICOS.map(([k, r]) => `<label class="avs-ficha"><input type="checkbox" value="${k}">${esc(r)}</label>`).join("")}</div>
            <div class="avs-dica">Marcar um grupo desmarca "Todos". Varejo é quem edita ou só visualiza o Varejo (sem ser administrador nem representante).</div></div>
          <div class="avs-cmp"><label class="avs-rot" for="avsTitulo">Título</label><input type="text" id="avsTitulo" maxlength="120" autocomplete="off"></div>
          <div class="avs-cmp"><label class="avs-rot" for="avsItens">Novidades (uma por linha)</label><textarea id="avsItens" maxlength="1500"></textarea>
            <div class="avs-dica">Cada linha vira um item da lista no aviso e também entra em "Novidades" na tela de escolha de sistema (que mostra só as 2 últimas).</div></div>
          <label class="avs-recarga"><input type="checkbox" id="avsRecarga"><div><b>Pedir para recarregar a página</b><span>Mostra o botão "Recarregar agora". Se a pessoa estiver com uma janela aberta, o botão pede confirmação antes de recarregar.</span></div></label>
          <div class="avs-cmp"><label class="avs-rot" for="avsValidade">Some sozinho depois de</label><select id="avsValidade">
            ${VALIDADES.map(([v, r]) => `<option value="${v}">${esc(r)}</option>`).join("")}</select></div>
          <div class="avs-pub"><button type="button" class="btn primary" id="avsPublicar">Publicar aviso</button><span class="avs-estim" id="avsEstim"></span></div>
          <div id="avsResultado"></div>
          <div class="avs-hist"><h4>Últimos avisos</h4><div id="avsHist"><div class="muted">Carregando…</div></div></div>
        </div>
        <div>
          <p class="avs-prev-tit">Prévia ao vivo — como vai aparecer na tela</p>
          <div class="avs-prev-caixa" id="avsPrev"></div>
          <p class="avs-dica" style="margin-top:8px;">A prévia muda enquanto você escreve, troca o tipo ou marca "Pedir para recarregar".</p>
        </div>
      </div>`;
    f.tipos = [...raiz.querySelectorAll("#avsTipos input")];
    f.publicos = [...raiz.querySelectorAll("#avsPublicos input")];
    f.titulo = $("avsTitulo"); f.itens = $("avsItens"); f.recarga = $("avsRecarga"); f.validade = $("avsValidade");

    f.tipos.forEach(i => i.addEventListener("change", () => { marcarFichas(); prever(); }));
    f.publicos.forEach(i => i.addEventListener("change", () => { ajustarPublicos(i); prever(); }));
    [f.titulo, f.itens, f.validade].forEach(c => c.addEventListener("input", prever));
    f.recarga.addEventListener("change", prever);
    raiz.querySelectorAll("[data-modelo]").forEach(b => b.addEventListener("click", () => aplicarModelo(b.dataset.modelo)));
    $("avsPublicar").addEventListener("click", publicar);
    $("avsHist").addEventListener("click", (e) => {
      const b = e.target.closest("[data-avs-retirar]");
      if (b) retirar(b.dataset.avsRetirar);
    });
    aplicarModelo("atualizado");
    f.publicos[0].checked = true;
    ajustarPublicos(f.publicos[0]);
  }

  function marcarFichas() {
    f.tipos.forEach(i => i.parentNode.classList.toggle("on", i.checked));
    f.publicos.forEach(i => i.parentNode.classList.toggle("on", i.checked));
  }
  function ajustarPublicos(origem) {
    const todos = f.publicos[0];
    if (origem === todos && todos.checked) f.publicos.slice(1).forEach(i => { i.checked = false; });
    else if (origem !== todos && origem.checked) todos.checked = false;
    if (!f.publicos.some(i => i.checked)) todos.checked = true;
    marcarFichas();
  }
  function aplicarModelo(k) {
    const m = MODELOS[k];
    f.tipos.forEach(i => { i.checked = i.value === m.tipo; });
    f.titulo.value = m.titulo;
    f.itens.value = m.itens;
    f.recarga.checked = m.recarga;
    f.validade.value = String(m.validade);
    marcarFichas();
    prever();
  }
  function valores() {
    const publico = f.publicos.filter(i => i.checked).map(i => i.value);
    const v = Number(f.validade.value) || 0;
    return {
      titulo: f.titulo.value.trim(),
      itens: f.itens.value.split("\n").map(s => s.trim()).filter(Boolean),
      tipo: (f.tipos.find(i => i.checked) || { value: "atualizacao" }).value,
      publico: publico.length ? publico : ["todos"],
      pedir_recarga: f.recarga.checked,
      validade_min: v > 0 ? v : null
    };
  }
  function rotuloValidade(v) {
    return !v ? "" : v === 30 ? "some em 30 min" : v === 60 ? "some em 1 h" : "some em " + Math.round(v / 60) + " h";
  }
  function prever() {
    const v = valores();
    const prev = $("avsPrev");
    if (!prev) return;
    prev.replaceChildren(montarAviso(v, { validadeTxt: rotuloValidade(v.validade_min) }));
    const x = prev.querySelector(".avs-x");
    if (x) x.type = "button";
    estimar();
  }
  function estimar() {
    const alvo = $("avsEstim");
    if (!alvo) return;
    const n = onlineParaPublico(valores().publico);
    alvo.innerHTML = n == null ? "Contagem de pessoas online indisponível agora."
      : `Chega agora a cerca de <b>${n} ${plural(n, "pessoa", "pessoas")}</b> que ${plural(n, "está", "estão")} online.`;
  }

  function nomesPublico(publico) {
    if (!publico || !publico.length || publico.includes("todos")) return "Todos";
    return publico.map(p => (PUBLICOS.find(x => x[0] === p) || [p, p])[1]).join(", ");
  }

  async function publicar() {
    const v = valores();
    const res = $("avsResultado");
    res.replaceChildren();
    if (!v.titulo) { res.appendChild(avisoErro("Escreva o título do aviso.")); f.titulo.focus(); return; }
    const botao = $("avsPublicar");
    botao.disabled = true;
    const { data, error } = await sb.from("avisos_sistema").insert(v).select().single();
    botao.disabled = false;
    if (error || !data) { res.appendChild(avisoErro("Não foi possível publicar: " + ((error && error.message) || "erro desconhecido") + (error && /relation|does not exist/i.test(error.message || "") ? " (o SQL avisos_sistema.sql já foi rodado no Supabase?)" : ""))); return; }
    const ok = el("div", "avs-ok", `Aviso publicado para ${nomesPublico(v.publico).toLowerCase() === "todos" ? "todos" : nomesPublico(v.publico)}. Contando quem recebeu…`);
    res.replaceChildren(ok);
    carregarHistorico();
    // dá um tempo pra os navegadores abertos confirmarem o recebimento e então conta
    setTimeout(async () => {
      const { count, error: e2 } = await sb.from("avisos_sistema_leituras").select("aviso_id", { count: "exact", head: true }).eq("aviso_id", data.id);
      if (e2 || count == null) { ok.textContent = "Aviso publicado."; return; }
      ok.textContent = `Aviso publicado. ${count} ${plural(count, "pessoa recebeu", "pessoas receberam")} agora.`;
      carregarHistorico();
    }, 3500);
  }
  function avisoErro(msg) {
    const d = el("div", "avs-ok", msg);
    d.style.background = "var(--avs-danger-pale)";
    d.style.borderColor = "var(--danger-border)";
    d.style.color = "var(--avs-danger)";
    return d;
  }

  async function retirar(id) {
    const ok = typeof confirmModal === "function"
      ? await confirmModal("Retirar este aviso?", "Ele some da tela de quem ainda está com ele aberto e deixa de aparecer em Novidades. O registro continua no histórico.", "Retirar", "Cancelar")
      : window.confirm("Retirar este aviso?");
    if (!ok) return;
    const { error } = await sb.from("avisos_sistema").update({ retirado_em: new Date().toISOString() }).eq("id", id);
    if (error) { if (typeof toast === "function") toast("Não foi possível retirar: " + error.message); return; }
    carregarHistorico();
  }

  async function carregarHistorico() {
    const alvo = $("avsHist");
    if (!alvo) return;
    const { data, error } = await sb.from("avisos_sistema").select("*").order("created_at", { ascending: false }).limit(10);
    if (error) { alvo.textContent = "Não foi possível carregar os avisos: " + error.message; return; }
    if (!data.length) { alvo.innerHTML = '<div class="muted">Nenhum aviso publicado ainda.</div>'; return; }
    const { data: leituras } = await sb.from("avisos_sistema_leituras").select("aviso_id, fechado_em").in("aviso_id", data.map(a => a.id)).limit(5000);
    const contagem = {};
    (leituras || []).forEach(l => {
      const c = contagem[l.aviso_id] || (contagem[l.aviso_id] = { rec: 0, fec: 0 });
      c.rec++;
      if (l.fechado_em) c.fec++;
    });
    alvo.innerHTML = data.map(a => {
      const c = contagem[a.id] || { rec: 0, fec: 0 };
      const expira = a.validade_min ? new Date(a.created_at).getTime() + a.validade_min * 60000 : null;
      const expirado = expira != null && expira <= Date.now();
      let selo = '<span class="avs-sel ativo">Ativo</span>';
      let botao = `<button type="button" class="btn danger small" data-avs-retirar="${esc(a.id)}">Retirar</button>`;
      if (a.retirado_em) { selo = '<span class="avs-sel ret">Retirado</span>'; botao = ""; }
      else if (expirado) { selo = '<span class="avs-sel exp">Expirado</span>'; botao = ""; }
      const resto = !a.retirado_em && !expirado && expira ? " · " + textoValidade(a) : "";
      return `<div class="avs-h-item">
        <span class="avs-h-dt">${esc(dataHora(a.created_at))}</span>
        <span class="avs-h-txt">${esc(a.titulo)}${(a.itens || []).length ? `<small>${esc(a.itens.join(" · "))}</small>` : ""}<small>${esc(a.destinatario_id ? "Individual · " + (a.destinatario_nome || "") : nomesPublico(a.publico))} · ${c.rec} ${plural(c.rec, "recebeu", "receberam")} · ${c.fec} ${plural(c.fec, "fechou", "fecharam")}${esc(resto)}</small></span>
        <span class="avs-h-lado">${selo}${botao}</span></div>`;
    }).join("");
  }

  // chamado pela Administração quando a seção "Aviso geral" abre
  window.avisosAdminAbrir = function () {
    montarCartaoAdmin();
    if (!admMontado) return;
    carregarHistorico();
    estimar();
  };

  /* ---------- painel "Quem está online" (Administração) ---------- */

  const SISTEMA_ANTIGO = "Aba da versão anterior"; // aba aberta antes da atualização: só dá pra saber que está online
  const perfisPorUid = {};
  let buscandoPerfis = false;
  const SISTEMAS = [
    ["Torun (Varejo)", "#FF6A13"], ["Sem Venda", "var(--ink)"], ["Atacado", "#2563EB"], ["Encomenda", "#9B51E0"],
    ["Portal do representante", "#15803D"], ["Administração", "#B91C1C"], ["Escolhendo o sistema", "var(--ink-soft)"],
    [SISTEMA_ANTIGO, "var(--ink-soft)"]
  ];
  const SISTEMAS_FIXOS = 6; // os 6 primeiros sempre têm painel; "Escolhendo o sistema" e outros só quando há alguém
  const ESTADO_ROT = { ativo: "Ativo agora", parado: "Parado", ausente: "Ausente", desconhecido: "Sem detalhes" };
  const ESTADO_ORDEM = { ativo: 0, parado: 1, ausente: 2, desconhecido: 3 };
  const ICONE_ENVELOPE = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M3 6l7 5 7-5"/></svg>';

  function onlineVisivel() { const c = $("avisoOnlineCard"); return !!c && c.style.display !== "none" && c.offsetParent !== null; }
  function iniciais(nome) { const p = String(nome || "?").trim().split(/\s+/); return ((p[0] || "?")[0] + (p[1] ? p[1][0] : "")).toUpperCase(); }
  function duracao(desde) {
    if (!desde) return "—";
    const m = Math.max(0, Math.floor((Date.now() - new Date(desde).getTime()) / 60000));
    return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
  }
  function pessoasOnline() {
    if (!canalPresenca) return [];
    const estado = canalPresenca.presenceState();
    return Object.keys(estado).map(chave => {
      const metas = (estado[chave] || []).filter(Boolean);
      if (!metas.length) return null;
      const novas = metas.filter(m => m.nome != null);
      if (!novas.length) { // só abas da versão anterior: o nome e o papel vêm do cadastro (a chave da presença é o id da pessoa)
        const perfil = perfisPorUid[chave];
        return { uid: chave, nome: perfil ? perfil.nome : "Pessoa sem identificação", papel: perfil ? perfil.papel : "", sistema: SISTEMA_ANTIGO,
          tela: "peça pra recarregar a página", estado: "desconhecido", desde: null, abas: metas.length, semDetalhe: true };
      }
      novas.sort((x, y) => (ESTADO_ORDEM[x.estado] ?? 3) - (ESTADO_ORDEM[y.estado] ?? 3));
      const m = novas[0];
      return { uid: chave, nome: m.nome, papel: m.papel || "", sistema: m.sistema, tela: m.tela || "", estado: m.estado || "ativo",
        desde: novas.map(x => x.desde).sort()[0], abas: metas.length };
    }).filter(Boolean);
  }

  // abas da versão anterior não mandam o nome: busca no cadastro (o administrador lê o cadastro de todos)
  async function resolverPerfis(uids) {
    const faltam = uids.filter(u => !(u in perfisPorUid));
    if (!faltam.length || buscandoPerfis) return;
    buscandoPerfis = true;
    faltam.forEach(u => { perfisPorUid[u] = null; });
    try {
      const { data, error } = await sb.from("user_roles")
        .select("user_id, nome, role, is_admin, crm_papel, pode_acessar_portal_representante, pode_acessar_varejo").in("user_id", faltam);
      if (error) faltam.forEach(u => { delete perfisPorUid[u]; }); // falhou: tenta de novo no próximo desenho
      (data || []).forEach(r => { perfisPorUid[r.user_id] = { nome: r.nome || "(sem nome)", papel: papelRotulo(r) }; });
    } catch (e) { faltam.forEach(u => { delete perfisPorUid[u]; }); }
    buscandoPerfis = false;
    if (onlineVisivel()) renderOnline();
  }

  function renderOnline() {
    const raiz = $("avisoOnlineCard");
    if (!raiz) return;
    raiz.classList.add("avs");
    const lista = pessoasOnline();
    resolverPerfis(lista.filter(p => p.semDetalhe).map(p => p.uid));
    const total = lista.length;
    const hora = new Date();
    const hhmm = String(hora.getHours()).padStart(2, "0") + ":" + String(hora.getMinutes()).padStart(2, "0");
    const nomesFixos = SISTEMAS.map(s => s[0]);
    const blocos = SISTEMAS.map(s => ({ nome: s[0], cor: s[1], pessoas: lista.filter(p => p.sistema === s[0]) }));
    const outros = lista.filter(p => !nomesFixos.includes(p.sistema));
    if (outros.length) blocos.push({ nome: "Outros", cor: "var(--ink-soft)", pessoas: outros });
    const visiveis = blocos.filter((g, i) => i < SISTEMAS_FIXOS || g.pessoas.length);
    const cont = { ativo: 0, parado: 0, ausente: 0 };
    lista.forEach(p => { if (cont[p.estado] != null) cont[p.estado]++; });
    const comGente = blocos.filter(g => g.pessoas.length);

    const painel = (g) => {
      const ordenadas = g.pessoas.slice().sort((a, b) => (ESTADO_ORDEM[a.estado] - ESTADO_ORDEM[b.estado]) || a.nome.localeCompare(b.nome));
      const telas = {};
      g.pessoas.forEach(p => { const t = p.tela || "—"; telas[t] = (telas[t] || 0) + 1; });
      const top = Object.keys(telas).sort((a, b) => telas[b] - telas[a]).slice(0, 3).map(t => t + " (" + telas[t] + ")").join(" · ");
      return `<div class="avs-pn" style="--c:${g.cor}">
        <div class="avs-pn-h"><b>${esc(g.nome)}</b><span class="avs-pn-n">${g.pessoas.length}</span></div>
        ${ordenadas.length ? ordenadas.map(p => `<div class="avs-pp">
          <div class="avs-pes"><span class="avs-av">${esc(iniciais(p.nome))}<i class="${p.estado}"></i></span>
            <span class="avs-pes-t"><b>${esc(p.nome)}</b><small>${esc(p.papel)}${p.abas > 1 ? (p.papel ? " · " : "") + p.abas + " abas" : ""}</small></span></div>
          <div class="avs-lado"><span class="avs-tela" title="${esc(p.tela)}">${esc(p.tela || "—")}</span><small><b class="${p.estado}">${ESTADO_ROT[p.estado] || ""}</b> · ${esc(duracao(p.desde))}</small></div>
          ${p.semDetalhe
            ? `<button type="button" class="avs-env" disabled title="Esta aba está na versão anterior do sistema e não recebe aviso individual. Peça pra recarregar a página." aria-label="Aviso individual indisponível">${ICONE_ENVELOPE}</button>`
            : `<button type="button" class="avs-env" data-avs-avisar="${esc(p.uid)}" title="Enviar aviso só para ${esc(p.nome)}" aria-label="Enviar aviso para ${esc(p.nome)}">${ICONE_ENVELOPE}</button>`}
        </div>`).join("") + `<div class="avs-pn-f">${g.nome === SISTEMA_ANTIGO ? "Essas pessoas estão com a página aberta desde antes da atualização. Um aviso geral pedindo pra recarregar chega até elas." : "Mais usadas agora: " + esc(top)}</div>` : '<div class="avs-vz">Ninguém neste sistema agora.</div>'}
      </div>`;
    };

    raiz.innerHTML = `
      <div class="avs-cab"><h3>Quem está online</h3><span class="avs-live"><i></i>ao vivo</span><span class="avs-atual">atualizado às ${hhmm}</span></div>
      ${canalPresenca && presencaPronta ? `
      <div class="avs-resumo">
        <div class="avs-big"><b>${total}</b><span>${plural(total, "pessoa online", "pessoas online")}<br>agora</span></div>
        <div class="avs-dist"><div class="avs-bar">${comGente.map(g => `<i style="width:${g.pessoas.length / total * 100}%;background:${g.cor}" title="${esc(g.nome)}: ${g.pessoas.length}"></i>`).join("")}</div>
          <div class="avs-lg">${comGente.map(g => `<span><i style="background:${g.cor}"></i>${esc(g.nome)} ${g.pessoas.length}</span>`).join("")}</div></div>
        <div class="avs-stp"><span><i style="background:#22C55E"></i>${cont.ativo} ${plural(cont.ativo, "ativo", "ativos")}</span><span><i style="background:#F59E0B"></i>${cont.parado} ${plural(cont.parado, "parado", "parados")}</span><span><i style="background:#9CA3AF"></i>${cont.ausente} ${plural(cont.ausente, "ausente", "ausentes")}</span></div>
      </div>
      <div class="avs-paineis">${visiveis.map(painel).join("")}</div>
      <div class="avs-leg"><span><i style="background:#22C55E"></i>Ativo: usou o sistema nos últimos 2 min</span><span><i style="background:#F59E0B"></i>Parado: de 2 a 15 min sem mexer</span><span><i style="background:#9CA3AF"></i>Ausente: aba em segundo plano ou mais de 15 min parado</span></div>`
      : '<div class="avs-vz">Conectando…</div>'}`;
  }

  window.avisosOnlineAbrir = function () {
    const raiz = $("avisoOnlineCard");
    if (!raiz) return;
    if (!raiz.dataset.avsLigado) {
      raiz.dataset.avsLigado = "1";
      raiz.addEventListener("click", (e) => {
        const b = e.target.closest("[data-avs-avisar]");
        if (!b) return;
        const p = pessoasOnline().find(x => x.uid === b.dataset.avsAvisar);
        if (p) abrirIndividual(p);
      });
    }
    renderOnline();
    clearInterval(renderTimer);
    renderTimer = setInterval(() => { if (onlineVisivel()) renderOnline(); }, 30000); // atualiza o "online há" mesmo sem evento
  };

  /* ---------- aviso individual ---------- */

  const MODELOS_IND = {
    atencao: { rot: "Chamar atenção", tipo: "informativo", titulo: "Preciso falar com você", msg: "Passa aqui quando puder.", recarga: false },
    recarregar: { rot: "Pedir pra recarregar", tipo: "atualizacao", titulo: "Recarregue a página", msg: "O sistema foi atualizado. Clique em Recarregar agora pra continuar.", recarga: true },
    salvar: { rot: "Salvar o trabalho (urgente)", tipo: "urgente", titulo: "Salve o que estiver fazendo", msg: "O sistema vai ser atualizado em instantes.", recarga: true },
    livre: { rot: "Em branco", tipo: "informativo", titulo: "", msg: "", recarga: false }
  };

  function abrirIndividual(p) {
    if ($("avsInd")) return;
    const dlg = el("div", "avs avs-dlg");
    dlg.id = "avsInd";
    dlg.innerHTML = `<div class="avs-dlg-box avs-ind" role="dialog" aria-modal="true" aria-labelledby="avsIndTit">
      <h4 id="avsIndTit" style="font-size:16px;">Aviso individual</h4>
      <div class="avs-para"><span class="avs-av">${esc(iniciais(p.nome))}</span><span><b>${esc(p.nome)}</b><small>${esc([p.papel, p.sistema, p.tela].filter(Boolean).join(" · "))}</small></span></div>
      <div id="avsIndOk"></div>
      <div class="avs-cmp"><span class="avs-rot">Começar de um modelo</span><div class="avs-fichas">${Object.keys(MODELOS_IND).map(k => `<button type="button" class="avs-modelo" data-avs-mod="${k}">${esc(MODELOS_IND[k].rot)}</button>`).join("")}</div></div>
      <div class="avs-cmp"><span class="avs-rot">Tipo</span><div class="avs-fichas tipo" id="avsIndTipos">${Object.keys(TIPOS).map(k => `<label class="avs-ficha" data-t="${k}"><input type="radio" name="avsIndTipo" value="${k}">${esc(TIPOS[k].rot)}</label>`).join("")}</div></div>
      <div class="avs-cmp"><label class="avs-rot" for="avsIndTitulo">Título</label><input type="text" id="avsIndTitulo" maxlength="120" autocomplete="off"></div>
      <div class="avs-cmp"><label class="avs-rot" for="avsIndMsg">Mensagem</label><textarea id="avsIndMsg" maxlength="1000"></textarea></div>
      <label class="avs-recarga"><input type="checkbox" id="avsIndRec"><div><b>Pedir para recarregar a página</b><span>Mostra o botão "Recarregar agora" no aviso da pessoa.</span></div></label>
      <div class="avs-cmp"><label class="avs-rot" for="avsIndVal">Some sozinho depois de</label><select id="avsIndVal">${VALIDADES.map(([v, r]) => `<option value="${v}">${esc(r)}</option>`).join("")}</select></div>
      <div class="avs-cmp"><span class="avs-rot">Prévia — como a pessoa vai ver, no canto inferior esquerdo</span><div class="avs-prev-caixa" id="avsIndPrev"></div></div>
      <div class="avs-dlg-acoes" style="align-items:center;">
        <span class="avs-dica" style="margin-right:auto;">Só esta pessoa recebe. Fica no histórico de avisos.</span>
        <button type="button" class="btn outline small" id="avsIndFechar">Cancelar</button><button type="button" class="btn primary small" id="avsIndEnviar">Enviar aviso</button>
      </div></div>`;
    document.body.appendChild(dlg);
    const q = (id) => $(id);
    const tipos = [...dlg.querySelectorAll("#avsIndTipos input")];
    const vals = () => {
      const v = Number(q("avsIndVal").value) || 0;
      return {
        titulo: q("avsIndTitulo").value.trim(),
        itens: q("avsIndMsg").value.split("\n").map(s => s.trim()).filter(Boolean),
        tipo: (tipos.find(i => i.checked) || { value: "atualizacao" }).value,
        pedir_recarga: q("avsIndRec").checked,
        validade_min: v > 0 ? v : null
      };
    };
    const prever = () => {
      const v = vals();
      tipos.forEach(i => i.parentNode.classList.toggle("on", i.checked));
      q("avsIndPrev").replaceChildren(montarAviso(v, { validadeTxt: rotuloValidade(v.validade_min) }));
    };
    const aplicar = (k) => {
      const m = MODELOS_IND[k];
      tipos.forEach(i => { i.checked = i.value === m.tipo; });
      q("avsIndTitulo").value = m.titulo; q("avsIndMsg").value = m.msg; q("avsIndRec").checked = m.recarga; q("avsIndVal").value = "120";
      prever();
    };
    dlg.addEventListener("click", (e) => { const b = e.target.closest("[data-avs-mod]"); if (b) aplicar(b.dataset.avsMod); });
    ["avsIndTitulo", "avsIndMsg", "avsIndVal"].forEach(id => q(id).addEventListener("input", prever));
    q("avsIndRec").addEventListener("change", prever);
    tipos.forEach(i => i.addEventListener("change", prever));
    const fechar = () => dlg.remove();
    q("avsIndFechar").addEventListener("click", fechar);
    dlg.addEventListener("mousedown", (e) => { if (e.target === dlg) fechar(); });
    q("avsIndEnviar").addEventListener("click", async () => {
      const v = vals();
      const ok = q("avsIndOk");
      ok.replaceChildren();
      if (!v.titulo) { ok.appendChild(avisoErro("Escreva o título do aviso.")); q("avsIndTitulo").focus(); return; }
      const botao = q("avsIndEnviar");
      botao.disabled = true;
      const { data, error } = await sb.from("avisos_sistema").insert({ ...v, publico: ["individual"], destinatario_id: p.uid, destinatario_nome: p.nome }).select().single();
      if (error || !data) {
        botao.disabled = false;
        ok.appendChild(avisoErro("Não foi possível enviar: " + ((error && error.message) || "erro desconhecido") + (error && /destinatario/i.test(error.message || "") ? " (o SQL avisos_sistema_individual.sql já foi rodado no Supabase?)" : "")));
        return;
      }
      const msg = el("div", "avs-ok", "Aviso enviado para " + p.nome + ". Confirmando o recebimento…");
      ok.replaceChildren(msg);
      botao.style.display = "none";
      q("avsIndFechar").textContent = "Fechar";
      setTimeout(async () => {
        const { count, error: e2 } = await sb.from("avisos_sistema_leituras").select("aviso_id", { count: "exact", head: true }).eq("aviso_id", data.id);
        if (e2 || count == null) msg.textContent = "Aviso enviado para " + p.nome + ".";
        else msg.textContent = count > 0 ? "Aviso enviado para " + p.nome + ". Recebeu agora." : "Aviso enviado para " + p.nome + ", mas o recebimento ainda não foi confirmado (a pessoa pode ter saído do sistema).";
      }, 3000);
    });
    aplicar("recarregar");
    q("avsIndTitulo").focus();
  }
})();
