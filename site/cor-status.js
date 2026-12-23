/* Cor de um status do Estoque Previsto. A coluna "cor" de listas_opcoes guarda o nome de uma cor da paleta (cinza,
   laranja, ...) ou um código "#RRGGBB" escolhido no seletor (Administração > Listas e opções). Aqui ficam as contas que,
   a partir do código, tiram o fundo claro e o texto escuro do título da coluna. Usado pelo sistema (app.js) e pelo
   portal do representante (pedido-representante.js): carrega antes dos dois. */

// "#abc123" ou "abc123" vira "#ABC123"; o que não for um código de 6 dígitos vira ""
function corStatusHex(v) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(v || "").trim());
  return m ? "#" + m[1].toUpperCase() : "";
}

function corStatusRgb(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
function corStatusDeRgb(rgb) { return "#" + rgb.map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase(); }

// contraste entre duas cores, de 1 (iguais) a 21 (preto no branco)
function corStatusContraste(a, b) {
  const luz = rgb => rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((soma, v, i) => soma + v * [0.2126, 0.7152, 0.0722][i], 0);
  const x = luz(a), y = luz(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// fundo = 14% da cor sobre branco; texto = a própria cor escurecida até ficar legível nesse fundo (contraste 4,5 ou mais),
// para o título continuar legível mesmo com amarelo ou cinza claro
function corStatusDerivar(hex) {
  const base = corStatusRgb(hex);
  const pale = base.map(v => Math.round(v * 0.14 + 255 * 0.86));
  let deep = base.map(v => Math.floor(v * 0.8));
  while (corStatusContraste(deep, pale) < 4.5) deep = deep.map(v => Math.floor(v * 0.9));
  return { accent: hex, deep: corStatusDeRgb(deep), pale: corStatusDeRgb(pale) };
}

// "cor" como veio do banco -> { accent, deep, pale, badge }; os nomes vêm da paleta de quem chama, o código é calculado
function corStatusDe(cor, paleta) {
  if (Object.prototype.hasOwnProperty.call(paleta, cor)) return paleta[cor];
  const hex = corStatusHex(cor);
  return hex ? Object.assign(corStatusDerivar(hex), { badge: "st-cor" }) : paleta.cinza;
}
