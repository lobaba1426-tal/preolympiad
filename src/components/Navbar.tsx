import { Menu, X } from 'lucide-react';
import { useState } from 'react';

export type AppView =
  | 'home'
  | 'quizzes'
  | 'merit'
  | 'about'
  | 'auth'
  | 'student'
  | 'admin'
  | 'exam';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  isSignedIn: boolean;
  isAdmin: boolean;
}

export function Navbar({
  currentView,
  onNavigate,
  isSignedIn,
  isAdmin,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'home', label: 'হোম' },
    { id: 'quizzes', label: 'কুইজসমূহ' },
    { id: 'merit', label: 'মেরিট লিস্ট' },
    { id: 'about', label: 'সম্পর্কে' },
  ];

  if (isSignedIn && isAdmin) {
    navItems.push({ id: 'admin', label: 'অ্যাডমিন প্যানেল' });
  }

  return (
    <header className="sticky top-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#075B46]/12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            handleNav('home');
          }}
          className="text-base sm:text-lg lg:text-xl font-bold tracking-tight text-[#063D32] whitespace-nowrap truncate max-w-[270px] sm:max-w-none shrink-0 focus-visible:outline-2 focus-visible:outline-[#075B46]"
        >
          হাসানাহ হাদীস অলিম্পিয়ার্ড প্রস্তুতি’২৭
        </a>

        {/* Zone 2: Clean single-line text links */}
        <nav
          aria-label="প্রধান নেভিগেশন"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#202923]/75"
        >
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.id);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'text-[#075B46] border-[#075B46] font-semibold'
                    : 'border-transparent hover:text-[#075B46] hover:border-[#075B46]/30'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action + Mobile Hamburger */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav(isSignedIn ? 'student' : 'auth')}
            className="hidden md:inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSignedIn ? 'আমার ড্যাশবোর্ড' : 'লগইন / রেজিস্ট্রেশন'}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'মেনু বন্ধ করুন' : 'মেনু খুলুন'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-[#063D32] hover:bg-[#075B46]/8 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <nav
          aria-label="মোবাইল নেভিগেশন"
          className="md:hidden bg-white border-t border-[#075B46]/10 px-4 py-4 space-y-2 shadow-sm"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                currentView === item.id
                  ? 'bg-[#075B46]/10 text-[#075B46] font-semibold'
                  : 'text-[#202923] hover:bg-[#F8F8F2]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-[#075B46]/10">
            <button
              type="button"
              onClick={() => handleNav(isSignedIn ? 'student' : 'auth')}
              className="w-full py-2.5 px-4 rounded-lg bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] transition-colors cursor-pointer"
            >
              {isSignedIn ? 'আমার ড্যাশবোর্ড' : 'লগইন / রেজিস্ট্রেশন'}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
