import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'অপ্রত্যাশিত একটি ত্রুটি ঘটেছে।',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F8F2] text-[#202923] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-[#075B46]/15 shadow-sm p-8 text-center">
            <h1 className="text-2xl font-bold text-[#063D32] mb-3">
              দুঃখিত, একটি সমস্যা হয়েছে
            </h1>
            <p className="text-sm text-[#202923]/75 mb-6 leading-relaxed">
              সার্ভার বা ডাটাবেস সংযোগে সাময়িক ত্রুটি দেখা দিয়েছে। অনুগ্রহ করে পৃষ্ঠাটি পুনরায় লোড করুন।
            </p>
            <p className="text-xs font-mono bg-[#F8F8F2] text-[#202923]/70 p-3 rounded-lg mb-6 break-words text-left">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-lg bg-[#075B46] text-white font-semibold text-sm hover:bg-[#063D32] transition-colors cursor-pointer"
            >
              পুনরায় চেষ্টা করুন
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
