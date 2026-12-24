import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Boxes, Github, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { Input, TextField } from '../components/ui/Input';
import supabase from '../lib/supabase';

export default function Login() {
  const { user, loading, signIn } = useAuth();
  const { t } = usePrefs();
  const toast = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) {
      setError('Enter a valid email address');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email.trim(), password);
      } else {
        const { error: signUpError } = await supabase.auth.signUp({ email: email.trim(), password });
        if (signUpError) throw new Error(signUpError.message);
        await signIn(email.trim(), password);
      }
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    try {
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
    } catch (err) {
      toast.error('Google sign-in failed', err instanceof Error ? err.message : undefined);
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(99,102,241,0.18),transparent)]" />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-md"
      >
        <div className="mb-6 text-center">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-400 text-lg font-bold text-slate-950">
            <Boxes className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="text-xl font-semibold text-slate-50">{t('auth.title')}</h1>
          <p className="mt-1 text-sm text-slate-400">{t('auth.subtitle')}</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-white/10 bg-slate-900/70 p-6 backdrop-blur">
          <TextField label={t('auth.email')} id="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.com"
              required
            />
          </TextField>
          <TextField label={t('auth.password')} id="password">
            <Input
              id="password"
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </TextField>

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" loading={busy} className="w-full" size="lg">
            {mode === 'signin' ? t('auth.signIn') : t('auth.signUp')}
          </Button>

          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="h-px flex-1 bg-white/10" />
            {t('auth.or')}
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <Button type="button" variant="outline" className="w-full" onClick={google} disabled={busy} icon={<Github className="h-4 w-4" aria-hidden />}>
            {t('auth.google')}
          </Button>

          <p className="text-center text-xs text-slate-500">
            {mode === 'signin' ? t('auth.needAccount') : t('auth.haveAccount')}{' '}
            <button
              type="button"
              onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
              className="font-medium text-indigo-300 hover:text-indigo-200 focus-ring"
            >
              {mode === 'signin' ? t('auth.signUp') : t('auth.signIn')}
            </button>
          </p>

          <p className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-950/60 px-3 py-2 text-[11px] text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" aria-hidden />
            {t('auth.demoHint')}
          </p>
        </form>
      </motion.div>
    </div>
  );
}
