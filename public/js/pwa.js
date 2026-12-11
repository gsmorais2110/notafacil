// PWA do NotaFácil: registra o service worker e oferece a instalação
// onde houver um espaço [data-instalar-app] na página (rodapé da sidebar
// e tela de entrar). Sem banner insistente: o botão só aparece quando o
// navegador permite instalar (Android/PC) ou com a instrução do iPhone.
(function () {
  var eventoInstalar = null;
  var instalado = false;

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

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker
        .register('/sw.js')
        .then(function (registro) {
          // Garante que o aparelho pegue a versão nova sem esperar o ciclo
          // padrão de atualização do navegador.
          if (registro) registro.update().catch(function () {});
        })
        .catch(function () {
          // Sem service worker o app continua funcionando pelo navegador.
        });
    });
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
