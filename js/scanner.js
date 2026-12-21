// Leitor de código de barras pela câmera, sem bibliotecas externas.
// Usa o BarcodeDetector do navegador. O suporte varia por aparelho e sistema; onde ele não existe,
// a tela avisa e o código pode ser digitado (inclusive dentro da própria tela do leitor)
// ou lido por um leitor USB/Bluetooth.

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"];

export const CODIGO_RE = /^[0-9A-Za-z-]{4,20}$/;

export function limparCodigoBarras(texto) {
  return String(texto || "").trim().replace(/\s+/g, "").toUpperCase();
}

export function codigoBarrasValido(codigo) {
  return CODIGO_RE.test(codigo);
}

export function leitorDisponivel() {
  return "BarcodeDetector" in window && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

// ---------- conferência da leitura (funções puras, testáveis fora do navegador) ----------

// Dígito verificador de EAN-8, UPC-A (12), EAN-13 e GTIN-14.
export function gtinValido(codigo) {
  if (!/^\d+$/.test(codigo) || ![8, 12, 13, 14].includes(codigo.length)) return false;
  const corpo = codigo.slice(0, -1);
  let soma = 0;
  for (let i = 0; i < corpo.length; i++) {
    const digito = Number(corpo[corpo.length - 1 - i]);
    soma += digito * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (soma % 10)) % 10 === Number(codigo[codigo.length - 1]);
}

// Decide quando uma leitura vale. Devolve "ok", "aguardando", "incompleto" ou "formato".
// - GTIN (EAN/UPC) com dígito verificador certo: vale na primeira leitura, sem exigir quadros seguidos.
// - GTIN com dígito errado: leitura incompleta; só vale se o mesmo código aparecer 3 vezes na janela
//   (código interno da loja pode não ter dígito verificador).
// - Outros formatos (Code 128, Code 39...): o mesmo código duas vezes na janela, não precisa ser em sequência.
export function criarAceitador(janelaMs = 2500) {
  const vistos = new Map();   // código -> instantes recentes
  return (codigo, agora = Date.now()) => {
    if (!codigoBarrasValido(codigo)) return "formato";
    const ehGtin = /^\d+$/.test(codigo) && [8, 12, 13, 14].includes(codigo.length);
    if (ehGtin && gtinValido(codigo)) return "ok";
    const recentes = (vistos.get(codigo) || []).filter((t) => agora - t <= janelaMs);
    recentes.push(agora);
    vistos.set(codigo, recentes);
    const precisa = ehGtin ? 3 : 2;
    if (recentes.length >= precisa) return "ok";
    return ehGtin ? "incompleto" : "aguardando";
  };
}

// ---------- câmera ----------

async function criarDetector() {
  let formatos = FORMATOS;
  try {
    const aceitos = await window.BarcodeDetector.getSupportedFormats();
    const uteis = FORMATOS.filter((f) => aceitos.includes(f));
    if (uteis.length) formatos = uteis;
  } catch {}
  try {
    return new window.BarcodeDetector({ formats: formatos });
  } catch (e) {
    console.error(e);
    // Alguns aparelhos recusam a lista de formatos: tenta sem ela (lê o que o aparelho souber).
    return new window.BarcodeDetector();
  }
}

async function abrirCamera() {
  const pedidos = [
    { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    { facingMode: { ideal: "environment" } },
    true
  ];
  let ultimoErro = null;
  for (const video of pedidos) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (e) {
      ultimoErro = e;
      if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) break;
    }
  }
  const negou = ultimoErro && (ultimoErro.name === "NotAllowedError" || ultimoErro.name === "SecurityError");
  throw new Error(negou
    ? "Sem permissão para usar a câmera. Libere o acesso nas configurações do navegador ou digite o código."
    : "Não consegui abrir a câmera. Digite o código.");
}

