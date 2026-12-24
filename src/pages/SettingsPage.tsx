import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Copy, KeyRound, Languages, Moon, Sun, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import type { ApiKey, NotificationItem } from '../lib/types';
import { useAuth } from '../contexts/AuthContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { relativeTime } from '../lib/format';

export default function SettingsPage() {
  const { user } = useAuth();
  const { t, theme, setTheme, lang, setLang } = usePrefs();
  const toast = useToast();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [secret, setSecret] = useState('');
  const [keyName, setKeyName] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const load = async () => {
    try {
      const [keysRes, notifRes] = await Promise.all([
        api.get<{ keys: ApiKey[] }>('/collaboration?resource=keys'),
        api.get<{ notifications: NotificationItem[] }>('/collaboration?resource=notifications'),
      ]);
      setKeys(keysRes.keys || []);
      setNotifications(notifRes.notifications || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createKey = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<{ key: ApiKey; secret: string }>('/collaboration?resource=keys', {
        name: keyName || 'API key',
      });
      setSecret(res.secret);
      setKeyName('');
      await load();
    } catch (err) {
      toast.error('Could not create the key', err instanceof Error ? err.message : undefined);
    }
  };

  const revoke = async (id: number) => {
    try {
      await api.del('/collaboration?resource=keys', { id });
      await load();
      toast.success('Key revoked');
    } catch (err) {
      toast.error('Could not revoke the key', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="text-2xl font-semibold text-slate-50">{t('settings.title')}</h1>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-100">{t('settings.profile')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-slate-400">
            <span>{t('auth.email')}</span>
            <Input value={user?.email ?? ''} readOnly className="text-slate-400" />
          </label>
          <label className="space-y-1 text-xs text-slate-400">
            <span>Display name</span>
            <Input value={user?.user_metadata?.full_name ?? ''} readOnly className="text-slate-400" />
          </label>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-100">{t('settings.appearance')}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition focus-ring ${theme === 'dark' ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400'}`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden /> {t('settings.themeDark')}
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition focus-ring ${theme === 'light' ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400'}`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden /> {t('settings.themeLight')}
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/10 p-0.5">
            {(['en', 'ar'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                aria-pressed={lang === code}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition focus-ring ${lang === code ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400'}`}
              >
                <Languages className="h-3.5 w-3.5" aria-hidden />
                {code === 'en' ? 'English' : 'العربية'}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          Switching to Arabic mirrors the whole layout (RTL) — navigation, panels, forms and the viewer toolbar.
        </p>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
          <KeyRound className="h-4 w-4 text-indigo-400" aria-hidden /> {t('settings.apiKeys')}
        </h2>
        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {keys.map((key) => (
            <li key={key.id} className="flex items-center gap-3 bg-slate-900/40 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-slate-200">{key.name}</span>
                <span className="block font-mono text-[11px] text-slate-500">{key.key_prefix}…</span>
              </span>
              <Badge tone={key.revoked ? 'rose' : 'emerald'}>{key.revoked ? 'revoked' : 'active'}</Badge>
              <span className="hidden text-[11px] text-slate-500 sm:inline">{key.last_used_at ? relativeTime(key.last_used_at) : '—'}</span>
              <button
                type="button"
                onClick={() => revoke(key.id)}
                className="rounded-md p-1 text-slate-500 hover:text-rose-300 focus-ring"
                aria-label={t('common.delete')}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
          {keys.length === 0 && <li className="bg-slate-900/40 px-3 py-6 text-center text-xs text-slate-500">{t('common.empty')}</li>}
        </ul>

        {secret && (
          <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
            <p className="text-xs text-emerald-200">{t('settings.keySecret')}</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-slate-950 px-2 py-1 font-mono text-[11px] text-emerald-300">{secret}</code>
              <Button
                size="sm"
                variant="secondary"
                icon={<Copy className="h-3.5 w-3.5" aria-hidden />}
                onClick={() => {
                  navigator.clipboard?.writeText(secret);
                  toast.success(t('common.copied'));
                }}
              >
                {t('common.copy')}
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={createKey} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex-1 space-y-1 text-[11px] text-slate-400">
            <span>Name</span>
            <Input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="CI pipeline" className="h-9 text-xs" />
          </label>
          <Button type="submit" size="sm">{t('settings.createKey')}</Button>
        </form>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[10px] text-slate-500">
{`curl -H "X-API-Key: $KEY" https://<host>/api/v1/projects`}
        </pre>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Bell className="h-4 w-4 text-indigo-400" aria-hidden /> {t('settings.notifications')}
        </h2>
        {notifications.length === 0 ? (
          <EmptyState title={t('common.empty')} />
        ) : (
          <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
            {notifications.slice(0, 12).map((n) => (
              <li key={n.id} className="bg-slate-900/40 px-3 py-2.5">
                <p className="flex items-center gap-2 text-xs text-slate-200">
                  {n.title}
                  {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" aria-label="unread" />}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{n.body}</p>
                <p className="mt-1 text-[10px] text-slate-600">{relativeTime(n.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
