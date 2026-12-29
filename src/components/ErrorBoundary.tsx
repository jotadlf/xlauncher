import { Component, type ReactNode } from 'react';
import { logError } from './errorlog';

interface Props {
  children: ReactNode;
  onClose: () => void;
  name: string;
}

/** Se a tela de um módulo quebrar, mostra o erro em vez de deixar tudo escuro. */
export class ErrorBoundary extends Component<Props, { error: Error | null; copied: boolean }> {
  state = { error: null as Error | null, copied: false };

  static getDerivedStateFromError(error: Error) {
    return { error, copied: false };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    logError(this.props.name, { message: error.message, stack: (error.stack ?? '') + '\n' + (info.componentStack ?? '') });
  }

  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const text = `${this.props.name}: ${e.message}\n${e.stack ?? ''}`;
    return (
      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">{this.props.name}: deu erro</div>
          <button className="text-btn" data-nav onClick={this.props.onClose}>Fechar</button>
        </div>
        <p style={{ color: 'var(--dim)', lineHeight: 1.5 }}>A tela quebrou, mas nada foi apagado. Copie o erro e mande para corrigir.</p>
        <pre style={{ flex: 1, overflow: 'auto', background: 'var(--card)', borderRadius: 12, padding: 12, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</pre>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="text-btn"
            data-nav
            onClick={() => navigator.clipboard.writeText(text).then(() => this.setState({ copied: true })).catch(() => {})}
          >
            {this.state.copied ? 'Copiado' : 'Copiar erro'}
          </button>
          <button className="text-btn" data-nav onClick={() => this.setState({ error: null })}>Tentar de novo</button>
        </div>
      </div>
    );
  }
}
