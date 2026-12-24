import { db, exigirPerfil, doc, getDoc, collection, writeBatch, serverTimestamp } from "../firebase.js";
import { $, hojeISO, dataValidaISO, formatarData, chaveProduto, mensagemErro } from "../util.js";
import { abrirLeitor, limparCodigoBarras, codigoBarrasValido, leitorDisponivel } from "../scanner.js";
import { buscarCodigo } from "../catalogo.js";
import { comprimirFoto } from "../perdas-comum.js";

const { user, perfil } = await exigirPerfil("setor");
const M = perfil.mercadoId;
$("#sub").textContent = "Setor: " + perfil.setorNome;

const erro = (t) => { $("#msg").textContent = t; $("#msg").classList.remove("oculto"); };
const id = new URLSearchParams(location.search).get("id") || "";
const perdidos = collection(db, "mercados", M, "perdidos");
// Um id por formulário: tocar duas vezes em salvar nunca cria dois registros.
const idPerda = id || doc(perdidos).id;

const CHAVE_RESP = "vencimentos.responsavel." + user.uid;
try { $("#responsavel").value = localStorage.getItem(CHAVE_RESP) || ""; } catch {}

let origem = null;
let foto = null;
let salvando = false;

if (id) {
  $("#titulo").textContent = "Retirar vencido";
  $("#btn-salvar").disabled = true;
  try {
    const s = id.includes("/") ? null : await getDoc(doc(db, "mercados", M, "lancamentos", id));
    const l = s && s.exists() ? s.data() : null;
    if (!l || l.perdido || l.status === "retirado") erro("Este item já foi retirado ou não existe.");
    else origem = l;
  } catch (e) {
    console.error(e);
    erro(mensagemErro(e));
  }
  if (origem) {
    $("#nome").value = origem.produtoNome;
    $("#validade").value = origem.validade;
    $("#codigo").value = origem.codigoBarras || "";
    ["#nome", "#validade", "#codigo"].forEach((s) => { $(s).readOnly = true; });
    $("#btn-ler").classList.add("oculto");
    if (!origem.codigoBarras) $("#campo-codigo").classList.add("oculto");
    $("#ajuda-qtd").textContent = `Foram lançadas ${origem.quantidade} un. Conte o que você tirou da prateleira.`;
    $("#btn-salvar").disabled = false;
  }
}

if (!leitorDisponivel()) $("#btn-ler").classList.add("oculto");

async function preencherPeloCodigo() {
  const codigo = limparCodigoBarras($("#codigo").value);
  $("#codigo").value = codigo;
  if (!codigoBarrasValido(codigo)) return;
  const p = await buscarCodigo(M, codigo);
  if (p) $("#nome").value = p.nome;
}
$("#codigo").addEventListener("change", preencherPeloCodigo);
$("#btn-ler").addEventListener("click", async () => {
  try {
    const lido = await abrirLeitor();
    if (lido) { $("#codigo").value = lido; await preencherPeloCodigo(); }
  } catch (e) { erro(e.message || "Não consegui abrir a câmera."); }
});

let tokenFoto = 0;
$("#foto").addEventListener("change", async () => {
  const t = ++tokenFoto;
  foto = null;
  $("#previa").classList.add("oculto");
  const arquivo = $("#foto").files[0];
  if (!arquivo) return;
  try {
    const nova = await comprimirFoto(arquivo);
    if (t !== tokenFoto) return;
    foto = nova;
    $("#previa").src = foto.dados;
    $("#previa").classList.remove("oculto");
  } catch (e) {
    console.error(e);
    erro("Não consegui abrir essa foto. Tire outra.");
  }
});

$("#btn-salvar").addEventListener("click", async () => {
  if (salvando) return;
  $("#msg").classList.add("oculto");
  const nome = $("#nome").value.trim().replace(/\s+/g, " ");
  const validade = $("#validade").value;
  const qtd = Number($("#quantidade").value);
  const codigo = limparCodigoBarras($("#codigo").value);
  const responsavel = $("#responsavel").value.trim().replace(/\s+/g, " ").slice(0, 40);
  const chave = origem ? origem.chave : codigo && codigoBarrasValido(codigo) ? codigo.toLowerCase() : chaveProduto(nome);

  if (nome.length < 2 || chave.length < 2) return erro("Digite o nome do produto.");
  if (codigo && !codigoBarrasValido(codigo)) return erro("Código de barras inválido.");
  if (!dataValidaISO(validade)) return erro("Informe a validade.");
  if (!Number.isInteger(qtd) || qtd < 1 || qtd > 9999) return erro("A quantidade precisa ser um número inteiro maior que zero.");
  if (!foto) return erro("Tire a foto do produto retirado.");
  if (responsavel.length < 2) return erro("Digite o nome de quem está retirando.");
  if (validade > hojeISO() && !confirm(`ATENÇÃO: a validade ${formatarData(validade)} ainda não passou. Lançar como perdido mesmo assim?`)) return;
  if (validade === hojeISO() && !confirm("Este produto vence hoje. Retirar como perdido?")) return;
  const aviso = origem ? `\nO item sai da lista do setor.` : "";
  if (!confirm(`Enviar ${qtd} un. de ${nome} (validade ${formatarData(validade)}) para o gerente?${aviso}`)) return;

  salvando = true;
  const botao = $("#btn-salvar");
  botao.disabled = true;
  botao.textContent = "Enviando...";
  try {
    const lote = writeBatch(db);
    lote.set(doc(db, "mercados", M, "perdidos", idPerda), {
      produtoNome: nome,
      chave,
      ...(codigo ? { codigoBarras: codigo } : {}),
      validade,
      quantidade: qtd,
      ...(origem ? { quantidadeLancada: origem.quantidade, lancamentoId: id } : {}),
      miniatura: foto.miniatura,
      setorUid: user.uid,
      setorNome: perfil.setorNome,
      responsavel,
      status: "aguardando",
      retiradoEm: serverTimestamp(),
      historico: []
    });
    lote.set(doc(db, "mercados", M, "fotos", idPerda), { dados: foto.dados, setorNome: perfil.setorNome });
    if (origem) {
      lote.update(doc(db, "mercados", M, "lancamentos", id), {
        status: "retirado", perdido: true, atualizadoEm: serverTimestamp()
      });
    }
    await lote.commit();
    try { localStorage.setItem(CHAVE_RESP, responsavel); } catch {}
    location.replace("perdidos.html?ok=1");
  } catch (e) {
    console.error(e);
    erro(e && e.code === "permission-denied"
      ? "Não foi salvo. O item pode já ter sido retirado; se não, avise o gerente (regras do Firestore)."
      : mensagemErro(e));
    salvando = false;
    botao.disabled = false;
    botao.textContent = "Enviar para o gerente";
  }
});
