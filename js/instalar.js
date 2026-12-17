// Convite discreto para instalar o app na tela de entrada.
// Android/Chrome: usa o convite do navegador. iPhone: mostra como adicionar à tela inicial.
import { toast } from "./util.js";

export const jaInstalado = () =>
  (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
  navigator.standalone === true;

export const ehIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function iniciarInstalacao() {
  const botao = document.getElementById("btn-instalar");
  const ajuda = document.getElementById("ajuda-instalar");
  if (!botao || !ajuda || jaInstalado()) return;

  function mostrar() { botao.classList.remove("oculto"); }

  if (ehIOS()) {
    // O iPhone não tem convite automático: só o Safari instala, pelo menu Compartilhar.
    mostrar();
    botao.addEventListener("click", () => ajuda.classList.toggle("oculto"));
    return;
  }

  async function pedir() {
    const convite = window.__conviteInstalar;
    if (!convite) return;
    window.__conviteInstalar = null;
    botao.classList.add("oculto");
    try {
      convite.prompt();
      await convite.userChoice;
    } catch (e) { console.error(e); }
  }
  botao.addEventListener("click", pedir);

  if (window.__conviteInstalar) mostrar();
  window.addEventListener("convite-instalar", mostrar);
  window.addEventListener("appinstalled", () => {
    botao.classList.add("oculto");
    toast("App instalado");
  });
}
