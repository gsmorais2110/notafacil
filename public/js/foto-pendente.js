// Documento capturado no Escanear aguardando a próxima tela.
// Vive só em memória: a tela #/escanear guarda o arquivo (e, quando a IA
// já leu, os dados extraídos) aqui e navega para o editor de nota ou
// para Contas, que consomem uma única vez.

let pendente = null;
let avisoContas = null;

// arquivo: File da foto. nota: dados já extraídos pela IA (opcional, para
// não ler de novo). origem: 'escanear' quando veio da classificação.
export function guardarFotoPendente(arquivo, extras = {}) {
  pendente = arquivo ? { arquivo, ...extras } : null;
}

export function consumirFotoPendente() {
  const atual = pendente;
  pendente = null;
  return atual;
}

// Aviso para a tela de Contas depois do Escanear identificar uma conta:
// { contaId, arquivo, nota, jaExistia } para mostrar "Identifiquei uma
// conta" e o botão de correção "Era nota" sem perder a foto.
export function guardarAvisoContas(aviso) {
  avisoContas = aviso || null;
}

export function consumirAvisoContas() {
  const atual = avisoContas;
  avisoContas = null;
  return atual;
}
