import { db, exigirPerfil, sair, collection, query, where, onSnapshot } from "../firebase.js";
import { $, toast, mensagemErro } from "../util.js";
import { htmlPerda, ampliarFoto } from "../perdas-comum.js";

const { perfil } = await exigirPerfil("setor");
const M = perfil.mercadoId;
$("#sub").textContent = "Setor: " + perfil.setorNome;
$("#btn-sair").addEventListener("click", sair);
if (new URLSearchParams(location.search).get("ok")) {
  toast("Enviado para o gerente");
  history.replaceState(null, "", location.pathname);
}

$("#lista").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-foto]");
  if (b) ampliarFoto(M, b.dataset.foto);
});

const ms = (p) => (p.retiradoEm && p.retiradoEm.toMillis ? p.retiradoEm.toMillis() : Date.now());
onSnapshot(
  query(collection(db, "mercados", M, "perdidos"), where("setorNome", "==", perfil.setorNome)),
  (snap) => {
    const itens = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b) - ms(a));
    $("#lista").innerHTML = itens.length
      ? itens.map((p) => htmlPerda(p)).join("")
      : '<div class="vazio">Nenhum vencido perdido neste setor.</div>';
  },
  (e) => {
    console.error(e);
    $("#msg").textContent = mensagemErro(e);
    $("#msg").classList.remove("oculto");
  }
);
