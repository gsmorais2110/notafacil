# Publicar o NotaFácil

O NotaFácil tem duas partes: o **servidor Node** (que entrega a interface e fala com a IA) e o **Supabase** (banco de dados e fotos). O Supabase já está na nuvem; para acessar de qualquer lugar você só precisa deixar o servidor Node rodando em algum lugar e protegido por HTTPS.

Antes de qualquer acesso externo:

1. Abra o sistema e **crie a senha** (primeiro acesso) ou troque em **Ajustes → Senha de acesso**.
2. Use sempre **HTTPS**. Sem HTTPS, a senha pode ser vista no caminho.
3. Guarde o `.env` em local seguro: é ele que tem a chave `service_role` do Supabase.

> Não encaminhe a porta 3210 no roteador. Além de expor o sistema sem HTTPS, o Node não foi feito para ficar aberto direto na internet.

## Opção 1 — Tailscale (recomendado para uso pessoal)

O Tailscale cria uma rede privada entre os seus aparelhos. Só quem está nessa rede enxerga o sistema.

1. Instale o Tailscale no computador: https://tailscale.com/download
2. Instale também no celular e entre com **a mesma conta**.
3. No computador, rode `tailscale ip -4` e copie o endereço (algo como `100.101.102.103`).
4. No celular, abra `http://100.101.102.103:3210`.

O sistema continua rodando com `iniciar.bat`. Se o computador dormir, o acesso para.

Para expor publicamente pela Tailscale (sem instalar o app no celular), existe o **Funnel**, mas ele fica acessível para qualquer pessoa com o link — use só com a senha definida.

## Opção 2 — Cloudflare Tunnel (link público)

O Cloudflare Tunnel cria um endereço **HTTPS** sem abrir portas no roteador. É a forma mais rápida de abrir no celular usando dados móveis, de qualquer lugar.

### Jeito fácil (recomendado)

1. Instale o `cloudflared` uma única vez:

```powershell
winget install --id Cloudflare.cloudflared -e
```

2. Dê duplo clique em **`online.bat`** na pasta do projeto.

Ele inicia o servidor (se ainda não estiver rodando) e abre o túnel. A janela mostra um endereço assim:

```
https://association-reprint-organizational-restrictions.trycloudflare.com
```

3. Abra esse endereço no celular e entre com a sua senha.

Deixe a janela aberta enquanto quiser acesso online. Fechar a janela encerra o túnel.

> O endereço `trycloudflare.com` é **temporário e muda** a cada vez que você abre o `online.bat`. Ele também não tem garantia de disponibilidade.

### Se o celular não abrir o endereço

- Pode levar até ~1 minuto para o endereço ficar disponível depois de criado.
- Se aparece “não foi possível encontrar o site”, tente novamente em alguns minutos ou use os dados móveis em vez do Wi‑Fi.
- No computador, o erro “O nome remoto não pôde ser resolvido” costuma ser cache de DNS. Rode:

```powershell
ipconfig /flushdns
```

### Endereço fixo (conta Cloudflare gratuita)

Para um endereço estável, crie um túnel nomeado no painel da Cloudflare (zero trust) apontando para `http://localhost:3210`. Assim você usa, por exemplo, `notas.seudominio.com`. Guia oficial: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/

### Para funcionar 24h sem o seu PC

Túnel e servidor rodam no seu computador: se ele desligar ou dormir, o acesso para. Para disponibilidade 24h, use a **Opção 3 (VPS)**.

## Opção 3 — Servidor na nuvem (VPS) — 24h de verdade

Use esta opção para o sistema ficar ligado 24 horas, sem depender do seu computador. Precisa de um servidor Linux com Node.js 24 e um domínio (ou subdomínio). Como o banco e as fotos ficam no Supabase, o servidor não precisa de disco grande.

1. Copie a pasta do projeto para o servidor, por exemplo em `/opt/notafacil` (sem `node_modules` nem `data/`).
2. Instale o Node.js 24, entre na pasta e rode:

```bash
npm install --omit=dev
```

3. Crie o `.env` no servidor com as credenciais do Supabase (as mesmas do seu computador):

