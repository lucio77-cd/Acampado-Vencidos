import {
  db, exigirPerfil, sair, criarUsuarioAuth, emailDoCodigo, doc, updateDoc, writeBatch,
  collection, onSnapshot, serverTimestamp
} from "../firebase.js";
import {
  $, esc, gerarCodigo, formatarCodigo, copiarTexto, toast,
  mensagemErro, montarMenuGerente, corValida, corDoSetor, escolherCorLivre
} from "../util.js";

const { perfil } = await exigirPerfil("gerente");
const M = perfil.mercadoId;
montarMenuGerente("subcontas", sair);

const msg = $("#msg");
const erro = (t) => { msg.textContent = t; msg.classList.remove("oculto"); };
const limparErro = () => msg.classList.add("oculto");

let setores = [];
let codigoMostrado = "";

// Cria o setor (conta + perfil + registro do setor). Os documentos vão num único lote: ou
// grava tudo ou nada, e se a gravação falhar a conta recém-criada é apagada.
// Com "antigo" (troca de código), o setor antigo é desativado no mesmo lote: não há como o código
// novo existir com o antigo ainda ativo. O código antigo é apagado e o setor fica marcado como
// substituído, sem botão de reativar.
async function criarSetor(nome, antigo = null) {
  const codigo = gerarCodigo(8);
  // Cor: na troca de código o setor mantém a do antigo; setor novo pega uma cor livre da paleta.
  const cor = antigo ? corDoSetor(antigo)
    : escolherCorLivre(setores.filter((s) => !s.substituidoPor).map((s) => corDoSetor(s)));
  await criarUsuarioAuth(emailDoCodigo(codigo), codigo, async (uid) => {
    const lote = writeBatch(db);
    lote.set(doc(db, "usuarios", uid), {
      tipo: "setor", mercadoId: M, setorNome: nome, ativo: true,
      criadoEm: serverTimestamp()
    });
    lote.set(doc(db, "mercados", M, "setores", uid), {
      nome, codigo, ativo: true, cor, criadoEm: serverTimestamp()
    });
    if (antigo) {
      lote.update(doc(db, "usuarios", antigo.id), { ativo: false });
      lote.update(doc(db, "mercados", M, "setores", antigo.id), {
        ativo: false, substituidoPor: uid, codigo: ""
      });
    }
    await lote.commit();
  });
  return codigo;
}

// Os dois documentos mudam juntos (senão a lista pode mostrar "Ativo" para um setor sem acesso).
async function alterarAtivo(uid, ativo) {
  const lote = writeBatch(db);
  lote.update(doc(db, "usuarios", uid), { ativo });
  lote.update(doc(db, "mercados", M, "setores", uid), { ativo });
  await lote.commit();
}

function mostrarCodigo(nome, codigo) {
  codigoMostrado = codigo;
  $("#titulo-codigo").textContent = "Código do setor " + nome;
  $("#codigo-novo").textContent = formatarCodigo(codigo);
  $("#cartao-codigo").classList.remove("oculto");
  $("#cartao-codigo").scrollIntoView({ behavior: "smooth", block: "start" });
}

$("#btn-copiar-novo").addEventListener("click", async () => {
  toast((await copiarTexto(formatarCodigo(codigoMostrado))) ? "Código copiado" : "Não consegui copiar");
});

$("#btn-criar").addEventListener("click", async () => {
  limparErro();
  const nome = $("#nome-setor").value.trim();
  if (nome.length < 2) return erro("Digite o nome do setor.");
  const botao = $("#btn-criar");
  botao.disabled = true;
  botao.textContent = "Criando...";
  try {
    const codigo = await criarSetor(nome);
    $("#nome-setor").value = "";
    mostrarCodigo(nome, codigo);
  } catch (e) {
    console.error(e);
    erro(mensagemErro(e));
  } finally {
    botao.disabled = false;
    botao.textContent = "Criar setor e gerar código";
  }
});

