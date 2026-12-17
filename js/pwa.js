// Torna o site um app instalável (PWA). É carregado por js/firebase.js em todas as páginas.
const COR = "#3d4096";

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

// ---------- Instalação: guarda o convite do navegador para a tela de entrada usar ----------
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.__conviteInstalar = e;
  window.dispatchEvent(new Event("convite-instalar"));
});

// ---------- 2) Ícone para iPhone (desenhado por código) ----------
function iconeApple() {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 180;
    const x = c.getContext("2d");
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, 180, 180);
    x.scale(180 / 512, 180 / 512);

    // Mesmo desenho de icons/icon.svg: tenda vermelha e A azul sobre fundo branco
    x.save();
    x.translate(104, 52);
    x.scale(1.6, 1.6);
    x.fillStyle = "#e53935";
    x.fill(new Path2D("M74 0 C60 92 30 168 0 226 C46 200 84 136 94 70 Z"));
    x.fill(new Path2D("M76 0 C90 90 130 170 190 232 C140 206 100 140 86 72 Z"));
    x.restore();
    x.save();
    x.translate(176, 196);
    x.scale(1.05, 1.0);
    x.fillStyle = "#3d4096";
    x.fill(new Path2D("M0 200 L34 0 H62 L96 200 H64 L58 150 H38 L32 200 Z M43 112 H53 L48 62 Z"), "evenodd");
    x.restore();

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
