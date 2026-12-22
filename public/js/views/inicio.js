import { animarTotais, api, aiConfigurada, esc, fmtData, fmtMesCurto, fmtMesLongo, fmtMoeda, icon, toast } from '../comum.js';
import { estado } from '../estado.js';
import { ligarDeslizeNotas, linhaNota, vazioNotas } from '../componentes.js';

function montarHero(stats) {
  const pendentes = stats.pendentes;
  return `
    <section class="hero">
      <div class="hero-texto">
        <h1>Fotografe a nota. A IA organiza o resto.</h1>
        <p>Valor, produtos, data e tributos salvos em segundos, com a foto original anexada para conferir quando quiser.</p>
        <div class="hero-acoes">
          <a class="btn btn-primario" href="#/escanear">${icon('camera', 18)} Escanear nota</a>
          <a class="btn btn-secundario" href="#/nova">${icon('mais', 18)} Nova nota</a>
          <a class="btn btn-secundario" href="#/notas">${icon('lista', 18)} Ver notas</a>
        </div>
      </div>
      <div class="cupom" aria-label="Resumo de ${esc(fmtMesLongo(stats.mesAtual))}">
        <p class="cupom-titulo">Resumo de ${esc(fmtMesLongo(stats.mesAtual))}</p>
        <div class="cupom-linha">
          <span>Notas registradas</span>
          <strong data-contador="${stats.doMes.qtd}" data-contador-formato="inteiro" data-contador-chave="inicio-qtd">${stats.doMes.qtd}</strong>
        </div>
        <div class="cupom-linha">
          <span>Tributos destacados</span>
          <strong data-contador="${stats.doMes.tributos}" data-contador-chave="inicio-tributos">${fmtMoeda(stats.doMes.tributos)}</strong>
        </div>
        <div class="cupom-linha">
          <span>Para conferir</span>
          <strong${pendentes ? ' class="pendente-valor"' : ''} data-contador="${pendentes}" data-contador-formato="inteiro" data-contador-chave="inicio-pendentes">${pendentes}</strong>
        </div>
        <div class="cupom-total">
          <span>Total do mês</span>
          <strong data-contador="${stats.doMes.total}" data-contador-chave="inicio-total">${fmtMoeda(stats.doMes.total)}</strong>
        </div>
      </div>
    </section>`;
}

function montarAvisoIA() {
  if (aiConfigurada(estado.config?.ai)) return '';

  return `
    <div class="aviso aviso-ia mt-16">
      ${icon('brilho', 20)}
      <div>
        <strong>Leitura automática com IA desativada.</strong>
        Conecte um provedor de IA para preencher valor, produtos, data e tributos a partir da foto.
        <a href="#/config">Configurar agora</a>
      </div>
    </div>`;
}

function montarGrafico(stats) {
  const maior = Math.max(...stats.meses.map((m) => Number(m.total) || 0), 1);

  const barras = stats.meses
    .map((mes) => {
      const total = Number(mes.total) || 0;
      const altura = total > 0 ? Math.max(5, Math.round((total / maior) * 100)) : 2;
      const atual = mes.mes === stats.mesAtual ? 'atual' : '';
      return `
        <div class="barra-col ${atual}" title="${esc(fmtMesCurto(mes.mes))}: ${fmtMoeda(total)} em ${mes.qtd} nota(s)">
          <div class="barra-trilha">
            <div class="barra" style="height:${altura}%"></div>
          </div>
          <span class="barra-rotulo">${esc(fmtMesCurto(mes.mes).split('/')[0])}</span>
        </div>`;
    })
    .join('');

  return `
    <section class="card">
      <div class="card-cabecalho">
        <div>
          <h2>Últimos 6 meses</h2>
          <p>Total gasto por mês</p>
        </div>
        <span class="chip">${fmtMoeda(stats.meses.reduce((s, m) => s + Number(m.total || 0), 0))}</span>
      </div>
      <div class="barras">${barras}</div>
    </section>`;
}

