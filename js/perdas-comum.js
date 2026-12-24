// Cartão de um vencido perdido, usado pelo setor e pelo gerente.
import { esc, formatarData, formatarDataHora, ROTULO_PERDA } from "./util.js";

export function htmlPerda(p, extra = "") {
  return `
    <article class="perda">
      <div class="perda-topo">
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
