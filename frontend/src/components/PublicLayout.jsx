import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { CheckCircle2, ChevronRight, Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/technology', label: 'Agentic AI' },
  { to: '/resources', label: 'Resources' },
  { to: '/faq', label: 'FAQ' },
  { to: '/about', label: 'About' }
];

export function PublicLayout({ children, breadcrumbs = [] }) {
  const { theme, toggleTheme } = useTheme();
  const { user, profile } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdminUser = ['admin', 'super_admin'].includes(profile?.role);
  const dashboardHref = isAdminUser ? '/admin/dashboard' : '/student';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight text-slate-900 dark:text-white shrink-0">
            <span className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center shadow-sm">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </span>
            <span>CampusResolve <span className="text-brand-600 dark:text-brand-400">AI</span></span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/50'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <Link
                to={dashboardHref}
                className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm"
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Sign In
                </Link>
                <Link
                  to="/admin/login"
                  className="hidden lg:inline-flex items-center px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Campus Admin Login
                </Link>
                <Link
                  to="/register"
                  className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg text-sm font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm"
                >
                  Get Started
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              {user ? (
                <Link to={dashboardHref} onClick={() => setMobileOpen(false)} className="w-full text-center px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold">
                  Open Dashboard
                </Link>
              ) : (
                <>
                  <Link to="/login" onClick={() => setMobileOpen(false)} className="flex-1 text-center px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium">
                    Sign In
                  </Link>
                  <Link to="/register" onClick={() => setMobileOpen(false)} className="flex-1 text-center px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold">
                    Register
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="bg-white dark:bg-slate-900/50 border-b border-slate-200/70 dark:border-slate-800/70">
          <ol className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 overflow-x-auto">
            <li>
              <Link to="/" className="hover:text-brand-600 dark:hover:text-brand-400">Home</Link>
            </li>
            {breadcrumbs.map((crumb, idx) => (
              <li key={idx} className="flex items-center gap-1.5 shrink-0">
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                {crumb.to ? (
                  <Link to={crumb.to} className="hover:text-brand-600 dark:hover:text-brand-400">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="text-slate-900 dark:text-slate-200 font-medium">{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}

      <main className="flex-1">{children}</main>

      <footer className="bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-1">
            <Link to="/" className="flex items-center gap-2 font-bold text-base text-slate-900 dark:text-white">
              <span className="w-7 h-7 rounded-lg bg-brand-600 text-white flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              </span>
              CampusResolve AI
            </Link>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Intelligent campus complaint resolution powered by Google ADK graph workflows, human-in-the-loop governance, Supabase RLS, and Brevo transactional alerts.
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Platform</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/features" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Features</Link></li>
              <li><Link to="/how-it-works" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">How It Works</Link></li>
              <li><Link to="/technology" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Agentic AI Technology</Link></li>
              <li><Link to="/faq" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">FAQ</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Knowledge & Press</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/about" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">About CampusResolve AI</Link></li>
              <li><Link to="/resources" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Resources & Articles</Link></li>
              <li><Link to="/press" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Media & Press Kit</Link></li>
              <li><Link to="/contact" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Contact</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Portals & Legal</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/login" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Student Login</Link></li>
              <li><Link to="/admin/login" className="text-brand-600 dark:text-brand-400 font-semibold hover:underline">Campus Admin Login</Link></li>
              <li><Link to="/register" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Student Registration</Link></li>
              <li><Link to="/privacy" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Privacy Policy</Link></li>
              <li><Link to="/terms" className="text-slate-600 dark:text-slate-300 hover:text-brand-600">Terms & Conditions</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <p>© {new Date().getFullYear()} CampusResolve AI. Built with Google ADK, Supabase, React SSR, and Brevo.</p>
          <p>Multilingual campus support in English, Hindi, and Odia.</p>
        </div>
      </footer>
    </div>
  );
}