function montarCategorias(stats) {
  const maior = Math.max(...stats.categorias.map((c) => Number(c.total) || 0), 1);

  const itens = stats.categorias.length
    ? stats.categorias
        .map((cat) => {
          const total = Number(cat.total) || 0;
          const largura = total > 0 ? Math.max(4, Math.round((total / maior) * 100)) : 0;
          return `
            <div class="categoria-item">
              <strong>${esc(cat.categoria)}</strong>
              <span class="valor">${fmtMoeda(total)}</span>
              <div class="categoria-barra"><span style="width:${largura}%"></span></div>
            </div>`;
        })
        .join('')
    : '<p class="texto-fraco" style="font-size:.84rem">As categorias aparecem depois que você registrar notas neste mês.</p>';

  return `
    <section class="card">
      <div class="card-cabecalho">
        <div>
          <h2>Por categoria</h2>
          <p>${esc(fmtMesLongo(stats.mesAtual))}</p>
        </div>
      </div>
      <div class="lista-categorias">${itens}</div>
    </section>`;
}


// ---- Contas a pagar na tela inicial ----
function hojeISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function em3diasISO() {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtDataConta(s) { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }

function montarContasPagar(contas) {
  const hoje = hojeISO();
  const em3 = em3diasISO();
  const abertas = contas.filter(c => (c.status === 'aberta' || c.status === 'parcial') && c.tipo === 'pagar' && Number(c.saldo ?? c.valor) > 0);
  const vencidas = abertas.filter(c => c.vencimento && c.vencimento < hoje);
  const vencendo = abertas.filter(c => c.vencimento && c.vencimento >= hoje && c.vencimento <= em3);
  const agendadas = abertas.filter(c => c.agendado_em);
  const total = abertas.reduce((s, c) => s + Number(c.saldo ?? c.valor ?? 0), 0);

  const alertas = [];
  if (vencidas.length) alertas.push('<span class="conta-alerta alerta-vencida">' + icon('alerta', 15) + ' ' + vencidas.length + ' vencida' + (vencidas.length > 1 ? 's' : '') + '</span>');
  if (vencendo.length) alertas.push('<span class="conta-alerta alerta-vencendo">' + icon('alerta', 15) + ' ' + vencendo.length + ' vencendo em até 3 dias</span>');
  if (agendadas.length) alertas.push('<span class="conta-alerta alerta-agendada">' + icon('calendario', 15) + ' ' + agendadas.length + ' agendada' + (agendadas.length > 1 ? 's' : '') + '</span>');

  // ordenar: vencidas, vencendo, demais
  const ordem = (c) => (c.vencimento && c.vencimento < hoje ? 0 : (c.vencimento && c.vencimento <= em3 ? 1 : 2));
  const lista = [...abertas].sort((a, b) => ordem(a) - ordem(b) || (a.vencimento || '9999').localeCompare(b.vencimento || '9999'));

  const itens = lista.length ? lista.map(c => {
    const vencida = c.vencimento && c.vencimento < hoje;
    const vencendo = !vencida && c.vencimento && c.vencimento <= em3;
    return `
      <article class="conta-item conta-pagar ${vencida ? 'vencida' : ''}" data-conta-id="${c.id}">
        <div class="conta-info">
          <div class="conta-topo">
            <strong>${esc(c.contraparte || 'Sem contraparte')}</strong>
            ${vencida ? '<span class="conta-badge vencida-badge">Vencida</span>' : ''}
            ${!vencida && vencendo ? '<span class="conta-badge alerta-vencendo">Vencendo</span>' : ''}
            ${c.agendado_em ? '<span class="conta-badge alerta-agendada">Agendada ${fmtDataConta(c.agendado_em)}</span>' : ''}
          </div>
          ${c.descricao ? '<p class="conta-desc">' + esc(c.descricao) + '</p>' : ''}
          <div class="conta-meta">
            <span>Venc. ${fmtDataConta(c.vencimento) || '—'}</span>
            ${c.nota_id ? '<a href="#/nota/' + c.nota_id + '">' + icon('nota', 14) + ' Nota #' + c.nota_id + '</a>' : ''}
          </div>
        </div>
        <div class="conta-valor-lado">
          <strong>${fmtMoeda(c.saldo ?? c.valor)}</strong>
          <div class="acoes-linha">
            <button class="btn btn-primario btn-pequeno" type="button" data-pago="${c.id}" data-pago-saldo="${c.saldo ?? c.valor}">${icon('check', 15)} Pago</button>
            <button class="btn btn-secundario btn-pequeno" type="button" data-agendar="${c.id}">${icon('calendario', 15)} Agendar</button>
          </div>
          <div class="agendar-form" data-agendar-form="${c.id}" hidden>
            <label class="campo-dica">Data de pagamento</label>
            <input type="date" data-agendar-data="${c.id}" value="${esc(c.agendado_em || c.vencimento || hojeISO())}" />
            <button class="btn btn-primario btn-pequeno" type="button" data-agendar-confirmar="${c.id}">Agendar</button>
            ${c.agendado_em ? '<button class="btn btn-fantasma btn-pequeno" type="button" data-agendar-cancelar="' + c.id + '">Limpar agendamento</button>' : ''}
          </div>
        </div>
      </article>`;
  }).join('') : '<p class="texto-fraco" style="font-size:.84rem">Nenhuma conta a pagar em aberto. </p>';

  return `
    <section class="card mt-16 contas-pagar-card" data-contas-pagar>
      <div class="card-cabecalho">
        <div>
          <h2>Contas a pagar</h2>
          <p>Em aberto: <strong data-contador="${total}" data-contador-chave="inicio-contas">${fmtMoeda(total)}</strong> · ${abertas.length} conta${abertas.length === 1 ? '' : 's'}</p>
        </div>
        <a class="btn btn-fantasma btn-pequeno" href="#/contas">Ver contas</a>
      </div>
      ${alertas.length ? '<div class="conta-alertas">' + alertas.join('') + '</div>' : ''}
      <div class="contas-pagar-lista">${itens}</div>
    </section>`;
}


// ---- Gráficos: heatmap de lançamentos + ranking de fornecedores ----
// Dados reais de /api/estatisticas (stats.graficos), rotulados por empresa.
// Sem biblioteca: calendário e barras em HTML/CSS, leves para o homeserver.
const graf = { grupo: 0, metrica: 'qtd', mes: '', dia: '', fornModo: 'total' };

function opcoesGrupos(stats) {
  const g = stats.graficos || {};
  const grupos = Array.isArray(g.grupos) ? g.grupos : [];
  return g.todas ? [g.todas, ...grupos] : grupos;
}

function fmtCompacto(valor) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1,
  }).format(Number(valor) || 0);
}

