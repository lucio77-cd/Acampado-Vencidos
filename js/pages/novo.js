import {
  db, exigirPerfil, doc, getDoc, setDoc, updateDoc, collection,
  query, where, limit, getDocs, serverTimestamp
} from "../firebase.js";
import {
  $, esc, hojeISO, dataMaisDiasISO, diasRestantes, formatarData, dataValidaISO,
  chaveProduto, ROTULO_STATUS, mensagemErro, toast
} from "../util.js";
import { abrirLeitor, limparCodigoBarras, codigoBarrasValido, leitorDisponivel } from "../scanner.js";
import { catalogoLocal, sincronizarCatalogo, buscarCodigo, guardarLocal } from "../catalogo.js";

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
// Os nomes ficam guardados no aparelho por 12 horas: abrir a tela não lê o Firestore toda vez.
const CHAVE_NOMES = "vencimentos.nomes." + UID;
const VALIDADE_NOMES = 12 * 60 * 60 * 1000;
const nomesLanc = new Map();   // chave do nome -> nome

function lerNomesCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CHAVE_NOMES) || "null");
    if (c && Array.isArray(c.nomes)) return c;
  } catch {}
  return null;
}
function gravarNomesCache(c) {
  try { localStorage.setItem(CHAVE_NOMES, JSON.stringify(c)); } catch {}
}

function desenharSugestoes() {
  $("#sugestoes").innerHTML = [...nomesLanc.values()]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((n) => `<option value="${esc(n)}"></option>`).join("");
}

async function carregarSugestoes() {
  let c = lerNomesCache();
  if (!c || Date.now() - (c.em || 0) > VALIDADE_NOMES) {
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
      c = { em: Date.now(), nomes: [...nomes.values()] };
      gravarNomesCache(c);
    } catch (e) { console.error(e); }
  }
  if (c) c.nomes.forEach((n) => nomesLanc.set(chaveProduto(n), n));
  desenharSugestoes();
}

// Nome recém-lançado: entra nas sugestões sem nova leitura do servidor.
function lembrarNome(nome) {
  nomesLanc.set(chaveProduto(nome), nome);
  desenharSugestoes();
  const c = lerNomesCache();
  if (c && !c.nomes.includes(nome)) { c.nomes.push(nome); gravarNomesCache(c); }
}

// ---------- produtos já salvos (catálogo do mercado) e código de barras ----------
// O catálogo guarda nome e código de cada produto lido uma vez; o id do documento é o próprio código.
// Uma cópia fica no aparelho (catalogo.js) e só o que mudou é lido de novo, para poupar leituras.
const porCodigo = new Map();   // código -> { nome, codigo }
let resultadosAtuais = [];

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function aplicarCatalogo(mapa) {
  porCodigo.clear();
  mapa.forEach((item, codigo) => porCodigo.set(codigo, item));
}

// Produtos do catálogo mais os nomes já lançados que ainda não têm código salvo.
function listaSalvos() {
  const lista = [...porCodigo.values()];
  const usadas = new Set(lista.map((p) => chaveProduto(p.nome)));
  nomesLanc.forEach((nome, chave) => { if (!usadas.has(chave)) lista.push({ nome, codigo: "" }); });
  return lista;
}

function desenharResultados() {
  const q = semAcento($("#busca").value).trim();
  const todos = listaSalvos().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  resultadosAtuais = todos
    .filter((p) => !q || semAcento(p.nome).includes(q) || (p.codigo && p.codigo.toLowerCase().includes(q)))
    .slice(0, 30);
  const caixa = $("#resultados");
  caixa.innerHTML = resultadosAtuais.length
    ? resultadosAtuais.map((p, i) => `
        <button type="button" class="resultado" role="option" data-i="${i}">
          <b>${esc(p.nome)}</b>
          <small>${p.codigo ? "Código " + esc(p.codigo) : "Sem código salvo"}</small>
        </button>`).join("")
    : '<div class="vazio">Nenhum produto salvo encontrado. Preencha abaixo e salve: ele entra na lista.</div>';
  caixa.classList.remove("oculto");
}

const esconderResultados = () => $("#resultados").classList.add("oculto");
$("#busca").addEventListener("focus", desenharResultados);
$("#busca").addEventListener("input", desenharResultados);
document.addEventListener("click", (ev) => {
  if (!ev.target.closest(".busca-salvos")) esconderResultados();
});
$("#resultados").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-i]");
  if (!b) return;
  const p = resultadosAtuais[Number(b.dataset.i)];
  if (!p) return;
  $("#nome").value = p.nome;
  tokenCodigo++;   // descarta uma busca de código ainda em andamento
  $("#codigo").value = p.codigo || "";
  $("#busca").value = "";
  esconderResultados();
  infoCodigo(p.codigo ? "Produto salvo: o código já está preenchido." : "");
  verificarDuplicado();
  $("#validade").focus();
});

const TEXTO_CODIGO = "O código lido fica salvo; na próxima vez o nome do produto aparece sozinho.";
function infoCodigo(texto) { $("#codigo-info").textContent = texto || TEXTO_CODIGO; }

