// Script da pagina entrar.html (antes inline, agora arquivo para permitir CSP estrita).
(function () {
        const form = document.getElementById('form');
        const senha = document.getElementById('senha');
        const confirmar = document.getElementById('confirmar');
        const campoConfirmar = document.getElementById('campo-confirmar');
        const dicaSenha = document.getElementById('dica-senha');
        const titulo = document.getElementById('titulo');
        const subtitulo = document.getElementById('subtitulo');
        const rotulo = document.getElementById('rotulo-enviar');
        const enviar = document.getElementById('enviar');
        const erro = document.getElementById('erro');
        const ver = document.getElementById('ver');
        const voltar = (() => {
          const valor = new URLSearchParams(location.search).get('voltar') || '';
          if (valor.startsWith('/') && !valor.startsWith('//')) return valor;
          // Atalho que caiu no login (ex.: /#/escanear): o servidor redireciona
          // para /entrar e o navegador herda o #/rota; volta para ela após entrar.
          if (/^#\/[a-z]+$/.test(location.hash)) return `/${location.hash}`;
          return '/';
        })();

        let primeiroAcesso = false;

        function mostrarErro(mensagem) {
          erro.textContent = mensagem;
          erro.classList.toggle('visivel', Boolean(mensagem));
        }
        function tremer(el) {
          if (!el) return;
          el.classList.remove('tremer');
          void el.offsetWidth;
          el.classList.add('tremer');
          setTimeout(function () { el.classList.remove('tremer'); }, 450);
        }
        function invalido(campo, mensagem) {
          mostrarErro(mensagem);
          if (campo) {
            campo.classList.add('campo-invalido');
            campo.setAttribute('aria-invalid', 'true');
            campo.addEventListener('input', function () {
              campo.classList.remove('campo-invalido');
              campo.removeAttribute('aria-invalid');
            }, { once: true });
            tremer(campo.closest('.campo') || campo);
            campo.focus();
          }
        }
        function ocupado(botao, rotulo) {
          botao.disabled = true;
          botao.setAttribute('aria-busy', 'true');
          botao.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>' + rotulo + '</span>';
        }
        async function checkEEntrar(botao) {
          botao.removeAttribute('aria-busy');
          botao.innerHTML = '<span aria-hidden="true">✓</span><span>Entrando…</span>';
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            await new Promise(function (r) { setTimeout(r, 450); });
          }
          location.replace(voltar);
        }

        async function carregarEstado() {
          try {
            const resposta = await fetch('/api/sessao', { headers: { Accept: 'application/json' } });
            const dados = await resposta.json();
            if (dados.autenticado) {
              location.replace(voltar);
              return;
            }
            primeiroAcesso = !dados.tem_senha;
            if (primeiroAcesso) {
              modoEmpresa(false);
              titulo.textContent = 'Crie sua senha';
              subtitulo.textContent = 'É o primeiro acesso. Defina uma senha para proteger as notas.';
              rotulo.textContent = 'Criar senha e entrar';
              senha.autocomplete = 'new-password';
              campoConfirmar.hidden = false;
              dicaSenha.hidden = false;
            }
          } catch {
            mostrarErro('Não foi possível falar com o sistema. Verifique se ele está rodando.');
          }
        }

        ver.addEventListener('click', function () {
          const visivel = senha.type === 'text';
          senha.type = visivel ? 'password' : 'text';
          if (!campoConfirmar.hidden) confirmar.type = senha.type;
          ver.textContent = visivel ? 'Mostrar' : 'Ocultar';
          ver.setAttribute('aria-label', visivel ? 'Mostrar senha' : 'Ocultar senha');
        });

        form.addEventListener('submit', async function (evento) {
          evento.preventDefault();
          mostrarErro('');

          if (senha.value.length < (primeiroAcesso ? 8 : 1)) {
            invalido(senha, primeiroAcesso ? 'A senha precisa ter pelo menos 8 caracteres.' : 'Digite a senha.');
            return;
          }
          if (primeiroAcesso && senha.value !== confirmar.value) {
            invalido(confirmar, 'As duas senhas não são iguais.');
            return;
          }
          if (enviar.disabled) return;
          ocupado(enviar, 'Verificando…');

          try {
            const resposta = await fetch(primeiroAcesso ? '/api/senha' : '/api/entrar', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ senha: senha.value }),
            });
            const dados = await resposta.json().catch(() => ({}));

            if (!resposta.ok) {
              invalido(senha, dados.erro || 'Não foi possível entrar.');
              enviar.disabled = false;
              enviar.removeAttribute('aria-busy');
              enviar.innerHTML = '<span id="rotulo-enviar">' + (primeiroAcesso ? 'Criar senha e entrar' : 'Entrar') + '</span>';
              senha.select();
              return;
            }

            await checkEEntrar(enviar);
          } catch {
            mostrarErro('Não foi possível falar com o sistema. Verifique se ele está rodando.');
            tremer(enviar);
            enviar.disabled = false;
            enviar.removeAttribute('aria-busy');
            enviar.innerHTML = '<span id="rotulo-enviar">' + (primeiroAcesso ? 'Criar senha e entrar' : 'Entrar') + '</span>';
          }
        });

        carregarEstado();

        // alternância admin/empresa
        const abaAdmin = document.getElementById('aba-admin');
        const abaEmpresa = document.getElementById('aba-empresa');
        const formEmpresa = document.getElementById('form-empresa');
        const erroEl = erro;
        function modoEmpresa(ativo) {
          form.hidden = ativo;
          formEmpresa.hidden = !ativo;
          abaEmpresa.classList.toggle('ativa', ativo);
          abaAdmin.classList.toggle('ativa', !ativo);
          abaEmpresa.setAttribute('aria-selected', String(ativo));
          abaAdmin.setAttribute('aria-selected', String(!ativo));
          if (!primeiroAcesso) {
            titulo.textContent = 'Entrar';
            subtitulo.textContent = ativo
              ? 'Acesse com o e-mail e a senha da sua empresa.'
              : 'Digite a senha de administrador.';
          }
          mostrarErro('');
        }
        abaAdmin.addEventListener('click', function () { modoEmpresa(false); });
        abaEmpresa.addEventListener('click', function () { modoEmpresa(true); });

        formEmpresa.addEventListener('submit', async function (evento) {
          evento.preventDefault();
          mostrarErro('');
          const campoEmail = document.getElementById('emp-email');
          const campoSenhaEmp = document.getElementById('emp-senha');
          const email = campoEmail.value.trim();
          const senhaEmp = campoSenhaEmp.value;
          if (!email) { invalido(campoEmail, 'Informe o e-mail da empresa.'); return; }
          if (!senhaEmp) { invalido(campoSenhaEmp, 'Informe a senha.'); return; }
          const btn = document.getElementById('enviar-empresa');
          if (btn.disabled) return;
          ocupado(btn, 'Verificando…');
          try {
            const resposta = await fetch('/api/entrar-empresa', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, senha: senhaEmp }),
            });
            const dados = await resposta.json().catch(() => ({}));
            if (!resposta.ok) {
              invalido(campoSenhaEmp, dados.erro || 'E-mail ou senha incorretos.');
              btn.disabled = false;
              btn.removeAttribute('aria-busy');
              btn.innerHTML = '<span>Entrar como empresa</span>';
              campoSenhaEmp.select();
              return;
            }
            await checkEEntrar(btn);
          } catch {
            mostrarErro('Não foi possível falar com o sistema.');
            tremer(btn);
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            btn.innerHTML = '<span>Entrar como empresa</span>';
          }
        });

        // Login principal: empresa. O administrador fica na segunda aba.
        modoEmpresa(true);
      })();
