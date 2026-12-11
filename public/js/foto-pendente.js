// Foto capturada na tela de escaneamento aguardando o editor de nova nota.
// Vive só em memória: a tela #/escanear guarda o arquivo aqui e navega para
// #/nova, onde o editor consome (uma única vez) e anexa com análise automática.
let pendente = null;

export function guardarFotoPendente(arquivo) {
  pendente = arquivo || null;
}

export function consumirFotoPendente() {
  const arquivo = pendente;
  pendente = null;
  return arquivo;
}
