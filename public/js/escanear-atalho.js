// Página /escanear: no navegador ela mostra como adicionar o atalho à Tela
// de Início (iOS); aberta pelo ícone instalado (standalone), vai direto para
// a câmera em /#/escanear. Se estiver deslogado, o servidor manda para
// /entrar herdando o #/escanear e o login devolve para cá depois.
(function () {
  var instalado =
    window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  if (instalado) location.replace('/#/escanear');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  }
})();
