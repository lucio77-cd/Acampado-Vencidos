import {
  db, exigirPerfil, doc, getDoc, setDoc, updateDoc, collection,
  query, where, limit, getDocs, serverTimestamp
} from "../firebase.js";
import {
  $, esc, hojeISO, diasRestantes, formatarData, dataValidaISO,
  ROTULO_STATUS, toast, mensagemErro
} from "../util.js";

const { user, perfil } = await exigirPerfil("setor");
const M = perfil.mercadoId;
const UID = user.uid;
$("#sub").textContent = "Setor: " + perfil.setorNome;

// Bibliotecas de CDN com versão exata e SRI: o navegador recusa o arquivo se ele for alterado.
// Ao trocar a versão, recalcule a hash do arquivo: openssl dgst -sha384 -binary ARQUIVO | openssl base64 -A
const ZXING = {
  url: "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js",
  integridade: "sha384-BzBxP10ZE72aitqj5UMmUsbKFliP/DZqA8Wq+BNNhlIJDGoEd1tpkMYXOg9+n6sB"
};
const TESS = {
  url: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  integridade: "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F"
};

const estado = { codigo: "", nomeCatalogo: "", existente: null, modoEditar: false };
let tokenDup = 0;

// ---------- utilidades ----------
// Guarda a promessa de cada script: uma segunda chamada espera o carregamento em andamento
// em vez de seguir antes de a biblioteca existir.
const scriptsCarregando = new Map();
function carregarScript({ url, integridade }) {
  if (scriptsCarregando.has(url)) return scriptsCarregando.get(url);
  const promessa = new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = url;
    s.integrity = integridade;
    s.crossOrigin = "anonymous";
    s.onload = () => ok();
    s.onerror = () => {
      console.error("Falha ao carregar o script (rede ou verificação SRI):", url);
      s.remove();
      scriptsCarregando.delete(url);
      falha(new Error("Não consegui carregar um componente. Verifique a internet."));
    };
    document.head.appendChild(s);
  });
  scriptsCarregando.set(url, promessa);
  return promessa;
}

function mostrar(sel, texto, tipo) {
  const el = $(sel);
  if (texto !== undefined) el.textContent = texto;
  if (tipo) el.className = "msg " + tipo;
  el.classList.remove("oculto");
}
const esconder = (sel) => $(sel).classList.add("oculto");
const idLancamento = (validade) => `${UID}_${estado.codigo}_${validade}`;
const formatarHora = (ts) =>
  ts && ts.toDate
    ? ts.toDate().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "agora";

// Confere o dígito verificador de códigos GTIN (EAN-8, UPC-A, EAN-13, GTIN-14).
// Outros formatos (code 128, code 39...) não têm esse dígito e passam direto.
function gtinValido(c) {
  if (!/^(\d{8}|\d{12,14})$/.test(c)) return true;
  const d = c.split("").map(Number);
  const dv = d.pop();
  const soma = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === dv;
}

// ---------- câmera e leitor de código de barras ----------
let stream = null;
let timer = null;
let leitorZX = null;
let lido = false;

function pararCamera() {
  clearInterval(timer);
  timer = null;
  if (leitorZX) { try { leitorZX.reset(); } catch {} leitorZX = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  $("#video").srcObject = null;
  esconder("#area-scanner");
  esconder("#btn-parar");
  $("#btn-ler").classList.remove("oculto");
}

function achou(valor) {
  if (lido) return;
  const c = String(valor).replace(/[^0-9A-Za-z]/g, "");
  if (c.length < 6) return;
  lido = true;
  if (navigator.vibrate) navigator.vibrate(120);
  pararCamera();
  definirCodigo(c);
}

async function iniciarCamera() {
  lido = false;
  $("#area-scanner").classList.remove("oculto");
  $("#btn-parar").classList.remove("oculto");
  $("#btn-ler").classList.add("oculto");

  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false
  });
  const video = $("#video");
  video.srcObject = stream;
  await video.play();

  if ("BarcodeDetector" in window) {
    const detector = new BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"]
    });
    timer = setInterval(async () => {
      try {
        const r = await detector.detect(video);
        if (r.length) achou(r[0].rawValue);
      } catch {}
    }, 250);
  } else {
    await carregarScript(ZXING);
    leitorZX = new ZXing.BrowserMultiFormatReader();
    leitorZX.decodeFromVideoElement(video, (resultado) => {
      if (resultado) achou(resultado.getText());
    });
  }
}

