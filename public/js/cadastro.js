// Script da pagina cadastro.html (antes inline, agora arquivo para permitir CSP estrita).
(function () {
        const form = document.getElementById('form');
        const erro = document.getElementById('erro');
        const enviar = document.getElementById('enviar');
        function mostrarErro(m) { erro.textContent = m; erro.classList.toggle('visivel', Boolean(m)); }

        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          mostrarErro('');
          const nome = document.getElementById('nome').value.trim();
          const email = document.getElementById('email').value.trim();
          const cnpj = document.getElementById('cnpj').value.trim();
          const senha = document.getElementById('senha').value;
          const confirmar = document.getElementById('confirmar').value;

          if (nome.length < 2) { mostrarErro('Informe o nome da empresa.'); return; }
          if (!email) { mostrarErro('Informe o e-mail.'); return; }
          if (senha.length < 8) { mostrarErro('A senha precisa ter pelo menos 8 caracteres.'); return; }
          if (senha !== confirmar) { mostrarErro('As duas senhas não são iguais.'); return; }

          enviar.disabled = true;
          try {
            const resposta = await fetch('/api/cadastro-empresa', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nome, email, cnpj, senha }),
            });
            const dados = await resposta.json().catch(() => ({}));
            if (!resposta.ok) { mostrarErro(dados.erro || 'Não foi possível cadastrar.'); enviar.disabled = false; return; }
            location.replace('/');
          } catch {
            mostrarErro('Não foi possível falar com o sistema.');
            enviar.disabled = false;
          }
        });
      })();