// Código lido (ou digitado): se já está no catálogo, o nome vem sozinho.
// Consulta só esse código no servidor (1 leitura); sem rede, usa a cópia guardada no aparelho.
let tokenCodigo = 0;
async function aplicarCodigo(bruto) {
  const t = ++tokenCodigo;
  const codigo = limparCodigoBarras(bruto);
  $("#codigo").value = codigo;
  if (!codigo) { infoCodigo(); verificarDuplicado(); return; }
  if (!codigoBarrasValido(codigo)) {
    infoCodigo("Código inválido: use de 4 a 20 letras, números ou hífen.");
    verificarDuplicado();
    return;
  }
  infoCodigo("Procurando o produto...");
  let salvo = await buscarCodigo(M, codigo);
  if (t !== tokenCodigo) return;
  if (salvo === undefined) salvo = porCodigo.get(codigo) || null;   // sem rede
  if (salvo) {
    porCodigo.set(codigo, salvo);
    $("#nome").value = salvo.nome;
    infoCodigo("Produto reconhecido: " + salvo.nome + ".");
    verificarDuplicado();
    $("#validade").focus();
  } else {
    porCodigo.delete(codigo);
    infoCodigo("Código novo: ele será salvo junto com este produto.");
    verificarDuplicado();
    $("#nome").focus();
  }
}
$("#codigo").addEventListener("change", () => aplicarCodigo($("#codigo").value));
$("#codigo").addEventListener("input", () => {
  // Mudou o código depois de um aviso: o aviso e a correção valiam para o código anterior.
  if (estado.existente || estado.modoEditar) verificarDuplicado();
});

// Abre a câmera; produto conhecido volta com o nome preenchido e o cursor no vencimento.
const botoesLer = ["#btn-ler", "#btn-ler-rapido", "#btn-proximo"].map((s) => $(s));
async function lerCodigo() {
  botoesLer.forEach((b) => { b.disabled = true; });
  try {
    const lido = await abrirLeitor();
    if (lido) await aplicarCodigo(lido);
  } catch (e) {
    toast(e && e.message ? e.message : "Não consegui abrir a câmera.", 5000);
  } finally {
    botoesLer.forEach((b) => { b.disabled = false; });
  }
}
botoesLer.forEach((b) => b.addEventListener("click", lerCodigo));
// Sem leitura pela câmera (ex.: iPhone), os botões grandes saem e sobra o campo de código.
if (!leitorDisponivel()) {
  $("#btn-ler-rapido").classList.add("oculto");
  $("#btn-proximo").classList.add("oculto");
}

// Vencimento escolhido: o cursor vai direto para a quantidade, e Enter salva.
// Só a partir do ano 2000: ao digitar o ano no computador, "0002" já é uma data válida
// e o cursor pularia no meio da digitação.
$("#validade").addEventListener("change", () => {
  const v = $("#validade").value;
  if (dataValidaISO(v) && v >= "2000-01-01") $("#quantidade").focus();
});
$("#quantidade").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") {
    ev.preventDefault();
    $("#btn-salvar").click();
  }
});

aplicarCatalogo(catalogoLocal(M));
sincronizarCatalogo(M).then(aplicarCatalogo);
carregarSugestoes();

// ---------- duplicado: mesmo produto e mesmo vencimento neste setor ----------
// Com código de barras, o produto é identificado pelo código (nomes parecidos não se confundem).
// Sem código, vale o nome (sem acento, até 40 caracteres).
function chaveLancamento(nome, codigo) {
  return codigo && codigoBarrasValido(codigo) ? codigo.toLowerCase() : chaveProduto(nome);
}

function idLancamento(nome, validade, codigo) {
  const chave = chaveLancamento(nome, codigo);
  return chave.length >= 2 ? `${UID}_${chave}_${validade}` : "";
}

let salvando = false;

