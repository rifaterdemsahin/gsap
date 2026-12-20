import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  /** Shown in the fallback, e.g. "Stage" or "Drawer". */
  name: string;
  children: ReactNode;
  /** Compact fallback for overlays/drawers so the slide stays visible. */
  variant?: 'stage' | 'overlay';
  /** Called after "Recover" (e.g. to close a broken drawer). */
  onRecover?: () => void;
}

interface ErrorBoundaryState {
  error: Error | null;
  /** Bumped on recover so the subtree remounts with fresh state. */
  resetKey: number;
}

/**
 * Keeps a render error in Excalidraw, a QR badge or a drawer from blanking
 * the projector. The FSM state lives above this boundary, so "Recover"
 * remounts the child at the same slide index.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, resetKey: 0 };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.name}]`, error, info.componentStack);
  }

  recover = (): void => {
    this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }));
    this.props.onRecover?.();
  };

  render(): ReactNode {
    const { error, resetKey } = this.state;
    if (error) {
      const variant = this.props.variant ?? 'stage';
      return (
        <div
          className={`error-boundary-fallback is-${variant}`}
          role="alert"
        >
          <div className="callout-card tone-warning">
            <div className="callout-title">⚠️ {this.props.name} hit an error</div>
            <p className="callout-body">{error.message}</p>
            <button type="button" className="btn btn-primary" onClick={this.recover}>
              Recover {this.props.name.toLowerCase()}
            </button>
          </div>
        </div>
      );
    }
    // Keyed Fragment (no wrapper element) so layout code that measures its
    // parent, like SlideStage's fit-to-viewport scaling, is unaffected.
    return <Fragment key={resetKey}>{this.props.children}</Fragment>;
  }
}