```ini
DATABASE_URL=postgresql://postgres.REF:SENHA@aws-0-sa-east-1.pooler.supabase.com:5432/postgres
SUPABASE_URL=https://REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
SUPABASE_BUCKET=notafacil
HOST=127.0.0.1
PORT=3210
```

4. Teste uma vez: `node server.mjs`. Se aparecer “Dados: Supabase (nuvem)”, está conectado.

5. Coloque um proxy HTTPS na frente (Caddy é o mais simples). Exemplo de `/etc/caddy/Caddyfile`:

```
notas.seudominio.com {
  reverse_proxy 127.0.0.1:3210
}
```

6. Mantenha o processo vivo com systemd. Exemplo de `/etc/systemd/system/notafacil.service`:

```ini
[Unit]
Description=NotaFacil
After=network.target

[Service]
WorkingDirectory=/opt/notafacil
ExecStart=/usr/bin/node server.mjs
EnvironmentFile=/opt/notafacil/.env
Restart=always
User=notafacil

[Install]
WantedBy=multi-user.target
```

Depois: `systemctl daemon-reload`, `systemctl enable --now notafacil`.

7. Backup: use **Database → Backups** e o **Storage** no painel do Supabase, e exporte o CSV de vez em quando.

### Hospedagens que não servem no plano grátis

- **Render / Railway / Fly.io (free)**: o processo **dorme** sem acesso; a primeira abertura leva ~30–60 s e não é 24h confiável.
- **Supabase Free**: pausa o projeto após cerca de 1 semana sem uso. Basta abrir o painel para reativar.

## Opção 4 — alwaysdata Free (grátis, 24h e com HTTPS)

O alwaysdata tem um plano Free vitalício (1 GB de disco, 256 MB de RAM) que roda Node.js de verdade, sem dormir. Como o banco e as fotos ficam no Supabase, 1 GB é mais que suficiente. Não precisa de cartão.

1. Crie a conta em https://www.alwaysdata.com/en/register/ e anote o nome da conta (vira `suaconta.alwaysdata.net`).
2. Em **Environment → Node.js**, escolha a versão **24**.
3. Envie a pasta do projeto por **SFTP** (`sftp://suaconta.alwaysdata.net`) para `/home/suaconta/notafacil`. Pode pular `node_modules/` e `data/`.
4. Entre por SSH (`ssh suaconta@ssh-suaconta.alwaysdata.net`) e instale a dependência:

```bash
cd ~/notafacil && npm install --omit=dev
```

5. Crie o `.env` no servidor com as credenciais do Supabase. **Não** defina `HOST` nem `PORT`: a plataforma injeta os dois.

```ini
DATABASE_URL=postgresql://postgres.REF:SENHA@aws-0-sa-east-1.pooler.supabase.com:5432/postgres
SUPABASE_URL=https://REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...
SUPABASE_BUCKET=notafacil
```

6. Em **Web → Sites → Add a site**, escolha o tipo **Node.js**, use o endereço `notafacil.suaconta.alwaysdata.net` e o comando:

```
node /home/suaconta/notafacil/server.mjs
```

7. Abra **SSL** no site e ative o certificado **Let's Encrypt** (grátis). Em seguida, acesse `https://notafacil.suaconta.alwaysdata.net`.

Limites do Free: 1 GB de disco, 256 MB de RAM e ¼ de CPU — suficiente para uso pessoal. Se um dia crescer, o plano Plus (5 €/mês) libera mais memória.

Com HTTPS, o cookie de sessão é marcado como `Secure` automaticamente. A senha continua valendo em qualquer opção.

## Checklist rápido

- [ ] Senha criada e guardada
- [ ] Acesso por HTTPS
- [ ] `.env` guardado em local seguro (tem a chave `service_role`)
- [ ] Celular testado na rede local antes de sair
- [ ] Nenhuma porta aberta direto no roteador

## Dúvidas comuns

**O endereço do túnel mudou.**
Túneis rápidos da Cloudflare são temporários. Crie um túnel nomeado ou use Tailscale para um endereço estável.

**A sessão caiu no celular.**
A sessão dura 30 dias. Se você trocou a senha, os outros aparelhos precisam entrar de novo.

**Esqueci a senha.**
No computador (ou no servidor), rode `node src/senha.mjs "nova senha"` dentro da pasta do projeto.