// Abre a câmera numa tela cheia e devolve o código lido (texto) ou null se a pessoa cancelar.
// Se a câmera não puder ser usada, rejeita com uma mensagem em português.
export async function abrirLeitor() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("A câmera não está disponível neste aparelho (ou a página não é segura). Digite o código.");
  }
  if (!("BarcodeDetector" in window)) {
    throw new Error("Este navegador não lê código de barras pela câmera. Digite o código.");
  }

  const detector = await criarDetector();
  const stream = await abrirCamera();
  const trilha = stream.getVideoTracks()[0];
  let capacidades = {};
  try { capacidades = (trilha && trilha.getCapabilities && trilha.getCapabilities()) || {}; } catch {}

  // Foco contínuo, quando o aparelho permite: sem ele, código pequeno costuma ficar borrado.
  if (capacidades.focusMode && capacidades.focusMode.includes("continuous")) {
    trilha.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  }

  return new Promise((resolve) => {
    const tela = document.createElement("div");
    tela.className = "leitor";
    tela.setAttribute("role", "dialog");
    tela.setAttribute("aria-modal", "true");
    tela.setAttribute("aria-label", "Ler código de barras");
    tela.innerHTML =
      '<div class="leitor-caixa">' +
        "<h2>Ler código de barras</h2>" +
        '<div class="scanner"><video playsinline muted></video><div class="mira"></div></div>' +
        '<p class="meta" data-status aria-live="polite">Abrindo a câmera...</p>' +
        '<div class="leitor-controles oculto" data-controles>' +
          '<button type="button" class="btn sec pequeno oculto" data-lanterna>🔦 Lanterna</button>' +
          '<label class="oculto" data-zoom-rotulo>Zoom <input type="range" data-zoom></label>' +
        "</div>" +
        '<div class="leitor-manual">' +
          '<input type="text" inputmode="numeric" maxlength="20" autocomplete="off" placeholder="Ou digite o código aqui" data-manual>' +
          '<button type="button" class="btn pequeno" data-usar>Usar</button>' +
        "</div>" +
        '<button type="button" class="btn sec grande" data-cancelar>Cancelar</button>' +
      "</div>";
    document.body.appendChild(tela);

    const video = tela.querySelector("video");
    const status = tela.querySelector("[data-status]");
    const manual = tela.querySelector("[data-manual]");
    video.srcObject = stream;
    video.play().catch(() => {});

    let encerrado = false;
    let timer = 0;
    let rodada = 0;
    let errosSeguidos = 0;
    let viuAlgo = false;
    const inicio = Date.now();
    const aceitar = criarAceitador();
    const quadro = document.createElement("canvas");

    const fechar = (codigo) => {
      if (encerrado) return;
      encerrado = true;
      clearTimeout(timer);
      document.removeEventListener("keydown", aoTecla);
      stream.getTracks().forEach((t) => t.stop());
      tela.remove();
      resolve(codigo);
    };
    const aoTecla = (ev) => { if (ev.key === "Escape") fechar(null); };
    document.addEventListener("keydown", aoTecla);
    tela.querySelector("[data-cancelar]").addEventListener("click", () => fechar(null));

    // Digitar o código na própria tela do leitor: plano B quando a câmera não pega.
    const usarManual = () => {
      const codigo = limparCodigoBarras(manual.value);
      if (!codigoBarrasValido(codigo)) {
        status.textContent = "Código inválido: use de 4 a 20 letras, números ou hífen.";
        manual.focus();
        return;
      }
      fechar(codigo);
    };
    tela.querySelector("[data-usar]").addEventListener("click", usarManual);
    manual.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); usarManual(); }
    });

    // Lanterna e zoom, quando a câmera oferece.
    const controles = tela.querySelector("[data-controles]");
    const botaoLanterna = tela.querySelector("[data-lanterna]");
    const zoomRotulo = tela.querySelector("[data-zoom-rotulo]");
    const zoom = tela.querySelector("[data-zoom]");
    if (capacidades.torch) {
      let ligada = false;
      botaoLanterna.classList.remove("oculto");
      controles.classList.remove("oculto");
      botaoLanterna.addEventListener("click", async () => {
        try {
          await trilha.applyConstraints({ advanced: [{ torch: !ligada }] });
          ligada = !ligada;
          botaoLanterna.textContent = ligada ? "🔦 Desligar" : "🔦 Lanterna";
        } catch { status.textContent = "Este aparelho não deixou ligar a lanterna."; }
      });
    }
    if (capacidades.zoom && capacidades.zoom.max > capacidades.zoom.min) {
      zoom.min = capacidades.zoom.min;
      zoom.max = capacidades.zoom.max;
      zoom.step = capacidades.zoom.step || (capacidades.zoom.max - capacidades.zoom.min) / 20;
      zoom.value = capacidades.zoom.min;
      zoomRotulo.classList.remove("oculto");
      controles.classList.remove("oculto");
      zoom.addEventListener("input", () => {
        trilha.applyConstraints({ advanced: [{ zoom: Number(zoom.value) }] }).catch(() => {});
      });
    }

    // Uma rodada a cada ~120 ms. Alterna entre o quadro inteiro e o recorte central ampliado
    // (código pequeno ou longe costuma ser achado no recorte).
    const lerQuadro = async () => {
      const ehRecorte = rodada++ % 2 === 1;
      if (!ehRecorte) return detector.detect(video);
      const lv = video.videoWidth;
      const av = video.videoHeight;
      if (!lv || !av) return [];
      const sx = Math.round(lv * 0.05), sy = Math.round(av * 0.2);
      const sw = Math.round(lv * 0.9), sh = Math.round(av * 0.6);
      quadro.width = sw;
      quadro.height = sh;
      quadro.getContext("2d").drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
      return detector.detect(quadro);
    };

    const ler = async () => {
      if (encerrado) return;
      try {
        if (document.visibilityState === "visible" && video.readyState >= 2 && video.videoWidth) {
          if (!viuAlgo && Date.now() - inicio < 1500) {
            status.textContent = `Câmera pronta (${video.videoWidth}×${video.videoHeight}). Aponte para o código de barras.`;
          }
          const achados = await lerQuadro();
          errosSeguidos = 0;
          for (const a of achados || []) {
            const bruto = limparCodigoBarras(a.rawValue);
            if (!bruto) continue;
            viuAlgo = true;
            const veredito = aceitar(bruto);
            if (veredito === "ok") {
              try { if (navigator.vibrate) navigator.vibrate(60); } catch {}
              fechar(bruto);
              return;
            }
            status.textContent =
              veredito === "formato" ? "Código lido não é aceito (use de 4 a 20 letras, números ou hífen)."
              : veredito === "incompleto" ? "Leitura incompleta. Segure firme e aproxime um pouco."
              : "Quase lá. Mantenha o código na mira.";
          }
          if (!viuAlgo && Date.now() - inicio > 7000) {
            status.textContent = "Não achei o código. Aproxime ou afaste, melhore a luz ou use o zoom. Se não der, digite abaixo.";
          }
        }
      } catch (e) {
        console.error(e);
        errosSeguidos++;
        if (errosSeguidos >= 5) {
          status.textContent = "Este aparelho não conseguiu ler pela câmera. Digite o código abaixo.";
          return;   // para de tentar; o campo de digitação continua valendo
        }
      }
      timer = setTimeout(ler, 120);
    };
    ler();
  });
}
