import { api, confirmar, esc, fmtDataCurta, fmtMoeda, icon, toast } from './comum.js';

// Linha de nota com ações reveladas ao arrastar para a esquerda. As ações
// são exatamente as que já existem na tela da nota (detalhe.js): editar,
// marcar conferida/pendente e excluir — excluir sempre passa pela mesma
// confirmação, o arrastar sozinho nunca apaga nada.
export function linhaNota(nota) {
  const itens = Number(nota.qtd_itens || 0);
  const meta = [
    fmtDataCurta(nota.data_emissao),
    nota.tipo_documento || 'Nota',
    itens ? `${itens} ${itens === 1 ? 'item' : 'itens'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const nome = nota.emitente_nome || 'Nota sem emitente';

  return `
    <div class="nota-deslize" data-nota-deslize="${nota.id}" data-conferida="${nota.conferida ? '1' : ''}" data-nome="${esc(nome)}">
      <div class="nota-acoes" aria-label="Ações da nota de ${esc(nome)}">
        <a class="nota-acao editar" href="#/editar/${nota.id}" tabindex="-1">${icon('editar', 18)}<span>Editar</span></a>
        <button class="nota-acao conferir" type="button" data-acao-conferir tabindex="-1">${icon('check', 18)}<span>${nota.conferida ? 'Pendente' : 'Conferir'}</span></button>
        <button class="nota-acao excluir" type="button" data-acao-excluir tabindex="-1">${icon('lixeira', 18)}<span>Excluir</span></button>
      </div>
      <a class="nota-linha" href="#/nota/${nota.id}">
        <span class="thumb">
          ${
            nota.thumb_url
              ? `<img src="${esc(nota.thumb_url)}" alt="" loading="lazy" draggable="false" />`
              : icon('recibo', 22)
          }
        </span>
        <span class="nota-info">
          <strong>${esc(nome)}</strong>
          <span>${esc(meta)}</span>
        </span>
        <span class="nota-valor">${fmtMoeda(nota.valor_total)}</span>
        <span class="status ${nota.conferida ? 'ok' : 'pendente'}">${nota.conferida ? 'Conferida' : 'Conferir'}</span>
        <span class="chev">${icon('seta', 16)}</span>
      </a>
    </div>`;
}

const LARGURA_ACOES = 192; // 3 ações de 64px

// Liga o arrastar nas linhas dentro de `raiz`. `aoMudar` recarrega a lista
// depois de conferir/excluir. Toque normal continua abrindo a nota; arrastar
// na vertical continua rolando a página (touch-action: pan-y no CSS).
export function ligarDeslizeNotas(raiz, aoMudar) {
  const fechar = (exceto) => {
    raiz.querySelectorAll('.nota-deslize.aberto').forEach((item) => {
      if (item === exceto) return;
      item.classList.remove('aberto');
      const frente = item.querySelector('.nota-linha');
      if (frente) frente.style.transform = '';
      item.querySelectorAll('.nota-acao').forEach((a) => a.setAttribute('tabindex', '-1'));
    });
  };

  raiz.querySelectorAll('[data-nota-deslize]').forEach((item) => {
    const frente = item.querySelector('.nota-linha');
    if (!frente || frente.dataset.deslizeLigado) return;
    frente.dataset.deslizeLigado = '1';

    const abrir = () => {
      fechar(item);
      item.classList.add('aberto');
      frente.style.transform = `translateX(-${LARGURA_ACOES}px)`;
      item.querySelectorAll('.nota-acao').forEach((a) => a.removeAttribute('tabindex'));
    };
    const fecharEsta = () => {
      item.classList.remove('aberto');
      frente.style.transform = '';
      item.querySelectorAll('.nota-acao').forEach((a) => a.setAttribute('tabindex', '-1'));
    };

    let inicioX = 0;
    let inicioY = 0;
    let base = 0;
    let arrastando = false;
    let decidiu = false;
    let suprimirClique = false;

    frente.addEventListener('pointerdown', (evento) => {
      if (evento.pointerType === 'mouse' && evento.button !== 0) return;
      fechar(item);
      inicioX = evento.clientX;
      inicioY = evento.clientY;
      base = item.classList.contains('aberto') ? -LARGURA_ACOES : 0;
      arrastando = false;
      decidiu = false;
    });

    frente.addEventListener('pointermove', (evento) => {
      if (!evento.buttons && evento.pointerType === 'mouse') return;
      const dx = evento.clientX - inicioX;
      const dy = evento.clientY - inicioY;
      if (!decidiu) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        decidiu = true;
        // Predominou a vertical: é rolagem da página, não arrastar a nota.
        if (Math.abs(dy) > Math.abs(dx)) return;
        arrastando = true;
        item.classList.add('arrastando');
        try {
          frente.setPointerCapture(evento.pointerId);
        } catch {
          // sem captura o arrastar continua pelos eventos da própria linha
        }
      }
      if (!arrastando) return;
      const x = Math.max(-LARGURA_ACOES, Math.min(0, base + dx));
      frente.style.transform = `translateX(${x}px)`;
    });

    const soltar = (evento) => {
      if (!arrastando) return;
      arrastando = false;
      item.classList.remove('arrastando');
      suprimirClique = true;
      const dx = evento.clientX - inicioX;
      if (base + dx < -LARGURA_ACOES / 2) abrir();
      else fecharEsta();
    };
    frente.addEventListener('pointerup', soltar);
    frente.addEventListener('pointercancel', soltar);

    frente.addEventListener('click', (evento) => {
      // Clique que termina um arrastar não abre a nota; com as ações
      // abertas, tocar na nota fecha as ações em vez de navegar.
      if (suprimirClique) {
        suprimirClique = false;
        evento.preventDefault();
        return;
      }
      if (item.classList.contains('aberto')) {
        evento.preventDefault();
        fecharEsta();
      }
    });

    // Teclado: focar uma ação revela a fileira; sair dela fecha.
    item.querySelectorAll('.nota-acao').forEach((acao) => {
      acao.addEventListener('focus', abrir);
    });
    item.addEventListener('focusout', () => {
      if (!item.contains(document.activeElement)) fecharEsta();
    });

    item.querySelector('[data-acao-conferir]')?.addEventListener('click', async (evento) => {
      const botao = evento.currentTarget;
      const conferida = Boolean(item.dataset.conferida);
      botao.disabled = true;
      try {
        await api(`/api/notas/${item.dataset.notaDeslize}`, {
          method: 'PATCH',
          body: JSON.stringify({ conferida: !conferida }),
        });
        toast(conferida ? 'Nota marcada para conferir.' : 'Nota conferida.', 'ok');
        await aoMudar?.();
      } catch (erro) {
        toast(erro.message, 'erro');
        botao.disabled = false;
      }
    });

    item.querySelector('[data-acao-excluir]')?.addEventListener('click', async () => {
      const confirmado = await confirmar({
        titulo: 'Excluir esta nota?',
        texto: `A foto e os dados de "${item.dataset.nome || 'sem emitente'}" serão apagados. Essa ação não pode ser desfeita.`,
        confirmar: 'Excluir nota',
      });
      if (!confirmado) {
        fecharEsta();
        return;
      }
      try {
        await api(`/api/notas/${item.dataset.notaDeslize}`, { method: 'DELETE' });
        toast('Nota excluída.', 'ok');
        await aoMudar?.();
      } catch (erro) {
        toast(erro.message, 'erro');
      }
    });
  });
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
