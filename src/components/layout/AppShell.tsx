import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, Boxes, Command, FolderKanban, Globe, Keyboard, LogOut, Menu, Moon, Search,
  Settings, ShoppingBag, Sun, X, BookOpen,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePrefs } from '../../contexts/PrefsContext';
import { api } from '../../lib/api';
import type { NotificationItem } from '../../lib/types';
import { initials, relativeTime } from '../../lib/format';
import ShortcutsDialog from './ShortcutsDialog';

const NAV = [
  { to: '/', labelKey: 'nav.dashboard', icon: FolderKanban, end: true },
  { to: '/gallery', labelKey: 'nav.gallery', icon: Globe },
  { to: '/docs', labelKey: 'nav.docs', icon: BookOpen },
  { to: '/marketplace', labelKey: 'nav.marketplace', icon: ShoppingBag },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings },
];

export default function AppShell() {
  const { t, lang, toggleLang, theme, toggleTheme } = usePrefs();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get<{ notifications: NotificationItem[] }>('/collaboration?resource=notifications');
        setNotifications(res.notifications || []);
      } catch {
        /* notifications are non-critical */
      }
    };
    if (user) void load();
  }, [user, location.pathname]);

  const unread = notifications.filter((n) => !n.read).length;

  const markAllRead = async () => {
    try {
      await api.put('/collaboration?resource=notifications', {});
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      /* ignore */
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition focus-ring ${
      isActive ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/30' : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
    }`;

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-200">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-[120] focus:rounded-lg focus:bg-indigo-500 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        {t('a11y.skipToContent')}
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-e border-white/10 bg-slate-900/60 lg:flex">
        <Link to="/" className="flex items-center gap-2.5 px-5 py-5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-400 font-bold text-slate-950">S</span>
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-slate-100">{t('app.name')}</span>
            <span className="text-[10px] leading-tight text-slate-500">{t('app.tagline')}</span>
          </span>
        </Link>
        <nav className="flex-1 space-y-1 px-3" aria-label="Primary">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
              <item.icon className="h-4 w-4" aria-hidden />
              {t(item.labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring"
          >
            <Keyboard className="h-4 w-4" aria-hidden /> {t('settings.shortcuts')}
            <span className="ms-auto rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px]">?</span>
          </button>
          {user && (
            <div className="flex items-center gap-2 rounded-lg px-2 py-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-500/20 text-xs font-semibold text-indigo-200">
                {initials(user.user_metadata?.full_name, user.email)}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-400">{user.email}</span>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/login');
                }}
                className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/10 hover:text-rose-300 focus-ring"
                aria-label={t('common.signOut')}
              >
                <LogOut className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-white/10 bg-slate-950/85 px-3 backdrop-blur lg:px-5">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring lg:hidden"
            aria-label={t('a11y.openMenu')}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
          </button>
          <Link to="/" className="flex items-center gap-2 lg:hidden">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-sky-400 font-bold text-slate-950">S</span>
          </Link>

          <div className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input
              type="search"
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              className="w-full rounded-lg border border-white/10 bg-slate-900/70 py-2 ps-9 pe-3 text-sm text-slate-200 placeholder:text-slate-500 focus-ring"
              onKeyDown={(e) => {
                if (e.key === 'Enter') navigate(`/docs?q=${encodeURIComponent((e.target as HTMLInputElement).value)}`);
              }}
            />
          </div>

          <div className="ms-auto flex items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring"
              aria-label={t('a11y.toggleTheme')}
              title={t('a11y.toggleTheme')}
            >
              {theme === 'dark' ? <Sun className="h-4.5 w-4.5" aria-hidden /> : <Moon className="h-4.5 w-4.5" aria-hidden />}
            </button>
            <button
              type="button"
              onClick={toggleLang}
              className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring"
              aria-label={t('a11y.toggleLang')}
              title={t('a11y.toggleLang')}
            >
              {lang === 'en' ? 'ع' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring sm:block"
              aria-label={t('settings.shortcuts')}
            >
              <Command className="h-4.5 w-4.5" aria-hidden />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring"
                aria-label={t('settings.notifications')}
                aria-expanded={notifOpen}
              >
                <Bell className="h-4.5 w-4.5" aria-hidden />
                {unread > 0 && (
                  <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">
                    {unread}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute end-0 top-11 z-50 w-80 overflow-hidden rounded-xl border border-white/10 bg-slate-900 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                    <p className="text-xs font-semibold text-slate-200">{t('settings.notifications')}</p>
                    <button type="button" onClick={markAllRead} className="text-[11px] text-indigo-300 hover:text-indigo-200 focus-ring">
                      {t('settings.markRead')}
                    </button>
                  </div>
                  <ul className="max-h-72 overflow-y-auto">
                    {notifications.length === 0 && (
                      <li className="px-3 py-6 text-center text-xs text-slate-500">{t('common.empty')}</li>
                    )}
                    {notifications.map((n) => (
                      <li key={n.id} className="border-b border-white/5 px-3 py-2 last:border-0">
                        <p className="text-xs font-medium text-slate-200">{n.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{n.body}</p>
                        <p className="mt-1 text-[10px] text-slate-600">{relativeTime(n.created_at)}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile drawer */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-slate-950/70" onClick={() => setMenuOpen(false)} />
            <nav className="relative h-full w-64 space-y-1 border-e border-white/10 bg-slate-900 p-3" aria-label="Mobile">
              <div className="mb-3 flex items-center gap-2 px-2 pt-2">
                <Boxes className="h-5 w-5 text-indigo-400" aria-hidden />
                <span className="text-sm font-semibold">{t('app.name')}</span>
              </div>
              {NAV.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  <item.icon className="h-4 w-4" aria-hidden />
                  {t(item.labelKey)}
                </NavLink>
              ))}
            </nav>
          </div>
        )}

        <main id="main" className="min-w-0 flex-1 pb-20 lg:pb-0">
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav className="fixed bottom-0 start-0 end-0 z-40 grid grid-cols-5 border-t border-white/10 bg-slate-950/95 backdrop-blur lg:hidden" aria-label="Primary mobile">
          {NAV.slice(0, 5).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2 text-[10px] ${isActive ? 'text-indigo-300' : 'text-slate-500'}`
              }
            >
              <item.icon className="h-4.5 w-4.5" aria-hidden />
              {t(item.labelKey)}
            </NavLink>
          ))}
        </nav>
      </div>

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
