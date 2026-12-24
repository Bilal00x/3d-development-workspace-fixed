import { useMemo, useState } from 'react';
import {
  Boxes, Download, Folder, FolderPlus, Grid2x2, List, Search, Tag, Trash2, Upload, X,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge, EmptyState } from '../ui/Primitives';
import { usePrefs } from '../../contexts/PrefsContext';
import type { Asset, Folder as FolderType } from '../../lib/types';
import { formatBytes, formatDate } from '../../lib/format';

interface Props {
  assets: Asset[];
  folders: FolderType[];
  selected: number[];
  onSelected: (ids: number[]) => void;
  onOpenUpload: () => void;
  onAddToScene?: (asset: Asset) => void;
  onDelete: (ids: number[]) => void;
  onTag: (ids: number[], tag: string) => void;
  onMove: (ids: number[], folderId: number | null) => void;
  onCreateFolder: (name: string) => void;
  onSelectFolder: (folderId: number | null) => void;
  activeFolder: number | null;
  onDownload: (asset: Asset) => void;
  busy?: boolean;
}

const KIND_TONE: Record<string, 'indigo' | 'sky' | 'emerald' | 'amber' | 'rose' | 'neutral'> = {
  model: 'indigo',
  texture: 'sky',
  audio: 'amber',
  scene: 'emerald',
  archive: 'rose',
  other: 'neutral',
};

/**
 * Asset library: folders, search, filters, tag chips, grid/list views and
 * bulk actions.
 */
