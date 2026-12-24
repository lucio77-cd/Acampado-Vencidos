// Peças comuns das telas de vencidos perdidos: foto, cartão do item e foto ampliada.
import { db, doc, getDoc } from "./firebase.js";
import { esc, formatarData, formatarDataHora, toast, mensagemErro, ROTULO_PERDA } from "./util.js";

// Reduz a foto no aparelho: cabe num documento do Firestore sem precisar do Storage.
export async function comprimirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const desenhar = (lado, qualidade) => {
      const f = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * f));
      c.height = Math.max(1, Math.round(img.naturalHeight * f));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", qualidade);
    };
    let lado = 1280, dados = desenhar(lado, 0.7);
    while (dados.length > 200000 && lado > 400) {
      lado = Math.round(lado * 0.8);
      dados = desenhar(lado, 0.65);
    }
    return { dados, miniatura: desenhar(160, 0.6) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function htmlPerda(p, extra = "") {
  const foto = String(p.miniatura || "").startsWith("data:image/") ? p.miniatura : "";
  return `
    <article class="perda">
      <div class="perda-topo">
        <button type="button" class="mini" data-foto="${esc(p.id)}" aria-label="Ampliar foto">${foto ? `<img src="${esc(foto)}" alt="">` : ""}</button>
        <div>
          <strong>${esc(p.produtoNome)}</strong><br>
          <span class="selo ${esc(p.status)}">${esc(ROTULO_PERDA[p.status] || p.status)}</span>
          <div class="meta">${esc(p.quantidade)} un. • venceu ${formatarData(p.validade)}</div>
          <div class="meta">${esc(p.setorNome)} • ${esc(p.responsavel)} • ${esc(formatarDataHora(p.retiradoEm))}</div>
          ${p.quantidadeLancada && p.quantidadeLancada !== p.quantidade ? `<div class="meta">Lançado: ${esc(p.quantidadeLancada)} un.</div>` : ""}
          ${p.decididoEm && p.status !== "aguardando" ? `<div class="meta">Decidido em ${esc(formatarDataHora(p.decididoEm))}</div>` : ""}
          ${p.observacao ? `<div class="meta">Obs.: ${esc(p.observacao)}</div>` : ""}
        </div>
      </div>
      ${extra}
    </article>`;
}

export async function ampliarFoto(M, id) {
  try {
    const s = await getDoc(doc(db, "mercados", M, "fotos", id));
    const dados = s.exists() ? String(s.data().dados) : "";
    if (!dados.startsWith("data:image/")) return toast("Foto não encontrada.");
    const d = document.createElement("div");
    d.className = "ver-foto";
    const img = document.createElement("img");
    img.src = dados;
    img.alt = "Foto do produto retirado. Toque para fechar.";
    d.appendChild(img);
    d.addEventListener("click", () => d.remove());
    document.body.appendChild(d);
  } catch (e) {
    console.error(e);
    toast(mensagemErro(e));
  }
}
