import {
  db, exigirPerfil, sair, doc, getDoc, updateDoc, collection,
  query, where, orderBy, limit, onSnapshot, serverTimestamp, getCountFromServer
} from "../firebase.js";
import {
  $, esc, hojeISO, dataMaisDiasISO, diasRestantes, formatarData, nivelUrgencia,
  ROTULO_STATUS, ROTULO_URGENCIA, toast, mensagemErro, montarMenuGerente,
  dataValidaISO, mapaCoresPorNome, formatarDataHora, copiarTexto
} from "../util.js";
import {
  ATRASADOS, agruparPendentes, htmlCalendario, htmlLegenda, htmlDetalheDia
} from "../calendario.js";

const { user, perfil } = await exigirPerfil("gerente");
const M = perfil.mercadoId;
montarMenuGerente("dashboard", sair);

let cfg = { diasAtencao: 7, diasCritico: 3 };
try {
  const m = (await getDoc(doc(db, "mercados", M))).data();
  cfg = { diasAtencao: m.diasAtencao ?? 7, diasCritico: m.diasCritico ?? 3 };
  if (m.nome) $("#sub").textContent = m.nome;
} catch (e) { console.error(e); }

let pendentes = [];
let recentes = [];

// Pendentes: o servidor só manda o que vence dentro do prazo de alerta (ou já venceu), no máximo
// LIMITE_PENDENTES. O que ficou fora vira só uma contagem. Precisa de um índice composto
// (status + validade); sem ele, volta para a consulta antiga, que traz todos os pendentes.
const LIMITE_PENDENTES = 500;
let modoServidor = true;
let foraDoPrazo = null;   // pendentes além do prazo de alerta (só no modo servidor)
let truncado = false;     // a consulta bateu no limite
let cancelarPendentes = null;
let diaDaConsulta = "";

let aba = "decisao";
let filtroNivel = "todos";
let filtroSetor = "";
let chaveSetores = "";

// Calendário: período mostrado, dia aberto (AAAA-MM-DD ou "atrasados") e cores dos setores.
let diasCalendario = 14;
let diaSelecionado = "";
let coresSetores = {};

// A consulta traz pelo menos 30 dias, para o calendário cobrir o maior período.
const janelaDias = () => Math.max(cfg.diasAtencao, 30);

// O link da página do produto volta para cá com #AAAA-MM-DD ou #atrasados.
function lerHash() {
  const h = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (h === ATRASADOS) return ATRASADOS;
  if (dataValidaISO(h) && h >= hojeISO()) return h;
  return "";
}
diaSelecionado = lerHash();
if (diaSelecionado && diaSelecionado !== ATRASADOS) {
  const n = diasRestantes(diaSelecionado) + 1;
  diasCalendario = n <= 7 ? 7 : n <= 14 ? 14 : 30;
}

function erroSnap(e) {
  console.error(e);
  $("#msg").textContent = mensagemErro(e);
  $("#msg").classList.remove("oculto");
}

// ---------- helpers de desenho ----------
function textoDias(dias) {
  if (dias < 0) return `<b>${-dias}</b><span>${-dias === 1 ? "dia vencido" : "dias vencido"}</span>`;
  if (dias === 0) return `<b>Hoje</b><span>vence</span>`;
  return `<b>${dias}</b><span>${dias === 1 ? "dia" : "dias"}</span>`;
}

function metaLinha(l) {
  return [
    esc(l.setorNome),
    esc(l.quantidade) + " un.",
    "vence " + formatarData(l.validade),
    l.codigoBarras ? "cód. " + esc(l.codigoBarras) : "",
    l.responsavel ? "por " + esc(l.responsavel) : ""
  ].filter(Boolean).join(" • ");
}

// Botão para copiar o código de barras (só aparece quando o produto tem código).
const botaoCopiar = (l) => l.codigoBarras
  ? `<button type="button" class="btn sec pequeno" data-acao="copiar" data-codigo="${esc(l.codigoBarras)}">Copiar código</button>`
  : "";