export default function AssetBrowser({
  assets,
  folders,
  selected,
  onSelected,
  onOpenUpload,
  onAddToScene,
  onDelete,
  onTag,
  onMove,
  onCreateFolder,
  onSelectFolder,
  activeFolder,
  onDownload,
  busy,
}: Props) {
  const { t } = usePrefs();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [tag, setTag] = useState('all');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [newFolder, setNewFolder] = useState('');
  const [tagDraft, setTagDraft] = useState('');

  const allTags = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => (a.tags ?? []).forEach((tag) => set.add(tag)));
    return Array.from(set);
  }, [assets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter((asset) => {
      if (kind !== 'all' && asset.kind !== kind) return false;
      if (tag !== 'all' && !(asset.tags ?? []).includes(tag)) return false;
      if (q && !asset.name.toLowerCase().includes(q) && !(asset.tags ?? []).some((x) => x.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [assets, query, kind, tag]);

  const toggle = (id: number) => {
    onSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('assets.search')}
            aria-label={t('assets.search')}
            className="ps-9"
          />
        </div>
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          aria-label={t('assets.filterKind')}
          className="h-10 rounded-lg border border-white/10 bg-slate-950/60 px-3 text-xs text-slate-200 focus-ring"
        >
          <option value="all">{t('assets.filterKind')}: {t('common.none')}</option>
          {['model', 'texture', 'scene', 'audio', 'other'].map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
        {allTags.length > 0 && (
          <select
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            aria-label={t('assets.filterTag')}
            className="h-10 rounded-lg border border-white/10 bg-slate-950/60 px-3 text-xs text-slate-200 focus-ring"
          >
            <option value="all">{t('assets.filterTag')}: {t('common.none')}</option>
            {allTags.map((x) => (
              <option key={x} value={x}>{x}</option>
            ))}
          </select>
        )}
        <div className="flex items-center gap-1 rounded-lg border border-white/10 p-0.5">
          <button
            type="button"
            onClick={() => setView('grid')}
            aria-pressed={view === 'grid'}
            className={`rounded-md p-1.5 transition focus-ring ${view === 'grid' ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400'}`}
            aria-label={t('assets.grid')}
          >
            <Grid2x2 className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setView('list')}
            aria-pressed={view === 'list'}
            className={`rounded-md p-1.5 transition focus-ring ${view === 'list' ? 'bg-indigo-500/25 text-indigo-200' : 'text-slate-400'}`}
            aria-label={t('assets.list')}
          >
            <List className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <Button size="sm" icon={<Upload className="h-3.5 w-3.5" aria-hidden />} onClick={onOpenUpload}>
          {t('upload.title')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectFolder(null)}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition focus-ring ${
              activeFolder === null ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200' : 'border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            {t('assets.allFolders')}
          </button>
          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => onSelectFolder(folder.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition focus-ring ${
                activeFolder === folder.id ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200' : 'border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Folder className="h-3 w-3" aria-hidden /> {folder.name}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <input
            value={newFolder}
            onChange={(e) => setNewFolder(e.target.value)}
            placeholder={t('assets.folderName')}
            aria-label={t('assets.folderName')}
            className="h-8 w-40 rounded-md border border-white/10 bg-slate-950/60 px-2 text-xs text-slate-200 focus-ring"
          />
          <Button
            size="sm"
            variant="secondary"
            icon={<FolderPlus className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => {
              if (!newFolder.trim()) return;
              onCreateFolder(newFolder.trim());
              setNewFolder('');
            }}
          >
            {t('assets.newFolder')}
          </Button>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2">
          <span className="text-xs text-indigo-200">
            {selected.length} {t('assets.selected')}
          </span>
          <div className="flex items-center gap-1">
            <input
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              placeholder={t('assets.bulkTag')}
              aria-label={t('assets.bulkTag')}
              className="h-8 w-36 rounded-md border border-white/10 bg-slate-950/60 px-2 text-xs text-slate-200 focus-ring"
            />
            <Button
              size="sm"
              variant="secondary"
              icon={<Tag className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => {
                if (!tagDraft.trim()) return;
                onTag(selected, tagDraft.trim());
                setTagDraft('');
              }}
            >
              {t('common.save')}
            </Button>
          </div>
          <select
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              onMove(selected, e.target.value === 'none' ? null : Number(e.target.value));
            }}
            aria-label={t('assets.bulkMove')}
            className="h-8 rounded-md border border-white/10 bg-slate-950/60 px-2 text-xs text-slate-200 focus-ring"
          >
            <option value="">{t('assets.bulkMove')}</option>
            <option value="none">{t('assets.allFolders')}</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
          <Button
            size="sm"
            variant="danger"
            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => onDelete(selected)}
            disabled={busy}
          >
            {t('assets.bulkDelete')}
          </Button>
          <button type="button" onClick={() => onSelected([])} className="ms-auto rounded-md p-1 text-slate-400 hover:text-slate-100 focus-ring" aria-label={t('common.close')}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Boxes className="h-6 w-6" aria-hidden />}
          title={t('assets.noAssets')}
          description="Upload a model, texture or scene description to fill the library."
          action={<Button size="sm" onClick={onOpenUpload}>{t('upload.title')}</Button>}
        />
      ) : view === 'grid' ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((asset) => (
            <li key={asset.id}>
              <div
                className={`group relative overflow-hidden rounded-xl border transition ${
                  selected.includes(asset.id) ? 'border-indigo-400/70 ring-1 ring-indigo-400/40' : 'border-white/10 hover:border-white/25'
                } bg-slate-900/60`}
              >
                <button
                  type="button"
                  onClick={() => toggle(asset.id)}
                  className="block w-full focus-ring"
                  aria-pressed={selected.includes(asset.id)}
                  aria-label={`${asset.name} — ${t('assets.selected')}`}
                >
                  <div className="flex aspect-4/3 items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
                    {asset.thumbnail_url ? (
                      <img src={asset.thumbnail_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <span className="text-3xl text-slate-700">
                        {asset.kind === 'model' ? '◆' : asset.kind === 'texture' ? '▨' : '▤'}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 p-2.5 text-start">
                    <p className="truncate text-xs font-medium text-slate-200">{asset.name}</p>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={KIND_TONE[asset.kind] ?? 'neutral'}>{asset.kind}</Badge>
                      <span className="text-[10px] text-slate-500">{formatBytes(asset.size_bytes)}</span>
                    </div>
                  </div>
                </button>
                <div className="absolute end-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                  {onAddToScene && asset.kind === 'model' && (
                    <button
                      type="button"
                      onClick={() => onAddToScene(asset)}
                      className="rounded-md bg-slate-950/80 p-1.5 text-slate-300 transition hover:text-indigo-300 focus-ring"
                      aria-label={t('assets.addToScene')}
                      title={t('assets.addToScene')}
                    >
                      <Boxes className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDownload(asset)}
                    className="rounded-md bg-slate-950/80 p-1.5 text-slate-300 transition hover:text-sky-300 focus-ring"
                    aria-label={t('common.download')}
                    title={t('assets.downloadSigned')}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {filtered.map((asset) => (
            <li key={asset.id} className="flex items-center gap-3 bg-slate-900/40 px-3 py-2.5">
              <input
                type="checkbox"
                checked={selected.includes(asset.id)}
                onChange={() => toggle(asset.id)}
                aria-label={`${t('assets.selected')}: ${asset.name}`}
                className="h-4 w-4 rounded border-white/20 bg-slate-900 accent-indigo-500"
              />
              <span className="w-8 text-center text-slate-600">
                {asset.kind === 'model' ? '◆' : asset.kind === 'texture' ? '▨' : '▤'}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{asset.name}</span>
              <Badge tone={KIND_TONE[asset.kind] ?? 'neutral'}>{asset.kind}</Badge>
              <span className="hidden w-24 text-end text-[11px] text-slate-500 sm:inline">{formatBytes(asset.size_bytes)}</span>
              <span className="hidden w-28 text-end text-[11px] text-slate-500 md:inline">{formatDate(asset.created_at)}</span>
              <button type="button" onClick={() => onDownload(asset)} className="rounded-md p-1 text-slate-500 hover:text-sky-300 focus-ring" aria-label={t('common.download')}>
                <Download className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
