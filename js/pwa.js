// Torna o site um app instalável (PWA). É carregado por js/firebase.js em todas as páginas.
const COR = "#1b6b3a";

function meta(nome, conteudo) {
  if (document.querySelector(`meta[name="${nome}"]`)) return;
  const m = document.createElement("meta");
  m.name = nome;
  m.content = conteudo;
  document.head.appendChild(m);
}

// ---------- 1) Manifesto e metadados ----------
if (!document.querySelector('link[rel="manifest"]')) {
  const l = document.createElement("link");
  l.rel = "manifest";
  l.href = new URL("../manifest.webmanifest", import.meta.url).href;
  document.head.appendChild(l);
}
meta("theme-color", COR);
meta("mobile-web-app-capable", "yes");
meta("apple-mobile-web-app-capable", "yes");
meta("apple-mobile-web-app-title", "Vencimentos");
meta("apple-mobile-web-app-status-bar-style", "default");

// ---------- 2) Ícone para iPhone (desenhado por código) ----------
function caminho(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

function iconeApple() {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 180;
    const x = c.getContext("2d");
    x.fillStyle = COR;
    x.fillRect(0, 0, 180, 180);
    x.scale(180 / 512, 180 / 512);

    x.fillStyle = "#ffffff";
    caminho(x, 96, 120, 320, 288, 36);
    x.fill();

    x.fillStyle = "#e8590c";
    caminho(x, 96, 120, 320, 84, 36);
    x.fill();
    x.fillRect(96, 168, 320, 36);

    x.fillStyle = "#ffffff";
    caminho(x, 160, 84, 28, 68, 14);
    x.fill();
    caminho(x, 324, 84, 28, 68, 14);
    x.fill();

    x.strokeStyle = COR;
    x.lineWidth = 36;
    x.lineCap = "round";
    x.lineJoin = "round";
    x.beginPath();
    x.moveTo(176, 318);
    x.lineTo(226, 368);
    x.lineTo(338, 248);
    x.stroke();

    document.querySelectorAll('link[rel="apple-touch-icon"]').forEach((e) => e.remove());
    const l = document.createElement("link");
    l.rel = "apple-touch-icon";
    l.href = c.toDataURL("image/png");
    document.head.appendChild(l);
  } catch (e) {
    console.error(e);
  }
}
iconeApple();

// ---------- 3) Service worker ----------
function registrarSW() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker
    .register(new URL("../sw.js", import.meta.url).href)
    .catch((e) => console.error("Service worker:", e));
}
if (document.readyState === "complete") registrarSW();
else window.addEventListener("load", registrarSW);

// ---------- 4) Aviso para instalar ----------
const instalado = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

function dispensado() {
  try {
    const t = Number(localStorage.getItem("pwa-dispensado"));
    return t && Date.now() - t < 7 * 86400000;
  } catch {
    return false;
  }
}

function barra(texto, textoBotao, aoClicar) {
  if (instalado() || dispensado() || document.getElementById("barra-instalar")) return;
  if (location.pathname.endsWith("novo.html")) return; // não cobrir o botão de salvar

  const b = document.createElement("div");
  b.id = "barra-instalar";
  b.style.cssText =
    "position:fixed;left:12px;right:12px;bottom:12px;z-index:90;background:#12502a;color:#fff;" +
    "border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;" +
    "box-shadow:0 4px 18px rgba(0,0,0,.25);font:600 .92rem system-ui,sans-serif";

  const t = document.createElement("span");
  t.style.flex = "1";
  t.textContent = texto;
  b.appendChild(t);

  if (textoBotao) {
    const i = document.createElement("button");
    i.textContent = textoBotao;
    i.style.cssText =
      "font:inherit;font-weight:700;border:0;border-radius:10px;padding:9px 14px;" +
      "background:#fff;color:#12502a;cursor:pointer";
    i.addEventListener("click", aoClicar);
    b.appendChild(i);
  }

  const f = document.createElement("button");
  f.textContent = "×";
  f.setAttribute("aria-label", "Fechar");
  f.style.cssText = "font:inherit;font-size:1.3rem;border:0;background:transparent;color:#fff;cursor:pointer";
  f.addEventListener("click", () => {
    b.remove();
    try { localStorage.setItem("pwa-dispensado", String(Date.now())); } catch {}
  });
  b.appendChild(f);

  document.body.appendChild(b);
}

let eventoInstalar = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  eventoInstalar = e;
  barra("Instale o app neste aparelho", "Instalar", async () => {
    try {
      eventoInstalar.prompt();
      await eventoInstalar.userChoice;
    } catch {}
    eventoInstalar = null;
    const el = document.getElementById("barra-instalar");
    if (el) el.remove();
  });
});

window.addEventListener("appinstalled", () => {
  const el = document.getElementById("barra-instalar");
  if (el) el.remove();
});

// iPhone/iPad não têm botão automático: mostra a instrução.
const ua = navigator.userAgent;
if (/iphone|ipad|ipod/i.test(ua) && !instalado()) {
  setTimeout(() => {
    barra("No iPhone: toque em Compartilhar e depois em Adicionar à Tela de Início.");
  }, 1500);
}