function desenhar() {
  const lista = $("#lista");
  if (!setores.length) {
    lista.innerHTML = '<div class="vazio">Nenhum setor ainda. Crie o primeiro acima.</div>';
    return;
  }
  lista.innerHTML = setores.map((s) => {
    if (s.substituidoPor) {
      return `
    <div class="linha-setor">
      <div>
        <strong>${esc(s.nome)}</strong>
        <span class="selo retirado">Código substituído</span>
        <div class="meta">Este código foi trocado por um novo e não funciona mais.</div>
      </div>
    </div>`;
    }
    return `
    <div class="linha-setor">
      <div>
        <input type="color" class="cor-setor" data-cor data-id="${esc(s.id)}" value="${corDoSetor(s)}"
               aria-label="Cor do setor ${esc(s.nome)}" title="Cor do setor no calendário">
        <strong>${esc(s.nome)}</strong>
        <span class="selo ${s.ativo ? "ok" : "retirado"}">${s.ativo ? "Ativo" : "Desativado"}</span>
        <div class="meta">Código: <b class="mono">${esc(formatarCodigo(s.codigo))}</b></div>
      </div>
      <div class="acoes">
        <button type="button" class="btn sec pequeno" data-acao="copiar" data-id="${esc(s.id)}">Copiar código</button>
        ${s.ativo
          ? `<button type="button" class="btn sec pequeno" data-acao="novo" data-id="${esc(s.id)}">Novo código</button>
             <button type="button" class="btn perigo pequeno" data-acao="desativar" data-id="${esc(s.id)}">Desativar</button>`
          : `<button type="button" class="btn sec pequeno" data-acao="ativar" data-id="${esc(s.id)}">Reativar</button>`}
      </div>
    </div>`;
  }).join("");
}

$("#lista").addEventListener("click", async (ev) => {
  const botao = ev.target.closest("button[data-acao]");
  if (!botao) return;
  const s = setores.find((x) => x.id === botao.dataset.id);
  if (!s) return;
  const acao = botao.dataset.acao;
  botao.disabled = true;
  try {
    if (acao === "copiar") {
      toast((await copiarTexto(formatarCodigo(s.codigo))) ? "Código copiado" : "Não consegui copiar");
    } else if (acao === "desativar") {
      if (!confirm(`Desativar o setor ${s.nome}? O celular dele perde o acesso.`)) return;
      await alterarAtivo(s.id, false);
      toast("Setor desativado");
    } else if (acao === "ativar") {
      await alterarAtivo(s.id, true);
      toast("Setor reativado");
    } else if (acao === "novo") {
      if (!confirm(`Gerar novo código para ${s.nome}? O código antigo deixa de funcionar e o setor começa com a lista de lançamentos vazia na tela dele.`)) return;
      const codigo = await criarSetor(s.nome, s);
      mostrarCodigo(s.nome, codigo);
    }
  } catch (e) {
    console.error(e);
    erro(mensagemErro(e));
  } finally {
    botao.disabled = false;
  }
});

$("#lista").addEventListener("change", async (ev) => {
  const campo = ev.target.closest("input[data-cor]");
  if (!campo) return;
  if (!corValida(campo.value)) return;
  try {
    await updateDoc(doc(db, "mercados", M, "setores", campo.dataset.id), { cor: campo.value.toLowerCase() });
    toast("Cor atualizada");
  } catch (e) {
    console.error(e);
    erro(mensagemErro(e));
  }
});

// Setores criados antes das cores existirem: grava uma cor livre em cada um (uma vez só).
let atribuindo = false;
async function atribuirCoresFaltantes() {
  const sem = setores.filter((s) => !s.substituidoPor && !corValida(s.cor));
  if (atribuindo || !sem.length) return;
  atribuindo = true;
  try {
    const usadas = setores.filter((s) => !s.substituidoPor && corValida(s.cor)).map((s) => s.cor);
    const lote = writeBatch(db);
    for (const s of sem) {
      const cor = escolherCorLivre(usadas);
      usadas.push(cor);
      lote.update(doc(db, "mercados", M, "setores", s.id), { cor });
    }
    await lote.commit();
  } catch (e) {
    console.error(e);
  } finally {
    atribuindo = false;
  }
}

onSnapshot(
  collection(db, "mercados", M, "setores"),
  (snap) => {
    setores = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    // Ativos primeiro, depois desativados, e por último os códigos substituídos
    const ordem = (s) => (s.ativo === true ? 0 : s.substituidoPor ? 2 : 1);
    setores.sort((a, b) =>
      ordem(a) - ordem(b) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
    desenhar();
    atribuirCoresFaltantes();
  },
  (e) => { console.error(e); erro(mensagemErro(e)); }
);
