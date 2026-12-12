// Firebase via CDN (sem build). Todas as páginas importam daqui.
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection,
  query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp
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
  query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp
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

// Garante que há alguém logado com o tipo certo ("gerente" ou "setor").
// Se não houver, volta para a tela de acesso.
export async function exigirPerfil(tipo) {
  const user = await aguardarUsuario();
  if (!user) {
    location.replace("index.html");
    return new Promise(() => {});
  }
  let perfil = null;
  try { perfil = await carregarPerfil(user.uid); } catch (e) { console.error(e); }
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
export async function criarUsuarioAuth(email, senha) {
  const secApp = initializeApp(firebaseConfig, "sec-" + Date.now());
  try {
    const secAuth = getAuth(secApp);
    const cred = await createUserWithEmailAndPassword(secAuth, email, senha);
    const uid = cred.user.uid;
    await signOut(secAuth);
    return uid;
  } finally {
    await deleteApp(secApp);
  }
}
