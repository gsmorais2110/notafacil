import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { Button } from '@astryxdesign/core/Button';
import {
  SideNav,
  SideNavHeading,
  SideNavItem,
  SideNavSection,
} from '@astryxdesign/core/SideNav';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { themes, defaultThemeSlug } from './astryx-themes.js';

// Casca do app em React + Astryx (tema matcha, modo claro).
// As telas continuam vanilla: public/js/app.js renderiza em #view e espera
// os hooks #menu-lateral, [data-menu], [data-fechar-menu], [data-sair],
// #toasts e #modal-root — todos preservados aqui.

const CAMINHOS = {
  recibo: (
    <>
      <path d="M5 2.8v18.4l1.8-.9 1.8.9 1.8-.9 1.8.9 1.8-.9 1.8.9 1.8-.9 1.8.9V2.8l-1.8.9-1.8-.9-1.8.9-1.8-.9-1.8.9-1.8-.9-1.8.9Z" />
      <path d="M8.5 8h7" />
      <path d="M8.5 11.6h7" />
      <path d="M8.5 15.2h4.5" />
    </>
  ),
  camera: (
    <>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  inicio: (
    <>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M9 22V12h6v10" />
    </>
  ),
  notas: (
    <>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </>
  ),
  caixa: (
    <>
      <rect width="18" height="14" x="3" y="6" rx="2" />
      <path d="M7 6V4h10v2" />
      <path d="M7 11h.01" />
      <path d="M11 11h.01" />
      <path d="M15 11h.01" />
      <path d="M7 15h10" />
    </>
  ),
  relatorios: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 15l3-3 3 3 5-6" />
    </>
  ),
  contas: (
    <>
      <path d="M4 4h16v4H4z" />
      <path d="M4 8v12h16V8" />
      <path d="M9 12h6" />
      <path d="M9 16h4" />
    </>
  ),
  config: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 8.96 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.11 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.05a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1.11Z" />
    </>
  ),
  fechar: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
  menu: (
    <>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </>
  ),
  sair: (
    <>
      <rect width="18" height="11" x="3" y="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </>
  ),
};

function Icone({ nome, tamanho = 20 }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {CAMINHOS[nome]}
    </svg>
  );
}

const ITENS = [
  { valor: 'inicio', rotulo: 'Início', icone: 'inicio' },
  { valor: 'notas', rotulo: 'Notas', icone: 'notas' },
  { valor: 'caixa', rotulo: 'Caixa', icone: 'caixa' },
  { valor: 'relatorios', rotulo: 'Relatórios', icone: 'relatorios' },
  { valor: 'contas', rotulo: 'Notas e contas', icone: 'contas' },
  { valor: 'config', rotulo: 'Ajustes', icone: 'config' },
];

const ABAS_MOBILE = ['inicio', 'notas', 'caixa', 'relatorios', 'config'];

function secaoDaRota() {
  const bruto = window.location.hash.replace(/^#\/?/, '');
  const [view = 'inicio'] = bruto.split('/');
  if (view === 'nota' || view === 'editar') return 'notas';
  return view || 'inicio';
}

export default function Shell() {
  const [secao, setSecao] = useState(secaoDaRota);
  const viewRef = useRef(null);

  useEffect(() => {
    const aoMudar = () => setSecao(secaoDaRota());
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  // Estado inicial de #view; depois quem manda no conteúdo é o app.js.
  useLayoutEffect(() => {
    if (viewRef.current && !viewRef.current.innerHTML) {
      viewRef.current.innerHTML =
        '<div class="carregando-esqueleto" role="status" aria-label="Carregando">' +
        '<span class="esqueleto" style="height:28px;width:min(320px,70%)"></span>' +
        '<span class="esqueleto" style="height:120px"></span>' +
        '<span class="esqueleto" style="height:64px"></span>' +
        '<span class="esqueleto" style="height:64px"></span></div>';
    }
  }, []);

  const marca = (
    <span className="marca-icone">
      <Icone nome="recibo" tamanho={23} />
    </span>
  );

  return (
    <Theme theme={themes[defaultThemeSlug]} mode="light">
      <div className="app-shell">
        <aside className="sidebar" id="menu-lateral" aria-label="Navegação principal">
          <SideNav
            header={
              <SideNavHeading
                heading="NotaFácil"
                subheading="notas do comércio"
                headingHref="#/inicio"
                icon={marca}
                headerEndContent={
                  <button
                    className="sidebar-fechar"
                    type="button"
                    data-fechar-menu
                    aria-label="Fechar menu"
                  >
                    <Icone nome="fechar" tamanho={18} />
                  </button>
                }
              />
            }
            topContent={
              <div className="btn-nova-wrap">
                <Button
                  variant="primary"
                  size="lg"
                  width="100%"
                  href="#/nova"
                  label="Nova nota"
                  icon={<Icone nome="camera" tamanho={18} />}
                />
              </div>
            }
            footer={
              <div className="sidebar-rodape">
                <span className="selo-local">Dados no Supabase</span>
                <small>A IA só recebe a foto quando você pede.</small>
                <button className="sair-link" type="button" data-sair>
                  <Icone nome="sair" tamanho={15} />
                  Sair do sistema
                </button>
              </div>
            }
          >
            <SideNavSection title="Navegação" isHeaderHidden>
              {ITENS.map((item) => (
                <SideNavItem
                  key={item.valor}
                  label={item.rotulo}
                  href={`#/${item.valor}`}
                  icon={<Icone nome={item.icone} tamanho={20} />}
                  isSelected={secao === item.valor}
                />
              ))}
            </SideNavSection>
          </SideNav>
        </aside>

        <div className="sidebar-overlay" data-fechar-menu aria-hidden="true" />

        <div className="app-conteudo">
          <header className="topo-mobile">
            <button
              className="btn-icone menu-botao"
              type="button"
              data-menu
              aria-label="Abrir menu"
              aria-controls="menu-lateral"
              aria-expanded="false"
            >
              <Icone nome="menu" tamanho={20} />
            </button>
            <a className="marca marca-mobile" href="#/inicio">
              {marca}
              <strong>NotaFácil</strong>
            </a>
          </header>

          <main id="view" className="view" tabIndex={-1} ref={viewRef} />
        </div>
      </div>

      <nav className="nav-inferior" aria-label="Navegação inferior">
        <TabList
          value={secao}
          layout="fill"
          size="sm"
          onChange={(valor) => {
            window.location.hash = `#/${valor}`;
          }}
        >
          {ITENS.filter((item) => ABAS_MOBILE.includes(item.valor)).map((item) => (
            <Tab
              key={item.valor}
              value={item.valor}
              label={item.rotulo}
              href={`#/${item.valor}`}
              icon={<Icone nome={item.icone} tamanho={20} />}
            />
          ))}
        </TabList>
      </nav>

      <div className="acao-inferior">
        <Button
          variant="primary"
          size="lg"
          elevation="med"
          href="#/nova"
          label="Nova nota"
          icon={<Icone nome="camera" tamanho={18} />}
        />
      </div>

      <div id="toasts" className="toasts" role="status" aria-live="polite" />
      <div id="modal-root" />
    </Theme>
  );
}
