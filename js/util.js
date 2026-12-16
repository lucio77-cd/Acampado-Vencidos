export const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

export function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// ---------- Datas (sempre no horário local, formato AAAA-MM-DD) ----------
function paraISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function hojeISO() {
  return paraISO(new Date());
}

// Hoje mais N dias (negativo volta no tempo), no mesmo formato.
export function dataMaisDiasISO(dias) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return paraISO(d);
}

function paraData(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d);
}

export function diasRestantes(validadeISO) {
  return Math.round((paraData(validadeISO) - paraData(hojeISO())) / 86400000);
}

export function formatarData(iso) {
  if (!iso) return "";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export function dataValidaISO(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return false;
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a, m - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === m - 1 && dt.getDate() === d;
}

// ---------- Urgência e status ----------
export function nivelUrgencia(dias, cfg) {
  if (dias < 0) return "vencido";
  if (dias <= cfg.diasCritico) return "critico";
  if (dias <= cfg.diasAtencao) return "atencao";
  return "ok";
}

export const ROTULO_STATUS = {
  pendente: "Pendente",
  promocao: "Em promoção",
  retirado: "Retirado"
};

export const ROTULO_URGENCIA = {
  vencido: "Vencido",
  critico: "Crítico",
  atencao: "Atenção",
  ok: "No prazo"
};

// ---------- Código de acesso do setor ----------
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I
export function gerarCodigo(tamanho = 8) {
  const buf = new Uint32Array(tamanho);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => ALFABETO[n % ALFABETO.length]).join("");
}
export function limparCodigo(c) {
  return String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
export function formatarCodigo(c) {
  return c && c.length === 8 ? c.slice(0, 4) + "-" + c.slice(4) : c || "";
}

// ---------- Interface ----------
export function toast(msg, ms = 2800) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast oculto";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.remove("oculto");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("oculto"), ms);
}

export async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const a = document.createElement("textarea");
    a.value = texto;
    a.style.position = "fixed";
    a.style.opacity = "0";
    document.body.appendChild(a);
    a.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    a.remove();
    return ok;
  }
}

export function mensagemErro(e) {
  const codigo = e && e.code ? e.code : "";
  const mapa = {
    "auth/invalid-credential": "Código, e-mail ou senha incorretos.",
    "auth/wrong-password": "Código, e-mail ou senha incorretos.",
    "auth/user-not-found": "Código, e-mail ou senha incorretos.",
    "auth/invalid-email": "E-mail inválido.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos.",
    "auth/network-request-failed": "Sem conexão com a internet.",
    "auth/email-already-in-use": "Esse código já existe. Tente de novo.",
    "auth/operation-not-allowed": "Ative o login por E-mail/senha no Firebase.",
    "permission-denied": "Sem permissão. Confira se as regras do Firestore foram publicadas.",
    "unavailable": "Sem conexão com o servidor."
  };
  return mapa[codigo] || (e && e.message) || "Algo deu errado. Tente de novo.";
}

export function montarMenuGerente(ativa, aoSair) {
  const el = document.getElementById("menu");
  if (!el) return;
  const itens = [
    ["dashboard.html", "Dashboard", "dashboard"],
    ["subcontas.html", "Setores", "subcontas"],
    ["configuracao.html", "Configuração", "config"]
  ];
  el.className = "menu";
  el.innerHTML =
    itens.map(([href, rotulo, id]) =>
      `<a href="${href}" class="${id === ativa ? "ativa" : ""}">${rotulo}</a>`
    ).join("") +
    `<button type="button" id="btn-sair">Sair</button>`;
  document.getElementById("btn-sair").addEventListener("click", aoSair);
}
