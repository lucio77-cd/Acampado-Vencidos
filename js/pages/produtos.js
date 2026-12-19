import {
  db, exigirPerfil, sair, doc, updateDoc, deleteDoc, collection, query, limit, getDocs, serverTimestamp
} from "../firebase.js";
import { $, esc, copiarTexto, toast, mensagemErro, montarMenuGerente } from "../util.js";

const { perfil } = await exigirPerfil("gerente");
const M = perfil.mercadoId;
montarMenuGerente("produtos", sair);

const LIMITE_CATALOGO = 2000;
const MOSTRAR = 100;
let itens = [];   // { codigo, nome }

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function erro(t) {
  $("#msg").textContent = t;
  $("#msg").classList.remove("oculto");
}

function desenhar() {
  const q = semAcento($("#filtro").value).trim();
  const achados = itens
    .filter((p) => !q || semAcento(p.nome).includes(q) || p.codigo.toLowerCase().includes(q))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const lista = $("#lista");

  $("#contagem").textContent = itens.length
    ? `${achados.length} de ${itens.length} ${itens.length === 1 ? "produto" : "produtos"}` +
      (achados.length > MOSTRAR ? `, mostrando os primeiros ${MOSTRAR}. Use a busca para achar os outros.` : "")
    : "";

  if (!achados.length) {
    lista.innerHTML = itens.length
      ? '<div class="vazio">Nenhum produto encontrado.</div>'
      : '<div class="vazio">Nenhum produto salvo ainda. Eles aparecem aqui quando o setor lê um código de barras.</div>';
    return;
  }
  lista.innerHTML = achados.slice(0, MOSTRAR).map((p) => `
    <div class="linha-setor">
      <div>
        <strong>${esc(p.nome)}</strong>
        <div class="meta">Código: <b class="mono">${esc(p.codigo)}</b></div>
      </div>
      <div class="acoes">
        <button type="button" class="btn sec pequeno" data-acao="copiar" data-codigo="${esc(p.codigo)}">Copiar código</button>
        <button type="button" class="btn sec pequeno" data-acao="renomear" data-codigo="${esc(p.codigo)}">Renomear</button>
        <button type="button" class="btn perigo pequeno" data-acao="excluir" data-codigo="${esc(p.codigo)}">Excluir</button>
      </div>
    </div>`).join("");
}

async function carregar() {
  try {
    const snap = await getDocs(query(collection(db, "mercados", M, "produtos"), limit(LIMITE_CATALOGO)));
    itens = snap.docs
      .map((d) => ({ codigo: String(d.data().codigo || d.id), nome: String(d.data().nome || "").trim() }))
      .filter((p) => p.nome);
    desenhar();
  } catch (e) {
    console.error(e);
    $("#lista").innerHTML = "";
    erro(mensagemErro(e));
  }
}

$("#filtro").addEventListener("input", desenhar);

$("#lista").addEventListener("click", async (ev) => {
  const botao = ev.target.closest("button[data-acao]");
  if (!botao) return;
  const p = itens.find((x) => x.codigo === botao.dataset.codigo);
  if (!p) return;
  const acao = botao.dataset.acao;
  const ref = doc(db, "mercados", M, "produtos", p.codigo);

  if (acao === "copiar") {
    toast((await copiarTexto(p.codigo)) ? "Código copiado" : "Não consegui copiar");
    return;
  }

  botao.disabled = true;
  try {
    if (acao === "renomear") {
      const resp = prompt(`Novo nome para o código ${p.codigo}:`, p.nome);
      if (resp === null) return;
      const nome = resp.trim().replace(/\s+/g, " ");
      if (nome.length < 2 || nome.length > 80) {
        toast("O nome precisa ter de 2 a 80 caracteres.");
        return;
      }
      if (nome === p.nome) return;
      await updateDoc(ref, { nome, atualizadoEm: serverTimestamp() });
      p.nome = nome;
      toast("Nome atualizado");
      desenhar();
    } else if (acao === "excluir") {
      if (!confirm(`Excluir ${p.nome} do catálogo? Os lançamentos que já existem não mudam; na próxima leitura do código, o produto entra de novo.`)) return;
      await deleteDoc(ref);
      itens = itens.filter((x) => x !== p);
      toast("Produto excluído");
      desenhar();
    }
  } catch (e) {
    console.error(e);
    toast(mensagemErro(e));
  } finally {
    botao.disabled = false;
  }
});

await carregar();
