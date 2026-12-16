import { db, exigirPerfil, sair, doc, getDoc, updateDoc } from "../firebase.js";
import { $, toast, mensagemErro, montarMenuGerente } from "../util.js";

const { perfil } = await exigirPerfil("gerente");
montarMenuGerente("config", sair);

const ref = doc(db, "mercados", perfil.mercadoId);
const msg = $("#msg");
const erro = (t) => { msg.textContent = t; msg.classList.remove("oculto"); };

try {
  const m = (await getDoc(ref)).data();
  $("#nome").value = m.nome ?? "";
  $("#atencao").value = m.diasAtencao ?? 7;
  $("#critico").value = m.diasCritico ?? 3;
} catch (e) {
  console.error(e);
  erro(mensagemErro(e));
}

$("#btn-salvar").addEventListener("click", async () => {
  msg.classList.add("oculto");
  const nome = $("#nome").value.trim();
  const atencao = Number($("#atencao").value);
  const critico = Number($("#critico").value);

  if (nome.length < 2) return erro("Digite o nome do mercado.");
  if (!Number.isInteger(atencao) || atencao < 1 || atencao > 90)
    return erro("O prazo de atenção deve ser um número inteiro entre 1 e 90.");
  if (!Number.isInteger(critico) || critico < 0 || critico > 90)
    return erro("O prazo crítico deve ser um número inteiro entre 0 e 90.");
  if (critico > atencao)
    return erro("O prazo crítico não pode ser maior que o de atenção.");

  const botao = $("#btn-salvar");
  botao.disabled = true;
  try {
    await updateDoc(ref, { nome, diasAtencao: atencao, diasCritico: critico });
    toast("Configuração salva");
  } catch (e) {
    console.error(e);
    erro(mensagemErro(e));
  } finally {
    botao.disabled = false;
  }
});
