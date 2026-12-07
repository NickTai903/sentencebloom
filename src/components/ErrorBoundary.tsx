import { GlassButton } from '@/components/liquid-glass';
import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || '系統發生未預期錯誤。',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
            <h1 className="text-xl font-semibold">操作暫時中斷</h1>
            <p className="text-sm text-[var(--muted-foreground)] leading-relaxed break-words">
              {this.state.message}
            </p>
            <GlassButton size="md" material="tinted"
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
            >
              重新載入頁面
            </GlassButton>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