function atualizarSetores() {
  const nomes = [...new Set([...pendentes, ...recentes].map((l) => l.setorNome).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const chave = nomes.join("|");
  if (chave === chaveSetores) return;
  chaveSetores = chave;
  const sel = $("#filtro-setor");
  sel.innerHTML = '<option value="">Todos os setores</option>' +
    nomes.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  sel.value = nomes.includes(filtroSetor) ? filtroSetor : "";
  filtroSetor = sel.value;
}

function desenhar() {
  atualizarSetores();

  // Pendentes enriquecidos com dias e nível
  const base = pendentes
    .filter((l) => !filtroSetor || l.setorNome === filtroSetor)
    .map((l) => {
      const dias = diasRestantes(l.validade);
      return { ...l, dias, nivel: nivelUrgencia(dias, cfg) };
    });
  const visiveis = base.filter((l) => l.dias <= cfg.diasAtencao);
  // No modo servidor, o que passa da janela vem de uma contagem à parte, que não respeita o filtro
  // de setor. A janela pode ser maior que o prazo de alerta (calendário), então soma os dois.
  const fora = modoServidor ? (foraDoPrazo ?? 0) + (base.length - visiveis.length) : base.length - visiveis.length;
  const foraGlobal = modoServidor && !!filtroSetor;

  const cont = { vencido: 0, critico: 0, atencao: 0 };
  visiveis.forEach((l) => { cont[l.nivel]++; });

  const cartoes = [
    ["vencido", "vencido", cont.vencido, "Vencidos"],
    ["critico", "critico", cont.critico, "Críticos"],
    ["atencao", "atencao", cont.atencao, "Atenção"],
    ["semciencia", "semciencia", visiveis.filter((l) => !l.cienteEm).length, "Sem ciência"]
  ];
  $("#cartoes").innerHTML = cartoes.map(([chave, classe, n, rotulo]) => `
    <button type="button" class="cartao ${classe} ${filtroNivel === chave ? "sel" : ""}" data-filtro="${chave}">
      <span class="num">${n}</span><span class="rot">${rotulo}</span>
    </button>`).join("");

  desenharCalendario();

  $("#aba-decisao").classList.toggle("ativa", aba === "decisao");
  $("#aba-tratados").classList.toggle("ativa", aba === "tratados");

  const alvo = $("#conteudo-lista");
  if (aba === "decisao") alvo.innerHTML = htmlDecisao(visiveis, fora, foraGlobal);
  else alvo.innerHTML = htmlTratados();
}

function desenharCalendario() {
  const doSetor = pendentes.filter((l) => !filtroSetor || l.setorNome === filtroSetor);
  const grupos = agruparPendentes(doSetor, diasCalendario);
  if (diaSelecionado && diaSelecionado !== ATRASADOS && !grupos.dias.some((g) => g.iso === diaSelecionado)) {
    diaSelecionado = "";
  }
  const nomes = [...new Set([...grupos.atrasados, ...grupos.dias.flatMap((g) => g.itens)]
    .map((l) => l.setorNome || "Sem setor"))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  document.querySelectorAll("#faixa-dias button").forEach((b) => {
    b.classList.toggle("ativa", Number(b.dataset.dias) === diasCalendario);
  });
  $("#legenda-setores").innerHTML = htmlLegenda(nomes, coresSetores);
  $("#calendario").innerHTML = htmlCalendario(grupos, coresSetores, { selecionado: diaSelecionado });

  const det = $("#detalhe-dia");
  if (diaSelecionado) {
    det.innerHTML = htmlDetalheDia(diaSelecionado, grupos, coresSetores);
    det.classList.remove("oculto");
  } else {
    det.classList.add("oculto");
    det.innerHTML = "";
  }
}

function htmlDecisao(visiveis, fora, foraGlobal) {
  const blocos = [
    ["vencido", "Vencidos: retirar da venda"],
    ["critico", "Críticos"],
    ["atencao", "Atenção"]
  ];
  let html = "";
  for (const [nivel, titulo] of blocos) {
    if (filtroNivel !== "todos" && filtroNivel !== "semciencia" && filtroNivel !== nivel) continue;
    const lista = visiveis
      .filter((l) => l.nivel === nivel)
      .filter((l) => filtroNivel !== "semciencia" || !l.cienteEm)
      .sort((a, b) => a.dias - b.dias || String(a.produtoNome).localeCompare(String(b.produtoNome), "pt-BR"));
    if (!lista.length) continue;
    html += `<div class="bloco-titulo">
               <span class="selo ${nivel}">${ROTULO_URGENCIA[nivel]}</span>
               <span>${esc(titulo)}</span>
               <span class="qtd">${lista.length} ${lista.length === 1 ? "produto" : "produtos"}</span>
             </div>`;
    html += lista.map((l) => `
      <div class="item ${nivel}">
        <div class="dias">${textoDias(l.dias)}</div>
        <div>
          <a class="nome" href="produto.html?id=${encodeURIComponent(l.id)}">${esc(l.produtoNome)}</a>
          <div class="meta">${metaLinha(l)}</div>
          ${l.cienteEm
            ? `<div class="ciente-ok">✔ Ciente em ${esc(formatarDataHora(l.cienteEm))}</div>`
            : `<div class="ciente-falta">Ainda sem ciência</div>`}
        </div>
        <div class="acoes">
          ${botaoCopiar(l)}
          ${l.cienteEm ? "" : `<button type="button" class="btn pequeno" data-acao="ciente" data-id="${esc(l.id)}">✔ Estou ciente</button>`}
          ${l.dias < 0
            ? '<span class="meta">Aguardando retirada pelo setor</span>'
            : `<button type="button" class="btn promo pequeno" data-acao="promocao" data-id="${esc(l.id)}">Em promoção</button>
               <button type="button" class="btn sec pequeno" data-acao="retirado" data-id="${esc(l.id)}">Retirado</button>`}
        </div>
      </div>`).join("");
  }
  if (!html) {
    html = '<div class="vazio">Nenhum produto pendente dentro do prazo de alerta.</div>';
  }
  if (fora > 0) {
    html += `<p class="meta">${fora} ${fora === 1 ? "produto pendente fora" : "produtos pendentes fora"} do prazo de alerta (vencem em mais de ${cfg.diasAtencao} dias)${foraGlobal ? ", somando todos os setores" : ""}.</p>`;
  }
  if (truncado) {
    html += `<p class="meta">A lista mostra só os ${LIMITE_PENDENTES} pendentes de validade mais recente. Os vencidos há mais tempo aparecem quando você tratar os demais.</p>`;
  }
  return html;
}

function htmlTratados() {
  const lista = recentes
    .filter((l) => l.status !== "pendente")
    .filter((l) => !filtroSetor || l.setorNome === filtroSetor);
  if (!lista.length) return '<div class="vazio">Nada tratado ainda.</div>';
  return `<p class="meta">Últimos movimentos.</p>` + lista.map((l) => {
    const [a, m, d] = String(l.validade).split("-");
    return `
      <div class="item">
        <div class="dias"><b>${d}/${m}</b><span>${a}</span></div>
        <div>
          <div class="nome"><a class="nome" href="produto.html?id=${encodeURIComponent(l.id)}">${esc(l.produtoNome)}</a>
            <span class="selo ${esc(l.status)}">${esc(ROTULO_STATUS[l.status] || l.status)}</span>
          </div>
          <div class="meta">${metaLinha(l)}</div>
        </div>
        <div class="acoes">
          ${botaoCopiar(l)}
          ${l.status === "promocao" && l.validade >= hojeISO()
            ? `<button type="button" class="btn sec pequeno" data-acao="retirado" data-id="${esc(l.id)}">Retirado</button>`
            : ""}
          ${l.perdido
            ? '<a class="btn sec pequeno" href="perdas.html">Ver perda</a>'
            : `<button type="button" class="btn sec pequeno" data-acao="pendente" data-id="${esc(l.id)}">Desfazer</button>`}
        </div>
      </div>`;
  }).join("");
}

// ---------- interações ----------
$("#cartoes").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-filtro]");
  if (!b) return;
  const f = b.dataset.filtro;
  filtroNivel = filtroNivel === f ? "todos" : f;
  aba = "decisao";
  desenhar();
});

