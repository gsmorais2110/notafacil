# NotaFácil

Sistema para guardar as notas do seu comércio **com a foto original** e, se quiser, deixar uma IA preencher valor, produtos, data e tributos automaticamente.

- Banco de dados e fotos no **Supabase** (Postgres + Storage), então funciona de qualquer lugar.
- O acesso é protegido por uma senha que você define no primeiro uso.
- A IA é opcional: dá para preencher tudo à mão.
- Toda leitura por IA passa por uma tela de revisão antes de salvar.
- Funciona no computador e no celular.

## App instalável (PWA)

O NotaFácil pode ser instalado como app, com o logo na tela inicial e
atualização automática (não é APK nem loja de aplicativos):

- **Android/PC (Chrome/Edge):** botão **Instalar app** no rodapé do menu
  ou na tela de entrar, quando o navegador oferecer.
- **iPhone (Safari):** Compartilhar → **Adicionar à Tela de Início**.

### Atalho para escanear a nota

Abre a câmera direto (`#/escanear`), captura e a IA lê a nota:

- **Android:** com o app instalado, **toque longo no ícone** → **Escanear nota**.
- **iPhone:** abra `/escanear` no Safari → Compartilhar → **Adicionar à Tela
  de Início** (vira um segundo ícone, **Escanear**, que abre na câmera).
- Dentro do app: menu **Escanear nota** ou o botão no início. Sem permissão
  de câmera na página, a tela oferece o botão **Tirar foto** do aparelho.

Os ícones PNG são gerados no build por `scripts/gerar-icones.mjs` (mesmo
desenho do `favicon.svg`) para `public/icons/`; o service worker
(`public/sw.js`) guarda só arquivos estáticos — API e fotos nunca entram
em cache.

## Requisitos

- **Node.js 24 ou superior** — https://nodejs.org
- Windows, macOS ou Linux.
- Um projeto **Supabase** (plano Free serve) com a `DATABASE_URL` e a chave `service_role`.
- Conexão com a internet.

## Como abrir

Na primeira vez, instale a dependência:

```bash
npm install
npm run build
```

O `npm run build` compila a casca React + Astryx (tema matcha, em `web/`)
para `public/assets`. No deploy via Docker isso acontece sozinho no build
da imagem; localmente, rode de novo quando mexer em `web/` (ou use
`npm run dev:web` para recompilar ao salvar).

Depois, no Windows, dê **duplo clique em `iniciar.bat`**. O navegador abre sozinho em `http://localhost:3210`.

Pelo terminal:

```bash
node server.mjs --open
```

Sem abrir o navegador automaticamente:

```bash
node server.mjs
```

No primeiro acesso, o sistema pede para você **criar uma senha**. Ela protege as notas, as fotos e os ajustes. Depois, é só entrar com essa senha em qualquer aparelho.

## Senha de acesso

- A senha é guardada no banco (Supabase), de forma criptografada (nunca em texto puro).
- A sessão dura **30 dias** no aparelho. Para sair, use **Sair do sistema** nos Ajustes.
- Para trocar a senha, abra **Ajustes → Senha de acesso**.
- Se esquecer a senha, rode no terminal, dentro da pasta do projeto:

```bash
node src/senha.mjs "minha nova senha"
```

## Administrador + empresas

- **Administrador**: o login com a senha acima (padrão `/entrar` → *Administrador*). Vê **todas** as notas e é o único que configura a IA e a senha de admin.
- **Empresa**: cadastro separado em `/cadastro`, login em `/entrar` → *Empresa* (e-mail + senha). Cada empresa vê **só as próprias notas**.

Isso troca a senha e encerra as sessões abertas nos outros aparelhos.

> Use uma senha que você não usa em outros serviços. Ela é a única proteção das suas notas.

## Usar no celular

1. Deixe o computador ligado, com o sistema rodando.
2. No terminal, veja o endereço **“Na rede (celular)”**, algo como `http://192.168.1.6:3210`.
3. Conecte o celular no mesmo Wi-Fi e abra esse endereço no navegador.
4. Use “Adicionar à tela inicial” para ficar com cara de aplicativo.

A câmera abre direto pelo botão **Tirar foto** (o navegador usa o app de câmera do celular).

