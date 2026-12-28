import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { CrashRecovery } from './CrashRecovery';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('TrackWise Uncaught error:', error, errorInfo);
    // The app normally removes this. After a crash while loading, it would cover the recovery buttons.
    document.getElementById('splash-screen')?.remove();
  }

  private handleReset = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-muted flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-surface border border-line rounded-3xl p-6 sm:p-8 shadow-overlay text-center">
            <div className="w-14 h-14 bg-expense-soft text-expense-text rounded-2xl flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={28} />
            </div>
            
            <h1 className="text-xl font-semibold text-fg mb-2">
              Something went wrong
            </h1>
            
            <p className="text-sm text-fg-muted mb-6">
              TrackWise encountered an unexpected issue while rendering. Your saved data has not been changed.
            </p>

            {this.state.error && (
              <div className="text-left bg-muted rounded-xl p-3 mb-6 overflow-auto max-h-32 text-xs font-mono text-fg-muted">
                {this.state.error.message}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-3">
              <button
                onClick={this.handleReset}
                className="btn btn-primary w-full sm:flex-1"
              >
                <RefreshCw size={16} />
                <span>Reload Application</span>
              </button>

              <CrashRecovery />
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

