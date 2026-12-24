import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: string;
  onReset?: () => void;
  resetLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorDetail: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    errorDetail: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'خطای غیرمنتظره در نمایش بخش',
      errorDetail: error?.stack ? error.stack.split('\n').slice(0, 4).join('\n') : '',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    const comp = info.componentStack ? info.componentStack.trim().split('\n').slice(0, 3).join('\n') : '';
    if (comp) {
      this.setState((prev) => ({
        errorDetail: `${prev.errorDetail || error?.message || ''}\n${comp}`.trim(),
      }));
    }
  }

  private readonly handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '', errorDetail: '' });
  };

  private readonly handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '', errorDetail: '' });
    this.props.onReset?.();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        dir="rtl"
        style={{
          minHeight: '100vh',
          width: '100%',
          display: 'grid',
          placeItems: 'center',
          padding: '20px',
          background: 'radial-gradient(circle at 50% 42%, #0c1424 0%, #04070d 75%)',
          color: '#f2f4f8',
          fontFamily: 'var(--font-sans, Tahoma, sans-serif)',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '440px',
            borderRadius: '20px',
            padding: '24px 20px',
            background: 'rgba(10, 15, 25, 0.96)',
            border: '1px solid rgba(226, 111, 93, 0.45)',
            textAlign: 'center',
            boxShadow: '0 14px 40px rgba(0,0,0,0.55)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              margin: '0 auto 12px',
              display: 'grid',
              placeItems: 'center',
              background: 'rgba(226, 111, 93, 0.14)',
              border: '1px solid rgba(226, 111, 93, 0.35)',
              color: '#e26f5d',
            }}
          >
            <AlertTriangle size={22} />
          </div>
          <h2 style={{ fontSize: '16px', fontWeight: 800, marginBottom: '8px' }}>
            {this.props.scope ? `خطا در اجرای ${this.props.scope}` : 'خطای غیرمنتظره در برنامه'}
          </h2>
          <p style={{ fontSize: '12.5px', color: '#b4bece', lineHeight: 1.7, marginBottom: '12px' }}>
            به‌جای نمایش صفحه سیاه، جزئیات خطا ثبت شد تا بتوانیم دقیقاً علت را بررسی کنیم.
          </p>
          <div
            dir="ltr"
            style={{
              textAlign: 'left',
              fontSize: '11px',
              color: '#e9c893',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '10px',
              padding: '8px 10px',
              marginBottom: '14px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxHeight: '140px',
              overflowY: 'auto',
              fontFamily: 'monospace',
            }}
          >
            {[this.state.errorMessage, this.state.errorDetail].filter(Boolean).join('\n')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px' }}>
            <button type="button" className="btn-primary" onClick={this.handleRetry}>
              <RotateCcw size={14} />
              تلاش دوباره
            </button>
            {this.props.onReset && (
              <button type="button" className="btn-secondary" onClick={this.handleReset}>
                {this.props.resetLabel ?? 'بازگشت به خانه'}
              </button>
            )}
          </div>
          <div style={{ marginTop: '12px', fontSize: '10px', color: '#7f8ca3' }} dir="ltr">
            Build v2.0 • Keyhan-Nameh
          </div>
        </div>
      </div>
    );
  }
}
