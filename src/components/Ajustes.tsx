import { useEffect, useState, type ReactNode } from 'react';
import { Launcher } from '../native/launcher';
import { Messages } from '../native/messages';
import { modules } from '../modules/registry';
import type { EstoaModule } from '../modules/types';
import { askSection } from '../settingsLink';
import { setGlass, useGlass } from '../modules/messages/wallpaper';
import { CodeSetup } from '../modules/messages/CodeSetup';

interface Props {
  isHome: boolean | null;
  apps: number;
  customDrawer: boolean;
  onClose: () => void;
  onWall: () => void;
  onEnergy: () => void;
  onPanic: () => void;
  onReload: () => void;
  onDrawerAlpha: () => void;
  onOpenModule: (m: EstoaModule) => void;
}

/** Linha dos Ajustes: título, explicação curta e, à direita, o estado ou uma seta. */
function Row({ title, sub, value, onClick }: { title: string; sub?: string; value?: ReactNode; onClick: () => void }) {
  return (
    <button className="aj-row" data-nav onClick={onClick}>
      <span className="aj-text">
        <span className="aj-title">{title}</span>
        {sub && <span className="aj-sub">{sub}</span>}
      </span>
      <span className="aj-value">{value ?? '›'}</span>
    </button>
  );
}

const onOff = (v: boolean) => <span className={'aj-pill' + (v ? ' on' : '')}>{v ? 'Ligado' : 'Desligado'}</span>;

/** O que cada módulo abre nos Ajustes. */
const SECTION: Record<string, { section: string; sub: string }> = {
  sync: { section: 'more', sub: 'Trazer do Syncthing, guardar a identidade, registro' },
  library: { section: 'sources', sub: 'Livros e Wikipédias no aparelho' },
  maps: { section: 'baixar', sub: 'Mapas baixados, rotas e cartão de memória' },
  messages: { section: 'more', sub: 'Perfil, papel de parede, segundo plano, trancar' },
  stock: { section: 'casa', sub: 'Pessoas da casa e período do estoque' },
};

/**
 * Ajustes do Estoa (pedido dele em 30/12): tudo num lugar, como num celular.
 * A engrenagem de cada módulo continua lá dentro, igual.
 */
export function Ajustes(p: Props) {
  const glass = useGlass();
  const [print, setPrint] = useState<boolean | null>(null);
  const [relock, setRelock] = useState<boolean | null>(null);
  // Código secreto das conversas trancadas (só aparece depois de criado, ao trancar a primeira)
  const [hasCode, setHasCode] = useState(false);
  const [codeSheet, setCodeSheet] = useState(false);
  useEffect(() => {
    Messages.lockCode?.().then((r) => setHasCode(r.has)).catch(() => {});
  }, []);
  useEffect(() => {
    Launcher.printOptions?.().then((r) => setPrint(r.block)).catch(() => {});
    Messages.lockOptions?.().then((r) => setRelock(r.relockOnLeave)).catch(() => {});
    const onBack = (e: Event) => {
      e.preventDefault();
      p.onClose();
    };
    window.addEventListener('estoaback', onBack);
    return () => window.removeEventListener('estoaback', onBack);
  }, [p]);
  const open = (m: EstoaModule) => {
    const s = SECTION[m.id];
    if (s) askSection(m.id, s.section);
    p.onOpenModule(m);
  };
  return (
    <div className="panel ajustes">
      <div className="panel-head">
        <div className="panel-title">Ajustes</div>
        <button className="text-btn" data-nav autoFocus onClick={p.onClose}>Fechar</button>
      </div>
      <div className="aj-scroll">
        <div className="aj-group-title">Tela inicial</div>
        <div className="aj-group glass-card">
          <Row title={p.isHome ? 'O Estoa é a tela inicial' : 'Usar o Estoa como tela inicial'} sub={p.isHome ? 'Relógio, barra e gaveta.' : 'Hoje ele mostra só o Estoa. Como tela inicial, mostra também os apps do celular.'} onClick={() => Launcher.openHomeSettings()} />
          <Row title="Papel de parede" sub="Tela inicial e Chat Seguro: 9 prontos ou uma foto" onClick={p.onWall} />
          <Row title="Efeito vidro" sub="Barra, pastas e gaveta translúcidas, sem pesar na bateria" value={onOff(glass)} onClick={() => setGlass(!glass)} />
          {p.isHome && p.customDrawer && <Row title="Gaveta em ordem alfabética" sub="Desfaz a ordem que você arrumou" onClick={p.onDrawerAlpha} />}
          {p.isHome !== false && <Row title="Reler apps" sub={`${p.apps} apps no celular`} onClick={p.onReload} />}
        </div>

        <div className="aj-group-title">Segurança</div>
        <div className="aj-group glass-card">
          {relock !== null && (
            <Row
              title="Pedir a senha ao voltar"
              sub="Desligado: a senha é pedida a cada 24 h e quando o celular reinicia. Ligado: também depois de 1 minuto fora do Estoa."
              value={onOff(relock)}
              onClick={() => Messages.lockOptions!({ relockOnLeave: !relock }).then((r) => setRelock(r.relockOnLeave)).catch(() => {})}
            />
          )}
          {hasCode && (
            <Row title="Código das conversas trancadas" sub="Digitado na busca do Chat, mostra as conversas trancadas" onClick={() => setCodeSheet(true)} />
          )}
          {print !== null && (
            <Row
              title="Bloquear print no Estoa"
              sub="Print, gravação de tela e miniatura nos Recentes. O Chat Seguro bloqueia sempre."
              value={onOff(print)}
              onClick={() => Launcher.printOptions!({ block: !print }).then((r) => setPrint(r.block)).catch(() => {})}
            />
          )}
          <Row title="Pânico" sub="Apaga o Chat Seguro (e o resto, se marcar)" onClick={p.onPanic} />
        </div>

        <div className="aj-group-title">Bateria</div>
        <div className="aj-group glass-card">
          <Row title="Bateria e calor" sub="Temperatura, quem gasta e tela a 60 Hz" onClick={p.onEnergy} />
        </div>

        <div className="aj-group-title">Módulos</div>
        <div className="aj-group glass-card">
          {modules.filter((m) => m.Screen).map((m) => (
            <Row key={m.id} title={m.title} sub={SECTION[m.id]?.sub} onClick={() => open(m)} />
          ))}
        </div>
        <div className="sheet-foot">Estoa 0.2 · GPLv3</div>
      </div>
      {codeSheet && <CodeSetup change onDone={() => setCodeSheet(false)} onClose={() => setCodeSheet(false)} />}
    </div>
  );
}