$("#btn-ler").addEventListener("click", async () => {
  esconder("#msg-codigo");
  try {
    await iniciarCamera();
  } catch (e) {
    console.error(e);
    pararCamera();
    const negou = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
    mostrar("#msg-codigo",
      negou
        ? "A câmera foi bloqueada. Permita o uso da câmera no navegador ou digite o código."
        : (e && e.message) || "Não consegui abrir a câmera. Digite o código.",
      "erro");
  }
});
$("#btn-parar").addEventListener("click", pararCamera);
window.addEventListener("pagehide", pararCamera);

$("#btn-usar").addEventListener("click", () => {
  esconder("#msg-codigo");
  const c = $("#codigo-manual").value.replace(/[^0-9A-Za-z]/g, "");
  if (c.length < 6) return mostrar("#msg-codigo", "Digite o código de barras completo.", "erro");
  if (!gtinValido(c) &&
      !confirm("O dígito verificador deste código não confere, então pode haver erro de digitação.\n\nUsar mesmo assim?")) return;
  pararCamera();
  definirCodigo(c);
});

// ---------- código definido: carrega o produto ----------
async function definirCodigo(codigo) {
  tokenDup++; // descarta qualquer verificação de duplicado do código anterior ainda em andamento
  estado.codigo = codigo;
  estado.nomeCatalogo = "";
  estado.existente = null;
  estado.modoEditar = false;

  mostrar("#codigo-ok", "Código: " + codigo, "ok");
  $("#card-dados").classList.remove("oculto");
  $("#validade").value = "";
  $("#lote").value = "";
  $("#quantidade").value = "";
  esconder("#ocr-msg");
  esconder("#ocr-bruto");
  esconder("#aviso-dup");
  esconder("#msg");
  $("#historico").textContent = "";

  try {
    const s = await getDoc(doc(db, "mercados", M, "produtos", codigo));
    if (s.exists()) estado.nomeCatalogo = s.data().nome || "";
  } catch (e) { console.error(e); }

  $("#nome").value = estado.nomeCatalogo;
  $("#nome").readOnly = !!estado.nomeCatalogo; // o nome do catálogo só o gerente altera
  mostrar("#info-produto",
    estado.nomeCatalogo
      ? "Produto já cadastrado. O nome vem do catálogo; se estiver errado, avise o gerente."
      : "Produto novo: digite o nome uma vez. Nos próximos lançamentos ele aparece sozinho.",
    "info");

  atualizarBotao();
  carregarHistorico();
  $("#card-dados").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function carregarHistorico() {
  const el = $("#historico");
  el.textContent = "";
  try {
    const snap = await getDocs(query(
      collection(db, "mercados", M, "lancamentos"),
      where("setorUid", "==", UID),
      where("codigoBarras", "==", estado.codigo),
      limit(10)
    ));
    if (snap.empty) return;
    const linhas = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (a.validade < b.validade ? -1 : 1))
      .map((l) => `${formatarData(l.validade)} (${l.quantidade} un., ${ROTULO_STATUS[l.status] || l.status})`);
    el.textContent = "Já lançados neste setor: " + linhas.join(" • ");
  } catch (e) { console.error(e); }
}

