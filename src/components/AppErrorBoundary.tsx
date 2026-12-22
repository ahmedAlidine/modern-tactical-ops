import React from 'react';

interface State {
  hasError: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.error('[AppErrorBoundary]', error);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        className="flex h-screen w-screen flex-col items-center justify-center bg-[#0d1117] px-6 text-center text-[#efe6d0]"
      >
        <div className="max-w-sm border border-[#c2b280]/40 bg-[#171d24] p-6">
          <h1 className="mb-2 text-lg font-bold tracking-wide text-[#c2b280]">
            حدث خطأ غير متوقع
          </h1>
          <p className="mb-5 text-sm text-[#cfc5b0]">
            اضغط إعادة التحميل للعودة إلى اللعبة فوراً.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full cursor-pointer border border-[#c2b280]/60 bg-[#c2b280] px-4 py-2.5 text-sm font-bold text-[#141412] transition-colors hover:bg-[#d4c596]"
          >
            إعادة تحميل اللعبة
          </button>
        </div>
      </div>
    );
  }
}
