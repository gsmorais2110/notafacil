import { aiConfigurada, api, botaoCheck, botaoOcupado, confirmar, esc, icon, marcarInvalido, toast, tremer } from '../comum.js';
import { carregarConfig, estado } from '../estado.js';

const PRESETS_UI = {
  google: { nome: 'Google Gemini', resumo: 'Tem plano gratuito', link: 'https://aistudio.google.com/apikey', rotuloLink: 'Criar chave no Google AI Studio' },
  openai: { nome: 'OpenAI', resumo: 'Pago por uso', link: 'https://platform.openai.com/api-keys', rotuloLink: 'Criar chave na OpenAI' },
  openrouter: { nome: 'OpenRouter', resumo: 'Vários modelos', link: 'https://openrouter.ai/keys', rotuloLink: 'Criar chave no OpenRouter' },
  nvidia: { nome: 'NVIDIA NIM', resumo: 'Créditos grátis', link: 'https://build.nvidia.com/', rotuloLink: 'Criar chave na NVIDIA' },
  groq: { nome: 'Groq', resumo: 'Plano gratuito, rápido', link: 'https://console.groq.com/keys', rotuloLink: 'Criar chave na Groq' },
  ollama: { nome: 'Ollama local', resumo: 'Grátis e privado', link: 'https://ollama.com', rotuloLink: 'Baixar o Ollama' },
  custom: { nome: 'Outro provedor', resumo: 'API compatível', link: '', rotuloLink: '' },
};

function inferirProvedor(ai) {
  if (ai?.provider && PRESETS_UI[ai.provider]) return ai.provider;
  const base = String(ai?.base_url || '');
  if (base.includes('googleapis.com')) return 'google';
  if (base.includes('openai.com')) return 'openai';
  if (base.includes('openrouter.ai')) return 'openrouter';
  if (base.includes('integrate.api.nvidia.com') || base.includes('nvidia.com')) return 'nvidia';
  if (base.includes('api.groq.com')) return 'groq';
  if (base.includes('localhost:11434') || base.includes('127.0.0.1:11434')) return 'ollama';
  return base ? 'custom' : 'google';
}

function htmlPresets(ativo, presets) {
  return Object.entries(PRESETS_UI)
    .map(([chave, ui]) => {
      const dados = presets?.[chave] || {};
      return `
        <button class="preset ${chave === ativo ? 'ativo' : ''}" type="button" data-preset="${chave}">
          ${esc(ui.nome)}
          <small>${esc(dados.model || ui.resumo)}</small>
        </button>`;
    })
    .join('');
}

function dicaProvedor(chave) {
  const ui = PRESETS_UI[chave] || PRESETS_UI.custom;
  if (chave === 'ollama') {
    return `Grátis e privado, rodando no seu computador. Instale o <a href="https://ollama.com" target="_blank" rel="noopener">Ollama</a> e baixe um modelo com visão, por exemplo: <span class="mono">ollama pull qwen2.5vl:3b</span>. Não precisa de chave de API.`;
  }
  if (chave === 'custom') {
    return 'Use qualquer serviço compatível com a API de chat da OpenAI. Informe a URL base (terminando em <span class="mono">/v1</span>) e o nome do modelo com suporte a imagens.';
  }
  return `${esc(ui.resumo)}. ${ui.link ? `<a href="${ui.link}" target="_blank" rel="noopener">${esc(ui.rotuloLink)}</a>.` : ''} O modelo precisa aceitar imagens.`;
}