> O acesso é protegido pela senha, mas o endereço da rede local só funciona dentro de casa. Para usar fora, veja [Publicar na internet](#publicar-na-internet).

## Configurar a leitura por IA

Abra **Ajustes** e escolha um provedor. O sistema usa a API de chat compatível com OpenAI, então funciona com vários serviços:

| Provedor | Chave | Observação |
| --- | --- | --- |
| Google Gemini | https://aistudio.google.com/apikey | Tem plano gratuito. Modelo sugerido: `gemini-2.5-flash` |
| OpenAI | https://platform.openai.com/api-keys | Pago por uso. Modelo sugerido: `gpt-4o-mini` |
| OpenRouter | https://openrouter.ai/keys | Vários modelos com uma chave |
| NVIDIA NIM | https://build.nvidia.com/ | Créditos gratuitos para testar. Modelo sugerido: `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` |
| Ollama (local) | não precisa | Grátis e privado. `ollama pull qwen2.5vl:3b` (veja a dica de contexto abaixo) |
| Outro | conforme o serviço | Qualquer API compatível com OpenAI e que aceite imagens |

Depois de preencher, use **Testar conexão** e **Salvar**.

O modelo precisa **aceitar imagens** (visão). Ao anexar a foto da nota, ela é enviada ao provedor escolhido para leitura automática; o botão **Analisar novamente** repete a leitura quando você quiser. O botão **Salvar nota** só libera depois de marcar **Dados conferidos**.

### Dica de velocidade

- A foto enviada à IA é reduzida para no máximo **1280 px** (a foto guardada continua em 1800 px). Isso já é suficiente para ler o cupom e deixa a leitura bem mais rápida.
- O sistema desliga o modo "raciocínio" dos modelos da NVIDIA/Nemotron e mantém o modelo do Ollama carregado entre leituras.
- **Ollama local:** se aparecer erro de contexto, aumente o contexto do modelo antes de abrir o Ollama:

```powershell
set OLLAMA_CONTEXT_LENGTH=8192
ollama serve
```

Em notebooks com placa de vídeo pequena (2 GB), um modelo de visão de 3B pode rodar na CPU e levar mais de um minuto. Nesse caso, prefira Gemini ou NVIDIA.

## O que o sistema guarda

- Foto original (comprimida para JPG) e miniatura
- Tipo do documento (NFC-e, NF-e, cupom, recibo…)
- Emitente, CNPJ/CPF, número, série e chave de acesso
- Data de emissão, valor total e forma de pagamento
- Lista de produtos/serviços com quantidade, unidade e valores
- ICMS, IPI, PIS, COFINS, ISS e total de tributos
- Categoria, observações e marcação **conferida**
- Alertas gerados pela IA quando algum campo ficou duvidoso

A IA pode errar. Revise os valores com a foto antes de usar as informações para impostos ou contabilidade.

## Dados, backup e exportação

As notas ficam no Postgres do Supabase (tabelas `notafacil_notas` e `notafacil_config`) e as fotos no bucket privado `notafacil` do Storage.

- O navegador **nunca** acessa o Storage direto: as imagens passam pela rota `/fotos`, que exige a senha.
- Para copiar os dados para uma planilha, use **Exportar CSV** na tela de notas (ou em Ajustes). O arquivo abre no Excel com acentos e separador `;`.
- Para um backup completo, use **Database → Backups** e **Storage** no painel do Supabase.

### Migrar dados do sistema antigo (SQLite)

Se você usava a versão que salvava em `data/notafacil.db`, com o `.env` preenchido rode:

```bash
node src/migrar-sqlite.mjs
```

Ele copia a configuração, as notas e envia as fotos para o Storage. Rodar de novo não duplica nada.

## Publicar na internet

O servidor Node precisa ficar rodando em algum lugar (seu computador, uma VPS ou um serviço de hospedagem) e o Supabase cuida do banco e das fotos.

Para testar rápido a partir do seu computador:

1. **Cloudflare Tunnel**: o `cloudflared` já está instalado. Dê duplo clique em **`online.bat`** e use o endereço `https://....trycloudflare.com` que aparece na janela.
2. **Tailscale**: instale no computador e no celular e acesse o IP da máquina na rede privada. Nada fica exposto publicamente.

Passo a passo detalhado em [`PUBLICAR.md`](PUBLICAR.md).

> Não abra a porta 3210 direto no roteador. Use um túnel com HTTPS ou uma VPN. A senha ajuda, mas HTTPS protege a senha durante o caminho.

## Atalhos

- `N` — nova nota
- `/` — buscar notas

## Estrutura do projeto

```
notafacil/
  server.mjs           ← servidor HTTP, rotas e arquivos estáticos
  iniciar.bat          ← atalho para Windows (rede local)
  online.bat           ← abre o acesso pela internet (Cloudflare Tunnel)
  PUBLICAR.md          ← como acessar de fora de casa
  src/
    db.mjs             ← Postgres (Supabase), CRUD, filtros e estatísticas
    storage.mjs        ← fotos no Supabase Storage
    normalizar.mjs     ← limpeza de valores, datas e itens
    ai.mjs             ← provedores, prompt e extração por IA
    auth.mjs           ← senha, sessões e limite de tentativas
    senha.mjs          ← troca de senha pelo terminal
    migrar-sqlite.mjs  ← copia os dados da versão antiga para o Supabase
  web/                 ← casca React + Astryx (navegação, tema matcha)
  vite.config.mjs      ← build da casca para public/assets
  public/
    index.html
    entrar.html        ← tela de senha
    styles.css         ← base visual
    views.css          ← telas de lista, editor, detalhe e ajustes
    js/                ← roteador, componentes e telas
  data/                ← banco antigo (SQLite) e logs do servidor
```

## Configuração por variáveis de ambiente

Copie `.env.example` para `.env` e preencha com os dados do projeto Supabase. O arquivo `.env` é lido automaticamente ao iniciar.

| Variável | Para que serve |
| --- | --- |
| `DATABASE_URL` | Conexão do Postgres (Supabase → Connect → **Session pooler**) |
| `SUPABASE_URL` | URL do projeto (`https://xxxx.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave `service_role` (só no servidor, nunca no navegador) |
| `SUPABASE_BUCKET` | Bucket das fotos (padrão `notafacil`) |
| `PORT` | Porta do sistema (padrão `3210`) |
| `HOST` | Endereço de escuta (padrão `0.0.0.0`, liberado na rede local) |

A configuração de IA feita em **Ajustes** fica no banco e tem prioridade.

> Se a senha do banco tiver caracteres especiais (`@ # $ % & / ?`), eles precisam ser percent-encoded na `DATABASE_URL` (ex.: `@` → `%40`).

## Problemas comuns

**“A porta 3210 já está em uso.”**
Feche o outro programa ou use outra porta: `set PORT=3211 && node server.mjs`.

**Esqueci a senha.**
Rode `node src/senha.mjs "minha nova senha"` na pasta do projeto. A troca encerra as sessões abertas.

**“Banco não configurado. Defina DATABASE_URL…”**
O `.env` está faltando ou vazio. Copie `.env.example` para `.env` e preencha `DATABASE_URL`, `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`.

**“password authentication failed” / “tenant or user not found”**
A senha na `DATABASE_URL` está errada ou tem caracteres especiais sem percent-encode. Em Supabase → **Connect → Session pooler**, copie a URI novamente. Se precisar, use **Reset database password** e atualize o `.env`.

**As fotos não aparecem (erro 404 em `/fotos`).**
Confira `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no `.env`, e se o bucket `notafacil` existe em **Storage**.

**“Muitas tentativas.”**
Foram 10 senhas erradas em poucos minutos. Aguarde 10 minutos ou reinicie o sistema para liberar o acesso.

**O celular não abre o endereço da rede.**
Confira se está no mesmo Wi-Fi, se o computador está ligado e se o firewall do Windows liberou o Node.js na rede privada.

**A IA retorna erro 401/403.**
Chave inválida ou sem permissão. Cole novamente em Ajustes.

**A IA retorna erro 404.**
Confira a URL (geralmente termina em `/v1`) e o nome exato do modelo.

**A leitura demora.**
Modelos de visão podem levar alguns segundos. Se passar de dois minutos, o sistema cancela e pede para tentar de novo.

## Aviso

O NotaFácil é um organizador pessoal de notas, não um sistema fiscal nem contábil. Confira sempre os dados com o documento original.
