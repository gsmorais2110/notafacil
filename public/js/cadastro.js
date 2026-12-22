// Script da pagina cadastro.html (antes inline, agora arquivo para permitir CSP estrita).
(function () {
        const form = document.getElementById('form');
        const erro = document.getElementById('erro');
        const enviar = document.getElementById('enviar');
        function mostrarErro(m) { erro.textContent = m; erro.classList.toggle('visivel', Boolean(m)); }
        function invalido(id, m) {
          mostrarErro(m);
          const campo = document.getElementById(id);
          if (!campo) return;
          campo.classList.add('campo-invalido');
          campo.addEventListener('input', () => campo.classList.remove('campo-invalido'), { once: true });
          const caixa = campo.closest('.campo') || campo;
          caixa.classList.remove('tremer'); void caixa.offsetWidth; caixa.classList.add('tremer');
          campo.focus();
        }

        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          mostrarErro('');
          const nome = document.getElementById('nome').value.trim();
          const email = document.getElementById('email').value.trim();
          const cnpj = document.getElementById('cnpj').value.trim();
          const senha = document.getElementById('senha').value;
          const confirmar = document.getElementById('confirmar').value;

          if (nome.length < 2) { invalido('nome', 'Informe o nome da empresa.'); return; }
          if (!email) { invalido('email', 'Informe o e-mail.'); return; }
          if (senha.length < 8) { invalido('senha', 'A senha precisa ter pelo menos 8 caracteres.'); return; }
          if (senha !== confirmar) { invalido('confirmar', 'As duas senhas não são iguais.'); return; }
          if (enviar.disabled) return;
          enviar.disabled = true;
          enviar.setAttribute('aria-busy', 'true');
          enviar.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Cadastrando…</span>';
          try {
            const resposta = await fetch('/api/cadastro-empresa', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nome, email, cnpj, senha }),
            });
            const dados = await resposta.json().catch(() => ({}));
            if (!resposta.ok) { mostrarErro(dados.erro || 'Não foi possível cadastrar.'); enviar.classList.add('tremer'); enviar.disabled = false; enviar.removeAttribute('aria-busy'); enviar.textContent = 'Cadastrar e entrar'; return; }
            enviar.removeAttribute('aria-busy');
            enviar.innerHTML = '<span aria-hidden="true">✓</span><span>Entrando…</span>';
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise((r) => setTimeout(r, 450));
            location.replace('/');
          } catch {
            mostrarErro('Não foi possível falar com o sistema.');
            enviar.classList.add('tremer');
            enviar.disabled = false;
            enviar.removeAttribute('aria-busy');
            enviar.textContent = 'Cadastrar e entrar';
          }
        });
      })();