$("#filtro-setor").addEventListener("change", (ev) => {
  filtroSetor = ev.target.value;
  desenhar();
});

$("#faixa-dias").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-dias]");
  if (!b) return;
  diasCalendario = Number(b.dataset.dias);
  desenharCalendario();
});

$("#calendario").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-dia]");
  if (!b) return;
  diaSelecionado = diaSelecionado === b.dataset.dia ? "" : b.dataset.dia;
  try {
    history.replaceState(null, "", diaSelecionado ? "#" + diaSelecionado : location.pathname + location.search);
  } catch {}
  desenharCalendario();
  if (diaSelecionado) $("#detalhe-dia").scrollIntoView({ behavior: "smooth", block: "nearest" });
});

$("#aba-decisao").addEventListener("click", () => { aba = "decisao"; desenhar(); });
$("#aba-tratados").addEventListener("click", () => { aba = "tratados"; desenhar(); });

$("#conteudo-lista").addEventListener("click", async (ev) => {
  const botao = ev.target.closest("button[data-acao]");
  if (!botao) return;
  const acao = botao.dataset.acao;
  if (acao === "copiar") {
    const ok = await copiarTexto(botao.dataset.codigo || "");
    toast(ok ? "Código copiado" : "Não consegui copiar. Abra o produto e copie à mão.");
    return;
  }
  const atual = pendentes.find((x) => x.id === botao.dataset.id) || recentes.find((x) => x.id === botao.dataset.id);
  // Decidir também conta como ciência: quem decidiu, viu.
  const ciencia = atual && !atual.cienteEm && acao !== "pendente"
    ? { cienteEm: serverTimestamp(), cienteUid: user.uid } : {};
  const status = acao === "ciente" ? (atual ? atual.status : "pendente") : acao;
  botao.disabled = true;
  try {
    await updateDoc(doc(db, "mercados", M, "lancamentos", botao.dataset.id), {
      status,
      ...ciencia,
      atualizadoEm: serverTimestamp()
    });
    toast(acao === "ciente" ? "Ciência confirmada"
        : status === "promocao" ? "Marcado em promoção"
        : status === "retirado" ? "Marcado como retirado"
        : "Voltou para pendente");
  } catch (e) {
    console.error(e);
    toast(mensagemErro(e));
    botao.disabled = false;
  }
});

