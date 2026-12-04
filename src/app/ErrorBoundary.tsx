// The last line of defense for the main window. Without it, an error thrown
// while rendering (or from an effect) unmounts the whole tree and leaves a
// white window, with no title bar to move or close it by (the Windows frame is
// off). This shows a short message and a way back instead: reloading the page
// rebuilds the app from what it saved.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { i18n, normalizeLang, type Lang } from '../i18n';

// Its own few words, not the locale files: the error may well have come from
// the app's text system itself.
const TEXT: Record<Lang, { message: string; reload: string }> = {
  en: { message: 'Something went wrong.', reload: 'Reload' },
  pt: { message: 'Algo deu errado.', reload: 'Recarregar' },
  ru: { message: 'Что-то пошло не так.', reload: 'Перезагрузить' },
  ja: { message: '問題が発生しました。', reload: '再読み込み' },
  zh: { message: '出了点问题。', reload: '重新加载' },
  es: { message: 'Algo salió mal.', reload: 'Recargar' },
};

function text(): { message: string; reload: string } {
  let lang: Lang | null = null;
  try {
    lang = normalizeLang(i18n.resolvedLanguage ?? i18n.language);
  } catch {
    /* the text system is what broke: English */
  }
  return TEXT[lang ?? 'en'];
}

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[app] the window stopped on an error:', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const { message, reload } = text();
    // Unstyled on purpose (inline, theme colors when there are any): it must
    // show even when the stylesheets are what is broken. The whole surface is
    // a drag region, since the app's own title bar is gone with the rest.
    return (
      <div
        role="alert"
        data-tauri-drag-region
        style={{
          position: 'fixed',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 16,
          background: 'var(--bg, #0c0916)',
          color: 'var(--text, #f2effa)',
          font: '15px system-ui, sans-serif',
          textAlign: 'center',
        }}
      >
        <p style={{ margin: 0 }} data-tauri-drag-region>
          {message}
        </p>
        <button type="button" onClick={() => window.location.reload()} style={{ font: 'inherit', padding: '6px 16px', cursor: 'pointer' }}>
          {reload}
        </button>
      </div>
    );
  }
}
