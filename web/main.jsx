import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './shell.css';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Shell from './shell.jsx';

// Monta a casca React + Astryx de forma síncrona para que os hooks que o
// app.js (vanilla) procura no DOM já existam quando ele carregar.
const raiz = document.getElementById('root');
flushSync(() => {
  createRoot(raiz).render(<Shell />);
});

import(/* @vite-ignore */ '/js/app.js').catch((erro) => {
  console.error('[notafacil] falha ao carregar o app', erro);
  const view = document.getElementById('view');
  if (view) {
    view.innerHTML =
      '<div class="pagina"><div class="vazio"><strong>Não foi possível carregar</strong><p>Recarregue a página para tentar novamente.</p></div></div>';
  }
});