// ---------- dados em tempo real ----------
const col = collection(db, "mercados", M, "lancamentos");

// Limite da consulta (e da contagem do que fica além dela): cobre o prazo de alerta e o calendário.
const limiteAlertaISO = () => dataMaisDiasISO(janelaDias());

function assinarPendentes() {
  if (cancelarPendentes) cancelarPendentes();
  diaDaConsulta = hojeISO();
  const consulta = modoServidor
    ? query(col, where("status", "==", "pendente"), where("validade", "<=", limiteAlertaISO()),
            orderBy("validade", "desc"), limit(LIMITE_PENDENTES))
    : query(col, where("status", "==", "pendente"));
  cancelarPendentes = onSnapshot(
    consulta,
    (snap) => {
      pendentes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      truncado = modoServidor && snap.size >= LIMITE_PENDENTES;
      desenhar();
      atualizarForaDoPrazo();
    },
    (e) => {
      if (modoServidor && e && e.code === "failed-precondition") {
        console.warn("Falta o índice dos pendentes (status + validade). Link para criar:", e.message);
        modoServidor = false;
        foraDoPrazo = null;
        truncado = false;
        assinarPendentes();
      } else {
        erroSnap(e);
      }
    }
  );
}

// Quantos pendentes vencem depois do prazo de alerta: contagem no servidor, sem baixar os documentos.
async function atualizarForaDoPrazo() {
  if (!modoServidor) return;
  try {
    const r = await getCountFromServer(
      query(col, where("status", "==", "pendente"), where("validade", ">", limiteAlertaISO()))
    );
    foraDoPrazo = r.data().count;
    desenhar();
  } catch (e) {
    console.error(e);
  }
}

assinarPendentes();

// Cores dos setores (calendário e legenda)
onSnapshot(
  collection(db, "mercados", M, "setores"),
  (snap) => {
    coresSetores = mapaCoresPorNome(snap.docs.map((d) => d.data()));
    desenhar();
  },
  (e) => console.error(e)
);

// A cada 2 minutos, com a tela aberta: se virou o dia, a janela de alerta mudou e a consulta é refeita;
// senão, atualiza a contagem dos pendentes fora do prazo (eles não passam pela consulta acima).
setInterval(() => {
  if (document.visibilityState !== "visible") return;
  if (hojeISO() !== diaDaConsulta) {
    if (modoServidor) assinarPendentes();
    else { diaDaConsulta = hojeISO(); desenhar(); }
  } else {
    atualizarForaDoPrazo();
  }
}, 120000);

// Tratados: só o que já foi decidido, para novos lançamentos não empurrarem as decisões para fora
// dos 60 itens. Precisa de um índice composto (status + atualizadoEm). Se ele ainda não existir,
// volta para a consulta simples (últimos 60 alterados) até o índice ser criado.
function assinarRecentes(comIndice) {
  const consulta = comIndice
    ? query(col, where("status", "in", ["promocao", "retirado"]), orderBy("atualizadoEm", "desc"), limit(60))
    : query(col, orderBy("atualizadoEm", "desc"), limit(60));
  onSnapshot(
    consulta,
    (snap) => {
      recentes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      desenhar();
    },
    (e) => {
      if (comIndice && e && e.code === "failed-precondition") {
        console.warn("Falta o índice de Tratados (status + atualizadoEm). Link para criar:", e.message);
        assinarRecentes(false);
      } else {
        erroSnap(e);
      }
    }
  );
}
assinarRecentes(true);
