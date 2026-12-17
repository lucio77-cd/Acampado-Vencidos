// Calendário de vencimentos: funções puras (sem Firebase, sem DOM), fáceis de testar.
import {
  esc, hojeISO, dataMaisDiasISO, dataValidaISO, corValida, corPadraoSetor
} from "./util.js";

const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const INICIAIS = ["D", "S", "T", "Q", "Q", "S", "S"];

function dataDe(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d);
}

export const ATRASADOS = "atrasados";

function corSegura(mapa, setor) {
  const c = mapa && mapa[setor];
  return corValida(c) ? c.toLowerCase() : corPadraoSetor(setor);
}

// Proporção de produtos por setor, em porcentagem inteira (soma sempre 100).
// Ordem: mais produtos primeiro, depois por nome.
export function proporcoes(itens, mapaCores) {
  const contagem = new Map();
  for (const l of itens) {
    const s = l.setorNome || "Sem setor";
    contagem.set(s, (contagem.get(s) || 0) + 1);
  }
  const total = itens.length;
  if (!total) return [];
  const lista = [...contagem].map(([setor, n]) => {
    const exato = (n * 100) / total;
    return { setor, n, pct: Math.floor(exato), resto: exato - Math.floor(exato), cor: corSegura(mapaCores, setor) };
  });
  // Maior resto: distribui os pontos que faltam para fechar 100
  let faltam = 100 - lista.reduce((s, x) => s + x.pct, 0);
  [...lista].sort((a, b) => b.resto - a.resto || b.n - a.n || a.setor.localeCompare(b.setor, "pt-BR"))
    .forEach((x) => { if (faltam > 0) { x.pct++; faltam--; } });
  return lista
    .sort((a, b) => b.n - a.n || a.setor.localeCompare(b.setor, "pt-BR"))
    .map(({ setor, n, pct, cor }) => ({ setor, n, pct, cor }));
}