function atualizarBotao() {
  const b = $("#btn-salvar");
  if (salvando) { b.disabled = true; return; }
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
      : l.perdido
      ? 'Ele já foi retirado como vencido. Se achou mais unidades, use <a href="retirar.html">Lançar perdido</a>.'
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
  const id = idLancamento($("#nome").value, validade, limparCodigoBarras($("#codigo").value));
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
// Se o código é de um produto do catálogo e o nome foi trocado, o código era do outro produto:
// mantê-lo faria o produto novo aparecer como "já lançado".
function soltarCodigoDeOutroProduto() {
  const salvo = porCodigo.get(limparCodigoBarras($("#codigo").value));
  const nome = $("#nome").value.trim().replace(/\s+/g, " ");
  if (!salvo || !nome || chaveProduto(salvo.nome) === chaveProduto(nome)) return false;
  tokenCodigo++;
  $("#codigo").value = "";
  infoCodigo("O código era de \"" + salvo.nome + "\" e foi retirado. Leia o código do produto novo, se tiver.");
  return true;
}
$("#validade").addEventListener("change", verificarDuplicado);
$("#nome").addEventListener("change", () => { soltarCodigoDeOutroProduto(); verificarDuplicado(); });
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
function novoLancamento(focar = true) {
  tokenDup++;
  tokenCodigo++;
  estado.existente = null;
  estado.modoEditar = false;
  ["#nome", "#validade", "#quantidade", "#codigo", "#busca"].forEach((s) => { $(s).value = ""; });
  infoCodigo();
  esconderResultados();
  esconder("#aviso-dup");
  esconder("#msg");
  esconder("#card-sucesso");
  $("#card-dados").classList.remove("oculto");
  atualizarBotao();
  window.scrollTo({ top: 0 });
  if (focar) $("#nome").focus();
}
$("#btn-outro").addEventListener("click", () => novoLancamento());
// Fluxo rápido: limpa a tela e já abre a câmera para o próximo produto.
$("#btn-proximo").addEventListener("click", () => { novoLancamento(false); lerCodigo(); });

$("#btn-salvar").addEventListener("click", async () => {
  if (salvando) return;
  esconder("#msg");
  const erro = (t) => mostrar("#msg", t, "erro");
  soltarCodigoDeOutroProduto();

  const responsavel = $("#responsavel").value.trim().replace(/\s+/g, " ");
  const dataLanc = $("#data-lanc").value;
  const nome = $("#nome").value.trim().replace(/\s+/g, " ");
  const validade = $("#validade").value;
  const qtd = Number($("#quantidade").value);
  const qtdOk = Number.isInteger(qtd) && qtd >= 1 && qtd <= 9999;
  const codigo = limparCodigoBarras($("#codigo").value);

  salvando = true;
  atualizarBotao();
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
    if (codigo && !codigoBarrasValido(codigo)) return erro("Código de barras inválido: use de 4 a 20 letras, números ou hífen.");
    if (!dataValidaISO(validade)) return erro("Informe o vencimento.");
    if (!qtdOk) return erro("Informe a quantidade (número inteiro maior que zero).");

    const dias = diasRestantes(validade);
    if (dias < 0 && !confirm("Esta data já passou. Lançar como produto vencido?")) return;
    if (dias > 730 && !confirm("O vencimento está a mais de 2 anos. A data está certa?")) return;

    // Confere de novo se já existe, antes de criar
    await verificarDuplicado();
    if (estado.existente) return;

    await setDoc(doc(db, "mercados", M, "lancamentos", idLancamento(nome, validade, codigo)), {
      chave: chaveLancamento(nome, codigo),
      produtoNome: nome,
      validade,
      quantidade: qtd,
      responsavel: responsavel.slice(0, 40),
      lojaNome: estado.loja,
      setorUid: UID,
      setorNome: perfil.setorNome,
      ...(codigo ? { codigoBarras: codigo } : {}),
      status: "pendente",
      diaCriacao: dataLanc,
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp()
    });
    try { localStorage.setItem(CHAVE_RESP, responsavel); } catch {}
    lembrarNome(nome);

    // Código novo: entra no catálogo, para o próximo lançamento reconhecer o produto sozinho.
    // Se falhar (ex.: o código já existe), o lançamento já está salvo e segue normalmente.
    if (codigo && !porCodigo.has(codigo)) {
      try {
        await setDoc(doc(db, "mercados", M, "produtos", codigo), {
          nome, codigo, atualizadoEm: serverTimestamp()
        });
        porCodigo.set(codigo, { nome, codigo });
        guardarLocal(M, codigo, nome);
      } catch (e) { console.error(e); }
    }

    sucesso(`${nome}: ${qtd} un., vence ${formatarData(validade)}. Lançado por ${responsavel} no setor ${perfil.setorNome}.`);
  } catch (e) {
    console.error(e);
    if (e && e.code === "permission-denied") {
      await verificarDuplicado();
      if (!estado.existente) {
        erro("O servidor recusou a gravação (sem permissão). Este produto não foi salvo. " +
             "Avise o gerente: confira se as regras do Firestore foram publicadas.");
      }
    } else {
      erro(mensagemErro(e));
    }
  } finally {
    salvando = false;
    if ($("#card-sucesso").classList.contains("oculto")) atualizarBotao();
  }
});

// ---------- atalhos de entrada ----------
// novo.html?nome=...&codigo=... ("Lançar de novo" na lista do setor): só falta vencimento e quantidade.
// novo.html?ler=1: abre a câmera ao entrar.
{
  const params = new URLSearchParams(location.search);
  const nomeUrl = (params.get("nome") || "").trim().replace(/\s+/g, " ").slice(0, 80);
  const codigoUrl = limparCodigoBarras(params.get("codigo") || "");
  if (nomeUrl) $("#nome").value = nomeUrl;
  if (codigoUrl && codigoBarrasValido(codigoUrl)) await aplicarCodigo(codigoUrl);
  if (nomeUrl) {
    if (!codigoUrl) infoCodigo("Produto escolhido da lista: informe o vencimento e a quantidade.");
    verificarDuplicado();
    $("#validade").focus();
  }
  if (params.get("ler") === "1" && !nomeUrl && leitorDisponivel()) lerCodigo();
}
