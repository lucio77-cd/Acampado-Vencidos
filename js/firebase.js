// Firebase via CDN (sem build). Todas as páginas importam daqui.
import "./pwa.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, deleteUser, signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection,
  query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp, writeBatch,
  getCountFromServer, Timestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyDsCE4kg5sVEtEziB82cep1NHqxpssP800",
  authDomain: "acampado--vencidos.firebaseapp.com",
  projectId: "acampado--vencidos",
  storageBucket: "acampado--vencidos.firebasestorage.app",
  messagingSenderId: "751448342333",
  appId: "1:751448342333:web:794fbc7f46874a9ab94f54"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export {
  onAuthStateChanged, signInWithEmailAndPassword, signOut,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection,
  query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp, writeBatch,
  getCountFromServer, Timestamp
};

// Cada setor entra só com um código. Por trás, o código vira e-mail + senha.
const DOMINIO_SETOR = "setor.vencidos.app";
export function emailDoCodigo(codigo) {
  return String(codigo).toLowerCase().replace(/[^a-z0-9]/g, "") + "@" + DOMINIO_SETOR;
}

export function aguardarUsuario() {
  return new Promise((resolve) => {
    const cancelar = onAuthStateChanged(auth, (u) => { cancelar(); resolve(u); });
  });
}

export async function carregarPerfil(uid) {
  const snap = await getDoc(doc(db, "usuarios", uid));
  return snap.exists() ? snap.data() : null;
}

// Tela mostrada quando a internet cai: mantém o login e deixa tentar de novo.
function telaSemConexao() {
  if (document.getElementById("sem-conexao")) return;
  const d = document.createElement("div");
  d.id = "sem-conexao";
  d.style.cssText =
    "position:fixed;inset:0;z-index:200;background:#f4f6f4;display:flex;flex-direction:column;" +
    "align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;" +
    "font:16px system-ui,sans-serif;color:#1d2a22";
  d.innerHTML =
    "<b style='font-size:1.15rem'>Sem conexão com o servidor</b>" +
    "<span>Verifique a internet e tente de novo. Seu login continua ativo.</span>";
  const b = document.createElement("button");
  b.textContent = "Tentar de novo";
  b.style.cssText =
    "font:inherit;font-weight:700;border:0;border-radius:12px;padding:14px 22px;" +
    "background:#3d4096;color:#fff;cursor:pointer";
  b.addEventListener("click", () => location.reload());
  d.appendChild(b);
  document.body.appendChild(d);
}

// Garante que há alguém logado com o tipo certo ("gerente" ou "setor").
// Se não houver, volta para a tela de acesso.
export async function exigirPerfil(tipo) {
  const user = await aguardarUsuario();
  if (!user) {
    location.replace("index.html");
    return new Promise(() => {});
  }

  let perfil = null;
  try {
    perfil = await carregarPerfil(user.uid);
  } catch (e) {
    console.error(e);
    if (!e || e.code !== "permission-denied") {
      // Falha de rede: não desloga, só pede para tentar de novo.
      telaSemConexao();
      return new Promise(() => {});
    }
  }

  const invalido =
    !perfil ||
    perfil.tipo !== tipo ||
    (tipo === "setor" && perfil.ativo !== true);
  if (invalido) {
    await signOut(auth);
    location.replace("index.html");
    return new Promise(() => {});
  }
  return { user, perfil };
}

export async function sair() {
  await signOut(auth);
  location.replace("index.html");
}

// Cria a conta de um setor SEM deslogar o gerente (usa um app secundário).
// Se for passada "aoCriar(uid)" (a gravação dos documentos no Firestore) e ela falhar,
// a conta recém-criada é apagada, para não sobrar usuário órfão no Authentication.
export async function criarUsuarioAuth(email, senha, aoCriar) {
  const secApp = initializeApp(firebaseConfig, "sec-" + Date.now());
  try {
    const secAuth = getAuth(secApp);
    const cred = await createUserWithEmailAndPassword(secAuth, email, senha);
    const uid = cred.user.uid;
    if (aoCriar) {
      try {
        await aoCriar(uid);
      } catch (e) {
        try { await deleteUser(cred.user); }
        catch (e2) { console.error("Não consegui remover a conta criada:", e2); }
        throw e;
      }
    }
    await signOut(secAuth);
    return uid;
  } finally {
    await deleteApp(secApp);
  }
}