// Agrupa pendentes por dia de vencimento: os próximos nDias (hoje incluído) e os atrasados.
export function agruparPendentes(pendentes, nDias, hoje = hojeISO()) {
  const dias = [];
  const porDia = new Map();
  for (let i = 0; i < nDias; i++) {
    const d = new Date(dataDe(hoje));
    d.setDate(d.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const g = { iso, itens: [] };
    dias.push(g);
    porDia.set(iso, g);
  }
  const atrasados = [];
  for (const l of pendentes) {
    if (!dataValidaISO(l.validade)) continue;
    if (l.validade < hoje) atrasados.push(l);
    else if (porDia.has(l.validade)) porDia.get(l.validade).itens.push(l);
  }
  return { dias, atrasados };
}

export function diaSemana(iso) {
  return dataDe(iso).getDay();
}

export function tituloDia(iso) {
  const [, m, d] = iso.split("-");
  return `${DIAS_SEMANA[diaSemana(iso)]}, ${d}/${m}`;
}

const rotuloProdutos = (n) => `${n} ${n === 1 ? "produto" : "produtos"}`;

function bandas(props) {
  return props.map((p) =>
    `<i class="banda" style="flex:${p.n};background:${p.cor}">${p.pct >= 18 ? p.pct + "%" : ""}</i>`
  ).join("");
}

const semCiencia = (itens) => itens.filter((l) => !l.cienteEm).length;

// Ponto vermelho no quadrado: ainda há produto que o gerente não confirmou que viu.
const pontoCiencia = (itens) =>
  semCiencia(itens) ? '<span class="ponto-ciencia" title="Há produto sem ciência"></span>' : "";

function rotuloAria(titulo, itens, props) {
  const sem = semCiencia(itens);
  return `${titulo}: ${rotuloProdutos(itens.length)}${sem ? `, ${sem} sem ciência` : ""}. ` +
    props.map((p) => `${p.setor} ${p.pct}%`).join(", ");
}

// Grade do calendário (cabeçalho dos dias da semana, deslocamento do primeiro dia, quadrados).
export function htmlCalendario(grupos, mapaCores, { selecionado = "", hoje = hojeISO() } = {}) {
  const { dias, atrasados } = grupos;
  let html = "";

  if (atrasados.length) {
    const props = proporcoes(atrasados, mapaCores);
    html += `<button type="button" class="dia atrasados ${selecionado === ATRASADOS ? "sel" : ""}" data-dia="${ATRASADOS}"
        aria-label="${esc(rotuloAria("Já vencidos", atrasados, props))}">
        <span class="num-dia">Vencidos</span><span class="qtd-dia">${atrasados.length}</span>${pontoCiencia(atrasados)}
        <span class="bandas">${bandas(props)}</span></button>`;
  }

  html += '<div class="semana" aria-hidden="true">' + INICIAIS.map((c) => `<span>${c}</span>`).join("") + "</div>";
  html += '<div class="grade">';
  const desloc = dias.length ? diaSemana(dias[0].iso) : 0;
  for (let i = 0; i < desloc; i++) html += '<div class="dia vago" aria-hidden="true"></div>';

  for (const { iso, itens } of dias) {
    const [, m, d] = iso.split("-");
    const cls = ["dia", iso === hoje ? "hoje" : "", iso === selecionado ? "sel" : ""].filter(Boolean).join(" ");
    const rotuloDia = d + (d === "01" || iso === dias[0].iso ? "/" + m : "");
    if (!itens.length) {
      html += `<div class="${cls} vazio-dia" aria-label="${esc(tituloDia(iso))}: nenhum produto"><span class="num-dia">${rotuloDia}</span></div>`;
      continue;
    }
    const props = proporcoes(itens, mapaCores);
    html += `<button type="button" class="${cls}" data-dia="${iso}" aria-label="${esc(rotuloAria(tituloDia(iso), itens, props))}">
        <span class="num-dia">${rotuloDia}</span><span class="qtd-dia">${itens.length}</span>${pontoCiencia(itens)}
        <span class="bandas">${bandas(props)}</span></button>`;
  }
  return html + "</div>";
}

// Legenda: só os setores que aparecem no calendário.
export function htmlLegenda(nomes, mapaCores) {
  return nomes.map((n) =>
    `<span class="chip-setor"><i style="background:${corSegura(mapaCores, n)}"></i>${esc(n)}</span>`
  ).join("");
}

// Lista de produtos do dia (ou dos vencidos). Cada produto leva à página do produto.
export function htmlDetalheDia(chave, grupos, mapaCores) {
  const itens = chave === ATRASADOS
    ? grupos.atrasados
    : (grupos.dias.find((g) => g.iso === chave) || { itens: [] }).itens;
  const titulo = chave === ATRASADOS ? "Já vencidos" : tituloDia(chave);
  if (!itens.length) {
    return `<h3>${esc(titulo)}</h3><p class="meta">Nenhum produto pendente nesse dia.</p>`;
  }
  const props = proporcoes(itens, mapaCores);
  const ordenados = [...itens].sort((a, b) =>
    String(a.validade).localeCompare(String(b.validade)) ||
    String(a.produtoNome).localeCompare(String(b.produtoNome), "pt-BR"));
  return `
    <h3>${esc(titulo)} — ${rotuloProdutos(itens.length)}</h3>
    <div class="chips">${props.map((p) =>
      `<span class="chip-setor"><i style="background:${p.cor}"></i>${esc(p.setor)} ${p.pct}%</span>`).join("")}</div>
    ${ordenados.map((l) => {
      const [, m, d] = String(l.validade).split("-");
      return `<a class="prod-link" href="produto.html?id=${encodeURIComponent(l.id)}">
        <i class="ponto" style="background:${corSegura(mapaCores, l.setorNome || "Sem setor")}"></i>
        <span class="prod-info"><b>${esc(l.produtoNome)}</b>
          <span class="meta">${l.cienteEm ? "" : '<b class="sem-ciencia">Sem ciência</b> • '}${esc(l.setorNome)} • ${esc(l.quantidade)} un.${chave === ATRASADOS ? ` • venceu ${d}/${m}` : ""}${l.lote ? " • lote " + esc(l.lote) : ""}</span></span>
        <span class="seta" aria-hidden="true">›</span></a>`;
    }).join("")}`;
}

// Limite da janela (para decidir o que a consulta precisa trazer).
export const limiteJanelaISO = (nDias) => dataMaisDiasISO(nDias - 1);
