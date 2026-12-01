/* Transferir um processo do Estoque Previsto entre Varejo (previsoes) e Sem Venda (sv_previsoes).
   Só vale para processo que AINDA NÃO CHEGOU. A troca em si roda no banco, numa transação só
   (sql/transferir_processo_varejo_sem_venda.sql: transferir_processo_para_sem_venda / _para_varejo); aqui fica o botão,
   a janela de confirmação (mostra o que vai acontecer, avisa o que se perde e pede o motivo) e a atualização das telas.
   Carrega DEPOIS do semvenda.js e ANTES do app.js; usa funções dos dois em tempo de execução. */

// Os dois sistemas usam a mesma lista de status (exceto FATURADO, que só existe no Sem Venda), então o status do
// processo vai junto; a pessoa ainda pode trocar na janela.

// Aviso da ficha: de onde o processo veio, quando, quem transferiu e o motivo (coluna `transferencia`, gravada pelo banco).
function transfAvisoHtml(p) {
  const t = p && p.transferencia;
  if (!t || typeof t !== "object") return "";
  const origem = t.de === "sem_venda" ? "Sem Venda" : "Varejo";
  let quando = "";
  if (t.em) { const d = new Date(t.em); if (!isNaN(d)) quando = " em " + d.toLocaleDateString("pt-BR"); }
  const quem = t.por ? " por " + escapeHtml(t.por) : "";
  return `<div class="transf-ficha"><span class="transf-ficha-ic" aria-hidden="true">⇄</span><div>
    <b>Transferido do ${origem}${quando}${quem}</b>
    <div class="transf-ficha-motivo">Motivo: ${escapeHtml(t.motivo || "não informado")}</div></div></div>`;
}

let transfContexto = null; // { sentido: "varejo" | "sv", id }

function transfPodeTransferir() {
  return podeEditarPrevisoes() && svPodeEditarPrevisto() && temAcessoSemVenda();
}

function transfFinalizado(sentido, p) {
  return sentido === "varejo" ? p.status === "FINALIZADO" : svStatusChegou(p.status);
}

// Botão da janela do processo (chamado por cada janela ao abrir): some pra quem não pode; desabilitado se finalizado.
function transfAtualizarBotao(sentido, p) {
  const btn = document.getElementById(sentido === "varejo" ? "prevDetalheTransferir" : "svPrevDetalheTransferir");
  if (!btn) return;
  btn.style.display = transfPodeTransferir() ? "" : "none";
  const finalizado = transfFinalizado(sentido, p);
  btn.disabled = finalizado;
  btn.title = finalizado ? "Processo finalizado não pode ser transferido." : "";
}

