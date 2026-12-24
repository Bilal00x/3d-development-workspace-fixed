import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Search } from 'lucide-react';
import { api } from '../lib/api';
import type { DocEntry } from '../lib/types';
import { usePrefs } from '../contexts/PrefsContext';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { Input } from '../components/ui/Input';

export default function DocsPage() {
  const { t } = usePrefs();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [docs, setDocs] = useState<DocEntry[]>([]);
  const [category, setCategory] = useState('all');
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      api.get<{ docs: DocEntry[] }>('/platform?resource=docs', { search: query || undefined })
        .then((res) => setDocs(res.docs || []))
        .catch(() => setDocs([]));
      setParams(query ? { q: query } : {});
    }, 250);
    return () => clearTimeout(timer);
  }, [query, setParams]);

  const categories = useMemo(() => Array.from(new Set(docs.map((d) => d.category))), [docs]);
  const visible = docs.filter((d) => category === 'all' || d.category === category);

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 lg:py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-50">{t('docs.title')}</h1>
        <p className="mt-1 text-sm text-slate-400">Guides, tutorials and the public REST API reference.</p>
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('docs.search')}
          aria-label={t('docs.search')}
          className="ps-9"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {['all', ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-full border px-3 py-1 text-[11px] capitalize transition focus-ring ${
              category === cat ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200' : 'border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState icon={<BookOpen className="h-6 w-6" aria-hidden />} title={t('common.empty')} />
        </Card>
      ) : (
        <ul className="space-y-3">
          {visible.map((doc) => (
            <li key={doc.id}>
              <Card className="p-4">
                <button
                  type="button"
                  onClick={() => setOpen(open === doc.id ? null : doc.id)}
                  className="w-full text-start focus-ring"
                  aria-expanded={open === doc.id}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-100">{doc.title}</h2>
                    <Badge tone="indigo">{doc.category}</Badge>
                    <Badge tone="neutral">{doc.level}</Badge>
                    <span className="text-[11px] text-slate-500">{doc.read_minutes} {t('docs.read')}</span>
                  </div>
                </button>
                {open === doc.id && (
                  <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-400">
                    {doc.body.split('\n').map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(doc.tags || []).map((tag) => (
                        <Badge key={tag} tone="sky">#{tag}</Badge>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
