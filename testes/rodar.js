/* Testes automáticos das contas delicadas do sistema (Varejo e CRM).
 *
 * Rodar:  node testes/rodar.js        (na pasta controle-estoque)
 *
 * Sem instalar nada: o arquivo lê o código REAL de site/*.js, recorta só as funções de conta (que não mexem em tela nem em
 * banco) e confere o resultado. Cada teste descreve o comportamento que o sistema TEM hoje; se uma mudança alterar uma conta
 * sem querer, o teste correspondente falha e mostra o valor esperado e o obtido. Se um teste precisar mudar porque a regra
 * mudou de propósito, mude o teste junto com a regra.
 *
 * Como funciona o recorte: cada função de conta é achada pelo nome e vai até a primeira linha que é só "}" na coluna 0.
 * Constantes e funções de uma linha são achadas pela linha inteira. Se uma função for renomeada ou movida, o teste falha
 * com "não achei ..." (aí é só ajustar o nome aqui).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = process.env.SITE_DIR || path.join(__dirname, '..', 'site');
const ler = (arq) => fs.readFileSync(path.join(SITE, arq), 'utf8').replace(/\r\n/g, '\n');

/* ---------------- recorte do código real ---------------- */
function funcao(arq, nome) {
  const s = ler(arq);
  const m = new RegExp('^(?:async )?function ' + nome + '\\(', 'm').exec(s);
  if (!m) throw new Error('não achei a função ' + nome + ' em ' + arq);
  const fim = s.indexOf('\n}\n', m.index);
  if (fim < 0) throw new Error('não achei o fim da função ' + nome + ' em ' + arq);
  return s.slice(m.index, fim + 2);
}
function linha(arq, comeco) {
  const l = ler(arq).split('\n').find(x => x.startsWith(comeco));
  if (!l) throw new Error('não achei a linha "' + comeco + '" em ' + arq);
  return l;
}
function trecho(arq, inicio, fimMarca) {
  const s = ler(arq);
  const a = s.indexOf(inicio);
  if (a < 0) throw new Error('não achei o trecho "' + inicio.slice(0, 40) + '" em ' + arq);
  const b = s.indexOf(fimMarca, a);
  if (b < 0) throw new Error('não achei o fim do trecho "' + inicio.slice(0, 40) + '" em ' + arq);
  return s.slice(a, b + fimMarca.length);
}

/* ---------------- mini framework ---------------- */
let total = 0, falhas = 0;
const falhasLista = [];
function iguais(obtido, esperado, nome) {
  total++;
  const a = JSON.stringify(obtido), b = JSON.stringify(esperado);
  if (a !== b) { falhas++; falhasLista.push(nome + '\n    esperado: ' + b + '\n    obtido:   ' + a); }
}
function proximos(obtido, esperado, nome, tol) {
  total++;
  if (!(Math.abs(obtido - esperado) <= (tol || 1e-9))) { falhas++; falhasLista.push(nome + '\n    esperado: ' + esperado + '\n    obtido:   ' + obtido); }
}
function grupo(titulo, fn) {
  try { fn(); } catch (e) { total++; falhas++; falhasLista.push(titulo + ' (erro ao montar o teste)\n    ' + e.message); }
}

/* contexto com o que as funções recortadas esperam encontrar */
function contexto(extra) {
  const ctx = vm.createContext(Object.assign({ Intl, Math, Date, Number, String, Array, JSON, Map, Set, Object, RegExp, parseInt, parseFloat }, extra || {}));
  const run = (codigo) => vm.runInContext(codigo, ctx);
  return { ctx, run };
}

/* ================================================================ VAREJO (app.js) ================================================================ */
grupo('parcelas', () => {
  const { run } = contexto();
  run(funcao('app.js', 'parseParcelasNum') + '\n' + funcao('app.js', 'mediaParcelasDe'));
  const p = (x) => run('parseParcelasNum(' + JSON.stringify(x) + ')');
  iguais(p('3'), 3, 'parcelas: "3" vira 3');
  iguais(p('3x'), 3, 'parcelas: "3x" vira 3');
  iguais(p('12X'), 12, 'parcelas: "12X" vira 12');
  iguais(p(' 6 x'), 6, 'parcelas: espaços são aceitos');
  iguais(p('0'), null, 'parcelas: zero não vale');
  iguais(p('PIX'), null, 'parcelas: PIX não vale');
  iguais(p(''), null, 'parcelas: vazio não vale');
  iguais(p(null), null, 'parcelas: nulo não vale');
  iguais(p('30 dias'), null, 'parcelas: "30 dias" não vale (não é número de parcelas)');
  iguais(run('mediaParcelasDe([{parcelas:"2"},{parcelas:"4"},{parcelas:""},{parcelas:"PIX"}])'), { media: 3, qtd: 2 }, 'média de parcelas ignora PIX e vazio');
  iguais(run('mediaParcelasDe([{parcelas:""},{parcelas:"PIX"}])'), { media: null, qtd: 0 }, 'média de parcelas sem nenhuma válida');
  iguais(run('mediaParcelasDe([])'), { media: null, qtd: 0 }, 'média de parcelas de lista vazia');
});

grupo('estoque', () => {
  const { run } = contexto();
  run('let ESTOQUE_BAIXO_LIMITE = 20;' + linha('app.js', 'const ESTOQUE_ATENCAO_MARGEM') + '\n' + funcao('app.js', 'statusEstoque'));
  const st = (n) => run('statusEstoque(' + n + ')');
  iguais(st(0), 'esgotado', 'estoque: saldo 0 é esgotado');
  iguais(st(-5), 'esgotado', 'estoque: saldo negativo é esgotado');
  iguais(st(19), 'baixo', 'estoque: 19 (limite 20) é baixo');
  iguais(st(20), 'atencao', 'estoque: 20 (no limite) é atenção');
  iguais(st(24), 'atencao', 'estoque: 24 é atenção');
  iguais(st(25), 'normal', 'estoque: 25 (limite + margem) é normal');
  run('ESTOQUE_BAIXO_LIMITE = 50');
  iguais(st(49), 'baixo', 'estoque: respeita o limite configurado (50)');
  iguais(st(55), 'normal', 'estoque: respeita o limite configurado (55 = 50 + 5)');
});

