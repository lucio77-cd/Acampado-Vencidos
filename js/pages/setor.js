import {
  db, exigirPerfil, sair, doc, getDoc, updateDoc, deleteDoc,
  collection, query, where, onSnapshot, serverTimestamp
} from "../firebase.js";
import {
  $, esc, diasRestantes, formatarData, nivelUrgencia,
  ROTULO_STATUS, ROTULO_URGENCIA, toast, mensagemErro
} from "../util.js";
import { leitorDisponivel } from "../scanner.js";

const { user, perfil } = await exigirPerfil("setor");
const M = perfil.mercadoId;
$("#sub").textContent = "Setor: " + perfil.setorNome;
$("#btn-sair").addEventListener("click", sair);
if (!leitorDisponivel()) $("#btn-ler-lista").classList.add("oculto");

let cfg = { diasAtencao: 7, diasCritico: 3 };
try {
  const m = (await getDoc(doc(db, "mercados", M))).data();
  cfg = { diasAtencao: m.diasAtencao ?? 7, diasCritico: m.diasCritico ?? 3 };
} catch (e) { console.error(e); }

function ultimosDias(n) {
  const saida = [];
  const hoje = new Date();
  for (let i = 0; i < n; i++) {
    const x = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - i);
    saida.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`);
  }
  return saida;
}
const dias7 = ultimosDias(7);

let itens = [];

// "Lançar de novo": abre a tela de novo produto já com o nome (e o código) deste lançamento.
function linkNovo(l) {
  return "novo.html?nome=" + encodeURIComponent(l.produtoNome || "") +
    (l.codigoBarras ? "&codigo=" + encodeURIComponent(l.codigoBarras) : "");
}

function quando(l) {
  return l.criadoEm && l.criadoEm.toDate ? l.criadoEm.toDate() : new Date();
}

function desenhar() {
  const lista = $("#lista");
  if (!itens.length) {
    lista.innerHTML = '<div class="vazio">Nenhum lançamento nos últimos 7 dias.</div>';
    return;
  }
  const ordenados = [...itens].sort((a, b) => quando(b) - quando(a));
  lista.innerHTML = ordenados.map((l) => {
    const dias = diasRestantes(l.validade);
    const nivel = nivelUrgencia(dias, cfg);
    const hora = quando(l).toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
    });
    const pendente = l.status === "pendente";
    return `
      <div class="linha-setor">
        <div>
          <strong>${esc(l.produtoNome)}</strong>
          <span class="selo ${esc(l.status)}">${esc(ROTULO_STATUS[l.status] || l.status)}</span>
          <div class="meta">
            ${esc(l.quantidade)} un. • validade ${formatarData(l.validade)}${l.codigoBarras ? " • cód. " + esc(l.codigoBarras) : ""}
            <span class="selo ${nivel}">${ROTULO_URGENCIA[nivel]}</span>
          </div>
          <div class="meta">Lançado em ${hora}${l.responsavel ? " por " + esc(l.responsavel) : ""}</div>
        </div>
        <div class="acoes">
          <a class="btn pequeno" href="${esc(linkNovo(l))}">Lançar de novo</a>
          ${pendente ? `
            <button type="button" class="btn sec pequeno" data-acao="qtd" data-id="${esc(l.id)}">Corrigir qtd.</button>
            <button type="button" class="btn perigo pequeno" data-acao="excluir" data-id="${esc(l.id)}">Excluir</button>` : ""}
        </div>
      </div>`;
  }).join("");
}

$("#lista").addEventListener("click", async (ev) => {
  const botao = ev.target.closest("button[data-acao]");
  if (!botao) return;
  const l = itens.find((x) => x.id === botao.dataset.id);
  if (!l) return;
  const ref = doc(db, "mercados", M, "lancamentos", l.id);
  botao.disabled = true;
  try {
    if (botao.dataset.acao === "qtd") {
      const resp = prompt(`Nova quantidade de ${l.produtoNome}:`, l.quantidade);
      if (resp === null) return;
      const n = Number(resp);
      if (!Number.isInteger(n) || n < 1 || n > 9999) {
        toast("Digite um número inteiro maior que zero.");
        return;
      }
      await updateDoc(ref, { quantidade: n, atualizadoEm: serverTimestamp() });
      toast("Quantidade atualizada");
    } else if (botao.dataset.acao === "excluir") {
      if (!confirm(`Excluir o lançamento de ${l.produtoNome}?`)) return;
      await deleteDoc(ref);
      toast("Lançamento excluído");
    }
  } catch (e) {
    console.error(e);
    toast(mensagemErro(e));
  } finally {
    botao.disabled = false;
  }
});

function erroSnap(e) {
  console.error(e);
  $("#msg").textContent = mensagemErro(e);
  $("#msg").classList.remove("oculto");
}

const col = collection(db, "mercados", M, "lancamentos");

// Plano B: se o Firebase pedir índice, usa a consulta simples e filtra aqui.
function assinarSimples() {
  onSnapshot(
    query(col, where("setorUid", "==", user.uid)),
    (snap) => {
      itens = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((l) => dias7.includes(l.diaCriacao));
      desenhar();
    },
    erroSnap
  );
}

onSnapshot(
  query(col, where("setorUid", "==", user.uid), where("diaCriacao", "in", dias7)),
  (snap) => {
    itens = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    desenhar();
  },
  (e) => {
    if (e && e.code === "failed-precondition") assinarSimples();
    else erroSnap(e);
  }
);
