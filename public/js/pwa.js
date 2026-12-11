// PWA do NotaFácil: registra o service worker e oferece a instalação
// onde houver um espaço [data-instalar-app] na página (rodapé da sidebar
// e tela de entrar). Sem banner insistente: o botão só aparece quando o
// navegador permite instalar (Android/PC) ou com a instrução do iPhone.
(function () {
  // Versão desta página (manter igual à do servidor/package.json). O
  // cliente compara com /api/versao e avisa quando o servidor já tem
  // versão mais nova do que a aberta no aparelho.
  var VERSAO_PAGINA = '2.0.1';
  var eventoInstalar = null;
  var instalado = false;
  var registroSW = null;
  var avisoMostradoPara = '';

  function jaInstalado() {
    return (
      instalado ||
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function ehIOS() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  }

  function ehSafariIOS() {
    // No iOS só o Safari adiciona à Tela de Início; Chrome/Firefox de iOS
    // usam o motor do Safari mas não têm o botão Compartilhar do sistema.
    return ehIOS() && !/crios|fxios|edgios/i.test(window.navigator.userAgent);
  }

  function desenhar() {
    var espacos = document.querySelectorAll('[data-instalar-app]');
    espacos.forEach(function (espaco) {
      espaco.innerHTML = '';
      if (jaInstalado()) return;
      if (!eventoInstalar && !ehSafariIOS()) return;

      var botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'btn-instalar';
      botao.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/></svg>' +
        '<span>Instalar app</span>';

      var instrucao = document.createElement('p');
      instrucao.className = 'instalar-instrucao';
      instrucao.hidden = true;
      instrucao.textContent =
        'No iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”.';

      botao.addEventListener('click', function () {
        if (eventoInstalar) {
          var evento = eventoInstalar;
          eventoInstalar = null;
          evento.prompt();
          evento.userChoice.then(function (escolha) {
            if (escolha.outcome !== 'accepted') desenhar();
          });
          desenhar();
        } else {
          instrucao.hidden = !instrucao.hidden;
        }
      });

      espaco.appendChild(botao);
      espaco.appendChild(instrucao);
    });
  }

  window.addEventListener('beforeinstallprompt', function (evento) {
    evento.preventDefault();
    eventoInstalar = evento;
    desenhar();
  });

  window.addEventListener('appinstalled', function () {
    instalado = true;
    eventoInstalar = null;
    desenhar();
  });

  // ---- Atualização do app -------------------------------------------------
  // O app instalado pode ficar aberto por dias com JS velho em memória.
  // Verificamos ao abrir, ao voltar para o app e a cada 15 min; havendo
  // versão nova, mostramos um aviso discreto com botão Atualizar — nunca
  // recarregamos sozinhos no meio de um formulário ou de uma foto.
  function mostrarAvisoAtualizacao(versaoNova) {
    var chave = versaoNova || 'nova';
    if (avisoMostradoPara === chave) return;
    if (!document.body) return;
    avisoMostradoPara = chave;

    if (!document.getElementById('nf-atualizacao-estilo')) {
      var estilo = document.createElement('style');
      estilo.id = 'nf-atualizacao-estilo';
      estilo.textContent =
        '#nf-atualizacao{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9999;display:flex;align-items:center;gap:10px;max-width:480px;margin:0 auto;padding:12px 14px;border-radius:14px;background:#0f4a34;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.28);font:inherit;font-size:.9375rem}' +
        '#nf-atualizacao span{flex:1;line-height:1.35}' +
        '#nf-atualizacao button{font:inherit;font-weight:700;border:0;border-radius:10px;min-height:44px;padding:10px 16px;cursor:pointer}' +
        '#nf-atualizacao .nf-atualizar{background:#fff;color:#0f4a34}' +
        '#nf-atualizacao .nf-depois{background:transparent;color:#d9e8de;padding:10px 6px}';
      document.head.appendChild(estilo);
    }

    var aviso = document.getElementById('nf-atualizacao');
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.id = 'nf-atualizacao';
      aviso.setAttribute('role', 'status');
      document.body.appendChild(aviso);
    }
    aviso.innerHTML = '';

    var texto = document.createElement('span');
    texto.textContent = 'Nova versão do NotaFácil disponível.';
    var atualizar = document.createElement('button');
    atualizar.type = 'button';
    atualizar.className = 'nf-atualizar';
    atualizar.textContent = 'Atualizar';
    atualizar.addEventListener('click', function () {
      // Uma recarga por versão: se mesmo assim voltar a versão velha
      // (cache teimoso), não entramos em loop de recarregamento.
      try {
        if (sessionStorage.getItem('nf-atualizou-' + chave)) {
          texto.textContent =
            'Feche o app por completo e abra de novo para pegar a versão nova.';
          return;
        }
        sessionStorage.setItem('nf-atualizou-' + chave, '1');
      } catch (e) {}
      window.location.reload();
    });
    var depois = document.createElement('button');
    depois.type = 'button';
    depois.className = 'nf-depois';
    depois.textContent = 'Depois';
    depois.addEventListener('click', function () {
      aviso.remove();
      avisoMostradoPara = '';
    });

    aviso.appendChild(texto);
    aviso.appendChild(atualizar);
    aviso.appendChild(depois);
  }

  function verificarVersaoServidor() {
    return fetch('/api/versao', { cache: 'no-store' })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (dados) {
        if (dados && dados.versao && dados.versao !== VERSAO_PAGINA) {
          mostrarAvisoAtualizacao(dados.versao);
        }
      })
      .catch(function () {});
  }

  function verificarAtualizacao() {
    if (registroSW) registroSW.update().catch(function () {});
    verificarVersaoServidor();
  }

  if ('serviceWorker' in navigator) {
    // Nova versão assumiu o controle: avisa, sem recarregar sozinho.
    var tinhaControlador = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (tinhaControlador) mostrarAvisoAtualizacao('');
      tinhaControlador = true;
    });

    window.addEventListener('load', function () {
      navigator.serviceWorker
        // updateViaCache none: o script do SW nunca vem do cache HTTP
        // (era ele que segurava a atualização por horas no aparelho).
        .register('/sw.js', { updateViaCache: 'none' })
        .then(function (registro) {
          registroSW = registro;
          if (registro) {
            registro.addEventListener('updatefound', function () {
              var novo = registro.installing;
              if (!novo) return;
              novo.addEventListener('statechange', function () {
                if (novo.state === 'installed' && navigator.serviceWorker.controller) {
                  mostrarAvisoAtualizacao('');
                }
              });
            });
          }
          verificarAtualizacao();
        })
        .catch(function () {
          // Sem service worker o app continua funcionando pelo navegador;
          // mesmo assim o aviso por versão do servidor continua valendo.
          verificarVersaoServidor();
        });
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') verificarAtualizacao();
    });
    window.addEventListener('focus', verificarAtualizacao);
    setInterval(verificarAtualizacao, 15 * 60 * 1000);
  } else {
    window.addEventListener('load', verificarVersaoServidor);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') verificarVersaoServidor();
    });
    setInterval(verificarVersaoServidor, 15 * 60 * 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', desenhar);
  } else {
    desenhar();
  }
  // A sidebar é montada pelo React depois deste script: observa até o
  // espaço de instalação existir e desenha uma vez.
  var observador = new MutationObserver(function () {
    if (document.querySelector('[data-instalar-app]')) {
      desenhar();
      observador.disconnect();
    }
  });
  observador.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(function () {
    observador.disconnect();
  }, 15000);
})();