grupo('regras e limites (configuracoes_site)', () => {
  // cada teste começa de um contexto novo, com os padrões que o código tem; "opcoes" são os dois <option> de "Clientes novos"
  const montar = () => {
    const opcoes = [{ textContent: '' }, { textContent: '' }];
    const { run } = contexto({ document: { querySelectorAll: () => opcoes } });
    run('let ESTOQUE_BAIXO_LIMITE = 20; let SV_ESTOQUE_BAIXO_LIMITE = 300; let SV_ESTOQUE_ATENCAO_MARGEM = 100;\n'
      + linha('app.js', 'let CLIENTE_NOVO_HORAS') + '\n' + linha('app.js', 'let CLIENTE_NOVO_SELO') + '\n'
      + funcao('app.js', 'clienteEhNovo') + '\n' + funcao('app.js', 'clienteNovoAplicar') + '\n'
      + funcao('app.js', 'aplicarConfiguracoesSite') + '\n' + funcao('semvenda.js', 'svStatusEstoque'));
    return { run, opcoes };
  };
  const estado = (run) => run('({ vb: ESTOQUE_BAIXO_LIMITE, sv: SV_ESTOQUE_BAIXO_LIMITE, margem: SV_ESTOQUE_ATENCAO_MARGEM, horas: CLIENTE_NOVO_HORAS })');
  const padrao = { vb: 20, sv: 300, margem: 100, horas: 24 };
  const horasAtras = (h) => '"' + new Date(Date.now() - h * 3600000).toISOString() + '"';

  let t = montar();
  t.run('aplicarConfiguracoesSite(null)');
  iguais(estado(t.run), padrao, 'config: sem linha no banco, valem os padrões do código');

  t = montar();
  t.run('aplicarConfiguracoesSite({ estoque_baixo_limite: 30, sv_estoque_baixo_limite: 500, proposta_validade_dias: 14 })');
  iguais(estado(t.run), { vb: 30, sv: 500, margem: 100, horas: 24 }, 'config: banco só com as colunas antigas (SQL novo não rodado) mantém os padrões dos ajustes novos');

  t = montar();
  t.run('aplicarConfiguracoesSite({ estoque_baixo_limite: 30, sv_estoque_baixo_limite: 300, sv_estoque_atencao_margem: 50, cliente_novo_horas: 48 })');
  iguais(estado(t.run), { vb: 30, sv: 300, margem: 50, horas: 48 }, 'config: ajustes novos aplicados');
  iguais(t.run('svStatusEstoque(320)'), 'atencao', 'faixa de atenção 50: 320 (limite 300) é atenção');
  iguais(t.run('svStatusEstoque(349)'), 'atencao', 'faixa de atenção 50: 349 ainda é atenção');
  iguais(t.run('svStatusEstoque(350)'), 'normal', 'faixa de atenção 50: 350 (limite + faixa) é normal');
  iguais(t.run('svStatusEstoque(299)'), 'baixo', 'faixa de atenção 50: 299 é baixo');
  iguais(t.run('clienteEhNovo(' + horasAtras(47) + ')'), true, 'cliente novo com 48 horas: cadastrado há 47 h é novo');
  iguais(t.run('clienteEhNovo(' + horasAtras(49) + ')'), false, 'cliente novo com 48 horas: cadastrado há 49 h não é novo');
  iguais(t.opcoes.map(o => o.textContent), ['Clientes novos (48h)', 'Clientes novos (48h)'], 'cliente novo com 48 horas: os dois filtros mostram 48h');
  iguais(/48 horas/.test(t.run('CLIENTE_NOVO_SELO')), true, 'cliente novo com 48 horas: o selo diz 48 horas');

  t = montar();
  t.run('aplicarConfiguracoesSite({ cliente_novo_horas: 1 })');
  iguais(/1 hora"/.test(t.run('CLIENTE_NOVO_SELO')), true, 'cliente novo com 1 hora: o selo diz "1 hora" (singular)');

  t = montar();
  t.run('aplicarConfiguracoesSite({ sv_estoque_atencao_margem: -1, cliente_novo_horas: 0, formas_sem_analise_credito: "PIX" })');
  iguais(estado(t.run), padrao, 'config: valores inválidos (margem negativa, 0 horas, forma que não é lista) são ignorados');

  t = montar();
  t.run('aplicarConfiguracoesSite({ cliente_novo_horas: 1.5, sv_estoque_atencao_margem: null })');
  iguais(estado(t.run), padrao, 'config: número quebrado e nulo são ignorados');

  // histórico de mudanças: como o valor guardado pelo gatilho aparece na tela
  const { run } = contexto();
  run(funcao('usuarios.js', 'cfgValorHistorico'));
  iguais(run('cfgValorHistorico("20")'), '20', 'histórico: número aparece como veio');
  iguais(run('cfgValorHistorico(null)'), '—', 'histórico: valor vazio vira traço');
  iguais(run('cfgValorHistorico(\'["PIX","DINHEIRO"]\')'), 'PIX, DINHEIRO', 'histórico: lista de formas aparece separada por vírgula');
  iguais(run('cfgValorHistorico("[]")'), 'nenhuma', 'histórico: lista vazia vira "nenhuma"');
});

grupo('status do Estoque Previsto (listas_opcoes)', () => {
  // o que o código tinha fixo antes da lista editável: as colunas, as cores e a classe do selo de cada status
  const ANTIGOS = ['AGUARDANDO PRONTIDÃO', 'AGUARDANDO EMBARQUE', 'PROCESSO EM AGUA', 'AGUARDANDO PRESENÇA', 'PRESENCIADO', 'NACIONALIZADO, AG RETIRADA DO PORTO', 'FINALIZADO'];
  const COR_ANTIGA = {
    'AGUARDANDO PRONTIDÃO': { accent: '#78716C', deep: '#44403C', pale: '#EFECEA' },
    'AGUARDANDO EMBARQUE': { accent: '#FF6A13', deep: '#C64F0C', pale: '#FFE7D6' },
    'PROCESSO EM AGUA': { accent: '#2F80ED', deep: '#1D4FA8', pale: '#E4EEFD' },
    'AGUARDANDO PRESENÇA': { accent: '#EC4899', deep: '#BE185D', pale: '#FCE7F3' },
    'PRESENCIADO': { accent: '#8B5CF6', deep: '#5B21B6', pale: '#EDE7FD' },
    'NACIONALIZADO, AG RETIRADA DO PORTO': { accent: '#D97706', deep: '#92400E', pale: '#FCECC9' },
    'FINALIZADO': { accent: '#22C55E', deep: '#15803D', pale: '#E1F8E8' },
    'FATURADO': { accent: '#0D9488', deep: '#115E59', pale: '#D5F5F0' }
  };
  const BADGE_ANTIGO = {
    'AGUARDANDO PRONTIDÃO': 'st-aguardando', 'AGUARDANDO EMBARQUE': 'st-aguardando', 'PROCESSO EM AGUA': 'st-agua', 'AGUARDANDO PRESENÇA': 'st-presenca',
    'PRESENCIADO': 'st-presenca', 'NACIONALIZADO, AG RETIRADA DO PORTO': 'st-porto', 'FINALIZADO': 'st-chegou', 'FATURADO': 'st-chegou'
  };
  const montar = () => {
    const { run } = contexto();
    run('let SV_PREVISTO_STATUS = [];\n'
      + ler('cor-status.js') + '\n'
      + trecho('app.js', 'const PREVISTO_PALETA = {', '};') + '\n'
      + trecho('app.js', 'const PREVISTO_STATUS_PADRAO = [', '];') + '\n'
      + trecho('app.js', 'let PREVISTO_STATUS = [];', 'let PREVISTO_LINHAS = null;') + '\n'
      + funcao('app.js', 'previstoStatusAplicar') + '\n' + linha('app.js', 'function previstoStatusParaNovo') + '\n' + funcao('app.js', 'statusBadgeClass'));
    return run;
  };
  const linhas = (lista) => lista.map(([valor, ordem, cor, extra]) => Object.assign({ valor, ordem, ativo: true, cor, fixo: false, extra: {} }, extra || {}));
  // a lista de fábrica, do jeito que o banco a guarda depois de rodar sql/listas_opcoes.sql
  const DE_FABRICA = linhas([
    ['AGUARDANDO PRONTIDÃO', 10, 'cinza'], ['AGUARDANDO EMBARQUE', 20, 'laranja'], ['PROCESSO EM AGUA', 30, 'azul'], ['AGUARDANDO PRESENÇA', 40, 'rosa'],
    ['PRESENCIADO', 50, 'roxo'], ['NACIONALIZADO, AG RETIRADA DO PORTO', 60, 'ambar'],
    ['FINALIZADO', 900, 'verde', { fixo: true }], ['FATURADO', 910, 'teal', { fixo: true, extra: { soSemVenda: true } }]
  ]);

  // sem a tabela no banco: tudo igual ao que o código tinha fixo
  let run = montar();
  run('previstoStatusAplicar(null)');
  iguais(run('PREVISTO_STATUS'), ANTIGOS, 'status: sem tabela, o Varejo tem as 7 colunas de sempre, na mesma ordem');
  iguais(run('SV_PREVISTO_STATUS'), ANTIGOS.concat(['FATURADO']), 'status: sem tabela, o Sem Venda tem as mesmas colunas mais FATURADO no fim');
  iguais(run('PREVISTO_COR'), COR_ANTIGA, 'status: sem tabela, as cores são as de sempre (FATURADO com o verde-água do Sem Venda)');
  iguais(run('Object.keys(PREVISTO_BADGE).map(s => [s, statusBadgeClass(s)])'), Object.keys(BADGE_ANTIGO).map(s => [s, BADGE_ANTIGO[s]]), 'status: sem tabela, o selo de cada status é o de sempre');
  iguais(run('statusBadgeClass("STATUS QUE NAO EXISTE")'), 'st-aguardando', 'status: nome desconhecido cai no selo padrão');

  // com a tabela do jeito de fábrica o resultado é o mesmo do padrão do código
  run('previstoStatusAplicar(' + JSON.stringify(DE_FABRICA) + ')');
  iguais(run('PREVISTO_STATUS'), ANTIGOS, 'status: tabela de fábrica dá as mesmas colunas do Varejo');
  iguais(run('SV_PREVISTO_STATUS'), ANTIGOS.concat(['FATURADO']), 'status: tabela de fábrica dá as mesmas colunas do Sem Venda');
  iguais(run('PREVISTO_COR'), COR_ANTIGA, 'status: tabela de fábrica dá as mesmas cores');
  iguais(run('PREVISTO_STATUS.includes("FATURADO")'), false, 'status: FATURADO nunca é coluna do Varejo');

  // status novo, no meio, e ordem trocada
  run = montar();
  const editada = linhas([
    ['AGUARDANDO EMBARQUE', 10, 'laranja'], ['EM DESEMBARAÇO', 15, 'vermelho'], ['AGUARDANDO PRONTIDÃO', 20, 'cinza'],
    ['FINALIZADO', 900, 'verde', { fixo: true }], ['FATURADO', 910, 'teal', { fixo: true, extra: { soSemVenda: true } }]
  ]);
  run('previstoStatusAplicar(' + JSON.stringify(editada) + ')');
  iguais(run('PREVISTO_STATUS'), ['AGUARDANDO EMBARQUE', 'EM DESEMBARAÇO', 'AGUARDANDO PRONTIDÃO', 'FINALIZADO'], 'status: ordem da lista manda nas colunas e o status novo entra no lugar certo');
  iguais(run('SV_PREVISTO_STATUS'), ['AGUARDANDO EMBARQUE', 'EM DESEMBARAÇO', 'AGUARDANDO PRONTIDÃO', 'FINALIZADO', 'FATURADO'], 'status: o Sem Venda usa a mesma lista, com FATURADO no fim');
  iguais(run('PREVISTO_COR["EM DESEMBARAÇO"]'), { accent: '#DC2626', deep: '#991B1B', pale: '#FEE2E2' }, 'status: o status novo usa a cor escolhida');
  iguais(run('statusBadgeClass("EM DESEMBARAÇO")'), 'st-aguardando', 'status: vermelho usa o selo "aguardando"');
  iguais(run('previstoStatusParaNovo()'), ['AGUARDANDO EMBARQUE', 'EM DESEMBARAÇO', 'AGUARDANDO PRONTIDÃO', 'FINALIZADO'], 'status: processo novo pode receber qualquer status ativo do Varejo');

  // cor livre: o banco guarda o código escolhido no seletor, e o fundo e o texto do título saem dele
  run = montar();
  run('previstoStatusAplicar(' + JSON.stringify(linhas([
    ['COR LIVRE', 10, '#3a7bd5'], ['COR ESTRAGADA', 20, '#12'], ['FINALIZADO', 900, 'verde', { fixo: true }]
  ])) + ')');
  iguais(run('PREVISTO_OPCOES[0].cor'), '#3A7BD5', 'cor livre: o código é aceito e padronizado em maiúsculas');
  iguais(run('PREVISTO_COR["COR LIVRE"].accent'), '#3A7BD5', 'cor livre: a borda do título é a cor escolhida');
  iguais(run('statusBadgeClass("COR LIVRE")'), 'st-cor', 'cor livre: o selo usa os tons calculados');
  iguais(run('PREVISTO_OPCOES[1].cor'), 'cinza', 'cor livre: código que não vale cai no cinza');
  iguais(run('["#FFD400","#FFFFFF","#000000","#3A7BD5","#00FF00","#FF0000","#808080"].filter(h => { const c = corStatusDerivar(h); return corStatusContraste(corStatusRgb(c.deep), corStatusRgb(c.pale)) < 4.5; })'), [],
    'cor livre: o texto do título fica legível sobre o fundo (amarelo, branco, preto e cores fortes)');

  // desativado: some do formulário de processo novo, mas a coluna fica enquanto houver processo nele
  const desativado = DE_FABRICA.map(l => l.valor === 'PRESENCIADO' ? Object.assign({}, l, { ativo: false }) : l);
  run = montar();
  run('previstoStatusAplicar(' + JSON.stringify(desativado) + ', new Set(), new Set())');
  iguais(run('PREVISTO_STATUS.includes("PRESENCIADO")'), false, 'status: desativado e sem processo não é coluna do Varejo');
  iguais(run('SV_PREVISTO_STATUS.includes("PRESENCIADO")'), false, 'status: desativado e sem processo não é coluna do Sem Venda');
  iguais(run('previstoStatusParaNovo().includes("PRESENCIADO")'), false, 'status: desativado não é oferecido a processo novo');
  run('previstoStatusAplicar(' + JSON.stringify(desativado) + ', new Set(["PRESENCIADO"]), new Set())');
  iguais(run('PREVISTO_STATUS.includes("PRESENCIADO")'), true, 'status: desativado com processo no Varejo continua coluna do Varejo');
  iguais(run('SV_PREVISTO_STATUS.includes("PRESENCIADO")'), false, 'status: desativado com processo só no Varejo não aparece no Sem Venda');
  iguais(run('previstoStatusParaNovo().includes("PRESENCIADO")'), false, 'status: desativado com processo continua sem ser oferecido a processo novo');
  run('previstoStatusAplicar(' + JSON.stringify(desativado) + ', new Set(), new Set(["PRESENCIADO"]))');
  iguais(run('SV_PREVISTO_STATUS.includes("PRESENCIADO")'), true, 'status: desativado com processo no Sem Venda continua coluna do Sem Venda');
  iguais(run('PREVISTO_STATUS.includes("PRESENCIADO")'), false, 'status: desativado com processo só no Sem Venda não aparece no Varejo');

  // fixos: FINALIZADO e FATURADO não saem, mesmo que a linha diga "desativado"
  run = montar();
  const fixoDesativado = DE_FABRICA.map(l => l.fixo ? Object.assign({}, l, { ativo: false }) : l);
  run('previstoStatusAplicar(' + JSON.stringify(fixoDesativado) + ')');
  iguais(run('PREVISTO_OPCOES.filter(o => o.fixo).every(o => o.ativo)'), true, 'status: os fixos ficam sempre ativos');
  iguais(run('PREVISTO_STATUS.includes("FINALIZADO") && SV_PREVISTO_STATUS.includes("FATURADO")'), true, 'status: FINALIZADO e FATURADO continuam como colunas');

  // lista sem FINALIZADO = banco não confiável: vale o padrão do código
  run = montar();
  run('previstoStatusAplicar(' + JSON.stringify(editada.filter(l => l.valor !== 'FINALIZADO')) + ')');
  iguais(run('PREVISTO_STATUS'), ANTIGOS, 'status: lista sem FINALIZADO é ignorada e vale o padrão');
  run('previstoStatusAplicar([])');
  iguais(run('PREVISTO_STATUS'), ANTIGOS, 'status: lista vazia é ignorada e vale o padrão');

  // cor inexistente na paleta cai no cinza (não quebra o quadro)
  run = montar();
  run('previstoStatusAplicar(' + JSON.stringify(DE_FABRICA.map(l => l.valor === 'PROCESSO EM AGUA' ? Object.assign({}, l, { cor: 'lilas' }) : l)) + ')');
  iguais(run('PREVISTO_COR["PROCESSO EM AGUA"]'), { accent: '#78716C', deep: '#44403C', pale: '#EFECEA' }, 'status: cor que não existe na paleta vira cinza');

  // ajudas da tela de Administração
  const { run: r2 } = contexto({ escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') });
  r2(funcao('listas-opcoes.js', 'lstNomeNormalizado') + '\n' + funcao('listas-opcoes.js', 'lstProximaOrdem') + '\n' + funcao('listas-opcoes.js', 'lstPodeDesativar') + '\n'
    + funcao('listas-opcoes.js', 'lstProblemaNoNome') + '\n' + funcao('listas-opcoes.js', 'lstTextoPrevia'));
  iguais(r2('lstNomeNormalizado("  em   desembaraço ")'), 'EM DESEMBARAÇO', 'lista: o nome vira maiúsculas, sem espaço sobrando');
  const ops = [{ valor: 'A', ordem: 10, fixo: false, ativo: true }, { valor: 'B', ordem: 20, fixo: false, ativo: true }, { valor: 'FINALIZADO', ordem: 900, fixo: true, ativo: true }];
  iguais(r2('lstProximaOrdem(' + JSON.stringify(ops) + ')'), 30, 'lista: status novo entra depois do último "a caminho" (os fixos ficam no fim)');
  iguais(r2('lstProximaOrdem([])'), 10, 'lista: primeiro status da lista começa em 10');
  iguais(r2('lstPodeDesativar(' + JSON.stringify(ops) + ', "A")'), true, 'lista: pode desativar quando sobra outro ativo');
  iguais(r2('lstPodeDesativar(' + JSON.stringify([ops[0], ops[2]]) + ', "A")'), false, 'lista: não deixa desativar o último ativo');
  iguais(r2('lstProblemaNoNome(' + JSON.stringify(ops) + ', "", "")'), 'Digite o nome.', 'lista: nome vazio é recusado');
  iguais(r2('lstProblemaNoNome(' + JSON.stringify(ops) + ', "X".repeat(61), "")'), 'O nome pode ter até 60 caracteres.', 'lista: nome com mais de 60 caracteres é recusado');
  iguais(r2('lstProblemaNoNome(' + JSON.stringify(ops) + ', "A", "A")'), 'O nome novo é igual ao atual.', 'lista: renomear para o mesmo nome é recusado');
  iguais(r2('lstProblemaNoNome(' + JSON.stringify(ops) + ', "C", "A")'), '', 'lista: nome livre é aceito');
  iguais(/Nenhum processo/.test(r2('lstTextoPrevia("A", "C", 0, 0)')), true, 'prévia: sem processo, só o nome na lista muda');
  iguais(/1 processo do Varejo<\/b> passa de/.test(r2('lstTextoPrevia("A", "C", 1, 0)')), true, 'prévia: 1 processo do Varejo, no singular');
  iguais(/3 processos do Varejo<\/b> e <b>2 processos do Sem Venda/.test(r2('lstTextoPrevia("A", "C", 3, 2)')), true, 'prévia: processos dos dois sistemas, no plural');
  iguais(r2('lstProblemaNoNome(' + JSON.stringify(ops) + ', "B", "", "um status")'), 'Já existe um status com o nome "B".', 'lista: nome repetido, com o nome do tipo de item na frase');
  iguais(r2('lstProblemaNoNome(' + JSON.stringify(ops) + ', "B", "")'), 'Já existe um item com o nome "B".', 'lista: nome repetido, sem o tipo de item, fala "um item"');
});

grupo('regiões e condições do Catálogo (listas_opcoes)', () => {
  // o que o código tinha fixo antes das listas editáveis
  const REG_NORMAL = ['SC', 'RS', 'PR', 'MG', 'MT'], REG_IND = ['SC', 'RS', 'PR', 'SP', 'MG'], REG_FILTRO = ['SC', 'RS', 'PR', 'SP', 'MG', 'MT'];
  const CONDS = ['A VISTA', '30 DIAS', '2X', '3X', '4X'];
  const reg = (valor, ordem, tabelas, extra) => Object.assign({ lista: 'catalogo_regiao', valor, ordem, ativo: true, cor: null, fixo: false, extra: tabelas === undefined ? {} : { tabelas } }, extra || {});
  const cond = (valor, ordem, extra) => Object.assign({ lista: 'catalogo_condicao', valor, ordem, ativo: true, cor: null, fixo: false, extra: {} }, extra || {});
  const N = 'NORMAL', I = 'INDUSTRIA';
  // a lista de fábrica, do jeito que o banco a guarda depois de rodar sql/listas_opcoes_catalogo.sql
  const DE_FABRICA = [
    reg('SC', 10, [N, I]), reg('RS', 20, [N, I]), reg('PR', 30, [N, I]), reg('SP', 40, [I]), reg('MG', 50, [N, I]), reg('MT', 60, [N]),
    cond('A VISTA', 0, { fixo: true }), cond('30 DIAS', 10), cond('2X', 20), cond('3X', 30), cond('4X', 40)
  ];
  const sem = (valor) => (l) => l.valor !== valor;
  const muda = (valor, campos) => (l) => l.valor === valor ? Object.assign({}, l, campos) : l;

  // o mesmo código existe no app.js (Varejo) e no pedido-representante.js (portal, que não carrega o app.js): os dois têm de dar igual
  const montarApp = () => {
    const { run } = contexto({ document: { getElementById: () => null } });
    run(trecho('app.js', 'const CATALOGO_REGIOES_PADRAO = [', '];') + '\n' + linha('app.js', 'const CATALOGO_CONDICOES_PADRAO') + '\n'
      + ['let CATALOGO_REGIOES = [];', 'let CATALOGO_REGIOES_INDUSTRIA = [];', 'let CATALOGO_REGIOES_FILTRO = [];', 'let CATALOGO_CONDICOES = [];', 'let CATALOGO_REGIOES_OPCOES = [];', 'let CATALOGO_CONDICOES_OPCOES = [];'].map(l => linha('app.js', l)).join('\n') + '\n'
      + funcao('app.js', 'catalogoListasAplicar') + '\n' + linha('app.js', 'function regioesDoTipo'));
    return run;
  };
  const montarPortal = () => {
    const { run } = contexto();
    run(trecho('pedido-representante.js', 'const CATALOGO_REGIOES_PADRAO = [', '];') + '\n' + linha('pedido-representante.js', 'const CATALOGO_CONDICOES_PADRAO') + '\n'
      + ['let CATALOGO_REGIOES = [];', 'let CATALOGO_REGIOES_INDUSTRIA = [];', 'let CATALOGO_REGIOES_FILTRO = [];', 'let CATALOGO_CONDICOES = [];'].map(l => linha('pedido-representante.js', l)).join('\n') + '\n'
      + funcao('pedido-representante.js', 'catalogoListasAplicar') + '\n' + linha('pedido-representante.js', 'function regioesDoTipo') + '\n' + linha('pedido-representante.js', 'function regiaoDoUF'));
    return run;
  };
  const lerListas = (run) => run('({ normal: CATALOGO_REGIOES, ind: CATALOGO_REGIOES_INDUSTRIA, filtro: CATALOGO_REGIOES_FILTRO, conds: CATALOGO_CONDICOES })');
  const padrao = { normal: REG_NORMAL, ind: REG_IND, filtro: REG_FILTRO, conds: CONDS };

  for (const [nome, montar] of [['Varejo', montarApp], ['portal', montarPortal]]) {
    const aplicar = (run, linhas) => run('catalogoListasAplicar(' + JSON.stringify(linhas) + ')');
    let run = montar();

    // sem as linhas no banco: igual ao que o código tinha fixo
    aplicar(run, null);
    iguais(lerListas(run), padrao, nome + ' catálogo: sem lista no banco valem as regiões e condições de sempre');
    aplicar(run, []);
    iguais(lerListas(run), padrao, nome + ' catálogo: lista vazia vale o padrão');
    // com a lista de fábrica o resultado é o mesmo
    aplicar(run, DE_FABRICA);
    iguais(lerListas(run), padrao, nome + ' catálogo: a lista de fábrica dá as mesmas regiões e condições de sempre');
    iguais(run('regioesDoTipo("INDUSTRIA")'), REG_IND, nome + ' catálogo: Indústria usa as regiões da Indústria');
    iguais(run('regioesDoTipo("CONSUMO")'), REG_NORMAL, nome + ' catálogo: Consumo usa as regiões das tabelas normais');
    iguais(run('regioesDoTipo("FROTA")'), REG_NORMAL, nome + ' catálogo: Frota usa as regiões das tabelas normais');

    // região desativada some de tudo; região nova entra na ordem da lista e na tabela marcada
    run = montar();
    aplicar(run, DE_FABRICA.map(muda('MG', { ativo: false })).concat([reg('GO', 55, [N]), reg('BA', 5, [I])]));
    iguais(lerListas(run), {
      normal: ['SC', 'RS', 'PR', 'GO', 'MT'], ind: ['BA', 'SC', 'RS', 'PR', 'SP'], filtro: ['BA', 'SC', 'RS', 'PR', 'SP', 'GO', 'MT'], conds: CONDS
    }, nome + ' catálogo: região desativada some; região nova entra na ordem e só na tabela marcada');

    // as tabelas de cada região mandam: SP também nas normais, MT só na Indústria
    run = montar();
    aplicar(run, DE_FABRICA.map(muda('SP', { extra: { tabelas: [N, I] } })).map(muda('MT', { extra: { tabelas: [I] } })));
    iguais(lerListas(run), { normal: ['SC', 'RS', 'PR', 'SP', 'MG'], ind: ['SC', 'RS', 'PR', 'SP', 'MG', 'MT'], filtro: REG_FILTRO, conds: CONDS }, nome + ' catálogo: as caixas de cada região mudam em qual tabela ela aparece');
    // região sem nenhuma tabela marcada não entra nos filtros
    aplicar(run, DE_FABRICA.map(muda('MT', { extra: { tabelas: [] } })));
    iguais(lerListas(run).filtro, ['SC', 'RS', 'PR', 'SP', 'MG'], nome + ' catálogo: região sem tabela marcada não entra no filtro');
    // linha sem extra.tabelas = aparece nas duas
    aplicar(run, DE_FABRICA.map(muda('SP', { extra: {} })));
    iguais([run('CATALOGO_REGIOES.includes("SP")'), run('CATALOGO_REGIOES_INDUSTRIA.includes("SP")')], [true, true], nome + ' catálogo: região sem a lista de tabelas aparece nas duas');
    // lixo no extra.tabelas é ignorado
    aplicar(run, DE_FABRICA.map(muda('SP', { extra: { tabelas: ['OUTRA', I] } })));
    iguais([run('CATALOGO_REGIOES.includes("SP")'), run('CATALOGO_REGIOES_INDUSTRIA.includes("SP")')], [false, true], nome + ' catálogo: tabela desconhecida é ignorada');

    // condições: ordem da lista, desativada some, A VISTA sempre fica e sempre primeiro
    run = montar();
    aplicar(run, DE_FABRICA.map(muda('4X', { ativo: false })).concat([cond('5X', 50), cond('15 DIAS', 5)]));
    iguais(lerListas(run).conds, ['A VISTA', '15 DIAS', '30 DIAS', '2X', '3X', '5X'], nome + ' catálogo: condição nova entra na ordem e a desativada some');
    aplicar(run, DE_FABRICA.map(muda('A VISTA', { ativo: false })));
    iguais(lerListas(run).conds, CONDS, nome + ' catálogo: A VISTA não sai nem se a linha disser "desativada"');
    // sem A VISTA o banco não é confiável: vale o padrão (o código usa A VISTA como condição padrão)
    aplicar(run, DE_FABRICA.filter(sem('A VISTA')));
    iguais(lerListas(run), padrao, nome + ' catálogo: lista sem A VISTA é ignorada e vale o padrão');
    // sem nenhuma região também
    aplicar(run, DE_FABRICA.filter(l => l.lista !== 'catalogo_regiao'));
    iguais(lerListas(run), padrao, nome + ' catálogo: lista sem região é ignorada e vale o padrão');
    // linhas de outras listas (status) no meio não atrapalham
    aplicar(run, DE_FABRICA.concat([{ lista: 'previsto_status', valor: 'PRESENCIADO', ordem: 50, ativo: true, cor: 'roxo', fixo: false, extra: {} }]));
    iguais(lerListas(run), padrao, nome + ' catálogo: linhas de outras listas são ignoradas');
    // a ordem da lista manda, mesmo com as linhas fora de ordem
    aplicar(run, DE_FABRICA.slice().reverse());
    iguais(lerListas(run), padrao, nome + ' catálogo: a ordem do campo "ordem" manda, não a ordem em que o banco devolve');
  }

  // só no Varejo: a lista completa (com inativas e as caixas de cada região) é o que a Administração edita
  let run = montarApp();
  run('catalogoListasAplicar(' + JSON.stringify(DE_FABRICA.map(muda('MT', { ativo: false })).map(muda('4X', { ativo: false }))) + ')');
  iguais(run('CATALOGO_REGIOES_OPCOES.map(r => [r.valor, r.ativo, r.tabelas])'),
    [['SC', true, [N, I]], ['RS', true, [N, I]], ['PR', true, [N, I]], ['SP', true, [I]], ['MG', true, [N, I]], ['MT', false, [N]]],
    'catálogo: a lista da Administração traz as inativas e as tabelas de cada região');
  iguais(run('CATALOGO_CONDICOES_OPCOES.map(c => [c.valor, c.ativo, c.fixo])'),
    [['A VISTA', true, true], ['30 DIAS', true, false], ['2X', true, false], ['3X', true, false], ['4X', false, false]],
    'catálogo: a lista de condições da Administração traz as inativas e marca a fixa');

  // portal: a região do cliente pelo estado (UF) vem da lista, não de um mapa fixo
  const portal = montarPortal();
  portal('catalogoListasAplicar(null)');
  iguais(['SC', 'MT', 'SP', 'AM', ''].map(uf => portal('regiaoDoUF(' + JSON.stringify(uf) + ')')), ['SC', 'MT', 'SP', '', ''], 'portal catálogo: o estado do cliente vira a região de mesmo nome, se estiver na lista');
  portal('catalogoListasAplicar(' + JSON.stringify(DE_FABRICA.concat([reg('AM', 70, [N])])) + ')');
  iguais(portal('regiaoDoUF("AM")'), 'AM', 'portal catálogo: região nova já vale para o estado de mesmo nome');
  portal('catalogoListasAplicar(' + JSON.stringify(DE_FABRICA.map(muda('MT', { ativo: false }))) + ')');
  iguais(portal('regiaoDoUF("MT")'), '', 'portal catálogo: região desativada não é escolhida pelo estado do cliente');

  // ajudas da tela de Administração
  const { run: r2 } = contexto({ escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') });
  r2(funcao('listas-opcoes.js', 'lstRegioesFicamValidas') + '\n' + funcao('listas-opcoes.js', 'lstTextoPreviaCat'));
  const regs = (...l) => JSON.stringify(l.map(([valor, ativo, tabelas]) => ({ valor, ativo, tabelas })));
  iguais(r2('lstRegioesFicamValidas(' + regs(['SC', true, [N, I]], ['MT', true, [N]]) + ')'), true, 'catálogo: com região ativa em cada tabela, está válido');
  iguais(r2('lstRegioesFicamValidas(' + regs(['SC', true, [N]], ['MT', true, [N]]) + ')'), false, 'catálogo: Indústria sem nenhuma região ativa é recusado');
  iguais(r2('lstRegioesFicamValidas(' + regs(['SC', true, [I]], ['MT', true, [I]]) + ')'), false, 'catálogo: tabelas normais sem nenhuma região ativa é recusado');
  iguais(r2('lstRegioesFicamValidas(' + regs(['SC', false, [N, I]], ['MT', true, [N, I]]) + ')'), true, 'catálogo: região inativa não conta, mas basta uma ativa em cada tabela');
  iguais(r2('lstRegioesFicamValidas(' + regs(['SC', false, [N, I]]) + ')'), false, 'catálogo: só região inativa deixa as duas tabelas sem região');
  const previa = (p, ped) => r2('lstTextoPreviaCat("30 DIAS", "28 DIAS", ' + p + ', ' + ped + ')');
  iguais(/Nenhum preço do catálogo/.test(previa(0, 0)), true, 'prévia catálogo: sem preço, só o nome na lista muda');
  iguais(/1 preço do catálogo<\/b> passa de/.test(previa(1, 0)), true, 'prévia catálogo: 1 preço, no singular');
  iguais(/1\.234 preços do catálogo/.test(previa(1234, 0)), true, 'prévia catálogo: milhar com ponto');
  iguais(/pedidos e propostas antigos continuam/.test(previa(5, 3)) && /3 pedidos/.test(previa(5, 3)), true, 'prévia catálogo: pedidos antigos continuam com o nome velho (histórico)');
  iguais(/1 pedido ou proposta antigo continua/.test(previa(5, 1)), true, 'prévia catálogo: 1 pedido antigo, no singular');
  iguais(/continuam escrito|continua escrito/.test(previa(5, 0)), false, 'prévia catálogo: sem pedido antigo, não fala de histórico');
});

grupo('armazéns do Sem Venda (listas_opcoes)', () => {
  const PADRAO = ['Nguedes', 'RF', 'ZF', 'Multilog'];
  const arm = (valor, ordem, extra) => Object.assign({ lista: 'armazem', valor, ordem, ativo: true, cor: null, fixo: false, extra: {} }, extra || {});
  const DE_FABRICA = [arm('Nguedes', 10), arm('RF', 20), arm('ZF', 30), arm('Multilog', 40)];
  const montar = () => {
    // (a tela do formulário de processo não existe aqui: svPopularArmazemPrevisto só roda quando há o elemento)
    const { run } = contexto({ document: { getElementById: () => null } });
    run(linha('semvenda.js', 'const SV_ARMAZENS_PADRAO') + '\n' + linha('semvenda.js', 'let SV_ARMAZENS = ') + '\n' + linha('semvenda.js', 'let SV_ARMAZENS_OPCOES')
      + '\n' + funcao('semvenda.js', 'svArmazensAplicar'));
    return run;
  };
  const ler = (run) => ({ ativos: run('SV_ARMAZENS'), todos: run('SV_ARMAZENS_OPCOES.map(o => [o.valor, o.ativo])') });
  const aplicar = (run, linhas) => run('svArmazensAplicar(' + JSON.stringify(linhas) + ')');
  let run = montar();

  // sem a tabela no banco: os quatro de sempre, na ordem de sempre
  iguais(run('SV_ARMAZENS'), PADRAO, 'armazéns: antes de carregar a lista, valem os quatro de sempre');
  aplicar(run, null);
  iguais(ler(run), { ativos: PADRAO, todos: PADRAO.map(v => [v, true]) }, 'armazéns: sem lista no banco valem os quatro de sempre');
  aplicar(run, []);
  iguais(run('SV_ARMAZENS'), PADRAO, 'armazéns: lista vazia vale o padrão');
  aplicar(run, DE_FABRICA);
  iguais(ler(run), { ativos: PADRAO, todos: PADRAO.map(v => [v, true]) }, 'armazéns: a lista de fábrica dá os mesmos armazéns, com a mesma maiúscula');

  // a ordem do banco manda; armazém novo entra; o nome fica do jeito que foi gravado
  aplicar(run, [arm('Multilog', 10), arm('Porto Seco', 15), arm('ZF', 20), arm('RF', 30), arm('Nguedes', 40)]);
  iguais(run('SV_ARMAZENS'), ['Multilog', 'Porto Seco', 'ZF', 'RF', 'Nguedes'], 'armazéns: a ordem da lista manda e o armazém novo entra com o nome que foi digitado');
  aplicar(run, DE_FABRICA.slice().reverse());
  iguais(run('SV_ARMAZENS'), PADRAO, 'armazéns: a ordem do campo "ordem" manda, não a ordem em que o banco devolve');

  // desativado: sai do que se oferece para receber estoque, mas continua na lista completa da Administração
  aplicar(run, DE_FABRICA.map(l => l.valor === 'RF' ? Object.assign({}, l, { ativo: false }) : l));
  iguais(ler(run), { ativos: ['Nguedes', 'ZF', 'Multilog'], todos: [['Nguedes', true], ['RF', false], ['ZF', true], ['Multilog', true]] }, 'armazéns: desativado sai das opções, mas fica na lista completa');
  // todos desativados = banco não confiável (ninguém receberia estoque): vale o padrão
  aplicar(run, DE_FABRICA.map(l => Object.assign({}, l, { ativo: false })));
  iguais(run('SV_ARMAZENS'), PADRAO, 'armazéns: lista com todos desativados é ignorada e vale o padrão');
  // linhas de outras listas no meio não atrapalham
  aplicar(run, DE_FABRICA.concat([{ lista: 'catalogo_regiao', valor: 'SC', ordem: 10, ativo: true, extra: { tabelas: ['NORMAL'] } }]));
  iguais(run('SV_ARMAZENS'), PADRAO, 'armazéns: linhas de outras listas são ignoradas');

  // transferência: o destino oferece os ativos e os que só existem nos dados, mas NÃO o desativado da lista
  const { run: rt } = contexto({ svState: { previsoes: [] }, escapeAttr: s => s });
  rt(linha('semvenda.js', 'const SV_ARMAZENS_PADRAO') + '\n' + linha('semvenda.js', 'let SV_ARMAZENS = ') + '\n' + linha('semvenda.js', 'let SV_ARMAZENS_OPCOES') + '\n' + funcao('transferir-estoque.js', 'treTodosArmazens'));
  rt('SV_ARMAZENS = ["Nguedes", "ZF", "Multilog"]; SV_ARMAZENS_OPCOES = [{ valor: "Nguedes", ativo: true }, { valor: "RF", ativo: false }, { valor: "ZF", ativo: true }, { valor: "Multilog", ativo: true }];');
  rt('svState.previsoes = [{ armazem: "RF" }, { armazem: "Antigo" }, { armazem: "ZF" }, { armazem: "" }, { armazem: "Antigo" }];');
  iguais(rt('treTodosArmazens()'), ['Nguedes', 'ZF', 'Multilog', 'Antigo'], 'transferência: destino sem o armazém desativado, com o que só existe nos dados');

  // ajudas da tela de Administração
  const { run: r2 } = contexto({ escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;') });
  r2(funcao('listas-opcoes.js', 'lstNomeNormalizado') + '\n' + funcao('listas-opcoes.js', 'lstProblemaNoNome') + '\n' + funcao('listas-opcoes.js', 'lstTextoPreviaArm'));
  iguais(r2('lstNomeNormalizado("  porto   seco ", true)'), 'porto seco', 'armazém: o nome mantém a maiúscula digitada, só arruma os espaços');
  iguais(r2('lstNomeNormalizado("  porto   seco ")'), 'PORTO SECO', 'lista: nas outras listas o nome vira maiúsculas');
  const ops = JSON.stringify([{ valor: 'ZF' }, { valor: 'Multilog' }]);
  iguais(r2('lstProblemaNoNome(' + ops + ', "zf", "", "um armazém")'), 'Já existe um armazém com o nome "zf".', 'armazém: repetir sem diferenciar maiúscula é recusado (zf x ZF)');
  iguais(r2('lstProblemaNoNome(' + ops + ', "Zf", "ZF", "um armazém")'), '', 'armazém: trocar só a maiúscula do próprio item (ZF para Zf) é permitido');
  iguais(r2('lstProblemaNoNome(' + ops + ', "multilog", "ZF", "um armazém")'), 'Já existe um armazém com o nome "multilog".', 'armazém: renomear para o nome de outro item (sem diferenciar maiúscula) é recusado');
  iguais(r2('lstProblemaNoNome(' + ops + ', "ZF", "ZF", "um armazém")'), 'O nome novo é igual ao atual.', 'armazém: o mesmo nome é recusado');
  const previa = (p, r, t) => r2('lstTextoPreviaArm("Multilog", "Multilog SP", ' + p + ', ' + r + ', ' + t + ')');
  iguais(/Nenhum processo, reserva ou transferência/.test(previa(0, 0, 0)), true, 'prévia armazém: sem uso, só o nome na lista muda');
  iguais(/3 processos<\/b>, <b>2 reservas<\/b> e <b>1 transferência de estoque<\/b> no histórico passam de/.test(previa(3, 2, 1)), true, 'prévia armazém: os três usos, no plural e no singular certos');
  iguais(/1 processo<\/b> passa de/.test(previa(1, 0, 0)), true, 'prévia armazém: 1 processo só, no singular');
  iguais(/<b>4 reservas<\/b> e <b>2 transferências de estoque<\/b> no histórico passam/.test(previa(0, 4, 2)), true, 'prévia armazém: dois usos ligados por "e"');
  iguais(/Desfazer/.test(previa(1, 1, 1)), true, 'prévia armazém: explica que o Desfazer continua certo');
});

grupo('motivos de declínio e de negação de crédito (listas_opcoes)', () => {
  const DEC = ['Preço acima do mercado', 'Cliente desistiu', 'Comprou de outro fornecedor', 'Prazo de entrega', 'Condição de pagamento', 'Sem estoque da medida', 'Outro'];
  const CRED = ['Limite insuficiente para o histórico do cliente', 'Títulos em atraso', 'Documentação incompleta', 'Outro'];
  const mot = (lista, valor, ordem, extra) => Object.assign({ lista, valor, ordem, ativo: true, cor: null, fixo: false, extra: {} }, extra || {});
  const lis = (lista, valores) => valores.map((v, i) => mot(lista, v, v === 'Outro' ? 900 : (i + 1) * 10, v === 'Outro' ? { fixo: true } : {}));
  const DE_FABRICA = lis('motivo_declinio', DEC).concat(lis('motivo_negacao_credito', CRED));

  const montar = () => {
    const { run } = contexto();
    run(linha('app.js', 'const MOTIVOS_DECLINIO_PADRAO') + '\n' + linha('app.js', 'const CREDITO_MOTIVOS_NEGA_PADRAO') + '\n' + linha('app.js', 'let MOTIVOS_DECLINIO_OPCOES')
      + '\n' + linha('app.js', 'let CREDITO_MOTIVOS_NEGA_OPCOES') + '\n' + linha('app.js', 'let CREDITO_MOTIVOS_NEGA = ') + '\n' + funcao('app.js', 'motivosOpcoes') + '\n' + funcao('app.js', 'motivosListasAplicar'));
    return run;
  };
  const aplicar = (run, linhas) => run('motivosListasAplicar(' + JSON.stringify(linhas) + ')');
  const run = montar();

  // sem a tabela no banco: os motivos de sempre, na ordem de sempre, com Outro no fim
  aplicar(run, null);
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos de crédito: sem lista no banco valem os de sempre');
  iguais(run('MOTIVOS_DECLINIO_OPCOES.map(o => o.valor)'), DEC, 'motivos de declínio: sem lista no banco valem os de sempre');
  iguais(run('MOTIVOS_DECLINIO_OPCOES.filter(o => o.fixo).map(o => o.valor)'), ['Outro'], 'motivos de declínio: no padrão só o Outro é fixo');
  aplicar(run, []);
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos de crédito: lista vazia vale o padrão');
  // a lista de fábrica dá exatamente os mesmos motivos, com a mesma maiúscula
  aplicar(run, DE_FABRICA);
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos de crédito: a lista de fábrica dá os mesmos motivos');
  iguais(run('MOTIVOS_DECLINIO_OPCOES.map(o => [o.valor, o.ativo, o.fixo])'), DEC.map(v => [v, true, v === 'Outro']), 'motivos de declínio: a lista de fábrica dá os mesmos motivos, com Outro fixo');
  // sem o Outro fixo o banco não é confiável (SQL pela metade): vale o padrão
  aplicar(run, DE_FABRICA.filter(l => l.valor !== 'Outro'));
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos: sem o Outro fixo na lista, o banco não é confiável e vale o padrão');

  // a ordem do banco manda; motivo novo entra antes do Outro; o nome fica do jeito que foi gravado
  aplicar(run, [mot('motivo_negacao_credito', 'Documentação incompleta', 10), mot('motivo_negacao_credito', 'cliente com Protesto', 15), mot('motivo_negacao_credito', 'Títulos em atraso', 20),
    mot('motivo_negacao_credito', 'Limite insuficiente para o histórico do cliente', 30), mot('motivo_negacao_credito', 'Outro', 900, { fixo: true })]
    .concat(lis('motivo_declinio', DEC)));
  iguais(run('CREDITO_MOTIVOS_NEGA'), ['Documentação incompleta', 'cliente com Protesto', 'Títulos em atraso', 'Limite insuficiente para o histórico do cliente', 'Outro'], 'motivos de crédito: a ordem da lista manda e o motivo novo entra com o nome digitado');
  aplicar(run, DE_FABRICA.slice().reverse());
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos: a ordem do campo "ordem" manda, não a ordem em que o banco devolve');

  // desativado: sai do que se oferece, mas continua na lista completa da Administração; o Outro nunca sai
  aplicar(run, DE_FABRICA.map(l => l.valor === 'Títulos em atraso' || l.valor === 'Outro' ? Object.assign({}, l, { ativo: false }) : l));
  iguais(run('CREDITO_MOTIVOS_NEGA'), ['Limite insuficiente para o histórico do cliente', 'Documentação incompleta', 'Outro'], 'motivos de crédito: o desativado sai das opções e o Outro fixo continua ativo mesmo se vier inativo');
  iguais(run('CREDITO_MOTIVOS_NEGA_OPCOES.map(o => [o.valor, o.ativo])'), [['Limite insuficiente para o histórico do cliente', true], ['Títulos em atraso', false], ['Documentação incompleta', true], ['Outro', true]], 'motivos de crédito: o desativado continua na lista completa');
  // as duas listas são independentes
  aplicar(run, DE_FABRICA.map(l => l.lista === 'motivo_declinio' && l.valor === 'Cliente desistiu' ? Object.assign({}, l, { ativo: false }) : l));
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos: desativar um motivo de declínio não mexe na lista de crédito');
  iguais(run('MOTIVOS_DECLINIO_OPCOES.filter(o => o.ativo).length'), 6, 'motivos: o de declínio desativado sai só da lista de declínio');
  // linhas de outras listas no meio não atrapalham
  aplicar(run, DE_FABRICA.concat([{ lista: 'armazem', valor: 'ZF', ordem: 10, ativo: true, fixo: false, extra: {} }, { lista: 'catalogo_condicao', valor: 'A VISTA', ordem: 0, ativo: true, fixo: true, extra: {} }]));
  iguais(run('CREDITO_MOTIVOS_NEGA'), CRED, 'motivos: linhas de outras listas são ignoradas');

  // portal do representante: monta a lista de declínio e as opções do filtro de declinadas (inclui nomes antigos ainda em uso)
  const { run: rp } = contexto({ propostasDeclinadas: [], entregaNoEscopoRep: () => true });
  rp(trecho('pedido-representante.js', 'const MOTIVOS_DECLINIO_PADRAO = [', '];') + '\n' + linha('pedido-representante.js', 'let MOTIVOS_DECLINIO = ')
    + '\n' + funcao('pedido-representante.js', 'motivosDeclinioAplicar') + '\n' + funcao('pedido-representante.js', 'motivosDoFiltroDeclinadasRep') + '\nmotivosDeclinioAplicar(null);');
  iguais(rp('MOTIVOS_DECLINIO'), DEC, 'portal: sem lista no banco o representante vê os motivos de sempre');
  rp('motivosDeclinioAplicar(' + JSON.stringify(DE_FABRICA.filter(l => l.lista === 'motivo_declinio').map(l => l.valor === 'Prazo de entrega' ? Object.assign({}, l, { ativo: false }) : l)) + ')');
  iguais(rp('MOTIVOS_DECLINIO'), DEC.filter(v => v !== 'Prazo de entrega'), 'portal: motivo desativado deixa de ser oferecido ao declinar');
  rp('motivosDeclinioAplicar(' + JSON.stringify(DE_FABRICA.filter(l => l.lista === 'motivo_negacao_credito')) + ')');
  iguais(rp('MOTIVOS_DECLINIO'), DEC, 'portal: se só vierem motivos de crédito (sem a lista de declínio) valem os de declínio de sempre');
  rp('motivosDeclinioAplicar(' + JSON.stringify(DE_FABRICA.filter(l => l.lista === 'motivo_declinio').map(l => l.valor === 'Cliente desistiu' ? Object.assign({}, l, { valor: 'Cliente desistiu da compra' }) : l)) + ')');
  rp('propostasDeclinadas = [{ declinada_motivo: "Cliente desistiu" }, { declinada_motivo: "Prazo de entrega" }, { declinada_motivo: "Cliente desistiu" }, { declinada_motivo: "" }, { declinada_motivo: null }, { declinada_motivo: "Cliente desistiu da compra" }, { declinada_motivo: "Antigo A" }]');
  iguais(rp('motivosDoFiltroDeclinadasRep()'), DEC.map(v => v === 'Cliente desistiu' ? 'Cliente desistiu da compra' : v).concat(['Antigo A', 'Cliente desistiu']), 'portal: o filtro de declinadas lista a lista de agora e, depois, os nomes antigos que ainda aparecem nas propostas (sem repetir, sem vazios)');
  rp('propostasDeclinadas = []');
  iguais(rp('motivosDoFiltroDeclinadasRep()'), rp('MOTIVOS_DECLINIO'), 'portal: sem propostas declinadas o filtro é só a lista');

  // ajudas da tela de Administração
  const { run: r2 } = contexto({ escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), lstUi: { usoMot: { 'motivo_declinio:Prazo de entrega': 2, 'motivo_negacao_credito:Títulos em atraso': 1 } } });
  r2(trecho('listas-opcoes.js', 'const LST_MOTIVOS = {', '\n};') + '\n' + funcao('listas-opcoes.js', 'lstTextoUsoMot') + '\n' + funcao('listas-opcoes.js', 'lstTextoPreviaMot'));
  iguais(r2('lstTextoUsoMot("motivo_declinio", "Prazo de entrega")'), '2 propostas declinadas', 'Em uso (declínio): conta as propostas declinadas, no plural');
  iguais(r2('lstTextoUsoMot("motivo_negacao_credito", "Títulos em atraso")'), '1 pedido', 'Em uso (crédito): conta os pedidos, no singular');
  iguais(/Sem uso/.test(r2('lstTextoUsoMot("motivo_declinio", "Cliente desistiu")')), true, 'Em uso: sem registros mostra "Sem uso"');
  const previaMot = (l, n) => r2('lstTextoPreviaMot("' + l + '", "Prazo de entrega", "Prazo longo", ' + n + ')');
  iguais(/passa de <b>Prazo de entrega<\/b> para <b>Prazo longo<\/b>/.test(previaMot('motivo_declinio', 0)) && !/continua/.test(previaMot('motivo_declinio', 0)), true, 'prévia motivo: sem registros, só o nome na lista muda');
  iguais(/2 propostas declinadas continuam escritas com <b>Prazo de entrega<\/b>: fica como histórico/.test(previaMot('motivo_declinio', 2)), true, 'prévia motivo (declínio): as propostas antigas continuam com o nome da época (feminino plural)');
  iguais(/1 proposta declinada continua escrita com/.test(previaMot('motivo_declinio', 1)), true, 'prévia motivo (declínio): 1 proposta, no feminino singular');
  iguais(/1 pedido continua escrito com/.test(previaMot('motivo_negacao_credito', 1)), true, 'prévia motivo (crédito): 1 pedido, no masculino singular');
  iguais(/3 pedidos continuam escritos com/.test(previaMot('motivo_negacao_credito', 3)), true, 'prévia motivo (crédito): 3 pedidos, no masculino plural');
  iguais(/ao negar um crédito/.test(previaMot('motivo_negacao_credito', 0)) && /ao declinar uma proposta/.test(previaMot('motivo_declinio', 0)), true, 'prévia motivo: diz onde o nome novo será oferecido');
});

grupo('formas de pagamento do Sem Venda (listas_opcoes)', () => {
  const PADRAO = ['PIX', 'CARTÃO', 'BOLETO PRÓPRIO'];
  const forma = (valor, ordem, ativo) => ({ lista: 'sv_forma_pagamento', valor, ordem, ativo: ativo !== false, cor: null, fixo: false, extra: {} });
  const DE_FABRICA = [forma('PIX', 10), forma('CARTÃO', 20), forma('BOLETO PRÓPRIO', 30), forma('BOLETO TRADEMASTER', 40, false)];
  const PADRAO_TODAS = [['PIX', true], ['CARTÃO', true], ['BOLETO PRÓPRIO', true], ['BOLETO TRADEMASTER', false]];
  const CORTE = linha('semvenda.js', 'const SV_FORMAS_PADRAO') + '\n' + linha('semvenda.js', 'let SV_FORMAS_OPCOES') + '\n' + linha('semvenda.js', 'let SV_FORMAS_PAGAMENTO')
    + '\n' + funcao('semvenda.js', 'svFormasAplicar') + '\n' + linha('semvenda.js', 'const svRotuloForma');
  const { run } = contexto();
  run(CORTE);
  const aplicar = linhas => run('svFormasAplicar(' + JSON.stringify(linhas) + ')');
  const ler = () => run('({ ativas: SV_FORMAS_PAGAMENTO, todas: SV_FORMAS_OPCOES.map(o => [o.valor, o.ativo]) })');

  // sem a tabela no banco: as de sempre, e BOLETO TRADEMASTER na lista, desativado
  iguais(ler(), { ativas: PADRAO, todas: PADRAO_TODAS }, 'formas: antes de carregar a lista valem as de sempre (TRADEMASTER desativado)');
  aplicar(null);
  iguais(ler(), { ativas: PADRAO, todas: PADRAO_TODAS }, 'formas: sem lista no banco valem as de sempre');
  aplicar([]);
  iguais(ler(), { ativas: PADRAO, todas: PADRAO_TODAS }, 'formas: lista vazia vale o padrão');
  aplicar(DE_FABRICA);
  iguais(ler(), { ativas: PADRAO, todas: PADRAO_TODAS }, 'formas: a lista de fábrica dá as mesmas formas');

  // a ordem do banco manda; forma nova entra com o nome gravado
  aplicar([forma('CARTÃO', 10), forma('DINHEIRO', 15), forma('PIX', 20), forma('BOLETO PRÓPRIO', 30), forma('BOLETO TRADEMASTER', 40, false)]);
  iguais(run('SV_FORMAS_PAGAMENTO'), ['CARTÃO', 'DINHEIRO', 'PIX', 'BOLETO PRÓPRIO'], 'formas: a ordem da lista manda e a forma nova entra');
  aplicar(DE_FABRICA.slice().reverse());
  iguais(run('SV_FORMAS_PAGAMENTO'), PADRAO, 'formas: a ordem do campo "ordem" manda, não a ordem em que o banco devolve');

  // desativada sai do que se oferece, mas fica na lista completa; reativar o TRADEMASTER o oferece de novo
  aplicar(DE_FABRICA.map(l => l.valor === 'CARTÃO' ? Object.assign({}, l, { ativo: false }) : l));
  iguais(ler(), { ativas: ['PIX', 'BOLETO PRÓPRIO'], todas: [['PIX', true], ['CARTÃO', false], ['BOLETO PRÓPRIO', true], ['BOLETO TRADEMASTER', false]] }, 'formas: desativada sai das opções, mas fica na lista completa');
  aplicar(DE_FABRICA.map(l => l.valor === 'BOLETO TRADEMASTER' ? Object.assign({}, l, { ativo: true }) : l));
  iguais(run('SV_FORMAS_PAGAMENTO'), ['PIX', 'CARTÃO', 'BOLETO PRÓPRIO', 'BOLETO TRADEMASTER'], 'formas: BOLETO TRADEMASTER reativado volta a ser oferecido');
  // todas desativadas = banco não confiável (ninguém reservaria): vale o padrão
  aplicar(DE_FABRICA.map(l => Object.assign({}, l, { ativo: false })));
  iguais(ler(), { ativas: PADRAO, todas: PADRAO_TODAS }, 'formas: lista com todas desativadas é ignorada e vale o padrão');
  // linhas de outras listas no meio não atrapalham
  aplicar(DE_FABRICA.concat([{ lista: 'armazem', valor: 'ZF', ordem: 10, ativo: true, extra: {} }]));
  iguais(run('SV_FORMAS_PAGAMENTO'), PADRAO, 'formas: linhas de outras listas são ignoradas');

  // o rótulo: BOLETO PRÓPRIO aparece como BOLETO, a menos que exista outra forma chamada BOLETO
  aplicar(DE_FABRICA);
  iguais(run('[svRotuloForma("BOLETO PRÓPRIO"), svRotuloForma("PIX"), svRotuloForma("BOLETO TRADEMASTER")]'), ['BOLETO', 'PIX', 'BOLETO TRADEMASTER'], 'rótulo: BOLETO PRÓPRIO aparece como BOLETO; as outras como estão');
  aplicar(DE_FABRICA.concat([forma('BOLETO', 50)]));
  iguais(run('svRotuloForma("BOLETO PRÓPRIO")'), 'BOLETO PRÓPRIO', 'rótulo: com outra forma chamada BOLETO, as duas não ficam iguais na tela');
  aplicar(DE_FABRICA.map(l => l.valor === 'BOLETO PRÓPRIO' ? Object.assign({}, l, { valor: 'BOLETO BANCARIO' }) : l));
  iguais(run('svRotuloForma("BOLETO BANCARIO")'), 'BOLETO BANCARIO', 'rótulo: forma renomeada aparece com o nome novo');

  // ajudas da tela de Administração
  const { run: r2 } = contexto({ escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), escapeAttr: s => String(s).replace(/"/g, '&quot;') });
  r2(CORTE + '\n' + linha('listas-opcoes.js', 'const LST_FORMA_NOME_TRAVADO') + '\nconst lstUi = { usoForma: { PIX: 3, "BOLETO PRÓPRIO": 1 } };\n'
    + funcao('listas-opcoes.js', 'lstSelo') + '\n' + funcao('listas-opcoes.js', 'lstTextoUsoForma') + '\n' + funcao('listas-opcoes.js', 'lstLinhaFormaHtml') + '\n' + funcao('listas-opcoes.js', 'lstTextoPreviaForma'));
  iguais(r2('lstTextoUsoForma("PIX")'), '3 reservas', 'Em uso (forma): conta as reservas, no plural');
  iguais(r2('lstTextoUsoForma("BOLETO PRÓPRIO")'), '1 reserva', 'Em uso (forma): 1 reserva, no singular');
  iguais(/Sem uso/.test(r2('lstTextoUsoForma("CARTÃO")')), true, 'Em uso (forma): sem reservas mostra "Sem uso"');
  const linhaForma = (o, travado) => r2('lstLinhaFormaHtml(' + JSON.stringify(o) + ', ' + !!travado + ')');
  const pix = linhaForma({ valor: 'PIX', ativo: true });
  iguais(/data-lstren="PIX">/.test(pix) && !/Nome travado/.test(pix) && !/lst-nota/.test(pix) && /data-lstativo="PIX"[^>]* checked/.test(pix), true, 'linha da forma comum: renomear liberado, ativa marcada, sem observação');
  const tm = linhaForma({ valor: 'BOLETO TRADEMASTER', ativo: false });
  iguais(/Nome travado/.test(tm) && /Desativado/.test(tm) && /data-lstren="BOLETO TRADEMASTER" disabled/.test(tm) && !/data-lstativo="BOLETO TRADEMASTER"[^>]* disabled/.test(tm) && /valor recebido/.test(tm), true, 'linha do TRADEMASTER: nome travado (sem renomear), pode ligar e desligar, explica o valor recebido');
  iguais(/Aparece como BOLETO nas telas do Sem Venda/.test(linhaForma({ valor: 'BOLETO PRÓPRIO', ativo: true })), true, 'linha do BOLETO PRÓPRIO: avisa que aparece como BOLETO');
  r2('svFormasAplicar(' + JSON.stringify(DE_FABRICA.concat([forma('BOLETO', 50)])) + ')');
  iguais(/lst-nota/.test(linhaForma({ valor: 'BOLETO PRÓPRIO', ativo: true })), false, 'linha do BOLETO PRÓPRIO: sem o aviso quando existe outra forma BOLETO');
  const trav = linhaForma({ valor: 'PIX', ativo: true }, true);
  iguais(/data-lstativo="PIX"[^>]* disabled/.test(trav) && /data-lstren="PIX" disabled/.test(trav), true, 'sem o SQL rodado: ligar e renomear ficam desabilitados');
  const previa = (n) => r2('lstTextoPreviaForma("PIX", "PIX AVISTA", ' + n + ')');
  iguais(/Nenhuma reserva do Sem Venda usa <b>PIX<\/b>/.test(previa(0)), true, 'prévia forma: sem uso, só o nome na lista muda');
  iguais(/<b>1 reserva do Sem Venda<\/b> passa de <b>PIX<\/b> para <b>PIX AVISTA<\/b>/.test(previa(1)), true, 'prévia forma: 1 reserva, no singular');
  iguais(/<b>3 reservas do Sem Venda<\/b> passam de/.test(previa(3)) && /divisão do pagamento/.test(previa(3)), true, 'prévia forma: várias reservas, no plural, e diz que a divisão do pagamento também muda');
});

grupo('telas e permissões (matriz da Administração)', () => {
  const { ctx, run } = contexto();
  run([
    linha('usuarios.js', 'const USR_PAPEL_VAREJO'), linha('usuarios.js', 'const USR_SISTEMA'),
    trecho('usuarios.js', 'const USR_TIPOS_PNEU = [', '\n];'), trecho('usuarios.js', 'const USR_TELAS_SV = [', '\n];'), trecho('usuarios.js', 'const USR_TELAS_CRM = [', '\n];'),
    linha('usuarios.js', 'const USR_TELAS_EXTRA'), trecho('usuarios.js', 'const USR_BASE = {', '\n};'),
    funcao('usuarios.js', 'usrValoresDe'), funcao('usuarios.js', 'usrTextoTelas'), funcao('usuarios.js', 'usrAcessosDe'), funcao('usuarios.js', 'usrEhRepresentante'),
    trecho('permissoes.js', 'const PRM_COLUNAS = [', '\n];'),
    funcao('permissoes.js', 'prmEfetivos'), funcao('permissoes.js', 'prmCelula'), funcao('permissoes.js', 'prmSemAcesso'), funcao('permissoes.js', 'prmPlano'),
    funcao('permissoes.js', 'prmContar'), funcao('permissoes.js', 'prmTextoBarra'), funcao('permissoes.js', 'prmTextoAviso')
  ].join('\n'));
  const base = { user_id: 'u1', nome: 'Ana', email: 'ana@x', role: 'editor', is_admin: false, pode_acessar_varejo: true, pode_acessar_sem_venda: false, pode_acessar_portal_representante: false,
    pode_autorizar_gerencia: false, pode_exportar_backup: false, pode_transferir_estoque: false, pode_reservar_processos: false, pode_dividir_pagamento: false, tipos_pneu_liberados: null, crm_papel: null, crm_sistema: null, crm_sistemas: null, crm_representante: null, visible_views: null };
  const pessoa = (x) => Object.assign({}, base, x);
  ctx.colunas = new Set(Object.keys(base));
  ctx.nomeDe = (r) => r.nome;
  const celula = (row, campo, mud) => run('(function(){ const r = ' + JSON.stringify(row) + '; return prmCelula(r, ' + JSON.stringify(campo) + ', colunas, prmEfetivos(r, ' + JSON.stringify(mud || {}) + ')); })()');
  const plano = (lista, mud, colunas) => { ctx.lista = lista; ctx.mud = mud; if (colunas) ctx.colunas2 = colunas; return run('prmPlano(lista, mud, ' + (colunas ? 'colunas2' : 'colunas') + ')'); };

  // colunas da matriz
  iguais(run('PRM_COLUNAS.map(c => c.campo)'), ['pode_acessar_varejo', 'pode_acessar_sem_venda', 'pode_acessar_portal_representante', 'pode_autorizar_gerencia', 'pode_exportar_backup', 'pode_transferir_estoque', 'pode_reservar_processos', 'pode_dividir_pagamento'], 'matriz: as 8 colunas, na ordem da tela');
  // células travadas: as mesmas regras do Editar acesso
  iguais(celula(pessoa({ is_admin: true }), 'pode_acessar_sem_venda'), { marcado: true, travado: true, motivo: 'Administrador sempre acessa o Sem Venda.' }, 'matriz: administrador sempre acessa o Sem Venda (marcado e travado)');
  iguais(celula(pessoa({ is_admin: true }), 'pode_transferir_estoque').travado, true, 'matriz: administrador sempre pode transferir estoque (travado)');
  iguais(celula(pessoa({ role: 'representante' }), 'pode_acessar_portal_representante').marcado, true, 'matriz: papel Representante já é o portal (marcado)');
  iguais(celula(pessoa({ role: 'representante' }), 'pode_acessar_portal_representante').travado, true, 'matriz: papel Representante já é o portal (travado)');
  iguais(celula(pessoa(), 'pode_acessar_varejo'), { marcado: true, travado: false, motivo: '' }, 'matriz: Varejo ligado e livre para mudar');
  iguais(celula(pessoa(), 'pode_autorizar_gerencia', { u1: { pode_autorizar_gerencia: true } }).marcado, true, 'matriz: a célula mostra a alteração pendente');
  iguais(celula(pessoa(), 'pode_reservar_processos').travado, true, 'matriz: reservar processos travado para quem não usa o portal');
  iguais(celula(pessoa({ pode_acessar_portal_representante: true }), 'pode_reservar_processos').travado, false, 'matriz: reservar processos livre para quem usa o portal');
  iguais(celula(pessoa(), 'pode_reservar_processos', { u1: { pode_acessar_portal_representante: true } }).travado, false, 'matriz: ligar o portal destrava reservar processos na hora (antes de salvar)');
  iguais(celula(pessoa(), 'pode_dividir_pagamento').travado, true, 'matriz: dividir pagamento travado para quem não usa o portal');
  iguais(celula(pessoa({ role: 'representante' }), 'pode_dividir_pagamento'), { marcado: false, travado: false, motivo: '' }, 'matriz: representante começa sem dividir pagamento, e dá para ligar');
  ctx.colunas = new Set(Object.keys(base).filter(k => k !== 'pode_transferir_estoque'));
  iguais(celula(pessoa(), 'pode_transferir_estoque'), { marcado: false, travado: true, motivo: 'O banco ainda não tem esta coluna.' }, 'matriz: coluna que o banco ainda não tem fica travada');
  ctx.colunas = new Set(Object.keys(base));

  // o que vai ser gravado
  iguais(plano([pessoa()], {}).length, 0, 'plano: sem alterações não grava nada');
  iguais(plano([pessoa()], { u1: { pode_acessar_varejo: true } }).length, 0, 'plano: alteração igual ao salvo não conta');
  iguais(plano([pessoa()], { u1: { pode_exportar_backup: true, pode_acessar_varejo: true } }).map(p => p.payload), [{ pode_exportar_backup: true }], 'plano: só os campos que mudaram vão no UPDATE');
  iguais(plano([pessoa({ user_id: 'u2' }), pessoa()], { u1: { pode_exportar_backup: true } }).map(p => p.row.user_id), ['u1'], 'plano: quem não mudou fica de fora');
  iguais(plano([pessoa()], { u1: { pode_transferir_estoque: true } }, new Set(['user_id', 'role'])).length, 0, 'plano: campo de coluna que o banco não tem é ignorado');
  const rep = plano([pessoa()], { u1: { pode_acessar_portal_representante: true } })[0];
  iguais([rep.payload, rep.semCategorias], [{ pode_acessar_portal_representante: true, tipos_pneu_liberados: [] }, true], 'plano: quem passa a usar o portal entra sem categoria de pneu (igual ao Editar acesso)');
  const rep2 = plano([pessoa({ tipos_pneu_liberados: ['PASSEIO'] })], { u1: { pode_acessar_portal_representante: true } })[0];
  iguais([rep2.payload, rep2.semCategorias], [{ pode_acessar_portal_representante: true }, false], 'plano: quem já tinha categorias escolhidas mantém');
  const rep3 = plano([pessoa({ pode_acessar_portal_representante: true })], { u1: { pode_exportar_backup: true } })[0];
  iguais([rep3.payload, rep3.semCategorias], [{ pode_exportar_backup: true }, false], 'plano: quem já usava o portal não perde nem ganha categorias');
  const rep4 = plano([pessoa({ role: 'representante' })], { u1: { pode_reservar_processos: true } })[0];
  iguais(rep4.semCategorias, false, 'plano: papel Representante que ganha só uma permissão não mexe nas categorias');

  // sem acesso a nada
  iguais(plano([pessoa()], { u1: { pode_acessar_varejo: false } })[0].ficaSemAcesso, true, 'sem acesso: tirar o Varejo de quem só tinha o Varejo');
  iguais(plano([pessoa({ pode_acessar_sem_venda: true })], { u1: { pode_acessar_varejo: false } })[0].ficaSemAcesso, false, 'sem acesso: tem Sem Venda, então não fica sem nada');
  iguais(plano([pessoa({ crm_papel: 'executivo', crm_sistema: 'atacado', crm_sistemas: ['atacado'] })], { u1: { pode_acessar_varejo: false } })[0].ficaSemAcesso, false, 'sem acesso: tem o CRM, então não fica sem nada');
  iguais(plano([pessoa({ is_admin: true })], { u1: { pode_acessar_varejo: false } })[0].ficaSemAcesso, false, 'sem acesso: administrador sempre tem o Sem Venda');
  iguais(plano([pessoa({ pode_acessar_portal_representante: true })], { u1: { pode_acessar_varejo: false } })[0].ficaSemAcesso, false, 'sem acesso: quem usa o portal do representante não fica sem nada');
  iguais(plano([pessoa({ pode_acessar_sem_venda: true })], { u1: { pode_acessar_sem_venda: false, pode_acessar_varejo: false } })[0].ficaSemAcesso, true, 'sem acesso: tirar os dois ao mesmo tempo');
  iguais(plano([pessoa({ pode_acessar_varejo: false })], { u1: { pode_acessar_varejo: true } })[0].ficaSemAcesso, false, 'sem acesso: quem já estava sem nada e ganha o Varejo não conta como "ficou sem"');
  iguais(plano([pessoa({ pode_acessar_varejo: false })], { u1: { pode_exportar_backup: true } })[0].ficaSemAcesso, false, 'sem acesso: quem já estava sem nada e muda outra coisa não conta como "ficou sem"');

  // contagem e textos
  iguais(run('prmContar({ a: { x: 1, y: 2 }, b: { z: 3 } })'), 3, 'contagem: soma as alterações de todas as pessoas');
  iguais(run('prmContar({})'), 0, 'contagem: nada pendente');
  iguais([run('prmTextoBarra(1)'), run('prmTextoBarra(4)')], ['1 alteração não salva', '4 alterações não salvas'], 'barra: singular e plural');
  iguais(run('prmTextoAviso([], nomeDe)'), '', 'aviso: sem pendência de risco, sem janela');
  const doisSem = plano([pessoa(), pessoa({ user_id: 'u2', nome: 'Beto' })], { u1: { pode_acessar_varejo: false }, u2: { pode_acessar_varejo: false } });
  ctx.p2 = doisSem;
  iguais(run('prmTextoAviso(p2, nomeDe)'), 'Vão ficar sem acesso a nenhum sistema (o login continua, mas as pessoas entram numa tela vazia): Ana, Beto. Salvar assim mesmo?', 'aviso: lista os nomes de quem fica sem nada');
  ctx.p3 = [rep];
  iguais(run('prmTextoAviso(p3, nomeDe)'), 'Vai entrar no portal do representante sem nenhuma categoria de pneu liberada (libere em Representantes e pneus): Ana. Salvar assim mesmo?', 'aviso: avisa quem entra no portal sem categoria');
});

grupo('formatos e datas', () => {
  const { run } = contexto({ todayISO: () => '2026-11-03' });
  run(funcao('app.js', 'formatMoney') + '\n' + funcao('app.js', 'formatDateBR') + '\n' + funcao('app.js', 'diasDesde') + '\n' + funcao('app.js', 'dataMaisDias') + '\n' + funcao('app.js', 'normalizarProcesso'));
  const brl = (n) => String(run('formatMoney(' + n + ')')).replace(/ /g, ' ');
  iguais(brl(1234.5), 'R$ 1.234,50', 'formatMoney: milhar e centavos');
  iguais(brl(0), 'R$ 0,00', 'formatMoney: zero');
  iguais(brl(null), 'R$ 0,00', 'formatMoney: nulo vira zero');
  iguais(brl(-10), '-R$ 10,00', 'formatMoney: negativo');
  iguais(run('formatDateBR("2026-11-03")'), '03/11/2026', 'formatDateBR: dia/mês/ano');
  iguais(run('formatDateBR("")'), '—', 'formatDateBR: vazio');
  iguais(run('diasDesde("2026-10-30")'), 4, 'diasDesde: 4 dias atrás');
  iguais(run('diasDesde("2026-11-03")'), 0, 'diasDesde: hoje é 0');
  iguais(run('diasDesde("2026-11-04")'), -1, 'diasDesde: amanhã é -1');
  iguais(run('diasDesde("2026-10-30T15:00:00")'), 4, 'diasDesde: ignora a hora');
  iguais(run('dataMaisDias("2026-10-30", 5)'), '2026-11-04', 'dataMaisDias: vira o mês');
  iguais(run('dataMaisDias("2026-12-31", 1)'), '2027-01-01', 'dataMaisDias: vira o ano');
  iguais(run('dataMaisDias("2028-02-28", 1)'), '2028-02-29', 'dataMaisDias: ano bissexto');
  iguais(run('dataMaisDias("2026-03-01", -1)'), '2026-02-28', 'dataMaisDias: para trás, fevereiro');
  iguais(run('dataMaisDias("2026-10-30", 30)'), '2026-11-29', 'dataMaisDias: +30 dias (vencimento sugerido)');
  iguais(run('normalizarProcesso("  AbC ")'), 'abc', 'normalizarProcesso: minúscula e sem espaços');
  iguais(run('normalizarProcesso(null)'), '', 'normalizarProcesso: nulo');
});

grupo('contas a receber (parcelas)', () => {
  const { run } = contexto();
  run(funcao('app.js', 'partesEmAbertoDaVenda') + '\n' + funcao('app.js', 'saldoEmAbertoDaVenda') + '\n' + funcao('app.js', 'aplicarPagamentoNasParcelas'));
  iguais(run('saldoEmAbertoDaVenda({statusPagamento:"em_aberto", valorVenda:1000})'), 1000, 'saldo: venda sem parcelas em aberto');
  iguais(run('saldoEmAbertoDaVenda({statusPagamento:"pago", valorVenda:1000})'), 0, 'saldo: venda paga não deve nada');
  iguais(run('saldoEmAbertoDaVenda({parcelasDetalhe:[{valor:300,status:"pago"},{valor:300,status:"em_aberto"},{valor:400,status:"em_aberto"}]})'), 700, 'saldo: soma só as parcelas em aberto');
  iguais(run('saldoEmAbertoDaVenda({parcelasDetalhe:[{valor:300,status:"pago"}]})'), 0, 'saldo: todas as parcelas pagas');
  iguais(run('partesEmAbertoDaVenda({statusPagamento:"em_aberto", valorVenda:50, dataVencimento:"2026-11-10"})'), [{ valor: 50, vencimento: '2026-11-10', numero: null }], 'partes: venda inteira com vencimento');
  // baixa de parcelas: pagamento total, parcial (divide) e sem pagamento
  const base = '[{numero:1,valor:100,status:"em_aberto",vencimento:"2026-11-10"},{numero:2,valor:100,status:"em_aberto",vencimento:"2026-12-10"}]';
  const total = run('aplicarPagamentoNasParcelas(' + base + ', new Map([[0, 100]]), "2026-11-03")');
  iguais(total.novas.map(p => [p.numero, p.valor, p.status]), [[1, 100, 'pago'], [2, 100, 'em_aberto']], 'baixa: pagar a parcela inteira só a marca como paga');
  iguais(total.divididas, [], 'baixa: pagamento total não divide');
  const parcial = run('aplicarPagamentoNasParcelas(' + base + ', new Map([[0, 40]]), "2026-11-03")');
  iguais(parcial.novas.map(p => [p.numero, p.valor, p.status]), [[1, 40, 'pago'], [2, 60, 'em_aberto'], [3, 100, 'em_aberto']], 'baixa: pagamento parcial divide a parcela e renumera');
  iguais(parcial.divididas, [{ numero: 1, cheio: 100, pago: 40, resto: 60 }], 'baixa: informa a parcela dividida');
  iguais(parcial.novas[0].dataPagamento, '2026-11-03', 'baixa: grava a data do pagamento');
  iguais(parcial.novas[1].dataPagamento, null, 'baixa: o resto continua sem data de pagamento');
  const centavos = run('aplicarPagamentoNasParcelas([{numero:1,valor:0.3,status:"em_aberto"}], new Map([[0, 0.1]]), "2026-11-03")');
  iguais(centavos.novas.map(p => p.valor), [0.1, 0.2], 'baixa: centavos não acumulam erro de ponto flutuante (0,3 - 0,1 = 0,2)');
});

grupo('pedido: valores dos itens ao editar (correção de 03/11/2026)', () => {
  const codigo = trecho('app.js', 'const itensOriginaisDisponiveis = editingPedidoId', '      itens.push(item);\n    }\n');
  const montar = (original, linhas, editando) => {
    const rows = linhas.map(l => ({ querySelector: (q) => ({ value: q === '.item-produto' ? l.c : q === '.item-qtd' ? l.q : (l.p || '') }) }));
    const { run, ctx } = contexto({ state: { entregas: editando ? [{ id: 'p1', itens: original }] : [] }, editingPedidoId: editando ? 'p1' : null, rows, toast: () => {} });
    return run('(function(){ const state = this.state; ' + codigo + '\n return itens; }).call(this)'.replace('this.state', 'globalThis.state'));
  };
  const orig = [{ codigo: 'A', quantidade: 10, processo: 'P1', valorUnitario: 100, desconto: 5, valorTotal: 950 }, { codigo: 'B', quantidade: 4, processo: null, valorUnitario: 200, desconto: 0, valorTotal: 800 }];
  const a = montar(orig, [{ c: 'A', q: '10', p: 'P1' }, { c: 'B', q: '4' }], true);
  iguais([a[0].valorUnitario, a[0].desconto, a[0].valorTotal, a[1].valorTotal], [100, 5, 950, 800], 'pedido: editar sem mexer nos itens preserva os valores');
  const b = montar(orig, [{ c: 'B', q: '4' }, { c: 'C', q: '2' }], true);
  iguais([b[0].codigo, b[0].valorUnitario, b[1].codigo, b[1].valorUnitario], ['B', 200, 'C', undefined], 'pedido: reordenar, remover e adicionar mantém cada valor no item certo');
  const c = montar([{ codigo: 'A', quantidade: 1, valorUnitario: 10, valorTotal: 10 }, { codigo: 'A', quantidade: 1, valorUnitario: 20, valorTotal: 20 }], [{ c: 'A', q: '1' }, { c: 'A', q: '1' }], true);
  iguais([c[0].valorUnitario, c[1].valorUnitario], [10, 20], 'pedido: o mesmo código em duas linhas não embaralha os valores');
  const d = montar([], [{ c: 'A', q: '3', p: 'X' }], false);
  iguais([d[0].valorUnitario, d[0].processo], [undefined, 'X'], 'pedido novo: sem valor, com processo');
  iguais(montar([{ codigo: 'A', quantidade: 10, valorUnitario: 1000, desconto: 0, valorTotal: 10000 }], [{ c: 'A', q: '8' }], true)[0].valorTotal, 8000, 'pedido: mudar a quantidade recalcula o total (sem desconto)');
  iguais(montar([{ codigo: 'A', quantidade: 10, valorUnitario: 100, desconto: 5, valorTotal: 950 }], [{ c: 'A', q: '20' }], true)[0].valorTotal, 1900, 'pedido: mudar a quantidade recalcula o total (com desconto de 5%)');
  iguais(montar([{ codigo: 'A', quantidade: 10 }], [{ c: 'A', q: '3' }], true)[0].valorTotal, undefined, 'pedido: item sem valor continua sem valor');
  iguais(montar([{ codigo: 'A', quantidade: 10, valorUnitario: 100, desconto: 5, valorTotal: 950 }], [{ c: 'A', q: '10' }], true)[0].valorTotal, 950, 'pedido: mesma quantidade mantém o total');
});

/* ================================================================ CRM ================================================================ */
grupo('CRM: números e formatos', () => {
  const { run } = contexto({ todayISO: () => '2026-10-30' });
  run(funcao('crm.js', 'crmNumMeta') + '\n' + funcao('crm.js', 'crmFmtInteiro') + '\n' + funcao('crm.js', 'crmPct') + '\n' + funcao('crm.js', 'crmMesRel'));
  iguais(run('crmNumMeta("R$ 1.700.000")'), 1700000, 'meta: "R$ 1.700.000" vira 1700000');
  iguais(run('crmNumMeta("")'), 0, 'meta: vazio é zero');
  iguais(run('crmNumMeta("abc")'), 0, 'meta: texto sem número é zero');
  iguais(String(run('crmFmtInteiro(1700000)')).replace(/ /g, ' '), '1.700.000', 'crmFmtInteiro: milhar com ponto');
  iguais(run('crmFmtInteiro(0)'), '0', 'crmFmtInteiro: zero');
  iguais(run('crmPct(40.24)'), '40,2%', 'crmPct: uma casa decimal com vírgula');
  iguais(run('crmPct(100)'), '100,0%', 'crmPct: cem por cento');
  iguais(run('crmMesRel(0)'), '2026-10', 'crmMesRel: mês atual');
  iguais(run('crmMesRel(-1)'), '2026-09', 'crmMesRel: mês anterior');
  iguais(run('crmMesRel(-10)'), '2025-12', 'crmMesRel: atravessa o ano para trás');
  iguais(run('crmMesRel(3)'), '2027-01', 'crmMesRel: atravessa o ano para frente');
});

grupo('CRM: faturamento da Beth', () => {
  const { run } = contexto();
  run(funcao('crm-faturamento.js', 'crmFatLerValor') + '\n' + linha('crm-faturamento.js', 'const crmFatArred') + '\n' + linha('crm-faturamento.js', 'const crmFatUltimoDia') + '\n' + linha('crm-faturamento.js', 'const crmFatData') + '\n' + linha('crm-faturamento.js', 'const crmFatDM'));
  const v = (t) => run('crmFatLerValor(' + JSON.stringify(t) + ')');
  iguais(v('7.400'), 7400, 'valor: "7.400" é sete mil e quatrocentos (ponto de milhar)');
  iguais(v('7,4'), 7.4, 'valor: "7,4" é sete e quarenta centavos');
  iguais(v('7.4'), 7.4, 'valor: "7.4" é decimal');
  iguais(v('13.500,00'), 13500, 'valor: "13.500,00"');
  iguais(v('R$ 13.500,00'), 13500, 'valor: aceita R$ e espaço');
  iguais(v('1.234.567,89'), 1234567.89, 'valor: milhões');
  iguais(v(''), 0, 'valor: vazio é zero');
  iguais(v('abc'), null, 'valor: texto é inválido');
  iguais(v('-5'), null, 'valor: negativo é inválido');
  proximos(run('crmFatArred(2.675)'), 2.68, 'arredonda 2,675 para 2,68');
  proximos(run('crmFatArred(1.005)'), 1.01, 'arredonda 1,005 para 1,01');
  proximos(run('crmFatArred(0.1 + 0.2)'), 0.3, 'arredonda 0,1 + 0,2 para 0,3');
  iguais(run('crmFatUltimoDia("2026-02")'), 28, 'último dia de fevereiro de 2026');
  iguais(run('crmFatUltimoDia("2028-02")'), 29, 'último dia de fevereiro de 2028 (bissexto)');
  iguais(run('crmFatUltimoDia("2026-10")'), 31, 'último dia de outubro');
  iguais(run('crmFatData("2026-10", 5)'), '2026-10-05', 'data com zero à esquerda');
  iguais(run('crmFatDM("2026-10-07")'), '07/10', 'dia/mês curto');
  // comissão = total do cliente no mês x % do executivo (a conta usada na tela e no relatório)
  proximos(run('crmFatArred(13500 * 1.5 / 100)'), 202.5, 'comissão: 1,5% de 13.500');
  proximos(run('crmFatArred(7400 * 1.8 / 100)'), 133.2, 'comissão: 1,8% de 7.400');
});

grupo('CRM: faturamento — soma das linhas, busca, % alterados e aviso do representante', () => {
  const { run } = contexto();
  run(['const crmFatArred', 'const crmFatComissaoLinha', 'const crmFatComissaoExec', 'const crmFatNorm'].map(c => linha('crm-faturamento.js', c)).join('\n') + '\n' +
    funcao('crm-faturamento.js', 'crmFatLinhaVisivel') + '\n' + funcao('crm-faturamento.js', 'crmFatPercentuaisAlterados') + '\n' +
    funcao('crm-representante.js', 'crmRepComMudou') + '\n' + funcao('crm-representante.js', 'crmRepComLista'));

  // total do executivo = soma das comissões já arredondadas de cada cliente (decisão de 11/12/2026): a conta fecha na tela e no relatório
  proximos(run('crmFatComissaoLinha(100.33, 1.5)'), 1.5, 'comissão da linha: 1,5% de 100,33 arredonda para 1,50');
  proximos(run('crmFatComissaoExec([100.33, 100.33, 100.33], 1.5)'), 4.5, 'comissão do executivo: soma das linhas arredondadas (3 x 1,50 = 4,50)');
  proximos(run('crmFatArred(300.99 * 1.5 / 100)'), 4.51, 'a conta antiga (sobre o total) dava 4,51: é por isso que a soma das linhas pode diferir em centavos');
  proximos(run('crmFatComissaoExec([13500, 7400], 1.5)'), 313.5, 'comissão do executivo: 202,50 + 111,00');
  proximos(run('crmFatComissaoExec([], 1.5)'), 0, 'comissão do executivo sem clientes é zero');
  proximos(run('crmFatComissaoExec([5000, 0, 120.4], 0)'), 0, 'comissão com 0% é zero');

  // busca de cliente: sem acento, sem diferença de maiúscula
  iguais(run('crmFatNorm("  Pneus Brasília ")'), 'pneus brasilia', 'busca: tira acento, caixa e espaços das pontas');
  iguais(run('crmFatNorm("AÇÃO Ñ")'), 'acao n', 'busca: tira til e cedilha');
  iguais(run('crmFatNorm(null)'), '', 'busca: nulo vira vazio');
  const vis = (nome, ja, novo, filtro) => run('crmFatLinhaVisivel(' + JSON.stringify(nome) + ', ' + ja + ', ' + novo + ', ' + JSON.stringify(filtro) + ')');
  iguais(vis('Pneus Brasília', 0, 0, { busca: '', soValor: false }), true, 'sem filtro, todo cliente aparece');
  iguais(vis('Pneus Brasília', 0, 0, { busca: 'brasilia', soValor: false }), true, 'busca "brasilia" acha "Pneus Brasília"');
  iguais(vis('Pneus Brasília', 0, 0, { busca: 'forte', soValor: false }), false, 'busca que não bate esconde o cliente');
  iguais(vis('Pneu Forte', 0, 0, { busca: '', soValor: true }), false, 'só com valor: sem valor lançado nem digitado, esconde');
  iguais(vis('Pneu Forte', 4200, 0, { busca: '', soValor: true }), true, 'só com valor: já lançado no mês aparece');
  iguais(vis('Pneu Forte', 0, 7400, { busca: '', soValor: true }), true, 'só com valor: digitado agora aparece');
  iguais(vis('Pneu Forte', 4200, 0, { busca: 'brasil', soValor: true }), false, 'busca e "só com valor" valem juntos (os dois têm que bater)');
  iguais(vis('Pneus Brasil', 4200, 0, { busca: 'brasil', soValor: true }), true, 'busca e "só com valor" juntos, quando os dois batem');

  // "Salvar percentuais": só o que mudou desde o salvo (executivo sem % salvo conta como 0)
  const alt = (salvo, novo) => run('crmFatPercentuaisAlterados(new Map(' + JSON.stringify(salvo) + '), new Map(' + JSON.stringify(novo) + '))');
  iguais(alt([['e1', 1.5], ['e2', 2]], [['e1', 1.5], ['e2', 2]]), [], '% sem mudança: nada a salvar');
  iguais(alt([['e1', 1.5], ['e2', 2]], [['e1', 1.5], ['e2', 2.5]]), [{ executivo_user_id: 'e2', percentual: 2.5 }], '% mudou em um executivo: só ele vai');
  iguais(alt([['e1', 1.5]], [['e1', 1.5], ['e3', 0]]), [], 'executivo sem % salvo e campo em 0: não é mudança');
  iguais(alt([['e1', 1.5]], [['e1', 1.5], ['e3', 1]]), [{ executivo_user_id: 'e3', percentual: 1 }], 'executivo sem % salvo que ganhou 1%: é mudança');
  iguais(alt([], []), [], 'sem nenhum %: nada a salvar');

  // aviso no representante: só avisa quando há referência guardada e o faturamento é outro
  const mud = (base, atual) => run('crmRepComMudou(' + base + ', ' + atual + ')');
  iguais(mud('null', 6100), false, 'aviso: sem referência guardada (salvo antes do SQL novo) não avisa');
  iguais(mud('undefined', 6100), false, 'aviso: referência ausente não avisa');
  iguais(mud(5000, 5000), false, 'aviso: faturamento igual não avisa');
  iguais(mud(5000, 6100), true, 'aviso: faturamento subiu depois de salvar');
  iguais(mud(5000, 0), true, 'aviso: lançamento excluído (faturamento caiu a zero)');
  iguais(mud(0, 800), true, 'aviso: cliente sem faturamento ganhou lançamento');
  iguais(mud(5000, 5000.004), false, 'aviso: diferença de meio centavo é ruído de arredondamento');
  iguais(mud(5000, 5000.01), true, 'aviso: diferença de 1 centavo já conta');
  iguais(run('crmRepComLista([])'), '', 'lista de nomes: vazia');
  iguais(run('crmRepComLista(["A"])'), 'A', 'lista de nomes: um');
  iguais(run('crmRepComLista(["A", "B"])'), 'A e B', 'lista de nomes: dois');
  iguais(run('crmRepComLista(["A", "B", "C"])'), 'A, B e C', 'lista de nomes: três');
});

grupo('CRM: desempenho', () => {
  const { run } = contexto();
  run(funcao('crm-desempenho.js', 'crmDesPct').replace(/^function crmDesPct.*$/m, (l) => l) + '\n' + funcao('crm-desempenho.js', 'crmDesResumo'));
  iguais(run('crmDesPct(3, 4)'), '75%', 'taxa: 3 de 4 é 75%');
  iguais(run('crmDesPct(1, 3)'), '33%', 'taxa: arredonda para inteiro');
  iguais(run('crmDesPct(0, 0)'), '—', 'taxa: divisão por zero vira traço');
  const ligs = '[{resultado:"Não atendeu"},{resultado:"Interesse"},{resultado:"Estimativa enviada"},{resultado:"Fechou negócio"},{resultado:"Fechou negócio"},{resultado:"Sem interesse"},{resultado:"Pediu retorno"}]';
  iguais(run('crmDesResumo(' + ligs + ', 2)'), { total: 7, atenderam: 6, interesse: 2, fecharam: 2, atrasados: 2 }, 'resumo: atenderam = tudo menos "Não atendeu"; interesse = Interesse + Estimativa enviada');
  iguais(run('crmDesResumo([], 0)'), { total: 0, atenderam: 0, interesse: 0, fecharam: 0, atrasados: 0 }, 'resumo: lista vazia');
});

grupo('CRM: dashboard (datas e % de comissão)', () => {
  const { run } = contexto();
  run(linha('crm-dashboard.js', 'const crmDash = ') + '\n' + funcao('crm-dashboard.js', 'crmDashMesAdd') + '\n' + linha('crm-dashboard.js', 'const crmDashDiasMes') + '\n' + funcao('crm-dashboard.js', 'crmDashPct'));
  iguais(run('crmDashMesAdd("2026-10", -1)'), '2026-09', 'mês anterior');
  iguais(run('crmDashMesAdd("2026-01", -1)'), '2025-12', 'mês anterior atravessa o ano');
  iguais(run('crmDashMesAdd("2026-11", 2)'), '2027-01', 'dois meses à frente atravessa o ano');
  iguais(run('crmDashDiasMes("2026-10")'), 31, 'dias de outubro');
  iguais(run('crmDashDiasMes("2026-02")'), 28, 'dias de fevereiro');
  // % de comissão do mês: a linha do mês, ou a mais recente antes dele; sem nenhuma, zero
  run('crmDash.pct = new Map([["e1", [{mes:"2026-01", pct:1.5}, {mes:"2026-06", pct:2}]]])');
  proximos(run('crmDashPct("e1", "2026-01")'), 1.5, '% no mês exato (janeiro)');
  proximos(run('crmDashPct("e1", "2026-03")'), 1.5, '% de um mês sem linha própria herda o último anterior');
  proximos(run('crmDashPct("e1", "2026-06")'), 2, '% vale a partir do mês em que mudou');
  proximos(run('crmDashPct("e1", "2026-12")'), 2, '% mais recente vale nos meses seguintes');
  proximos(run('crmDashPct("e1", "2025-12")'), 0, '% antes da primeira linha é zero');
  proximos(run('crmDashPct("e9", "2026-03")'), 0, '% de executivo sem linha é zero');
});

/* ================================================================ IGUALDADE ENTRE OS SISTEMAS ================================================================
 * Regra do usuário: Atacado e Encomenda ficam sempre de igual para igual. Este grupo falha se aparecer, no código do CRM, uma
 * decisão que trata os dois sistemas de forma diferente. As únicas ocorrências da palavra "atacado"/"encomenda" que passam são
 * as listadas abaixo (nomes dos sistemas, padrão inicial, e o cálculo de "o OUTRO sistema", que serve aos dois lados).
 * Se uma diferença nova for DE PROPÓSITO (decisão de negócio), acrescente a linha na lista permitida com o motivo.
 */
grupo('igualdade Atacado x Encomenda', () => {
  const arquivosCrm = ['crm.js', 'crm-perfil.js', 'crm-faturamento.js', 'crm-desempenho.js', 'crm-dashboard.js', 'crm-metas-visual.js', 'crm-metas-mes.js', 'crm-relatorio.js', 'crm-editar.js'];
  // cada item: o que pode aparecer e por quê (sem comentário no final da linha)
  const permitidas = [
    { re: /^const CRM_SISTEMAS = \{ atacado: "Atacado", encomenda: "Encomenda" \};$/, motivo: 'nomes dos dois sistemas' },
    { re: /^let crmSistemas = \[\];$/, motivo: 'lista de sistemas do executivo' },
    { re: /^const crmUi = \{ sistema: "atacado", /, motivo: 'sistema aberto por padrão, antes de escolher' },
    { re: /^if \(currentUserIsAdmin\) return \["atacado", "encomenda"\];$/, motivo: 'administrador vê os dois' },
    { re: /^return p \? \["atacado", "encomenda"\] : \[\];$/, motivo: 'gestão e financeiro veem os dois' },
    { re: /^if \(!vis\.includes\(crmUi\.sistema\)\) crmUi\.sistema = vis\[0\] \|\| "atacado";$/, motivo: 'volta ao primeiro sistema visível' },
    { re: /\? "encomenda" : "atacado"/, motivo: 'cálculo do OUTRO sistema (levar cliente), serve aos dois lados' }
  ];
  const palavra = /["'`](?:atacado|encomenda)["'`]|\bAtacado\b|\bEncomenda\b/;
  const desvios = [];
  for (const arq of arquivosCrm) {
    let emBloco = false;
    ler(arq).split('\n').forEach((bruta, i) => {
      let t = bruta.trim();
      if (emBloco) { if (t.includes('*/')) emBloco = false; return; }
      if (t.startsWith('/*')) { if (!t.includes('*/')) emBloco = true; return; }
      if (t.startsWith('//') || t.startsWith('*')) return;
      t = t.replace(/\s\/\/.*$/, '').trim(); // comentário no fim da linha
      if (!palavra.test(t)) return;
      if (!permitidas.some(p => p.re.test(t))) desvios.push(arq + ':' + (i + 1) + '  ' + t.slice(0, 110));
    });
  }
  iguais(desvios, [], 'CRM: nenhuma decisão trata Atacado e Encomenda de forma diferente (achados: ' + desvios.length + ')');
  if (desvios.length) falhasLista.push('Onde apareceu uma diferença nova entre os sistemas:\n    ' + desvios.join('\n    ') + '\n    Se for de propósito, acrescente a linha em "permitidas" (testes/rodar.js) com o motivo.');

  // o mesmo no SQL do CRM: nenhuma regra por sistema além de "o outro sistema"
  const sqlDir = path.join(SITE, '..', 'sql');
  const sqlDesvios = [];
  if (fs.existsSync(sqlDir)) {
    fs.readdirSync(sqlDir).filter(f => /^crm_.*\.sql$/.test(f)).forEach(f => {
      fs.readFileSync(path.join(sqlDir, f), 'utf8').replace(/\r\n/g, '\n').split('\n').forEach((ln, i) => {
        const t = ln.trim();
        if (t.startsWith('--')) return;
        const cod = t.replace(/\s--.*$/, '');
        if (/(=|<>|!=)\s*'(atacado|encomenda)'|'(atacado|encomenda)'\s*(=|<>)|when\s+'(atacado|encomenda)'/i.test(cod)
            && !/case when \w+ = 'atacado' then 'encomenda' else 'atacado' end/i.test(cod)
            // migração única de crm_metas_por_sistema.sql: as metas antigas viram Encomenda e o % de comissão antigo é copiado para o Atacado
            // migração única de clientes (Amanda, Angela...): move a carteira do Atacado para a Encomenda
            && !/^crm_migrar_clientes_\w+_para_encomenda\.sql$/.test(f)
            && !(f === 'crm_metas_por_sistema.sql' && /set sistema = 'encomenda';$|'atacado' from crm_comissao_percentual/i.test(cod))) sqlDesvios.push(f + ':' + (i + 1) + '  ' + cod.slice(0, 110));
      });
    });
  }
  iguais(sqlDesvios, [], 'SQL do CRM: nenhuma regra trata Atacado e Encomenda de forma diferente');
  if (sqlDesvios.length) falhasLista.push('Diferença nova entre os sistemas no SQL:\n    ' + sqlDesvios.join('\n    '));

  // tela de entrada: os dois cartões dizem a mesma coisa (só muda o nome do sistema) e o menu do CRM é um só
  const html = ler('index.html');
  const desc = (nome) => { const m = new RegExp('data-sistema="' + nome + '"[^]*?sistema-card-desc">([^<]*)<').exec(html); return m ? m[1] : null; };
  const norm = (t, nome) => (t || '').toLowerCase().replace(new RegExp(nome, 'g'), '<sistema>');
  iguais(norm(desc('atacado'), 'atacado'), norm(desc('encomenda'), 'encomenda'), 'cartões de entrada: Atacado e Encomenda têm a mesma descrição (só muda o nome)');
  iguais((html.match(/id="navCrm"/g) || []).length, 1, 'menu: existe um único menu de CRM para os dois sistemas');
  iguais((html.match(/\sid="[^"]*(?:Atacado|Encomenda)[^"]*"/g) || []).length, 0, 'telas: nenhum elemento do CRM é exclusivo de um dos sistemas (id com o nome do sistema)');
});

grupo('Sem Venda: custo unitário por item e valor investido', () => {
  const { run } = contexto();
  run('const svState = { previsoes: [] };\n' + funcao('semvenda.js', 'svStatusChegou') + '\n' + funcao('semvenda.js', 'svCustoDoProcesso') + '\n' + funcao('semvenda.js', 'svResumoValor') + '\n' + funcao('semvenda.js', 'svNotaSemCusto'));
  const custo = (p) => run('svCustoDoProcesso(' + JSON.stringify(p) + ')');
  iguais(custo({ itens: [{ codigo: 'A', quantidade: 400, custoUnitario: 1180 }, { codigo: 'B', quantidade: 240, custoUnitario: 1000 }], custoTotal: null }),
    { total: 712000, temCusto: true, itensSemCusto: 0, antigo: false }, 'custo do processo: soma quantidade x custo unitário de cada item');
  iguais(custo({ itens: [{ codigo: 'A', quantidade: 400, custoUnitario: 1180 }, { codigo: 'B', quantidade: 240 }], custoTotal: null }),
    { total: 472000, temCusto: true, itensSemCusto: 1, antigo: false }, 'custo do processo: item sem custo fica fora da soma e é contado');
  iguais(custo({ itens: [{ codigo: 'A', quantidade: 10, custoUnitario: 0 }], custoTotal: null }),
    { total: 0, temCusto: true, itensSemCusto: 0, antigo: false }, 'custo do processo: custo unitário zero vale (não é "sem custo")');
  iguais(custo({ itens: [{ codigo: 'A', quantidade: 400 }, { codigo: 'B', quantidade: 240 }], custoTotal: 486000 }),
    { total: 486000, temCusto: true, itensSemCusto: 0, antigo: true }, 'processo antigo: sem custo unitário vale o custo total antigo');
  iguais(custo({ itens: [{ codigo: 'A', quantidade: 400, custoUnitario: 1000 }], custoTotal: 486000 }),
    { total: 400000, temCusto: true, itensSemCusto: 0, antigo: false }, 'processo antigo: com custo unitário, o unitário vale no lugar do total antigo');
  iguais(custo({ itens: [{ codigo: 'A', quantidade: 400 }], custoTotal: null }),
    { total: 0, temCusto: false, itensSemCusto: 1, antigo: false }, 'sem custo nenhum: não tem custo');

  const resumo = (previsoes, arm) => { run('svState.previsoes = ' + JSON.stringify(previsoes)); return run('svResumoValor(' + (arm === undefined ? '' : JSON.stringify(arm)) + ')'); };
  const base = (extra) => Object.assign({ status: 'FINALIZADO', armazem: 'Nguedes', custoForaDoInvestido: false, custoTotal: null, itens: [] }, extra);
  iguais(resumo([base({ itens: [{ quantidade: 10, custoUnitario: 100 }] }), base({ itens: [{ quantidade: 5, custoUnitario: 200 }] })]),
    { total: 2000, temCusto: true, semCusto: 0 }, 'valor investido: soma dos processos finalizados');
  iguais(resumo([base({ itens: [{ quantidade: 10, custoUnitario: 100 }] }), base({ status: 'EM_AGUA', itens: [{ quantidade: 5, custoUnitario: 200 }] })]),
    { total: 1000, temCusto: true, semCusto: 0 }, 'valor investido: processo que ainda não chegou não entra');
  iguais(resumo([base({ itens: [{ quantidade: 10, custoUnitario: 100 }], custoForaDoInvestido: true })]),
    { total: 0, temCusto: false, semCusto: 0 }, 'valor investido: processo marcado "não considerar" fica fora, sem aviso');
  iguais(resumo([base({ itens: [{ quantidade: 10, custoUnitario: 100 }, { quantidade: 4 }] })]),
    { total: 1000, temCusto: true, semCusto: 1 }, 'valor investido: processo com item sem custo soma o que tem e entra no aviso');
  iguais(resumo([base({ itens: [{ quantidade: 10 }], custoTotal: 5000 })]),
    { total: 5000, temCusto: true, semCusto: 0 }, 'valor investido: processo antigo com custo total segue contando, sem aviso');
  iguais(resumo([base({ itens: [{ quantidade: 10, custoUnitario: 100 }] }), base({ armazem: 'RF', itens: [{ quantidade: 1, custoUnitario: 50 }] })], 'RF'),
    { total: 50, temCusto: true, semCusto: 0 }, 'valor investido: por armazém só soma os processos dele');
});

grupo('acesso: sistemas disponíveis e chave do Torun (Varejo)', () => {
  const sistemas = (o) => {
    const { run } = contexto(Object.assign({ currentUserIsAdmin: false, crmRepresentante: null, currentUserRole: '' }, o));
    run(funcao('semvenda.js', 'portalNoLugarDoVarejo') + '\n' + funcao('semvenda.js', 'sistemasDisponiveis'));
    return run('sistemasDisponiveis()');
  };
  const base = { temAcessoVarejo: () => true, temAcessoSemVenda: () => false, crmSistemasVisiveis: () => [] };
  iguais(sistemas(base), ['varejo'], 'sistemas: quem só tem o Torun vê só o Torun');
  iguais(sistemas(Object.assign({}, base, { temAcessoSemVenda: () => true, crmSistemasVisiveis: () => ['atacado', 'encomenda'] })),
    ['varejo', 'semvenda', 'encomenda', 'atacado'], 'sistemas: com tudo liberado, a ordem dos cartões é Torun, Sem Venda, Encomenda, Atacado');
  iguais(sistemas(Object.assign({}, base, { temAcessoVarejo: () => false, crmSistemasVisiveis: () => ['atacado'] })),
    ['atacado'], 'sistemas: com o Torun desligado o cartão do Varejo some');
  iguais(sistemas(Object.assign({}, base, { temAcessoVarejo: () => false, temAcessoSemVenda: () => true, crmSistemasVisiveis: () => ['encomenda'] })),
    ['semvenda', 'encomenda'], 'sistemas: sem o Torun, ficam os outros sistemas da pessoa');
  iguais(sistemas(Object.assign({}, base, { temAcessoVarejo: () => false })),
    ['varejo'], 'sistemas: sem nenhum sistema liberado não deixa a pessoa numa tela vazia (volta ao Torun)');
  iguais(sistemas(Object.assign({}, base, { crmRepresentante: 'Ricardo', crmSistemasVisiveis: () => ['atacado'] })),
    ['atacado'], 'sistemas: login de representante abre só o sistema dele');
});

grupo('sub-representantes da venda', () => {
  const { run } = contexto();
  run('const APELIDOS_VENDEDOR = { "fran": "franciane" };\n' + funcao('app.js', 'chaveNomeVendedor'));
  run(['subsDaVenda', 'participantesVenda', 'comissaoTotalVenda', 'mesmoNomeRep', 'vendaTemRepresentante', 'participacaoDe',
    'linhasPorRepresentante', 'textoRepresentantes', 'valorSubDe'].map(n => funcao('app.js', n)).join('\n'));
  const venda = 'const venda = { vendedor: "Marcos Teixeira", comissaoPercentual: 2.5, comissao: 1300, valorVenda: 52000,' +
    ' subRepresentantes: [{ nome: "Ana Paula Reis", pct: 0.5, valor: 260 }] };' +
    'const antiga = { vendedor: "Rogério Lima", comissaoPercentual: 3, comissao: 552, valorVenda: 18400 };';
  run('let liderPorVenda = new Map();');
  run(venda);
  iguais(run('[mesmoNomeRep("Fran","FRANCIANE"), mesmoNomeRep("ROGÉRIO","Rogerio"), mesmoNomeRep("Alessandro","ALESSANDRO MARCHETTI")]'),
    [true, true, false], 'nomes: Fran = FRANCIANE, acento/caixa não separam, Alessandro ≠ Alessandro Marchetti');
  iguais(run('subsDaVenda(antiga)'), [], 'sub: venda antiga (sem a coluna) não tem sub-representante');
  run('liderPorVenda.set("v1", { nome: "Márcio", pct: 1.5, valor: 780, lider: true }); const comLider = { id: "v1", vendedor: "Ana", subRepresentantes: [] };');
  iguais(run('subsDaVenda(comLider).map(s => s.nome + ":" + s.valor)'), ["Márcio:780"], 'sub: a comissão do líder vem da tabela à parte e entra na venda');
  iguais(run('comissaoTotalVenda(antiga)'), 552, 'sub: venda antiga mantém a comissão que já tinha');
  iguais(run('comissaoTotalVenda(venda)'), 1560, 'sub: comissão total soma principal e sub');
  iguais(run('participantesVenda(venda).map(p => [p.nome, p.comissao, p.principal])'),
    [['Marcos Teixeira', 1300, true], ['Ana Paula Reis', 260, false]], 'sub: principal vem primeiro, cada um com a sua comissão');
  iguais(run('vendaTemRepresentante(venda, " ana paula reis ")'), true, 'sub: acha o sub sem diferenciar maiúscula nem espaço');
  iguais(run('vendaTemRepresentante(venda, "Rogério Lima")'), false, 'sub: quem não está na venda não aparece');
  iguais(run('vendaTemRepresentante(antiga, "")'), false, 'sub: nome vazio nunca casa');
  iguais(run('participacaoDe(venda, "Ana Paula Reis").comissao'), 260, 'sub: a parte do sub é só a dele');
  iguais(run('participacaoDe(venda, "Ninguém")'), null, 'sub: quem não participa não tem parte');
  iguais(run('textoRepresentantes(venda)'), 'Marcos Teixeira + Ana Paula Reis', 'sub: texto da busca lista os dois');
  iguais(run('textoRepresentantes(antiga)'), 'Rogério Lima', 'sub: venda comum mostra só o representante');
  iguais(run('linhasPorRepresentante([venda, antiga]).map(l => [l.nome, l.comissao])'),
    [['Marcos Teixeira', 1300], ['Ana Paula Reis', 260], ['Rogério Lima', 552]], 'sub: uma linha por representante em cada venda');
  iguais(run('linhasPorRepresentante([{ vendedor: "", comissao: 0, comissaoPercentual: 0 }]).map(l => l.nome)'),
    ['(sem representante)'], 'sub: venda sem representante cai em "(sem representante)"');
  iguais(run('valorSubDe(52000, 0.5)'), 260, 'sub: 0,5% de 52.000 = 260');
  iguais(run('valorSubDe(1000, 0.333)'), 3.33, 'sub: arredonda em centavos');
});

grupo('Sem Venda: Controle de Estoque (estoque baixo abaixo de 300)', () => {
  const { run } = contexto();
  run('const svState = { produtos: [], previsoes: [], reservas: [] };\n' + ['svStatusChegou', 'svCalcularEstoque', 'svStatusEstoque', 'svListaEstoque', 'svEstoqueBaixos']
    .map(n => funcao('semvenda.js', n)).join('\n') + '\nconst SV_ESTOQUE_BAIXO_LIMITE = 300; const SV_ESTOQUE_ATENCAO_MARGEM = 100;');
  const status = (n) => run('svStatusEstoque(' + n + ')');
  iguais([0, -5, 1, 299, 300, 399, 400].map(status), ['esgotado', 'esgotado', 'baixo', 'baixo', 'atencao', 'atencao', 'normal'],
    'status: 0 ou menos = esgotado; abaixo de 300 = baixo; 300 a 399 = atenção; 400 ou mais = normal');

  const lista = (dados) => { run('Object.assign(svState, ' + JSON.stringify(dados) + ')'); return run('svListaEstoque()'); };
  const prev = (id, status, armazem, itens) => ({ id, numeroProcesso: 'P' + id, status, armazem, itens });
  const prod = (codigo) => ({ codigo, medida: '295/80R22.5', marca: 'X', categoria: 'CARGAS_TBR' });
  const r1 = lista({
    produtos: [prod('A'), prod('B'), prod('C')],
    previsoes: [prev('1', 'FINALIZADO', 'Nguedes', [{ codigo: 'A', quantidade: 200 }, { codigo: 'B', quantidade: 500 }]),
      prev('2', 'FATURADO', 'ZF', [{ codigo: 'A', quantidade: 150 }]),
      prev('3', 'PROCESSO EM AGUA', '', [{ codigo: 'C', quantidade: 800 }])],
    reservas: [{ codigo: 'A', situacao: 'ATIVA', previsaoId: null, armazem: 'Nguedes', quantidade: 20 },
      { codigo: 'A', situacao: 'VENDIDA', previsaoId: null, armazem: 'ZF', quantidade: 10 },
      { codigo: 'A', situacao: 'CANCELADA', previsaoId: null, armazem: 'ZF', quantidade: 999 }]
  });
  const a = r1.find(r => r.codigo === 'A'), b = r1.find(r => r.codigo === 'B'), c = r1.find(r => r.codigo === 'C');
  iguais([a.chegou, a.saidas, a.saldo], [350, 30, 320], 'estoque: soma os armazéns, reservado + vendido saem, cancelada não conta');
  iguais(a.armazens, ['Nguedes', 'ZF'], 'estoque: lista os armazéns onde o produto chegou');
  iguais(a.status, 'atencao', 'estoque: 320 un. no total (200 em um armazém e 150 em outro) não é baixo');
  iguais([b.saldo, b.status], [500, 'normal'], 'estoque: 500 un. = normal');
  iguais([c.chegou, c.aCaminho, c.status], [0, 800, 'sementrada'], 'estoque: produto sem entrada mostra o que está a caminho e não vira "esgotado"');
  iguais(run('svEstoqueBaixos(svListaEstoque())').map(r => r.codigo), [], 'estoque baixo: só produtos que já tiveram entrada e estão abaixo de 300');
});

/* ================================================================ ANÁLISE DE CRÉDITO DO PEDIDO ================================================================ */
grupo('crédito: pedido de boleto acima do disponível vai para análise (portal do representante)', () => {
  const { run } = contexto({ formatDateBR: (d) => d, formatMoney: (n) => 'R$ ' + n });
  run('let creditoSolicDisponivel = false;\n' + funcao('pedido-representante.js', 'avisoAnaliseCreditoRep') + '\n' + funcao('pedido-representante.js', 'avaliarCreditoBoletoRep'));
  const av = (d, total) => run('avaliarCreditoBoletoRep(' + JSON.stringify(d) + ',' + total + ')');
  const meu = { meu_cliente: true, sem_limite: false, vencida: false, limite: 50000, disponivel: 12000, validade: '2027-06-30' };
  iguais(av(meu, 10000), null, 'crédito: dentro do disponível passa direto');
  iguais(av(meu, 20000).motivo + '/' + av(meu, 20000).bloqueia, 'acima/false', 'crédito: acima do disponível NÃO bloqueia, vai para análise');
  iguais(av(meu, 20000).selo, 'Vai para análise', 'crédito: selo do pedido acima do disponível');
  iguais(av(Object.assign({}, meu, { sem_limite: true }), 100).bloqueia, true, 'crédito: sem limite liberado continua barrando');
  iguais(av(Object.assign({}, meu, { vencida: true }), 100).bloqueia, true, 'crédito: análise vencida continua barrando');
  iguais(av({ meu_cliente: false, sem_limite: false, vencida: false, acima: true }, 20000).bloqueia, false, 'crédito: cliente de outro representante, acima, também vai para análise');
  iguais(av({ meu_cliente: false, sem_limite: false, vencida: false, acima: false }, 20000), null, 'crédito: cliente de outro representante, dentro do limite, passa');
});

grupo('crédito: pedido negado devolve o valor ao limite (escritório)', () => {
  const { run } = contexto();
  run(ler('pagamento-dividido.js'));
  run(funcao('app.js', 'soDigitosSemZeros') + '\n' + funcao('app.js', 'pedidosBoletoNaoFaturadosDoCliente'));
  const ped = (extra) => Object.assign({ cancelado: false, etapa: 'ANALISE_CREDITO', formaPagamento: 'BOLETO', numeroNF: '', numeroPedido: '1', itens: [{ valorTotal: 1000 }] }, extra);
  const soma = (lista) => run('pedidosBoletoNaoFaturadosDoCliente([],' + JSON.stringify(lista) + ')');
  iguais(soma([ped({})]), 1000, 'crédito: pedido em análise consome limite desde a entrada');
  iguais(soma([ped({ creditoStatus: 'em_analise' })]), 1000, 'crédito: pedido marcado em_analise consome limite');
  iguais(soma([ped({ creditoStatus: 'negado', etapa: 'ENTRADA' })]), 0, 'crédito: pedido negado NÃO consome limite');
  iguais(soma([ped({ creditoStatus: 'aprovado', etapa: 'AUTORIZACAO_GERENCIA' })]), 1000, 'crédito: pedido aprovado continua consumindo limite');
});

grupo('pedido com mais de uma forma de pagamento', () => {
  const { run } = contexto();
  run(ler('pagamento-dividido.js'));
  const boleto = (forma, divisao, total) => run('PagamentoDividido.valorBoleto(' + [forma, divisao, total].map(x => JSON.stringify(x)).join(',') + ')');
  const div = [{ forma_pagamento: 'PIX', valor: 600 }, { forma_pagamento: 'BOLETO', valor: 400 }];
  iguais(boleto('BOLETO', div, 1000), 400, 'pagamento: só a parte em boleto consome limite');
  iguais(boleto('BOLETO', div, 1500), 1500, 'pagamento: divisão que não fecha com o total conta o pedido inteiro');
  iguais(boleto('BOLETO', null, 1000), 1000, 'pagamento: forma única em boleto conta o total');
  iguais(boleto('PIX', null, 1000), 0, 'pagamento: PIX não consome limite');
});

grupo('CRM: papel Administrador (quem registra ligação, quem lança faturamento, telas)', () => {
  // monta o CRM com um papel e confere as decisões de acesso reais (crm.js e crm-faturamento.js)
  const montar = (papel, extra) => {
    const e = Object.assign({ admin: false, role: 'editor', carteira: false, telasCrm: null, telasSv: null }, extra || {});
    const { run } = contexto({ currentUserIsAdmin: e.admin, currentUserRole: e.role, currentUser: { id: 'eu' }, crmEhRepresentante: () => false });
    run('let crmPapel = ' + JSON.stringify(papel) + ', crmTemCarteira = ' + e.carteira + ', telasCrmLiberadas = ' + JSON.stringify(e.telasCrm) + ', telasSvLiberadas = ' + JSON.stringify(e.telasSv) + ';');
    run(funcao('crm.js', 'crmPapelEfetivo') + '\n' + linha('crm.js', 'function crmEhAdminCrm') + '\n' + linha('crm.js', 'function crmEhExecutivo') +
      '\n' + linha('crm.js', 'function crmPodeEscrever') + '\n' + linha('crm.js', 'function crmGestaoComCarteira') + '\n' + linha('crm.js', 'const crmMeuId') +
      '\n' + linha('crm.js', 'function crmEhMinha') + '\n' + linha('crm.js', 'function crmPodeLigarPara') + '\n' + funcao('crm.js', 'telaSvCrmLiberada') +
      '\n' + linha('crm-faturamento.js', 'function crmPodeLancarFaturamento'));
    return {
      efetivo: () => run('crmPapelEfetivo()'),
      ehAdmin: () => run('crmEhAdminCrm()'),
      ligar: (executivoId) => run('crmPodeLigarPara(' + JSON.stringify({ cliente: 'X', executivoId }) + ')'),
      lancar: () => run('crmPodeLancarFaturamento()'),
      tela: (v) => run('telaSvCrmLiberada(' + JSON.stringify(v) + ')')
    };
  };
  // Administrador (papel marcado): conta como gestão e faz o que a gestão não faz
  const adm = montar('admin');
  iguais(adm.efetivo(), 'gestao', 'Administrador: conta como gestão nas regras da gestão');
  iguais(adm.ehAdmin(), true, 'Administrador: é reconhecido como Administrador do CRM');
  iguais(adm.ligar('outra-pessoa'), true, 'Administrador registra ligação em cliente de outro executivo');
  iguais(adm.ligar('eu'), true, 'Administrador registra ligação em cliente dele');
  iguais(adm.lancar(), true, 'Administrador lança faturamento e comissão');
  iguais(montar('admin', { role: 'viewer' }).ligar('outra-pessoa'), false, 'Administrador somente leitura (viewer) NÃO registra ligação');
  iguais(montar('admin', { role: 'viewer' }).lancar(), false, 'Administrador somente leitura (viewer) NÃO lança faturamento');
  iguais(montar('admin', { telasCrm: ['crm-hoje'] }).tela('crm-faturamento'), true, 'Administrador não tem telas do CRM escondidas (mesmo com lista restrita guardada)');
  iguais(montar('admin', { telasSv: ['sv-reservas'] }).tela('sv-estoque'), false, 'Administrador do CRM NÃO ganha telas do Sem Venda (só o CRM)');
  iguais(montar('admin', { carteira: true }).ligar('eu'), true, 'Administrador com carteira própria registra no cliente dele');
  // gestão: como era
  const ges = montar('gestao');
  iguais(ges.efetivo(), 'gestao', 'gestão: papel efetivo');
  iguais(ges.ehAdmin(), false, 'gestão: não é Administrador do CRM');
  iguais(ges.ligar('outra-pessoa'), false, 'gestão sem carteira própria NÃO registra ligação em cliente de outro');
  iguais(montar('gestao', { carteira: true }).ligar('eu'), true, 'gestão com carteira própria registra no cliente dela');
  iguais(montar('gestao', { carteira: true }).ligar('outra-pessoa'), false, 'gestão com carteira própria NÃO registra no cliente de outro');
  iguais(ges.lancar(), false, 'gestão NÃO lança faturamento');
  iguais(montar('gestao', { telasCrm: ['crm-hoje'] }).tela('crm-faturamento'), false, 'gestão continua com as telas restritas pela lista');
  // financeiro e executivo: como era
  iguais(montar('financeiro').lancar(), true, 'financeiro lança faturamento');
  iguais(montar('financeiro').ligar('eu'), false, 'financeiro NÃO registra ligação');
  iguais(montar('executivo').ligar('eu'), true, 'executivo registra ligação nos clientes dele');
  iguais(montar('executivo').lancar(), false, 'executivo NÃO lança faturamento');
  // administrador geral (chave is_admin) sem papel marcado: continua como gestão, sem poderes novos
  const geral = montar(null, { admin: true });
  iguais(geral.efetivo(), 'gestao', 'administrador geral sem papel: conta como gestão');
  iguais(geral.ehAdmin(), false, 'administrador geral sem papel NÃO é Administrador do CRM até marcar o cartão');
  iguais(geral.lancar(), false, 'administrador geral sem papel NÃO lança faturamento');
  iguais(geral.ligar('outra-pessoa'), false, 'administrador geral sem papel NÃO registra ligação em cliente de outro');
  iguais(montar('executivo', { admin: true }).efetivo(), 'executivo', 'administrador geral com papel executivo marcado age como executivo (teste)');
  iguais(montar(null).efetivo(), null, 'sem papel e sem chave de administrador: sem acesso ao CRM');
});

/* ---------------- resultado ---------------- */
console.log('\n' + (total - falhas) + ' de ' + total + ' conferências passaram.');
if (falhas) {
  console.log('\n' + falhas + ' FALHARAM:\n');
  falhasLista.forEach(f => console.log(' ✗ ' + f + '\n'));
  process.exit(1);
}
console.log('Tudo certo.');
