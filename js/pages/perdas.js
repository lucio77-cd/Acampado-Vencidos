import {
  db, exigirPerfil, sair, doc, collection, query, where, onSnapshot, writeBatch, serverTimestamp, Timestamp
} from "../firebase.js";
import { $, esc, toast, mensagemErro, montarMenuGerente, ROTULO_PERDA } from "../util.js";
import { htmlPerda, ampliarFoto } from "../perdas-comum.js";

const { user, perfil } = await exigirPerfil("gerente");
const M = perfil.mercadoId;
montarMenuGerente("perdas", sair);

// Perdas de uma loja são poucas: a tela assina a coleção inteira e filtra aqui.
let itens = [];
const quando = (p) => (p.retiradoEm && p.retiradoEm.toDate ? p.retiradoEm.toDate() : new Date());
const inicioMes = (atras = 0) => {
  const h = new Date();
  return new Date(h.getFullYear(), h.getMonth() - atras, 1);
};

function noPeriodo(p, periodo) {
  const d = quando(p);
  if (periodo === "mes") return d >= inicioMes();
  if (periodo === "anterior") return d >= inicioMes(1) && d < inicioMes();
  if (periodo === "7") return Date.now() - d.getTime() <= 7 * 86400000;
  return true;
}

function botoes(p) {
  const b = (acao, rotulo, classe = "") =>
    `<button type="button" class="btn ${classe}" data-acao="${acao}" data-id="${esc(p.id)}">${rotulo}</button>`;
  if (p.status === "aguardando") {
    return `<div class="decidir">${b("coleta", "Troca fornecedor")}${b("descartado", "Descarte", "perigo")}</div>`;
  }
  const corrigir = b("aguardando", "Corrigir decisão", "sec pequeno" + (p.status === "coleta" ? "" : " um"));
  return `<div class="decidir">${p.status === "coleta" ? b("concluido", "Concluído", "pequeno") : ""}${corrigir}</div>`;
}

const soma = (lista) => lista.reduce((n, p) => n + p.quantidade, 0);

function desenhar() {
  const sel = $("#f-setor");
  const setor = sel.value;
  const nomes = [...new Set(itens.map((p) => p.setorNome))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  sel.innerHTML = '<option value="">Todos os setores</option>' +
    nomes.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  sel.value = nomes.includes(setor) ? setor : "";

  const aguardando = itens.filter((p) => p.status === "aguardando");
  const doMes = itens.filter((p) => noPeriodo(p, "mes"));
  $("#resumo").innerHTML = [
    [aguardando.length, "Itens aguardando"],
    [soma(aguardando), "Unidades aguardando"],
    [soma(doMes), "Unidades perdidas no mês"]
  ].map(([n, r]) => `<div class="cartao"><span class="num">${n}</span><span class="rot">${r}</span></div>`).join("");

  const status = $("#f-status").value;
  const lista = itens
    .filter((p) => (!sel.value || p.setorNome === sel.value) &&
                   (!status || p.status === status) && noPeriodo(p, $("#f-periodo").value))
    .sort((a, b) => quando(b) - quando(a));
  $("#lista").innerHTML = lista.length
    ? lista.map((p) => htmlPerda(p, botoes(p))).join("")
    : '<div class="vazio">Nada neste filtro.</div>';

  const rank = new Map();
  for (const p of doMes) {
    const r = rank.get(p.chave) || { nome: p.produtoNome, un: 0, vezes: 0 };
    r.un += p.quantidade;
    r.vezes++;
    rank.set(p.chave, r);
  }
  $("#ranking").innerHTML = [...rank.values()].sort((a, b) => b.un - a.un).slice(0, 10).map((r) => `
    <div class="linha-rank"><span>${esc(r.nome)}${r.vezes > 1 ? ` <span class="selo vencido">repetiu ${r.vezes}x</span>` : ""}</span><b>${r.un} un.</b></div>`
  ).join("") || '<div class="vazio">Sem perdas neste mês.</div>';
}

["#f-setor", "#f-periodo", "#f-status"].forEach((s) => $(s).addEventListener("change", desenhar));

let decidindo = false;
$("#lista").addEventListener("click", async (ev) => {
  const foto = ev.target.closest("[data-foto]");
  if (foto) return ampliarFoto(M, foto.dataset.foto);
  const botao = ev.target.closest("button[data-acao]");
  if (!botao || decidindo) return;
  const p = itens.find((x) => x.id === botao.dataset.id);
  if (!p) return;
  const acao = botao.dataset.acao;
  const resp = prompt(`${ROTULO_PERDA[acao]}: ${p.quantidade} un. de ${p.produtoNome}.\nObservação (opcional):`, "");
  if (resp === null) return;   // cancelou
  const observacao = resp.trim().slice(0, 200);
  decidindo = true;
  botao.disabled = true;
  try {
    const lote = writeBatch(db);
    lote.update(doc(db, "mercados", M, "perdidos", p.id), {
      status: acao,
      observacao,
      decididoPor: user.uid,
      decididoEm: serverTimestamp(),
      historico: [...(p.historico || []), { status: acao, por: user.uid, em: Timestamp.now(), observacao }]
    });
    await lote.commit();
    toast(ROTULO_PERDA[acao]);
  } catch (e) {
    console.error(e);
    toast(mensagemErro(e));
    botao.disabled = false;
  } finally {
    decidindo = false;
  }
});

onSnapshot(
  collection(db, "mercados", M, "perdidos"),
  (snap) => {
    itens = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    desenhar();
  },
  (e) => {
    console.error(e);
    $("#msg").textContent = mensagemErro(e);
    $("#msg").classList.remove("oculto");
  }
);
