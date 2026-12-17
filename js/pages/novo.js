import {
  db, exigirPerfil, doc, getDoc, setDoc, updateDoc, collection,
  query, where, limit, getDocs, serverTimestamp
} from "../firebase.js";
import {
  $, esc, hojeISO, dataMaisDiasISO, diasRestantes, formatarData, dataValidaISO,
  chaveProduto, ROTULO_STATUS, mensagemErro
} from "../util.js";

const { user, perfil } = await exigirPerfil("setor");
const M = perfil.mercadoId;
const UID = user.uid;
$("#sub").textContent = "Setor: " + perfil.setorNome;

const estado = { existente: null, modoEditar: false, loja: "Loja" };
let tokenDup = 0;

// ---------- preenchido automaticamente: loja, setor, horário ----------
$("#auto-setor").textContent = perfil.setorNome;
$("#auto-loja").textContent = estado.loja;
try {
  const m = (await getDoc(doc(db, "mercados", M))).data();
  if (m && m.nome) estado.loja = String(m.nome).slice(0, 80);
} catch (e) { console.error(e); }
$("#auto-loja").textContent = estado.loja;

const relogio = () => {
  $("#auto-hora").textContent = new Date().toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  });
};
relogio();
setInterval(relogio, 20000);

// O nome de quem salva fica guardado neste aparelho (várias pessoas usam o mesmo código do setor).
const CHAVE_RESP = "vencimentos.responsavel." + UID;
try { $("#responsavel").value = localStorage.getItem(CHAVE_RESP) || ""; } catch {}

// Só os últimos 7 dias aparecem na lista do setor, então a data do lançamento fica nessa faixa.
function iniciarData() {
  const campo = $("#data-lanc");
  campo.min = dataMaisDiasISO(-6);
  campo.max = hojeISO();
  campo.value = hojeISO();
}
iniciarData();

// ---------- utilidades ----------
function mostrar(sel, texto, tipo) {
  const el = $(sel);
  if (texto !== undefined) el.textContent = texto;
  if (tipo) el.className = "msg " + tipo;
  el.classList.remove("oculto");
}
const esconder = (sel) => $(sel).classList.add("oculto");
const formatarHora = (ts) =>
  ts && ts.toDate
    ? ts.toDate().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "agora";

// ---------- sugestões de nome (produtos que este setor já lançou) ----------
async function carregarSugestoes() {
  try {
    const snap = await getDocs(query(
      collection(db, "mercados", M, "lancamentos"),
      where("setorUid", "==", UID), limit(300)
    ));
    const nomes = new Map();
    snap.docs.forEach((d) => {
      const n = String(d.data().produtoNome || "").trim();
      if (n && !nomes.has(chaveProduto(n))) nomes.set(chaveProduto(n), n);
    });
    $("#sugestoes").innerHTML = [...nomes.values()]
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((n) => `<option value="${esc(n)}"></option>`).join("");
  } catch (e) { console.error(e); }
}
carregarSugestoes();

// ---------- duplicado: mesmo produto e mesmo vencimento neste setor ----------
function idLancamento(nome, validade) {
  const chave = chaveProduto(nome);
  return chave.length >= 2 ? `${UID}_${chave}_${validade}` : "";
}

function atualizarBotao() {
  const b = $("#btn-salvar");
  if (estado.existente) {
    if (estado.modoEditar) { b.textContent = "Atualizar quantidade"; b.disabled = false; }
    else { b.textContent = "Já lançado"; b.disabled = true; }
  } else {
    b.textContent = "Salvar lançamento";
    b.disabled = false;
  }
}

function mostrarAvisoDuplicado() {
  const l = estado.existente;
  const pendente = l.status === "pendente";
  $("#aviso-dup").innerHTML = `
    <b>Este produto já foi lançado com esse vencimento.</b><br>
    ${esc(l.produtoNome)} • vence ${formatarData(l.validade)} • ${esc(l.quantidade)} un. •
    ${formatarHora(l.criadoEm)}${l.responsavel ? " • " + esc(l.responsavel) : ""} • ${esc(ROTULO_STATUS[l.status] || l.status)}<br>
    ${pendente
      ? "Se a quantidade estiver errada, corrija. Se não, não precisa lançar de novo."
      : "O gerente já decidiu sobre ele. Não é possível alterar."}
    <div class="acoes" style="margin-top:8px">
      ${pendente ? '<button type="button" class="btn sec pequeno" id="btn-corrigir">Corrigir quantidade</button>' : ""}
      <a class="btn sec pequeno" href="setor.html">Voltar à lista</a>
    </div>`;
  $("#aviso-dup").classList.remove("oculto");
  const b = $("#btn-corrigir");
  if (b) {
    b.addEventListener("click", () => {
      estado.modoEditar = true;
      $("#quantidade").value = estado.existente.quantidade;
      $("#quantidade").focus();
      atualizarBotao();
    });
  }
}

