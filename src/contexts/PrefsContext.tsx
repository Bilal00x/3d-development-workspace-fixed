import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { dictionaries, isRtl, translate, type Lang } from '../lib/i18n';

type Theme = 'dark' | 'light';

interface PrefsValue {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  theme: Theme;
  t: (key: string, vars?: Record<string, string | number>) => string;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const PrefsContext = createContext<PrefsValue>({
  lang: 'en',
  dir: 'ltr',
  theme: 'dark',
  t: (key) => key,
  setLang: () => {},
  toggleLang: () => {},
  toggleTheme: () => {},
  setTheme: () => {},
});

const LANG_KEY = 'scenehub.lang';
const THEME_KEY = 'scenehub.theme';

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_KEY) : null;
    return stored === 'ar' ? 'ar' : 'en';
  });
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_KEY) : null;
    return stored === 'light' ? 'light' : 'dark';
  });

  // Reflect language + theme on <html> so CSS logical properties mirror.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = isRtl(lang) ? 'rtl' : 'ltr';
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.theme = theme;
  }, [lang, theme]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    localStorage.setItem(LANG_KEY, next);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    localStorage.setItem(THEME_KEY, next);
  }, []);

  const value = useMemo<PrefsValue>(() => ({
    lang,
    dir: isRtl(lang) ? 'rtl' : 'ltr',
    theme,
    t: (key, vars) => translate(lang, key, vars),
    setLang,
    toggleLang: () => setLang(lang === 'en' ? 'ar' : 'en'),
    toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    setTheme,
  }), [lang, theme, setLang, setTheme]);

  return (
    <PrefsContext.Provider value={value}>
      {children}
    </PrefsContext.Provider>
  );
}

export const usePrefs = () => useContext(PrefsContext);

export { dictionaries };