export async function renderConfig(main) {
  const config = await carregarConfig(true);
  const ai = config.ai || {};
  const presets = config.presets || {};
  const provedor = inferirProvedor(ai);
  const presetAtual = presets[provedor] || {};
  const baseExibida = ai.base_url || presetAtual.base_url || '';
  const modeloExibido = ai.model || presetAtual.model || '';

  main.innerHTML = `
    <div class="pagina">
      <div class="cabecalho-pagina">
        <div>
          <h1>Ajustes</h1>
          <p class="subtitulo">Conecte a leitura por IA e cuide dos seus dados.</p>
        </div>
        <div class="acoes">
          <span class="chip">${aiConfigurada(ai) ? icon('check', 14) + ' IA pronta' : icon('alerta', 14) + ' IA não configurada'}</span>
        </div>
      </div>

      <div class="config-grade">
        <section class="card config-secao">
          <div class="config-cabecalho">
            <span class="icone-caixa">${icon('brilho', 20)}</span>
            <div>
              <h2>Leitura automática com IA</h2>
              <p>Escolha o provedor que vai ler as fotos das notas. Você pode trocar quando quiser.</p>
            </div>
          </div>

          <div class="preset-lista" data-presets>
            ${htmlPresets(provedor, presets)}
          </div>

          <div class="dica-caixa" data-dica>
            ${icon('info', 18)}
            <div>${dicaProvedor(provedor)}</div>
          </div>

          <div class="form-grade">
            <div class="campo campo-largo">
              <label for="ai_base">Endereço da API</label>
              <input id="ai_base" type="url" data-base value="${esc(baseExibida)}" placeholder="https://api.exemplo.com/v1" autocomplete="off" spellcheck="false" />
              <span class="campo-dica">Use o endereço base do provedor. Costuma terminar em <span class="mono">/v1</span> ou <span class="mono">/openai</span>.</span>
            </div>
            <div class="campo">
              <label for="ai_model">Modelo com visão</label>
              <input id="ai_model" type="text" data-model value="${esc(modeloExibido)}" placeholder="gemini-3.5-flash-lite" autocomplete="off" spellcheck="false" />
            </div>
            <div class="campo">
              <label for="ai_key">Chave de API</label>
              <div class="campo-senha">
                <input id="ai_key" type="password" data-key value="" placeholder="${ai.has_key ? '⬢⬢⬢⬢⬢⬢⬢⬢⬢⬢ (chave salva)' : 'Cole sua chave aqui'}" autocomplete="off" spellcheck="false" />
                <button class="btn-icone" type="button" data-mostrar-chave aria-label="Mostrar chave">${icon('olho', 17)}</button>
              </div>
              <span class="campo-dica">${ai.has_key ? 'Deixe em branco para manter a chave atual.' : 'Guardada no seu projeto Supabase.'}</span>
            </div>
          </div>

          <div class="config-acoes">
            <button class="btn btn-primario" type="button" data-salvar-config>${icon('check', 18)} Salvar</button>
            <button class="btn btn-secundario" type="button" data-testar>${icon('raio', 18)} Testar conexão</button>
            ${ai.has_key ? `<button class="btn btn-fantasma btn-pequeno" type="button" data-remover-chave>Remover chave</button>` : ''}
            <span class="status-teste" data-status-teste></span>
          </div>

          <div class="divisor"></div>
          <p class="campo-dica" style="display:flex;gap:8px;align-items:flex-start">
            ${icon('info', 17)}
            <span>A foto é enviada ao provedor escolhido assim que você anexa a nota, para leitura automática. A chave fica salva no banco local <span class="mono">data/notafacil.db</span> e nunca é exibida novamente.</span>
          </p>
        </section>

        <section class="card config-secao">
          <div class="config-cabecalho">
            <span class="icone-caixa">${icon('pasta', 20)}</span>
            <div>
              <h2>Seus dados</h2>
              <p>Fotos e informações ficam no seu projeto Supabase. Exporte o CSV quando quiser uma cópia.</p>
            </div>
          </div>
          <div class="dados-caminho">${icon('pasta', 17)} <span>${esc(config.data_dir || '')}</span></div>
          <div class="config-acoes">
            <a class="btn btn-secundario" href="/api/exportar.csv" download>${icon('baixar', 18)} Exportar notas em CSV</a>
            <a class="btn btn-fantasma" href="#/notas">${icon('lista', 18)} Ver notas</a>
          </div>
          <p class="campo-dica">O banco e as fotos ficam no Supabase, protegidos pela sua senha. Faça backup pelo painel do Supabase ou exportando o CSV.</p>
        </section>

${estado.admin ? `<section class="card config-secao">
          <div class="config-cabecalho">
            <span class="icone-caixa">${icon('cadeado', 20)}</span>
            <div>
              <h2>Senha de acesso</h2>
              <p>Suas notas e fotos só abrem com a senha. Troque quando quiser ou encerre a sessão neste aparelho.</p>
            </div>
          </div>

          <div class="form-grade">
            <div class="campo">
              <label for="senha_atual">Senha atual</label>
              <input id="senha_atual" type="password" data-senha-atual autocomplete="current-password" />
            </div>
            <div class="campo">
              <label for="senha_nova">Nova senha</label>
              <input id="senha_nova" type="password" data-senha-nova autocomplete="new-password" />
              <span class="campo-dica">Pelo menos 8 caracteres.</span>
            </div>
          </div>

          <div class="config-acoes">
            <button class="btn btn-primario" type="button" data-trocar-senha>${icon('check', 18)} Salvar nova senha</button>
            <button class="btn btn-fantasma" type="button" data-sair>${icon('cadeado', 18)} Sair do sistema</button>
          </div>
          <p class="campo-dica">A sessão dura 30 dias neste aparelho. Ao trocar a senha, os outros aparelhos precisam entrar de novo.</p>
        </section>` : ''}

        <section class="card config-secao">
          <div class="config-cabecalho">
            <span class="icone-caixa">${icon('recibo', 20)}</span>
            <div>
              <h2>Sobre o NotaFácil</h2>
              <p>Versão ${esc(config.versao || '1.0.0')} · sistema local, sem cadastro e sem mensalidade.</p>
            </div>
          </div>
          <p class="campo-dica">As notas são salvas com a foto original e os dados extraídos. A IA pode errar: sempre confira os valores antes de usar as informações para impostos ou contabilidade.</p>
        </section>
      </div>
    </div>`;

  // Administração de empresas (só admin)
  if (estado.admin) {
    await renderEmpresasAdmin(main);
  }

  const inputBase = main.querySelector('[data-base]');
  const inputModel = main.querySelector('[data-model]');
  const inputKey = main.querySelector('[data-key]');
  const dica = main.querySelector('[data-dica]');
  const statusTeste = main.querySelector('[data-status-teste]');
  let provedorAtual = provedor;

  main.querySelectorAll('[data-preset]').forEach((botao) => {
    botao.addEventListener('click', () => {
      const chave = botao.dataset.preset;
      const dados = presets?.[chave] || {};
      provedorAtual = chave;
      main.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('ativo', b === botao));
      if (dados.base_url !== undefined) inputBase.value = dados.base_url;
      if (dados.model !== undefined) inputModel.value = dados.model;
      dica.innerHTML = `${icon('info', 18)}<div>${dicaProvedor(chave)}</div>`;
      if (chave === 'custom') inputBase.focus();
    });
  });

  main.querySelector('[data-mostrar-chave]')?.addEventListener('click', (evento) => {
    const botao = evento.currentTarget;
    const visivel = inputKey.type === 'text';
    inputKey.type = visivel ? 'password' : 'text';
    botao.innerHTML = visivel ? icon('olho', 17) : icon('olhofechado', 17);
    botao.setAttribute('aria-label', visivel ? 'Mostrar chave' : 'Ocultar chave');
  });

  async function salvar(silencioso = false) {
    const base = inputBase.value.trim();
    if (base && !/^https?:\/\//i.test(base)) {
      throw new Error('O endereço da API deve começar com http:// ou https://.');
    }
    const model = inputModel.value.trim();
    if (!base || !model) {
      throw new Error('Informe o endereço da API e o modelo.');
    }

    const body = {
      base_url: base,
      model,
      provider: provedorAtual,
    };
    if (inputKey.value.trim()) body.api_key = inputKey.value.trim();

    const resposta = await api('/api/config', {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    estado.config = { ...estado.config, ...resposta };
    if (!silencioso) {
      toast('Configuração salva.', 'ok');
      await renderConfig(main);
    }
    return resposta;
  }

  main.querySelector('[data-salvar-config]')?.addEventListener('click', async (evento) => {
    const botao = evento.currentTarget;
    const restaurar = botaoOcupado(botao, 'Salvando…');
    if (!restaurar) return;
    try {
      await salvar(false);
      // salvar() redesenha a tela: o check vai no botão novo e depois
      // ele volta ao normal pra poder salvar de novo.
      const novo = main.querySelector('[data-salvar-config]');
      if (novo) {
        const original = novo.innerHTML;
        await botaoCheck(novo, 'Salvo');
        novo.disabled = false;
        novo.classList.remove('btn-sucesso');
        novo.innerHTML = original;
      }
    } catch (erro) {
      toast(erro.message, 'erro');
      tremer(botao);
      restaurar();
    }
  });

  main.querySelector('[data-testar]')?.addEventListener('click', async (evento) => {
    const botao = evento.currentTarget;
    botao.disabled = true;
    statusTeste.className = 'status-teste';
    statusTeste.innerHTML = '<span class="spinner pequeno"></span> Testando⬦';

    try {
      await salvar(true);
      const resultado = await api('/api/ia/testar', { method: 'POST', body: '{}' });
      if (resultado.ok) {
        statusTeste.className = 'status-teste ok';
        statusTeste.innerHTML = `${icon('check', 16)} ${esc(resultado.mensagem || 'Conexão funcionando.')}`;
        toast('Conexão com a IA funcionando.', 'ok');
      } else {
        statusTeste.className = 'status-teste erro';
        statusTeste.innerHTML = `${icon('alerta', 16)} ${esc(resultado.erro || 'Não foi possível conectar.')}`;
      }
    } catch (erro) {
      statusTeste.className = 'status-teste erro';
      statusTeste.innerHTML = `${icon('alerta', 16)} ${esc(erro.message)}`;
    } finally {
      botao.disabled = false;
    }
  });

  main.querySelector('[data-remover-chave]')?.addEventListener('click', async () => {
    const confirmado = await confirmar({
      titulo: 'Remover a chave de API?',
      texto: 'A leitura automática vai parar de funcionar até você colar uma nova chave.',
      confirmar: 'Remover chave',
    });
    if (!confirmado) return;
    try {
      const resposta = await api('/api/config', {
        method: 'PUT',
        body: JSON.stringify({
          base_url: inputBase.value.trim(),
          model: inputModel.value.trim(),
          provider: provedorAtual,
          clear_key: true,
        }),
      });
      estado.config = { ...estado.config, ...resposta };
      toast('Chave removida.', 'ok');
      await renderConfig(main);
    } catch (erro) {
      toast(erro.message, 'erro');
    }
  });

  main.querySelector('[data-trocar-senha]')?.addEventListener('click', async (evento) => {
    const botao = evento.currentTarget;
    const atual = main.querySelector('[data-senha-atual]')?.value || '';
    const nova = main.querySelector('[data-senha-nova]')?.value || '';

    if (nova.length < 8) {
      marcarInvalido(main.querySelector('[data-senha-nova]'), 'A nova senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (!atual) {
      marcarInvalido(main.querySelector('[data-senha-atual]'), 'Digite a senha atual.');
      return;
    }

    const restaurarSenha = botaoOcupado(botao, 'Atualizando…');
    if (!restaurarSenha) return;
    try {
      await api('/api/senha', {
        method: 'POST',
        body: JSON.stringify({ senha_atual: atual, senha: nova }),
      });
      main.querySelector('[data-senha-atual]').value = '';
      main.querySelector('[data-senha-nova]').value = '';
      toast('Senha atualizada. Os outros aparelhos vão precisar entrar de novo.', 'ok');
      await botaoCheck(botao, 'Atualizada');
      restaurarSenha();
    } catch (erro) {
      toast(erro.message, 'erro');
      tremer(botao);
      restaurarSenha();
    }
  });
}


async function renderEmpresasAdmin(main) {
  let sec = main.querySelector('[data-empresas-admin]');
  if (!sec) {
    sec = document.createElement('section');
    sec.className = 'card config-secao';
    sec.setAttribute('data-empresas-admin', '');
    const alvo = main.querySelector('.pagina') || main;
    (alvo).appendChild(sec);
  }

  async function recarregar() {
    let empresas = [];
    try { empresas = (await api('/api/empresas')).empresas || []; } catch { empresas = []; }
    const linhas = empresas.map((e) => `<tr>
        <td>${esc(e.nome)}</td>
        <td>${esc(e.email)}</td>
        <td>${esc(e.cnpj || '')}</td>
        <td>${e.ativo ? 'Ativa' : '<strong style=\"color:#b42318\">Inativa</strong>'}</td>
        <td class="acoes-linha">
          <button class="interruptor" type="button" role="switch" aria-checked="${e.ativo ? 'true' : 'false'}" aria-label="Empresa ${esc(e.nome)} ativa" title="${e.ativo ? 'Desativar empresa' : 'Ativar empresa'}" data-emp-toggle="${e.id}" data-ativo="${e.ativo}"></button>
          <button class="btn btn-fantasma" type="button" data-emp-senha="${e.id}">Redefinir senha</button>
          <button class="btn btn-fantasma" type="button" data-emp-del="${e.id}">Excluir</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="5" class="campo-dica">Nenhuma empresa cadastrada.</td></tr>';

    sec.innerHTML = `<div class="config-cabecalho">
        <span class="icone-caixa">${icon('lista', 20)}</span>
        <div><h2>Empresas</h2><p>Administre as contas das empresas. Cada uma só vê as próprias notas.</p></div>
      </div>
      <div class="emp-nova">
        <input type="text" placeholder="Nome da empresa" data-novo-nome />
        <input type="email" placeholder="E-mail" data-novo-email />
        <input type="text" placeholder="CNPJ (opcional)" data-novo-cnpj />
        <input type="password" placeholder="Senha" data-novo-senha autocomplete="off" />
        <button class="btn btn-primario" type="button" data-emp-add>Cadastrar empresa</button>
      </div>
      <div style="overflow-x:auto;margin-top:14px">
        <table class="tabela-empresas">
          <thead><tr><th>Nome</th><th>E-mail</th><th>CNPJ</th><th>Status</th><th>Ações</th></tr></thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>`;

    sec.querySelector('[data-emp-add]')?.addEventListener('click', async () => {
      const nome = sec.querySelector('[data-novo-nome]').value.trim();
      const email = sec.querySelector('[data-novo-email]').value.trim();
      const cnpj = sec.querySelector('[data-novo-cnpj]').value.trim();
      const senha = sec.querySelector('[data-novo-senha]').value;
      if (nome.length < 2 || !email || senha.length < 8) { toast('Preencha nome, e-mail e senha (mín. 8).', 'erro'); return; }
      try { await api('/api/empresas', { method: 'POST', body: JSON.stringify({ nome, email, cnpj, senha }) }); toast('Empresa cadastrada.', 'ok'); await recarregar(); }
      catch (e) { toast(e.message || 'Falha ao cadastrar.', 'erro'); }
    });

    sec.querySelectorAll('[data-emp-toggle]').forEach((b) => b.addEventListener('click', async () => {
      if (b.disabled) return;
      const novoAtivo = b.dataset.ativo !== 'true';
      // Vira na hora (a animação elástica roda já) e trava contra toque
      // duplo enquanto o servidor confirma; se falhar, volta ao estado.
      b.setAttribute('aria-checked', String(novoAtivo));
      b.disabled = true;
      b.setAttribute('aria-busy', 'true');
      try {
        await api('/api/empresas/' + b.dataset.empToggle, { method: 'PATCH', body: JSON.stringify({ ativo: novoAtivo }) });
        await recarregar();
        sec.querySelector(`[data-emp-toggle="${b.dataset.empToggle}"]`)?.focus({ preventScroll: true });
      } catch (e) {
        b.setAttribute('aria-checked', String(!novoAtivo));
        b.disabled = false;
        b.removeAttribute('aria-busy');
        tremer(b);
        toast(e.message || 'Falha.', 'erro');
      }
    }));

    sec.querySelectorAll('[data-emp-senha]').forEach((b) => b.addEventListener('click', async () => {
      const nova = prompt('Nova senha para a empresa (mín. 8 caracteres):');
      if (!nova) return;
      try { await api('/api/empresas/' + b.dataset.empSenha + '/senha', { method: 'POST', body: JSON.stringify({ senha: nova }) }); toast('Senha redefinida.', 'ok'); }
      catch (e) { toast(e.message || 'Falha.', 'erro'); }
    }));

    sec.querySelectorAll('[data-emp-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Excluir esta empresa? Todas as notas e fotos dela serão apagadas também. Esta ação não pode ser desfeita.')) return;
      try { await api('/api/empresas/' + b.dataset.empDel, { method: 'DELETE' }); await recarregar(); }
      catch (e) { toast(e.message || 'Falha.', 'erro'); }
    }));
  }

  await recarregar();
}