function fmtCnpjCurto(cnpj) {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return '';
}

function somarMes(chave, delta) {
  const [ano, mes] = chave.split('-').map(Number);
  const d = new Date(ano, mes - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function montarHeatmap(stats, grupo) {
  const periodo = stats.graficos?.periodo_dias || {};
  const minMes = String(periodo.de || '').slice(0, 7);
  const maxMes = String(periodo.ate || '').slice(0, 7) || stats.mesAtual;
  if (!graf.mes || graf.mes < minMes || graf.mes > maxMes) graf.mes = maxMes;

  const porDia = new Map((grupo.dias || []).map((d) => [d.dia, d]));
  const [ano, mes] = graf.mes.split('-').map(Number);
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const vazios = (new Date(ano, mes - 1, 1).getDay() + 6) % 7; // semana começa na segunda
  const valorDe = (d) => (graf.metrica === 'total' ? Number(d?.total) || 0 : Number(d?.qtd) || 0);
  const doMes = (grupo.dias || []).filter((d) => d.dia.startsWith(graf.mes));
  const maior = Math.max(0, ...doMes.map(valorDe));
  const nivel = (v) => (v <= 0 || maior <= 0 ? 0 : Math.max(1, Math.ceil((v / maior) * 4)));
  const qtdMes = doMes.reduce((s, d) => s + d.qtd, 0);
  const totalMes = doMes.reduce((s, d) => s + d.total, 0);

  let celulas = '<span class="heat-vazio" aria-hidden="true"></span>'.repeat(vazios);
  for (let dia = 1; dia <= diasNoMes; dia += 1) {
    const iso = `${graf.mes}-${String(dia).padStart(2, '0')}`;
    const dado = porDia.get(iso);
    const qtd = dado?.qtd || 0;
    const futuro = periodo.ate && iso > periodo.ate;
    const rotulo = futuro
      ? `${fmtData(iso, { longo: true })}: ainda não chegou`
      : qtd
        ? `${fmtData(iso, { longo: true })}: ${qtd} ${qtd === 1 ? 'nota lançada' : 'notas lançadas'}, ${fmtMoeda(dado.total)}`
        : `${fmtData(iso, { longo: true })}: nenhuma nota lançada`;
    const sub = qtd
      ? graf.metrica === 'total' ? fmtCompacto(dado.total) : `${qtd} ${qtd === 1 ? 'nota' : 'notas'}`
      : '';
    celulas += `
      <button type="button" class="heat-dia nivel-${nivel(valorDe(dado))}${iso === periodo.ate ? ' hoje' : ''}${iso === graf.dia ? ' selecionado' : ''}"
        data-heat-dia="${iso}" ${futuro ? 'disabled' : ''} aria-label="${esc(rotulo)}" aria-pressed="${iso === graf.dia}">
        <span class="heat-num">${dia}</span>
        ${sub ? `<span class="heat-sub">${esc(sub)}</span>` : ''}
      </button>`;
  }

  const sel = graf.dia && graf.dia.startsWith(graf.mes) ? porDia.get(graf.dia) : null;
  const detalhe = graf.dia && graf.dia.startsWith(graf.mes)
    ? sel
      ? `<strong>${esc(fmtData(graf.dia, { longo: true }))}</strong> — ${sel.qtd} ${sel.qtd === 1 ? 'nota lançada' : 'notas lançadas'} · ${fmtMoeda(sel.total)}`
      : `<strong>${esc(fmtData(graf.dia, { longo: true }))}</strong> — nenhuma nota lançada neste dia.`
    : qtdMes
      ? `${qtdMes} ${qtdMes === 1 ? 'nota lançada' : 'notas lançadas'} em ${doMes.length} ${doMes.length === 1 ? 'dia' : 'dias'} · ${fmtMoeda(totalMes)}. Toque num dia para ver o detalhe.`
      : `Nenhuma nota lançada em ${esc(fmtMesLongo(graf.mes))} para ${esc(grupo.nome)}.`;

  return `
    <section class="card">
      <div class="card-cabecalho">
        <div>
          <h2>Notas lançadas por dia</h2>
          <p>${esc(grupo.nome)} · pela data de lançamento no sistema</p>
        </div>
        <div class="graf-toggle" role="group" aria-label="Metrica do calendário">
          <button type="button" data-heat-metrica="qtd" aria-pressed="${graf.metrica === 'qtd'}">Quantidade</button>
          <button type="button" data-heat-metrica="total" aria-pressed="${graf.metrica === 'total'}">Valor</button>
        </div>
      </div>
      <div class="heat-nav">
        <button type="button" class="heat-seta" data-heat-mes="-1" ${graf.mes <= minMes ? 'disabled' : ''} aria-label="Mês anterior">‹</button>
        <strong>${esc(fmtMesLongo(graf.mes))}</strong>
        <button type="button" class="heat-seta" data-heat-mes="1" ${graf.mes >= maxMes ? 'disabled' : ''} aria-label="Mês seguinte">›</button>
      </div>
      <div class="heat-semana" aria-hidden="true"><span>seg</span><span>ter</span><span>qua</span><span>qui</span><span>sex</span><span>sab</span><span>dom</span></div>
      <div class="heat-grade">${celulas}</div>
      <div class="heat-rodape">
        <span class="heat-legenda" aria-hidden="true">menos <i class="nivel-0"></i><i class="nivel-1"></i><i class="nivel-2"></i><i class="nivel-3"></i><i class="nivel-4"></i> mais</span>
        <p class="heat-detalhe" aria-live="polite">${detalhe}</p>
      </div>
    </section>`;
}

function montarFornecedores(stats, grupo) {
  const de = stats.graficos?.periodo_fornecedores?.de || '';
  const periodoTxt = de ? `últimos 6 meses, desde ${fmtData(de)}` : 'últimos 6 meses';
  const ordenados = [...(grupo.fornecedores || [])]
    .sort((a, b) => (graf.fornModo === 'qtd' ? b.qtd - a.qtd || b.total - a.total : b.total - a.total || b.qtd - a.qtd))
    .slice(0, 8);
  const maior = Math.max(1, ...ordenados.map((f) => (graf.fornModo === 'qtd' ? f.qtd : f.total)));
  const basePct = graf.fornModo === 'qtd' ? grupo.periodo_qtd : grupo.periodo_total;

  const itens = ordenados.length
    ? ordenados.map((f, i) => {
        const valor = graf.fornModo === 'qtd' ? f.qtd : f.total;
        const largura = valor > 0 ? Math.max(3, Math.round((valor / maior) * 100)) : 0;
        const pct = basePct > 0 ? (valor / basePct) * 100 : 0;
        const pctTxt = `${pct.toLocaleString('pt-BR', { maximumFractionDigits: pct < 10 ? 1 : 0 })}% do período`;
        const cnpj = fmtCnpjCurto(f.cnpj);
        return `
          <li class="forn-item" title="${esc(f.nome)}${cnpj ? ` · CNPJ ${esc(cnpj)}` : ''}: ${f.qtd} ${f.qtd === 1 ? 'nota' : 'notas'} · ${fmtMoeda(f.total)}">
            <span class="forn-rank" aria-hidden="true">${i + 1}</span>
            <span class="forn-nome">${esc(f.nome)}<small>${f.qtd} ${f.qtd === 1 ? 'nota' : 'notas'} · ${esc(pctTxt)}</small></span>
            <strong class="forn-valor">${fmtMoeda(f.total)}</strong>
            <span class="forn-barra" aria-hidden="true"><span style="width:${largura}%"></span></span>
          </li>`;
      }).join('')
    : `<p class="texto-fraco graf-vazio">Nenhum fornecedor com nota nos ${esc(periodoTxt)} para ${esc(grupo.nome)}. O ranking aparece depois que você registrar notas.</p>`;

  return `
    <section class="card">
      <div class="card-cabecalho">
        <div>
          <h2>Ranking de fornecedores</h2>
          <p>${esc(grupo.nome)} · ${esc(periodoTxt)}${grupo.periodo_qtd ? ` · ${grupo.periodo_qtd} ${grupo.periodo_qtd === 1 ? 'nota' : 'notas'} · ${fmtMoeda(grupo.periodo_total)}` : ''}</p>
        </div>
        <div class="graf-toggle" role="group" aria-label="Ordenar fornecedores">
          <button type="button" data-forn-modo="total" aria-pressed="${graf.fornModo === 'total'}">Por valor</button>
          <button type="button" data-forn-modo="qtd" aria-pressed="${graf.fornModo === 'qtd'}">Por notas</button>
        </div>
      </div>
      ${ordenados.length ? `<ol class="forn-lista">${itens}</ol>` : itens}
    </section>`;
}

function montarGraficos(stats) {
  const opcoes = opcoesGrupos(stats);
  if (!opcoes.length) return '';
  if (graf.grupo >= opcoes.length) graf.grupo = 0;
  const grupo = opcoes[graf.grupo];
  const seletor = opcoes.length > 1
    ? `<div class="graf-empresas">
         <span id="graf-empresa-rotulo">Empresa</span>
         <div class="graf-toggle graf-toggle-empresa" role="group" aria-labelledby="graf-empresa-rotulo">
           ${opcoes.map((g, i) => `<button type="button" data-graf-grupo="${i}" aria-pressed="${i === graf.grupo}">${esc(g.nome)}</button>`).join('')}
         </div>
       </div>`
    : '';
  return `${seletor}<div class="grade-graficos">${montarHeatmap(stats, grupo)}${montarFornecedores(stats, grupo)}</div>`;
}

function ligarGraficos(main, stats) {
  const alvo = main.querySelector('[data-graficos]');
  if (!alvo) return;
  const repintar = (focoSeletor) => {
    alvo.innerHTML = montarGraficos(stats);
    ligarGraficos(main, stats);
    if (focoSeletor) alvo.querySelector(focoSeletor)?.focus({ preventScroll: true });
  };
  alvo.querySelectorAll('[data-graf-grupo]').forEach((b) =>
    b.addEventListener('click', () => { graf.grupo = Number(b.dataset.grafGrupo); graf.dia = ''; repintar(`[data-graf-grupo="${graf.grupo}"]`); }));
  alvo.querySelectorAll('[data-heat-metrica]').forEach((b) =>
    b.addEventListener('click', () => { graf.metrica = b.dataset.heatMetrica; repintar(`[data-heat-metrica="${graf.metrica}"]`); }));
  alvo.querySelectorAll('[data-forn-modo]').forEach((b) =>
    b.addEventListener('click', () => { graf.fornModo = b.dataset.fornModo; repintar(`[data-forn-modo="${graf.fornModo}"]`); }));
  alvo.querySelectorAll('[data-heat-mes]').forEach((b) =>
    b.addEventListener('click', () => { graf.mes = somarMes(graf.mes, Number(b.dataset.heatMes)); graf.dia = ''; repintar(`[data-heat-mes="${b.dataset.heatMes}"]`); }));
  alvo.querySelectorAll('[data-heat-dia]').forEach((b) =>
    b.addEventListener('click', () => { graf.dia = graf.dia === b.dataset.heatDia ? '' : b.dataset.heatDia; repintar(`[data-heat-dia="${b.dataset.heatDia}"]`); }));
}

// Esqueleto no formato da tela enquanto os dados chegam: resumo, gráficos
// (heatmap de dias + ranking de fornecedores) e notas recentes ocupam o
// mesmo espaço do conteúdo final, sem pulo de layout.
function esqueletoInicio() {
  const celulas = '<span class="esqueleto heat-celula-esqueleto"></span>'.repeat(35);
  const fornecedores = Array.from({ length: 5 }, (_, i) => `
      <div class="forn-esqueleto-linha">
        <span class="esqueleto" style="width:22px;height:22px;border-radius:999px"></span>
        <span class="esqueleto" style="height:12px;width:${72 - i * 9}%"></span>
        <span class="esqueleto" style="height:12px;width:64px;justify-self:end"></span>
        <span class="esqueleto forn-esqueleto-barra" style="width:${88 - i * 14}%"></span>
      </div>`).join('');
  const recentes = Array.from({ length: 3 }, () => `
      <div style="display:flex;gap:13px;align-items:center;padding:13px 8px;border-bottom:1px solid var(--linha)">
        <span class="esqueleto" style="width:50px;height:50px;border-radius:9px;flex:none"></span>
        <span style="flex:1;display:flex;flex-direction:column;gap:6px;min-width:0">
          <span class="esqueleto" style="height:11px;width:45%"></span>
          <span class="esqueleto" style="height:9px;width:28%"></span>
        </span>
        <span class="esqueleto" style="height:12px;width:72px;flex:none"></span>
      </div>`).join('');

  return `
    <div class="pagina" role="status" aria-label="Carregando a tela inicial">
      <div aria-hidden="true">
        <section class="hero">
          <div>
            <span class="esqueleto" style="height:30px;width:min(340px,85%);margin-bottom:12px"></span>
            <span class="esqueleto" style="height:14px;width:min(420px,95%);margin-bottom:8px"></span>
            <span class="esqueleto" style="height:14px;width:min(360px,80%)"></span>
            <div class="hero-acoes">
              <span class="esqueleto" style="height:44px;width:150px;border-radius:12px"></span>
              <span class="esqueleto" style="height:44px;width:130px;border-radius:12px"></span>
            </div>
          </div>
          <div class="cupom">
            <span class="esqueleto" style="height:14px;width:55%;margin-bottom:16px"></span>
            <span class="esqueleto" style="height:14px;width:100%;margin-bottom:14px"></span>
            <span class="esqueleto" style="height:14px;width:100%;margin-bottom:14px"></span>
            <span class="esqueleto" style="height:22px;width:70%"></span>
          </div>
        </section>
        <div class="grade-graficos">
          <section class="card">
            <span class="esqueleto" style="height:18px;width:55%;margin-bottom:8px"></span>
            <span class="esqueleto" style="height:12px;width:75%;margin-bottom:18px"></span>
            <div class="heat-grade">${celulas}</div>
            <span class="esqueleto" style="height:12px;width:65%;margin-top:16px"></span>
          </section>
          <section class="card">
            <span class="esqueleto" style="height:18px;width:60%;margin-bottom:8px"></span>
            <span class="esqueleto" style="height:12px;width:80%;margin-bottom:18px"></span>
            ${fornecedores}
          </section>
        </div>
        <section class="card mt-16">
          <span class="esqueleto" style="height:18px;width:40%;margin-bottom:10px"></span>
          ${recentes}
        </section>
      </div>
    </div>`;
}

export async function renderInicio(main) {
  // Esqueleto só na primeira pintura; ao repintar (ex.: marcar conta como
  // paga) o conteúdo atual fica até os dados novos chegarem, sem piscar.
  if (!main.querySelector('[data-inicio]')) main.innerHTML = esqueletoInicio();

  const [stats, lista, contasPagar] = await Promise.all([
    api('/api/estatisticas'),
    api('/api/notas?limite=5'),
    api('/api/contas?tipo=pagar&status=aberta').catch(() => ({ contas: [] })),
  ]);
  const contasAbertas = (contasPagar && contasPagar.contas) || [];

  // Saiu da tela inicial enquanto carregava: não sobrescreve a outra tela.
  const rota = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (rota && rota !== 'inicio') return;

  const recentes = lista.notas.length
    ? `<div class="lista-notas">${lista.notas.map(linhaNota).join('')}</div>`
    : vazioNotas();

  main.innerHTML = `
    <div class="pagina" data-inicio>
      ${montarHero(stats)}
      ${montarAvisoIA()}
      ${montarContasPagar(contasAbertas)}
      <div class="grade-2">
        ${montarGrafico(stats)}
        ${montarCategorias(stats)}
      </div>
      <div data-graficos>${montarGraficos(stats)}</div>
      <section class="card mt-16">
        <div class="card-cabecalho">
          <div>
            <h2>Notas recentes</h2>
            <p>As últimas que você registrou</p>
          </div>
          <a class="btn btn-fantasma btn-pequeno" href="#/notas">Ver notas</a>
        </div>
        ${recentes}
      </section>
    </div>`;

  ligarGraficos(main, stats);
  animarTotais(main);
  ligarDeslizeNotas(main, () => renderInicio(main));

  // ---- contas a pagar: pago + agendar ----
  const repintar = () => renderInicio(main);
  const mudarConta = async (id, dados, msg) => {
    try { await api('/api/contas/' + id, { method: 'PATCH', body: JSON.stringify(dados) }); }
    catch (e) { /* toast opcional */ }
    if (msg) { /* */ }
    await repintar();
  };

  main.querySelectorAll('[data-pago]').forEach(b =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await api('/api/contas/' + b.dataset.pago + '/pagamentos', {
          method: 'POST',
          body: JSON.stringify({ valor: Number(b.dataset.pagoSaldo || 0), forma: 'outro' }),
        });
        toast('Pagamento registrado.');
        await repintar();
      } catch (erro) {
        toast(erro.message, 'erro');
        b.disabled = false;
      }
    })
  );

  main.querySelectorAll('[data-agendar]').forEach(b =>
    b.addEventListener('click', () => {
      const form = main.querySelector('[data-agendar-form="' + b.dataset.agendar + '"]');
      if (form) form.hidden = !form.hidden;
    })
  );

  main.querySelectorAll('[data-agendar-confirmar]').forEach(b =>
    b.addEventListener('click', () => {
      const id = b.dataset.agendarConfirmar;
      const input = main.querySelector('[data-agendar-data="' + id + '"]');
      const data = input ? input.value : '';
      if (!data) return;
      mudarConta(id, { agendado_em: data });
    })
  );

  main.querySelectorAll('[data-agendar-cancelar]').forEach(b =>
    b.addEventListener('click', () => mudarConta(b.dataset.agendarCancelar, { agendado_em: '' }))
  );
}
