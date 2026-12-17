/* Banco de mentira só para o mockup: devolve dados de exemplo no lugar do Supabase. Nada é gravado. */
(function () {
  var ROLE = (location.hash === "#sub") ? "sub" : (location.hash === "#sub2" ? "sub2" : "principal");
  var ID = { principal: "u-carlos", sub: "u-ana", sub2: "u-rafael" };
  var NOME = { principal: "Carlos Mendes", sub: "Ana Paula Reis", sub2: "Rafael Souza" };
  var me = ID[ROLE];
  function d(dias) { var x = new Date(); x.setDate(x.getDate() - dias); return x.toISOString().slice(0, 10); }
  var PROD = [
    { codigo: "TR-295", medida: "295/80R22.5", categoria: "Carga", modelo: "TR688", marca: "TORUN", situacao: "ATIVO" },
    { codigo: "TR-275", medida: "275/80R22.5", categoria: "Carga", modelo: "TR688", marca: "TORUN", situacao: "ATIVO" },
    { codigo: "TR-1100", medida: "11R22.5", categoria: "Carga", modelo: "TR668", marca: "TORUN", situacao: "ATIVO" },
    { codigo: "TR-315", medida: "315/80R22.5", categoria: "Carga", modelo: "TR688", marca: "TORUN", situacao: "ATIVO" }
  ];
  var MOV = PROD.map(function (p, i) { return { id: "m" + i, codigo: p.codigo, tipo: "entrada", quantidade: 800, data: d(60), entrega_id: null }; });
  function item(c, q, v) { return { codigo: c, quantidade: q, valor_unitario: v, valor_total: q * v }; }
  var ENT = [
    { id: "e1", etapa: "SEPARACAO", cliente: "Transportes Oliveira", vendedor: "Carlos Mendes", created_by: "u-carlos", data: d(3), numero_pedido: "2026-60", numero_nf: "14820", itens: [item("TR-295", 60, 460)], destino: "Chapecó/SC", transportadora: "Rodonaves", condicao_parcelamento: "30/60", forma_pagamento: "BOLETO", tabela_preco_regiao: "SC", tabela_preco_tipo_cliente: "frota", tabela_preco_condicao: "30/60/90" },
    { id: "e2", etapa: "ANALISE_CREDITO", cliente: "Auto Center Silva", vendedor: "Ana Paula Reis", created_by: "u-ana", data: d(2), numero_pedido: "2026-61", itens: [item("TR-275", 40, 460)], destino: "Joinville/SC", forma_pagamento: "BOLETO", tabela_preco_regiao: "SC", tabela_preco_tipo_cliente: "frota" },
    { id: "e3", etapa: "RASTREIO", cliente: "Frota Norte", vendedor: "Rafael Souza", created_by: "u-rafael", data: d(8), numero_pedido: "2026-62", numero_nf: "14790", itens: [item("TR-1100", 32, 475)], destino: "Londrina/PR", transportadora: "Jamef", forma_pagamento: "PIX", tabela_preco_regiao: "PR", tabela_preco_tipo_cliente: "frota" },
    { id: "e4", etapa: "FINALIZADOS", cliente: "Pneus Mineiro", vendedor: "Carlos Mendes", created_by: "u-carlos", data: d(20), numero_pedido: "2026-52", numero_nf: "14610", itens: [item("TR-295", 24, 460)], destino: "Uberlândia/MG", forma_pagamento: "PIX" },
    { id: "e5", etapa: "FINALIZADOS", cliente: "Pneus do Sul", vendedor: "Ana Paula Reis", created_by: "u-ana", data: d(22), numero_pedido: "2026-53", numero_nf: "14600", itens: [item("TR-315", 56, 418)], destino: "Porto Alegre/RS", forma_pagamento: "BOLETO" },
    { id: "p1", etapa: "PRE_VENDA", cliente: "Distribuidora Vale", vendedor: "Carlos Mendes", created_by: "u-carlos", data: d(1), numero_pedido: "2026-70", nasceu_proposta: true, itens: [item("TR-295", 70, 468)], forma_pagamento: "BOLETO", tabela_preco_regiao: "SC", tabela_preco_tipo_cliente: "frota" },
    { id: "p2", etapa: "PRE_VENDA", cliente: "Auto Center Silva", vendedor: "Ana Paula Reis", created_by: "u-ana", data: d(1), numero_pedido: "2026-71", nasceu_proposta: true, itens: [item("TR-275", 46, 467)], forma_pagamento: "PIX", tabela_preco_regiao: "SC", tabela_preco_tipo_cliente: "frota" },
    { id: "p3", etapa: "PRE_VENDA", cliente: "Frota Norte", vendedor: "Rafael Souza", created_by: "u-rafael", data: d(2), numero_pedido: "2026-72", nasceu_proposta: true, itens: [item("TR-1100", 900, 475)], forma_pagamento: "PIX", tabela_preco_regiao: "PR", tabela_preco_tipo_cliente: "frota" }
  ].map(function (e) { e.cancelado = false; return e; });
  function v(id, dias, cli, q, val, vend, com, nf) { return { id: id, data: d(dias), cliente: cli, quantidade_pneus: q, valor_venda: val, valor_recebido: val, vendedor: vend, comissao: com, forma_pagamento: "BOLETO", numero_nf_venda: nf, numero_pedido: null, obs: null, sub_representantes: null }; }
  var VEN = [
    v(1, 3, "Transportes Oliveira", 60, 27600, "Carlos Mendes", 552, "14820"),
    v(2, 5, "Auto Center Silva", 40, 18400, "Ana Paula Reis", 368, "14701"),
    v(3, 8, "Frota Norte", 32, 15200, "Rafael Souza", 304, "14790"),
    v(4, 20, "Pneus Mineiro", 24, 11040, "Carlos Mendes", 276, "14610"),
    v(5, 22, "Pneus do Sul", 56, 23400, "Ana Paula Reis", 468, "14600")
  ];
  var CLI = [
    { nome: "Transportes Oliveira", estado: "SC", cidade: "Chapecó", documento: "11.111.111/0001-11", limite_credito: 40000, validade_analise_credito: d(-200) },
    { nome: "Pneus Mineiro", estado: "MG", cidade: "Uberlândia", documento: "22.222.222/0001-22", limite_credito: 15000, validade_analise_credito: d(-120) },
    { nome: "Distribuidora Vale", estado: "SC", cidade: "Blumenau", documento: "33.333.333/0001-33", limite_credito: 30000, validade_analise_credito: d(-90) },
    { nome: "Auto Center Silva", estado: "SC", cidade: "Joinville", documento: "44.444.444/0001-44", limite_credito: 22000, validade_analise_credito: d(-150) },
    { nome: "Pneus do Sul", estado: "RS", cidade: "Porto Alegre", documento: "55.555.555/0001-55", limite_credito: 12500, validade_analise_credito: d(-40) },
    { nome: "Frota Norte", estado: "PR", cidade: "Londrina", documento: "66.666.666/0001-66", limite_credito: 8000, validade_analise_credito: d(-100) }
  ];
  var VINC = [
    { cliente: "Transportes Oliveira", user_id: "u-carlos" }, { cliente: "Pneus Mineiro", user_id: "u-carlos" }, { cliente: "Distribuidora Vale", user_id: "u-carlos" },
    { cliente: "Auto Center Silva", user_id: "u-ana" }, { cliente: "Pneus do Sul", user_id: "u-ana" }, { cliente: "Frota Norte", user_id: "u-rafael" }
  ];
  // o que cada login enxerga (como as regras de acesso do banco)
  var SUBS = ["u-ana", "u-rafael"], SUBNOMES = ["ana paula reis", "rafael souza"];
  function visivelEntrega(e) { return ROLE === "principal" ? true : e.created_by === me; }
  function visivelVenda(x) { return ROLE === "principal" ? true : x.vendedor === NOME[ROLE]; }
  var TAB = {
    user_roles: function () { return [{ user_id: me, role: "representante", nome: NOME[ROLE], is_admin: false, telefone: "", avatar_path: null, pode_acessar_sem_venda: false, pode_reservar_processos: false }]; },
    produtos: function () { return PROD; }, produtos_precos: function () { return []; }, movimentos: function () { return MOV; },
    entregas: function () { return ENT.filter(visivelEntrega); }, vendas: function () { return VEN.filter(visivelVenda); },
    clientes: function () { return CLI; }, clientes_pendentes: function () { return []; }, previsoes: function () { return []; },
    user_preferences: function () { return [{ user_id: me, tema: null, notif_mudanca_etapa: false }]; },
    configuracoes_site: function () { return [{ proposta_validade_dias: 14, estoque_baixo_limite: 20 }]; },
    clientes_representantes: function () { return ROLE === "principal" ? VINC : VINC.filter(function (x) { return x.user_id === me; }); },
    listas_opcoes: function () { return []; }, credito_pedido_eventos: function () { return []; }
  };
  function Q(table) {
    var st = { f: [], one: false, from: null, to: null };
    var b = new Proxy({}, { get: function (_, k) {
      if (k === "then") return function (res, rej) { return Promise.resolve(run()).then(res, rej); };
      if (k === "eq") return function (c, val) { st.f.push(function (r) { return r[c] === val; }); return b; };
      if (k === "in") return function (c, arr) { st.f.push(function (r) { return arr.indexOf(r[c]) >= 0; }); return b; };
      if (k === "range") return function (a, z) { st.from = a; st.to = z; return b; };
      if (k === "maybeSingle" || k === "single") return function () { st.one = true; return b; };
      return function () { return b; };
    } });
    function run() {
      var rows = (TAB[table] ? TAB[table]() : []).filter(function (r) { return st.f.every(function (f) { return f(r); }); });
      if (st.from != null) rows = rows.slice(st.from, st.to + 1);
      return { data: st.one ? (rows[0] || null) : rows, error: null };
    }
    return b;
  }
  var RPC = {
    meus_nomes_representante: function () { return [NOME[ROLE].toLowerCase()]; },
    minha_equipe: function () { return ROLE !== "principal" ? [] : [{ user_id: "u-ana", nome: "Ana Paula Reis", nomes: ["ana paula reis"] }, { user_id: "u-rafael", nome: "Rafael Souza", nomes: ["rafael souza"] }]; },
    saldo_em_aberto_clientes: function () { return []; }, pedidos_boleto_nao_faturados: function () { return []; },
    credito_validades_meus_clientes: function () { return []; }, previsoes_do_representante: function () { return []; },
    proximo_numero_pedido_representante: function () { return "2026-99"; }
  };
  var chan = { on: function () { return chan; }, subscribe: function () { return chan; } };
  window.supabase = { createClient: function () {
    return {
      from: Q,
      rpc: function (n, a) { return Promise.resolve({ data: RPC[n] ? RPC[n](a) : null, error: null }); },
      channel: function () { return chan; }, removeChannel: function () {},
      storage: { from: function () { return { getPublicUrl: function () { return { data: { publicUrl: "" } }; }, upload: function () { return Promise.resolve({ error: null }); }, remove: function () { return Promise.resolve({ error: null }); }, createSignedUrl: function () { return Promise.resolve({ data: null, error: { message: "mockup" } }); } }; } },
      auth: {
        getSession: function () { return Promise.resolve({ data: { session: { user: { id: me, email: ROLE + "@exemplo.com" } } } }); },
        signInWithPassword: function () { return Promise.resolve({ error: { message: "mockup" } }); },
        updateUser: function () { return Promise.resolve({ error: null }); }, signOut: function () { return Promise.resolve({}); },
        onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; }
      }
    };
  } };
  window.__MOCKUP_ROLE = ROLE;
})();