async function verificarDuplicado() {
  const t = ++tokenDup;
  estado.existente = null;
  estado.modoEditar = false;
  esconder("#aviso-dup");
  const validade = $("#validade").value;
  const id = idLancamento($("#nome").value, validade);
  if (!id || !dataValidaISO(validade)) { atualizarBotao(); return; }
  try {
    const s = await getDoc(doc(db, "mercados", M, "lancamentos", id));
    if (t !== tokenDup) return;
    if (s.exists()) {
      estado.existente = { id, ...s.data() };
      mostrarAvisoDuplicado();
    }
  } catch (e) { console.error(e); }
  if (t === tokenDup) atualizarBotao();
}
$("#validade").addEventListener("change", verificarDuplicado);
$("#nome").addEventListener("change", verificarDuplicado);
$("#nome").addEventListener("input", () => {
  // Mudou o nome depois de um aviso: o aviso e a correção valiam para o nome anterior.
  if (estado.existente || estado.modoEditar) verificarDuplicado();
});

// ---------- salvar ----------
function sucesso(texto) {
  $("#texto-sucesso").textContent = texto;
  esconder("#card-dados");
  $("#card-sucesso").classList.remove("oculto");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Novo produto sem recarregar a página: mantém quem está salvando e a data.
$("#btn-outro").addEventListener("click", () => {
  tokenDup++;
  estado.existente = null;
  estado.modoEditar = false;
  ["#nome", "#validade", "#quantidade"].forEach((s) => { $(s).value = ""; });
  esconder("#aviso-dup");
  esconder("#msg");
  esconder("#card-sucesso");
  $("#card-dados").classList.remove("oculto");
  atualizarBotao();
  carregarSugestoes();
  window.scrollTo({ top: 0 });
  $("#nome").focus();
});

$("#btn-salvar").addEventListener("click", async () => {
  esconder("#msg");
  const erro = (t) => mostrar("#msg", t, "erro");

  const responsavel = $("#responsavel").value.trim().replace(/\s+/g, " ");
  const dataLanc = $("#data-lanc").value;
  const nome = $("#nome").value.trim().replace(/\s+/g, " ");
  const validade = $("#validade").value;
  const qtd = Number($("#quantidade").value);
  const qtdOk = Number.isInteger(qtd) && qtd >= 1 && qtd <= 9999;

  const botao = $("#btn-salvar");
  botao.disabled = true;
  try {
    // Corrigir a quantidade de um lançamento que já existe
    if (estado.existente && estado.modoEditar) {
      if (!qtdOk) return erro("Informe a quantidade (número inteiro maior que zero).");
      await updateDoc(
        doc(db, "mercados", M, "lancamentos", estado.existente.id),
        { quantidade: qtd, atualizadoEm: serverTimestamp() }
      );
      sucesso("Quantidade atualizada para " + qtd + " un.");
      return;
    }

    if (responsavel.length < 2) return erro("Digite o nome de quem está salvando.");
    if (!dataValidaISO(dataLanc) || dataLanc > hojeISO() || dataLanc < dataMaisDiasISO(-6)) {
      return erro("A data do lançamento deve ser de hoje ou dos últimos 6 dias.");
    }
    if (nome.length < 2) return erro("Digite o nome do produto.");
    if (chaveProduto(nome).length < 2) return erro("O nome do produto precisa ter letras ou números.");
    if (!dataValidaISO(validade)) return erro("Informe o vencimento.");
    if (!qtdOk) return erro("Informe a quantidade (número inteiro maior que zero).");

    const dias = diasRestantes(validade);
    if (dias < 0 && !confirm("Esta data já passou. Lançar como produto vencido?")) return;
    if (dias > 730 && !confirm("O vencimento está a mais de 2 anos. A data está certa?")) return;

    // Confere de novo se já existe, antes de criar
    await verificarDuplicado();
    if (estado.existente) return;

    await setDoc(doc(db, "mercados", M, "lancamentos", idLancamento(nome, validade)), {
      chave: chaveProduto(nome),
      produtoNome: nome,
      validade,
      quantidade: qtd,
      responsavel: responsavel.slice(0, 40),
      lojaNome: estado.loja,
      setorUid: UID,
      setorNome: perfil.setorNome,
      status: "pendente",
      diaCriacao: dataLanc,
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp()
    });
    try { localStorage.setItem(CHAVE_RESP, responsavel); } catch {}

    sucesso(`${nome}: ${qtd} un., vence ${formatarData(validade)}. Lançado por ${responsavel} no setor ${perfil.setorNome}.`);
  } catch (e) {
    console.error(e);
    if (e && e.code === "permission-denied") {
      erro("Não foi possível salvar. Pode ser que este produto já tenha sido lançado.");
      await verificarDuplicado();
    } else {
      erro(mensagemErro(e));
    }
  } finally {
    if ($("#card-sucesso").classList.contains("oculto")) atualizarBotao();
  }
});
