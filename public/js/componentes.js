import { esc, fmtDataCurta, fmtMoeda, icon } from './comum.js';

export function linhaNota(nota) {
  const itens = Number(nota.qtd_itens || 0);
  const meta = [
    fmtDataCurta(nota.data_emissao),
    nota.tipo_documento || 'Nota',
    itens ? `${itens} ${itens === 1 ? 'item' : 'itens'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return `
    <a class="nota-linha" href="#/nota/${nota.id}">
      <span class="thumb">
        ${
          nota.thumb_url
            ? `<img src="${esc(nota.thumb_url)}" alt="" loading="lazy" />`
            : icon('recibo', 22)
        }
      </span>
      <span class="nota-info">
        <strong>${esc(nota.emitente_nome || 'Nota sem emitente')}</strong>
        <span>${esc(meta)}</span>
      </span>
      <span class="nota-valor">${fmtMoeda(nota.valor_total)}</span>
      <span class="status ${nota.conferida ? 'ok' : 'pendente'}">${nota.conferida ? 'Conferida' : 'Conferir'}</span>
      <span class="chev">${icon('seta', 16)}</span>
    </a>`;
}

export function vazioNotas({
  titulo = 'Nenhuma nota por aqui',
  texto = 'Fotografe a primeira nota para começar a organizar seus gastos.',
  acao = true,
  extra = '',
} = {}) {
  return `
    <div class="vazio">
      <span class="vazio-icone">${icon('recibo', 26)}</span>
      <strong>${esc(titulo)}</strong>
      <p>${esc(texto)}</p>
      ${extra}
      ${
        acao
          ? `<a class="btn btn-primario" href="#/nova">${icon('camera', 18)} Fotografar nota</a>`
          : ''
      }
    </div>`;
}
