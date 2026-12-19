// Leitor de código de barras pela câmera, sem bibliotecas externas.
// Usa o BarcodeDetector do navegador (Chrome e Edge no Android e no computador).
// Onde ele não existe, a tela avisa e o código pode ser digitado ou lido por um leitor USB/Bluetooth.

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

async function criarDetector() {
  let formatos = FORMATOS;
  try {
    const aceitos = await window.BarcodeDetector.getSupportedFormats();
    const uteis = FORMATOS.filter((f) => aceitos.includes(f));
    if (uteis.length) formatos = uteis;
  } catch {}
  return new window.BarcodeDetector({ formats: formatos });
}

// Abre a câmera numa tela cheia e devolve o código lido (texto) ou null se a pessoa cancelar.
// Se a câmera não puder ser usada, rejeita com uma mensagem em português.
export async function abrirLeitor() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("A câmera não está disponível neste aparelho (ou a página não é segura). Digite o código.");
  }
  if (!("BarcodeDetector" in window)) {
    throw new Error("Este navegador não lê código de barras pela câmera. Digite o código ou use o Chrome no Android.");
  }

  const detector = await criarDetector();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
  } catch (e) {
    const negou = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
    throw new Error(negou
      ? "Sem permissão para usar a câmera. Libere o acesso nas configurações do navegador ou digite o código."
      : "Não consegui abrir a câmera. Digite o código.");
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
        '<p class="meta" data-status>Aponte a câmera para o código de barras.</p>' +
        '<button type="button" class="btn sec grande" data-cancelar>Cancelar</button>' +
      "</div>";
    document.body.appendChild(tela);

    const video = tela.querySelector("video");
    const status = tela.querySelector("[data-status]");
    video.srcObject = stream;
    video.play().catch(() => {});

    let encerrado = false;
    let timer = 0;
    let ultimo = "";
    let repeticoes = 0;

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

    // Lê um quadro por vez. O mesmo código precisa aparecer duas vezes seguidas, para evitar leitura errada.
    const ler = async () => {
      if (encerrado) return;
      try {
        if (video.readyState >= 2) {
          const achados = await detector.detect(video);
          const bruto = achados && achados[0] ? limparCodigoBarras(achados[0].rawValue) : "";
          if (bruto && codigoBarrasValido(bruto)) {
            repeticoes = bruto === ultimo ? repeticoes + 1 : 1;
            ultimo = bruto;
            if (repeticoes >= 2) {
              try { if (navigator.vibrate) navigator.vibrate(60); } catch {}
              fechar(bruto);
              return;
            }
          } else if (bruto) {
            status.textContent = "Código lido não é aceito (use de 4 a 20 letras, números ou hífen).";
          } else {
            ultimo = "";
            repeticoes = 0;
          }
        }
      } catch (e) {
        console.error(e);
      }
      timer = setTimeout(ler, 150);
    };
    ler();
  });
}