function transfMaiuscula(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function transfEsc(s) { return escapeHtml(String(s === null || s === undefined ? "" : s)); }

function transfTabelaMedidas(itens, getProd) {
  const total = itens.reduce((a, it) => a + (Number(it.quantidade) || 0), 0);
  return `<table class="prev-detalhe-tabela">
    <thead><tr><th style="width:20%;">Código</th><th>Medida</th><th class="num" style="width:14%;">Qtd.</th></tr></thead>
    <tbody>
      ${itens.map(it => { const prod = getProd(it.codigo); return `<tr><td class="mono">${transfEsc(it.codigo)}</td><td class="medida-txt">${transfEsc(prod ? prod.medida : "(produto removido)")}</td><td class="num mono">${fmt(it.quantidade)}</td></tr>`; }).join("")}
      <tr class="total"><td colspan="2">Total do processo</td><td class="num mono">${fmt(total)}</td></tr>
    </tbody></table>`;
}

function transfOpcoes(sel, lista, escolhido, vazio) {
  sel.innerHTML = (vazio ? `<option value="">${transfEsc(vazio)}</option>` : "") + lista.map(v => `<option value="${escapeAttr(v)}">${transfEsc(v)}</option>`).join("");
  sel.value = escolhido && lista.includes(escolhido) ? escolhido : (vazio ? "" : lista[0]);
}

async function transfAbrir(sentido, id) {
  if (!transfPodeTransferir()) { toast("Você não tem permissão para transferir processos."); return; }
  const paraSV = sentido === "varejo";
  let p = paraSV ? state.previsoes.find(x => x.id === id) : svState.previsoes.find(x => x.id === id);
  if (!p) return;
  if (transfFinalizado(sentido, p)) { toast("Processo finalizado não pode ser transferido."); return; }
  // dados do Sem Venda atualizados na hora: a conferência de reservas e de número repetido precisa do que está valendo agora
  if (!(await svCarregarDados(true))) return;
  if (!paraSV) {
    p = svState.previsoes.find(x => x.id === id);
    if (!p) { toast("O processo não existe mais no Sem Venda. Atualize a página."); return; }
    if (transfFinalizado(sentido, p)) { toast("Processo finalizado não pode ser transferido."); return; }
  }

  const bloqueios = [];
  let perdas = "";
  if (paraSV) {
    if (svState.previsoes.some(x => x.numeroProcesso === p.numeroProcesso)) bloqueios.push(`O Sem Venda já tem um processo com o número ${p.numeroProcesso}.`);
    const movs = state.movimentos.filter(m => m.processo && m.processo === p.numeroProcesso).length;
    if (movs) bloqueios.push(`O processo já tem ${movs} movimentação(ões) de estoque no Varejo com esse número. Finalize o processo ou acerte as entradas antes de transferir.`);
    const semCadastro = p.itens.filter(it => it.codigo && !getProduto(it.codigo) && !svGetProduto(it.codigo)).map(it => it.codigo);
    if (semCadastro.length) bloqueios.push(`Produto(s) sem cadastro no Varejo e no Sem Venda: ${semCadastro.join(", ")}.`);
    const perde = [];
    if (p.representantes && p.representantes.length) perde.push(`os representantes (${p.representantes.join(", ")})`);
    if (p.quantidadeContainers) perde.push(`a quantidade de contêineres (${p.quantidadeContainers})`);
    if (perde.length) perdas = transfMaiuscula(`${perde.join(" e ")} do Varejo não existem no Sem Venda e se perdem na transferência.`);
  } else {
    const ligadas = svState.reservas.filter(r => r.previsaoId === p.id);
    const ativas = ligadas.filter(r => r.situacao !== "CANCELADA");
    const canceladas = ligadas.filter(r => r.situacao === "CANCELADA");
    const pedidos = [...new Set(ativas.map(r => r.numeroPedido).filter(n => n !== null && n !== undefined))].sort((a, b) => a - b);
    if (ativas.length) bloqueios.push(`${ativas.length} reserva(s) ou venda(s) ligada(s) a este processo${pedidos.length ? ` (pedidos ${pedidos.map(n => "#" + n).join(", ")})` : ""}. Cancele as reservas ou desfaça as vendas e tente de novo.`);
    if (canceladas.length) bloqueios.push(`${canceladas.length} reserva(s) cancelada(s) ainda ligada(s) a este processo: elas impedem a transferência. Exclua essas reservas canceladas antes.`);
    if (state.previsoes.some(x => x.numeroProcesso === p.numeroProcesso)) bloqueios.push(`O Varejo já tem um processo com o número ${p.numeroProcesso}.`);
    const semCadastro = p.itens.filter(it => it.codigo && !svGetProduto(it.codigo) && !getProduto(it.codigo)).map(it => it.codigo);
    if (semCadastro.length) bloqueios.push(`Produto(s) sem cadastro no Sem Venda e no Varejo: ${semCadastro.join(", ")}.`);
    const perde = [];
    if (p.armazem) perde.push(`o armazém (${svNomeArmazem(p.armazem)})`);
    const custo = svCustoDoProcesso(p);
    if (custo.temCusto) perde.push(`o custo (${formatMoney(custo.total)})`);
    if (perde.length) perdas = transfMaiuscula(`${perde.join(" e ")} informado(s) no Sem Venda não existem no Varejo e se perdem na transferência.`);
  }

  transfContexto = { sentido, id };
  document.getElementById("transfProcTitulo").textContent = `Transferir processo ${p.numeroProcesso}`;
  document.getElementById("transfProcSub").innerHTML = paraSV
    ? `Processo que <b>ainda não chegou</b>. Ele sai do Estoque Previsto do Varejo e passa para o do Sem Venda, com os mesmos itens.`
    : `Processo que <b>ainda não chegou</b>. Ele sai do Estoque Previsto do Sem Venda e passa para o do Varejo, com os mesmos itens.`;
  document.getElementById("transfProcFluxo").innerHTML = `<span>${paraSV ? "Varejo" : "Sem Venda"}</span><span class="transf-seta">→</span><span>${paraSV ? "Sem Venda" : "Varejo"}</span><small>não mexe em saldo</small>`;
  document.getElementById("transfProcMedidas").innerHTML = p.itens.length ? transfTabelaMedidas(p.itens, paraSV ? getProduto : svGetProduto) : `<div class="prev-detalhe-obs">Nenhuma medida cadastrada.</div>`;

  const campoArm = document.getElementById("transfProcArmazemCampo");
  campoArm.style.display = paraSV ? "" : "none";
  if (paraSV) transfOpcoes(document.getElementById("transfProcArmazem"), SV_ARMAZENS, "", "Escolha o armazém");
  document.getElementById("transfProcDestinoNome").textContent = paraSV ? "Sem Venda" : "Varejo";
  const statusDestino = paraSV ? SV_PREVISTO_STATUS.filter(s => !svStatusChegou(s)) : PREVISTO_STATUS.filter(s => s !== "FINALIZADO");
  transfOpcoes(document.getElementById("transfProcStatus"), statusDestino, p.status);

  const avPerdas = document.getElementById("transfProcPerdas");
  avPerdas.style.display = perdas ? "" : "none";
  avPerdas.textContent = perdas;
  const avBloq = document.getElementById("transfProcBloqueio");
  avBloq.style.display = bloqueios.length ? "" : "none";
  avBloq.innerHTML = bloqueios.length ? `<b>Não dá para transferir agora.</b><ul>${bloqueios.map(b => `<li>${transfEsc(b)}</li>`).join("")}</ul>` : "";
  document.getElementById("transfProcEfeitos").innerHTML = paraSV
    ? `<li>O processo <b>deixa de existir no Varejo</b> e passa a existir no Sem Venda.</li><li>Produtos que o Sem Venda ainda não tem são cadastrados lá (cópia do Varejo).</li><li>Fica registrado no histórico, com o seu nome e o motivo.</li>`
    : `<li>O processo <b>deixa de existir no Sem Venda</b> e passa a existir no Varejo.</li><li>Produtos que o Varejo ainda não tem são cadastrados lá (cópia do Sem Venda).</li><li>Fica registrado no histórico, com o seu nome e o motivo.</li>`;

  const motivo = document.getElementById("transfProcMotivo");
  motivo.value = "";
  motivo.disabled = bloqueios.length > 0;
  document.getElementById("transfProcErro").style.display = "none";
  const ok = document.getElementById("transfProcOk");
  ok.disabled = bloqueios.length > 0;
  ok.textContent = "Transferir processo";
  document.getElementById("transfProcOverlay").classList.add("show");
}

function transfFechar() {
  document.getElementById("transfProcOverlay").classList.remove("show");
  transfContexto = null;
}

function transfMostrarErro(msg) {
  const e = document.getElementById("transfProcErro");
  e.textContent = msg;
  e.style.display = "block";
}

async function transfConfirmar() {
  if (!transfContexto) return;
  const { sentido, id } = transfContexto;
  const paraSV = sentido === "varejo";
  const motivo = document.getElementById("transfProcMotivo").value.trim();
  const armazem = paraSV ? document.getElementById("transfProcArmazem").value : null;
  const status = document.getElementById("transfProcStatus").value;
  if (paraSV && !armazem) { transfMostrarErro("Escolha o armazém no Sem Venda."); return; }
  if (!motivo) { transfMostrarErro("Informe o motivo para continuar."); return; }
  if (!/[a-zA-ZÀ-ÖØ-öø-ÿ]/.test(motivo)) { transfMostrarErro("O motivo não pode ser só números — descreva o que aconteceu."); return; }

  const ok = document.getElementById("transfProcOk");
  ok.disabled = true;
  ok.textContent = "Transferindo...";
  document.getElementById("transfProcErro").style.display = "none";
  const { data, error } = paraSV
    ? await sb.rpc("transferir_processo_para_sem_venda", { p_id: id, p_armazem: armazem, p_status: status, p_motivo: motivo })
    : await sb.rpc("transferir_processo_para_varejo", { p_id: id, p_status: status, p_motivo: motivo });
  if (error) {
    ok.disabled = false;
    ok.textContent = "Transferir processo";
    transfMostrarErro(error.message || "Não foi possível transferir o processo.");
    return;
  }

  transfFechar();
  const numero = data && data.numero_processo ? data.numero_processo : "";
  try {
    if (paraSV) {
      state.previsoes = state.previsoes.filter(x => x.id !== id);
      if (typeof renderPrevistos === "function") renderPrevistos();
      await svCarregarDados(true); // traz o processo novo e os produtos copiados
      svRenderPrevistos();
    } else {
      svState.previsoes = svState.previsoes.filter(x => x.id !== id);
      svRenderPrevistos();
      const { data: nova } = await sb.from("previsoes").select("*").eq("id", data.novo_id).maybeSingle();
      if (nova && !state.previsoes.some(x => x.id === nova.id)) state.previsoes.push(previstoFromRow(nova));
      if (data.produtos_cadastrados > 0) {
        const { data: prods } = await sb.from("produtos").select("*").in("codigo", (nova && nova.itens ? nova.itens : []).map(it => it.codigo).filter(Boolean));
        (prods || []).forEach(r => { if (!state.produtos.some(x => x.codigo === r.codigo)) state.produtos.push(produtoFromRow(r)); });
      }
      renderPrevistos();
    }
  } catch (e) {
    console.error("Transferência feita, mas a tela não atualizou:", e);
    toast("Processo transferido, mas a tela não atualizou sozinha. Recarregue a página.");
    return;
  }
  toast(`Processo ${numero} transferido para ${paraSV ? "o Sem Venda" : "o Varejo"}.`);
}

function initTransferirProcesso() {
  const cancelar = document.getElementById("transfProcCancelar");
  if (!cancelar) return;
  cancelar.addEventListener("click", transfFechar);
  document.getElementById("transfProcOverlay").addEventListener("click", (e) => { if (e.target.id === "transfProcOverlay") transfFechar(); });
  document.getElementById("transfProcOk").addEventListener("click", transfConfirmar);
  document.getElementById("prevDetalheTransferir").addEventListener("click", () => {
    const id = prevDetalheId;
    fecharPrevistoDetalhe();
    if (id) transfAbrir("varejo", id);
  });
  document.getElementById("svPrevDetalheTransferir").addEventListener("click", () => {
    const id = svPrevDetalheId;
    svFecharPrevistoDetalhe();
    if (id) transfAbrir("sv", id);
  });
}
