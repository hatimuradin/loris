import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Loris UI crash", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--bg)] px-6 text-center">
          <p className="text-[var(--font-size-lg)] font-medium text-[var(--text)]">
            Something went wrong
          </p>
          <pre className="max-w-xl overflow-auto rounded border border-[var(--border)] bg-[var(--bg-elevated)] p-3 text-left text-[var(--font-size-xs)] text-[var(--danger)]">
            {this.state.error.message}
          </pre>
          <button
            type="button"
            className="btn-primary px-4 py-2"
            onClick={() => {
              this.setState({ error: null });
              window.location.reload();
            }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
