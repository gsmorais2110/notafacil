import { api } from './comum.js';

export const estado = {
  config: null,
  role: null,
  admin: false,
  filtros: {
    busca: '',
    mes: '',
    categoria: '',
    status: '',
  },
  ultimaLista: null,
};

let promessaConfig = null;

export async function carregarConfig(forcar = false) {
  if (estado.config && !forcar) return estado.config;
  if (promessaConfig && !forcar) return promessaConfig;

  promessaConfig = api('/api/config')
    .then((config) => {
      estado.config = config;
      return config;
    })
    .finally(() => {
      promessaConfig = null;
    });

  return promessaConfig;
}

export function temFiltros() {
  const f = estado.filtros;
  return Boolean(f.busca || f.mes || f.categoria || f.status);
}

export function limparFiltros() {
  estado.filtros = { busca: '', mes: '', categoria: '', status: '' };
}
