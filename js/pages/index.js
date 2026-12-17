import {
  auth, db, signInWithEmailAndPassword, signOut, aguardarUsuario,
  carregarPerfil, emailDoCodigo, doc, getDoc, setDoc, serverTimestamp
} from "../firebase.js";
import { iniciarInstalacao } from "../instalar.js";
import { $, limparCodigo, formatarCodigo, mensagemErro } from "../util.js";

iniciarInstalacao();

const msg = $("#msg");
const erro = (t) => { msg.textContent = t; msg.classList.remove("oculto"); };
const limparErro = () => msg.classList.add("oculto");

function trocarAba(setor) {
  $("#aba-setor").classList.toggle("ativa", setor);
  $("#aba-gerente").classList.toggle("ativa", !setor);
  $("#painel-setor").classList.toggle("oculto", !setor);
  $("#painel-gerente").classList.toggle("oculto", setor);
  limparErro();
}
$("#aba-setor").addEventListener("click", () => trocarAba(true));
$("#aba-gerente").addEventListener("click", () => trocarAba(false));

// Formata o código enquanto digita: XXXX-XXXX
$("#codigo").addEventListener("input", (e) => {
  e.target.value = formatarCodigo(limparCodigo(e.target.value).slice(0, 8));
});

// Primeiro acesso do dono: cria o perfil de gerente e o mercado.
// As regras do Firestore só permitem isso para o UID do dono.
async function primeiroAcesso(user) {
  try {
    const perfil = {
      tipo: "gerente",
      mercadoId: "mercado1",
      nome: "Gerente",
      email: user.email || "",
      criadoEm: serverTimestamp()
    };
    await setDoc(doc(db, "usuarios", user.uid), perfil);
    const refMercado = doc(db, "mercados", "mercado1");
    const existe = await getDoc(refMercado);
    if (!existe.exists()) {
      await setDoc(refMercado, {
        nome: "Meu mercado",
        gerenteUid: user.uid,
        diasCritico: 3,
        diasAtencao: 7,
        criadoEm: serverTimestamp()
      });
    }
    return perfil;
  } catch (e) {
    console.error(e);
    return null;
  }
}

async function aposLogin(user) {
  let perfil = await carregarPerfil(user.uid);
  if (!perfil) perfil = await primeiroAcesso(user);
  if (!perfil) {
    await signOut(auth);
    throw new Error("Esta conta não tem acesso ao sistema.");
  }
  if (perfil.tipo === "setor" && perfil.ativo !== true) {
    await signOut(auth);
    throw new Error("Este setor está desativado. Fale com o gerente.");
  }
  location.replace(perfil.tipo === "gerente" ? "dashboard.html" : "setor.html");
}

async function entrar(botao, fazerLogin) {
  limparErro();
  botao.disabled = true;
  const texto = botao.textContent;
  botao.textContent = "Entrando...";
  try {
    const cred = await fazerLogin();
    await aposLogin(cred.user);
  } catch (e) {
    erro(mensagemErro(e));
    botao.disabled = false;
    botao.textContent = texto;
  }
}

$("#btn-setor").addEventListener("click", () => {
  const codigo = limparCodigo($("#codigo").value);
  if (codigo.length !== 8) return erro("O código tem 8 letras e números.");
  entrar($("#btn-setor"), () =>
    signInWithEmailAndPassword(auth, emailDoCodigo(codigo), codigo));
});

$("#btn-gerente").addEventListener("click", () => {
  const email = $("#email").value.trim();
  const senha = $("#senha").value;
  if (!email || !senha) return erro("Preencha o e-mail e a senha.");
  entrar($("#btn-gerente"), () => signInWithEmailAndPassword(auth, email, senha));
});

// Se já estiver logado, segue direto para a tela certa.
(async () => {
  const u = await aguardarUsuario();
  if (u) {
    try { await aposLogin(u); } catch (e) { erro(mensagemErro(e)); }
  }
})();