// ---------- duplicado ----------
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
    <b>Este produto já foi lançado.</b><br>
    ${esc(l.produtoNome)} • validade ${formatarData(l.validade)} • ${esc(l.quantidade)} un. •
    ${formatarHora(l.criadoEm)} • ${esc(ROTULO_STATUS[l.status] || l.status)}<br>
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
  if (!estado.codigo || !dataValidaISO(validade)) { atualizarBotao(); return; }
  try {
    const id = idLancamento(validade);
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

// ---------- leitura do rótulo (foto -> texto) ----------
// Palavras que indicam validade. O fim de palavra evita "VALOR", "USER" e "EXPORT".
const RE_VALIDADE = /VAL(?![A-Z])|VALID|VENC|CONSUM|USAR|USE(?![A-Z])|BEST|EXP(?![A-Z])|EXPIR/;
const MESES = {
  JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12,
  FEB: 2, APR: 4, MAY: 5, AUG: 8, SEP: 9, OCT: 10, DEC: 12
};
const pad = (n) => String(n).padStart(2, "0");

function montarISO(d, m, a) {
  if (a < 100) a += 2000;
  const iso = `${a}-${pad(m)}-${pad(d)}`;
  return dataValidaISO(iso) ? iso : null;
}

// "parcial" marca datas só com mês e ano, que são fáceis de confundir com peso, preço ou lote.
function varrer(texto, regex, fazISO, achados, parcial = false) {
  return texto.replace(regex, (...a) => {
    const casou = a[0];
    const posicao = a[a.length - 2];
    const iso = fazISO(a);
    if (iso) {
      achados.push({
        iso,
        parcial,
        // +1: a regex de mês/ano consome o caractere anterior à data; sem ele "VAL10/27" perde o "L"
        ctx: texto.slice(Math.max(0, posicao - 18), posicao + 1),
        ctxLongo: texto.slice(Math.max(0, posicao - 30), posicao + 1)
      });
    }
    return " ".repeat(casou.length);
  });
}

function acharValidade(texto) {
  const achados = [];
  let t = texto.toUpperCase().replace(/[\r\n]+/g, " ").replace(/\s+/g, " ");

  // 15/06/2026, 15.06.26, 15-06-2026
  t = varrer(t, /(\d{1,2}) ?[\/.\-] ?(\d{1,2}) ?[\/.\-] ?(\d{4}|\d{2})(?!\d)/g,
    (a) => montarISO(+a[1], +a[2], +a[3]), achados);

  // 15JUN26, 15 JUN 2026, 15/JUN/26
  t = varrer(t, /(\d{1,2}) ?[\/.\-]? ?(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ|FEB|APR|MAY|AUG|SEP|OCT|DEC)[A-Z]* ?[\/.\-]? ?(\d{4}|\d{2})(?!\d)/g,
    (a) => montarISO(+a[1], MESES[a[2]], +a[3]), achados);

  // 06/2026 ou 06/26 (mês/ano): vale até o último dia do mês
  t = varrer(t, /(^|\D)(\d{1,2}) ?[\/.\-] ?(\d{4}|\d{2})(?!\d)/g, (a) => {
    const m = +a[2];
    let y = +a[3];
    if (m < 1 || m > 12) return null;
    if (y < 100) y += 2000;
    return montarISO(new Date(y, m, 0).getDate(), m, y);
  }, achados, true);

  const anoAtual = new Date().getFullYear();
  const plausiveis = achados.filter((x) => {
    const ano = +x.iso.slice(0, 4);
    if (ano < anoAtual - 1 || ano > anoAtual + 5) return false;
    // Mês/ano (ex.: 10/26, 11.26) só vale perto de "VAL", "VENC"...; sozinho pode ser peso, preço ou lote.
    return !x.parcial || RE_VALIDADE.test(x.ctxLongo);
  });
  if (!plausiveis.length) return null;

  const pontos = (x) =>
    (RE_VALIDADE.test(x.ctx) ? 10 : 0) -
    (/FAB|PROD|EMB|ENV|MFG/.test(x.ctx) ? 10 : 0);
  plausiveis.sort((a, b) => pontos(b) - pontos(a) || (a.iso < b.iso ? 1 : -1));
  return plausiveis[0].iso;
}

function acharLote(texto) {
  const t = texto.toUpperCase().replace(/[\r\n]+/g, " ");
  let m = t.match(/\b(?:LOTE|LOT|LT) ?[:.\-]? ?([A-Z0-9][A-Z0-9\-\/]{2,14})/);
  if (!m) m = t.match(/\bL ?[:.] ?([A-Z0-9][A-Z0-9\-\/]{2,14})/);
  return m ? m[1] : "";
}

async function prepararImagem(arquivo) {
  const bmp = await createImageBitmap(arquivo);
  const maximo = 1800;
  const escala = Math.min(1, maximo / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (bmp.close) bmp.close();
  return canvas;
}

function progresso(p, status) {
  $("#barra").style.width = Math.round(p * 100) + "%";
  let texto = "Lendo o rótulo...";
  if (status && status.indexOf("language") !== -1) texto = "Baixando o idioma (só na primeira vez)...";
  else if (status && status.indexOf("initializ") !== -1) texto = "Preparando a leitura...";
  $("#ocr-texto").textContent = texto + " " + Math.round(p * 100) + "%";
}

async function lerRotulo(arquivo) {
  await carregarScript(TESS);
  const canvas = await prepararImagem(arquivo);
  const worker = await Tesseract.createWorker("eng", 1, {
    logger: (m) => { if (typeof m.progress === "number") progresso(m.progress, m.status); }
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "11" });
    const { data } = await worker.recognize(canvas);
    return data.text || "";
  } finally {
    await worker.terminate();
  }
}

$("#btn-foto").addEventListener("click", () => $("#foto").click());

$("#foto").addEventListener("change", async (ev) => {
  const arquivo = ev.target.files && ev.target.files[0];
  ev.target.value = "";
  if (!arquivo) return;

  esconder("#ocr-msg");
  $("#barra").style.width = "0%";
  $("#ocr-texto").textContent = "Preparando...";
  $("#ocr-status").classList.remove("oculto");
  $("#btn-foto").disabled = true;
  try {
    const texto = await lerRotulo(arquivo);
    const dataISO = acharValidade(texto);
    const lote = acharLote(texto);

    $("#ocr-pre").textContent = texto.trim() || "(nada lido)";
    $("#ocr-bruto").classList.remove("oculto");

    const achados = [];
    if (dataISO) { $("#validade").value = dataISO; achados.push("validade " + formatarData(dataISO)); }
    if (lote) { $("#lote").value = lote; achados.push("lote " + lote); }

    if (achados.length) {
      mostrar("#ocr-msg", "Li: " + achados.join(" e ") + ". Confira antes de salvar, a leitura pode errar.", "aviso");
    } else {
      mostrar("#ocr-msg", "Não consegui achar a data na foto. Tente de novo mais perto e com boa luz, ou digite abaixo.", "aviso");
    }
    await verificarDuplicado();
    $("#quantidade").focus();
  } catch (e) {
    console.error(e);
    mostrar("#ocr-msg", ((e && e.message) || "Não consegui ler a foto.") + " Digite a data e o lote abaixo.", "aviso");
  } finally {
    $("#ocr-status").classList.add("oculto");
    $("#btn-foto").disabled = false;
  }
});

// ---------- salvar ----------
function sucesso(texto) {
  $("#texto-sucesso").textContent = texto;
  esconder("#card-codigo");
  esconder("#card-dados");
  $("#card-sucesso").classList.remove("oculto");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

$("#btn-salvar").addEventListener("click", async () => {
  esconder("#msg");
  const erro = (t) => mostrar("#msg", t, "erro");

  const nome = $("#nome").value.trim();
  const validade = $("#validade").value;
  const lote = $("#lote").value.trim().toUpperCase().slice(0, 30);
  const qtd = Number($("#quantidade").value);
  const qtdOk = Number.isInteger(qtd) && qtd >= 1 && qtd <= 9999;

  if (!estado.codigo) return erro("Leia ou digite o código de barras.");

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

    if (nome.length < 2) return erro("Digite o nome do produto.");
    if (!dataValidaISO(validade)) return erro("Informe a data de validade.");
    if (!qtdOk) return erro("Informe a quantidade (número inteiro maior que zero).");

    const dias = diasRestantes(validade);
    if (dias < 0 && !confirm("Esta data já passou. Lançar como produto vencido?")) return;
    if (dias > 730 && !confirm("A validade está a mais de 2 anos. A data está certa?")) return;

    // Confere de novo se já existe, antes de criar
    await verificarDuplicado();
    if (estado.existente) return;

    await setDoc(doc(db, "mercados", M, "lancamentos", idLancamento(validade)), {
      codigoBarras: estado.codigo,
      produtoNome: nome,
      validade,
      lote,
      quantidade: qtd,
      setorUid: UID,
      setorNome: perfil.setorNome,
      status: "pendente",
      diaCriacao: hojeISO(),
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp()
    });

    if (nome !== estado.nomeCatalogo) {
      try {
        await setDoc(
          doc(db, "mercados", M, "produtos", estado.codigo),
          { nome, atualizadoEm: serverTimestamp() },
          { merge: true }
        );
      } catch (e) { console.error(e); }
    }

    sucesso(`${nome}: ${qtd} un., validade ${formatarData(validade)}, lançado no setor ${perfil.setorNome}.`);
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
