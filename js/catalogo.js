// Catálogo de produtos (código de barras -> nome) com uma cópia no aparelho, para poupar leituras do Firestore.
// - Na primeira vez (e a cada 24 horas) lê o catálogo inteiro; nas outras, só o que mudou desde a última leitura.
// - Ao ler um código, busca só aquele documento (1 leitura), então o nome mostrado é sempre o atual.
import {
  db, collection, doc, getDoc, getDocs, query, where, orderBy, limit, Timestamp
} from "./firebase.js";
import { limparCodigoBarras, codigoBarrasValido } from "./scanner.js";

const UM_DIA = 24 * 60 * 60 * 1000;
const LIMITE = 2000;
const chaveCache = (M) => "vencimentos.catalogo." + M;

function lerCache(M) {
  try {
    const c = JSON.parse(localStorage.getItem(chaveCache(M)) || "null");
    if (c && typeof c === "object" && c.itens && typeof c.itens === "object") return c;
  } catch {}
  return null;
}

function gravarCache(M, c) {
  try { localStorage.setItem(chaveCache(M), JSON.stringify(c)); } catch {}
}

const paraMapa = (itens) =>
  new Map(Object.entries(itens).map(([codigo, nome]) => [codigo, { nome, codigo }]));

// O que já está guardado no aparelho (sem consultar o servidor).
export function catalogoLocal(M) {
  const c = lerCache(M);
  return c ? paraMapa(c.itens) : new Map();
}

export function guardarLocal(M, codigo, nome) {
  const c = lerCache(M) || { itens: {}, ate: 0, completoEm: 0 };
  c.itens[codigo] = nome;
  gravarCache(M, c);
}

export function removerLocal(M, codigo) {
  const c = lerCache(M);
  if (!c || !(codigo in c.itens)) return;
  delete c.itens[codigo];
  gravarCache(M, c);
}

// Atualiza a cópia local. Devolve o catálogo (Map código -> { nome, codigo }); se a rede falhar, devolve a cópia antiga.
export async function sincronizarCatalogo(M) {
  let c = lerCache(M);
  const completo = !c || !c.completoEm || !c.ate || Date.now() - c.completoEm > UM_DIA;
  if (completo) c = { itens: {}, ate: 0, completoEm: Date.now() };

  const col = collection(db, "mercados", M, "produtos");
  // Incremental: só o que foi criado ou renomeado depois da última leitura (1 s de folga, sem prejuízo).
  const consulta = completo
    ? query(col, limit(LIMITE))
    : query(col, where("atualizadoEm", ">", Timestamp.fromMillis(c.ate - 1000)), orderBy("atualizadoEm"), limit(LIMITE));

  try {
    const snap = await getDocs(consulta);
    snap.docs.forEach((d) => {
      const x = d.data();
      const codigo = limparCodigoBarras(x.codigo || d.id);
      const nome = String(x.nome || "").trim();
      if (nome && codigoBarrasValido(codigo)) c.itens[codigo] = nome;
      const t = x.atualizadoEm && x.atualizadoEm.toMillis ? x.atualizadoEm.toMillis() : 0;
      if (t > c.ate) c.ate = t;
    });
    gravarCache(M, c);
    return paraMapa(c.itens);
  } catch (e) {
    console.error(e);
    return catalogoLocal(M);
  }
}

// Procura um código no servidor (1 leitura).
// Devolve { nome, codigo } se existe, null se não existe, ou undefined se não deu para consultar (sem rede).
export async function buscarCodigo(M, codigo) {
  try {
    const s = await getDoc(doc(db, "mercados", M, "produtos", codigo));
    if (s.exists()) {
      const nome = String(s.data().nome || "").trim();
      if (nome) {
        guardarLocal(M, codigo, nome);
        return { nome, codigo };
      }
    }
    removerLocal(M, codigo);
    return null;
  } catch (e) {
    console.error(e);
    return undefined;
  }
}
