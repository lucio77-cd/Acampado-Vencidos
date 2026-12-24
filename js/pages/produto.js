import {
  db, exigirPerfil, sair, doc, getDoc, updateDoc, collection, getDocs, onSnapshot, serverTimestamp
} from "../firebase.js";
import {
  $, esc, hojeISO, diasRestantes, formatarData, nivelUrgencia, dataValidaISO,
  ROTULO_STATUS, ROTULO_URGENCIA, toast, mensagemErro, montarMenuGerente, mapaCoresPorNome, corValida, corPadraoSetor, formatarDataHora,
  copiarTexto
} from "../util.js";

const { user, perfil } = await exigirPerfil("gerente");
const M = perfil.mercadoId;
montarMenuGerente("dashboard", sair);

const id = new URLSearchParams(location.search).get("id") || "";
const alvo = $("#produto");

function erro(t) {
  $("#msg").textContent = t;
  $("#msg").classList.remove("oculto");
}

if (!id || id.includes("/")) {
  alvo.innerHTML = '<div class="vazio">Produto não encontrado.</div>';
  throw new Error("id inválido");
}

let cfg = { diasAtencao: 7, diasCritico: 3 };
let cores = {};
try {
  const m = (await getDoc(doc(db, "mercados", M))).data();
  cfg = { diasAtencao: m.diasAtencao ?? 7, diasCritico: m.diasCritico ?? 3 };
} catch (e) { console.error(e); }
try {
  const snap = await getDocs(collection(db, "mercados", M, "setores"));
  cores = mapaCoresPorNome(snap.docs.map((d) => d.data()));
} catch (e) { console.error(e); }

let atual = null;

function desenhar() {
  const l = atual;
  const dias = dataValidaISO(l.validade) ? diasRestantes(l.validade) : null;
  const nivel = dias === null ? "ok" : nivelUrgencia(dias, cfg);
  const textoDias = dias === null ? ""
    : dias < 0 ? `venceu há ${-dias} ${-dias === 1 ? "dia" : "dias"}`
    : dias === 0 ? "vence hoje"
    : `vence em ${dias} ${dias === 1 ? "dia" : "dias"}`;
  const cor = corValida(cores[l.setorNome]) ? cores[l.setorNome] : corPadraoSetor(l.setorNome);
  const criado = l.criadoEm && l.criadoEm.toDate
    ? l.criadoEm.toDate().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

  const vencido = dias !== null && dias < 0;
  const botoes = l.perdido
    ? `<a class="btn sec" href="perdas.html">Retirado como vencido: ver perda</a>`
    : vencido && l.status === "pendente"
    ? `<span class="meta">Vencido: aguardando retirada pelo setor.</span>`
    : vencido && l.status === "promocao"
    ? `<button type="button" class="btn sec" data-acao="pendente">Desfazer</button>`
    : l.status === "pendente"
    ? `<button type="button" class="btn promo" data-acao="promocao">Em promoção</button>
       <button type="button" class="btn sec" data-acao="retirado">Retirado</button>`
    : l.status === "promocao"
    ? `<button type="button" class="btn sec" data-acao="retirado">Retirado</button>
       <button type="button" class="btn sec" data-acao="pendente">Desfazer</button>`
    : `<button type="button" class="btn sec" data-acao="pendente">Desfazer</button>`;

  alvo.innerHTML = `
    <h2 class="produto-nome">${esc(l.produtoNome)}</h2>
    <span class="selo ${esc(l.status)}">${esc(ROTULO_STATUS[l.status] || l.status)}</span>
    ${l.status === "pendente" && dias !== null ? `<span class="selo ${nivel}">${ROTULO_URGENCIA[nivel]}</span>` : ""}
    ${l.cienteEm
      ? `<div class="ciencia ok">✔ Ciente em ${esc(formatarDataHora(l.cienteEm))}</div>`
      : l.status === "pendente"
      ? `<div class="ciencia falta"><b>Você ainda não confirmou que viu este produto.</b>
           ${dias !== null ? `Ele ${esc(textoDias)}.` : ""}
           <button type="button" class="btn grande" data-acao="ciente">✔ Estou ciente</button></div>`
      : ""}
    <dl class="ficha">
      <div><dt>Validade</dt><dd>${esc(formatarData(l.validade))}<br><span class="meta">${esc(textoDias)}</span></dd></div>
      <div><dt>Setor</dt><dd><i class="ponto" style="background:${cor}"></i>${esc(l.setorNome)}</dd></div>
      <div><dt>Quantidade</dt><dd>${esc(l.quantidade)} un.</dd></div>
      <div><dt>Lançado por</dt><dd>${esc(l.responsavel || "—")}</dd></div>
      <div><dt>Lançado em</dt><dd>${esc(criado || "—")}</dd></div>
      <div><dt>Loja</dt><dd>${esc(l.lojaNome || "—")}</dd></div>
      ${l.codigoBarras ? `<div class="larga"><dt>Código de barras</dt>
        <dd class="codigo-linha"><span class="mono">${esc(l.codigoBarras)}</span>
          <button type="button" class="btn sec pequeno" data-acao="copiar" data-codigo="${esc(l.codigoBarras)}">Copiar código</button></dd></div>` : ""}
    </dl>
    <h2>Decisão</h2>
    <div class="decisao">${botoes}</div>`;

  // Voltar para o dia do calendário
  const hoje = hojeISO();
  $("#voltar").href = !dataValidaISO(l.validade) ? "dashboard.html"
    : l.validade < hoje ? "dashboard.html#atrasados" : "dashboard.html#" + l.validade;
}

alvo.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button[data-acao]");
  if (!b) return;
  const acao = b.dataset.acao;
  if (acao === "copiar") {
    const ok = await copiarTexto(b.dataset.codigo || "");
    toast(ok ? "Código copiado" : "Não consegui copiar. Selecione o código e copie à mão.");
    return;
  }
  const status = acao === "ciente" ? atual.status : acao;
  // Decidir também conta como ciência: quem decidiu, viu.
  const ciencia = !atual.cienteEm && acao !== "pendente" ? { cienteEm: serverTimestamp(), cienteUid: user.uid } : {};
  alvo.querySelectorAll("button").forEach((x) => { x.disabled = true; });
  try {
    await updateDoc(doc(db, "mercados", M, "lancamentos", id), { status, ...ciencia, atualizadoEm: serverTimestamp() });
    toast(acao === "ciente" ? "Ciência confirmada"
        : status === "promocao" ? "Marcado em promoção"
        : status === "retirado" ? "Marcado como retirado"
        : "Voltou para pendente");
  } catch (e) {
    console.error(e);
    toast(mensagemErro(e));
    alvo.querySelectorAll("button").forEach((x) => { x.disabled = false; });
  }
});

onSnapshot(
  doc(db, "mercados", M, "lancamentos", id),
  (snap) => {
    if (!snap.exists()) {
      alvo.innerHTML = '<div class="vazio">Produto não encontrado.</div>';
      return;
    }
    atual = snap.data();
    desenhar();
  },
  (e) => { console.error(e); erro(mensagemErro(e)); }
);
