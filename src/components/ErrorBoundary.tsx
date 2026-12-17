import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080c14] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#101724] border border-rose-500/40 p-6 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
            <h1 className="font-display text-lg font-bold text-white">Something went wrong</h1>
            <p className="text-xs text-slate-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 bg-[#e11d48] hover:bg-[#f43f5e] text-white text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload 99flip</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
