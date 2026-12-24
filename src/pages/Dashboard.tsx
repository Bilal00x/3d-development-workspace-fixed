import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Boxes, Clock, Database, FolderPlus, HardDrive, Layers, Plus, Rocket, TrendingUp,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Asset, Project } from '../lib/types';
import { formatBytes, relativeTime } from '../lib/format';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { Input, Select, TextField } from '../components/ui/Input';
import { Badge, Card, EmptyState, Progress, SectionTitle } from '../components/ui/Primitives';
import Modal from '../components/ui/Modal';

const ENGINES = ['unity', 'unreal', 'godot', 'roblox', 'blender', 'generic'];

export default function Dashboard() {
  const { t } = usePrefs();
  const toast = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [engine, setEngine] = useState('unity');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ projects: Project[] }>('/projects');
      setProjects(res.projects || []);
      const all: Asset[] = [];
      for (const project of res.projects || []) {
        const assetsRes = await api.get<{ assets: Asset[] }>('/assets', { project_id: project.id });
        all.push(...(assetsRes.assets || []));
      }
      setAssets(all.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('A project name is required');
      return;
    }
    setCreating(true);
    setFormError('');
    try {
      await api.post('/projects', { name: name.trim(), engine, description: description.trim() });
      setShowNew(false);
      setName('');
      setDescription('');
      await load();
      toast.success('Project created');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create the project');
    } finally {
      setCreating(false);
    }
  };

  const totalStorage = projects.reduce((sum, p) => sum + (p.storage_bytes || 0), 0);
  const totalAssets = projects.reduce((sum, p) => sum + (p.asset_count || 0), 0);
  const recent = assets.slice(0, 8);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-50">{t('dash.title')}</h1>
          <p className="mt-1 text-sm text-slate-400">{t('dash.subtitle')}</p>
        </div>
        <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setShowNew(true)}>
          {t('dash.newProject')}
        </Button>
      </header>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300" role="alert">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={<Boxes className="h-4 w-4" aria-hidden />} label={t('dash.assets')} value={totalAssets.toLocaleString()} />
        <StatCard icon={<Layers className="h-4 w-4" aria-hidden />} label={t('dash.scenes')} value={projects.reduce((s, p) => s + (p.asset_count || 0), 0).toString()} />
        <StatCard icon={<HardDrive className="h-4 w-4" aria-hidden />} label={t('dash.storage')} value={formatBytes(totalStorage)} />
      </div>

      <section>
        <SectionTitle>{t('dash.title')}</SectionTitle>
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-xl border border-white/10 bg-white/5" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <Card>
            <EmptyState
              icon={<FolderPlus className="h-6 w-6" aria-hidden />}
              title={t('dash.noProjects')}
              action={<Button size="sm" onClick={() => setShowNew(true)}>{t('dash.newProject')}</Button>}
            />
          </Card>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project, index) => (
              <motion.li
                key={project.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
              >
                <Link
                  to={`/project/${project.id}`}
                  className="group block h-full rounded-xl border border-white/10 bg-slate-900/60 p-4 transition hover:border-indigo-400/40 hover:bg-slate-900/80 focus-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className="grid h-10 w-10 place-items-center rounded-xl text-sm font-bold text-slate-950"
                      style={{ background: project.color || '#6366f1' }}
                    >
                      {project.name.slice(0, 2).toUpperCase()}
                    </span>
                    <Badge tone={project.role === 'owner' ? 'indigo' : 'neutral'}>{project.role}</Badge>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-slate-100">{project.name}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{project.description || '—'}</p>
                  <div className="mt-4 flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Database className="h-3 w-3" aria-hidden /> {project.asset_count || 0}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <HardDrive className="h-3 w-3" aria-hidden /> {formatBytes(project.storage_bytes || 0)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Rocket className="h-3 w-3" aria-hidden /> {project.engine}
                    </span>
                  </div>
                </Link>
              </motion.li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>{t('dash.recent')}</SectionTitle>
        {recent.length === 0 ? (
          <Card>
            <EmptyState icon={<Clock className="h-6 w-6" aria-hidden />} title={t('common.empty')} description={t('dash.recentFiles')} />
          </Card>
        ) : (
          <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
            {recent.map((asset) => (
              <li key={asset.id} className="flex items-center gap-3 bg-slate-900/40 px-4 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/5 text-slate-500">
                  {asset.kind === 'model' ? '◆' : asset.kind === 'texture' ? '▨' : '▤'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-slate-200">{asset.name}</span>
                  <span className="block text-[11px] text-slate-500">
                    {asset.kind} · {formatBytes(asset.size_bytes)} · {relativeTime(asset.updated_at)}
                  </span>
                </span>
                <Badge tone="neutral">{asset.extension || 'file'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>{t('dash.storage')}</SectionTitle>
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span>{formatBytes(totalStorage)}</span>
            <span>{t('dash.storageOf')}</span>
          </div>
          <Progress value={Math.min(100, (totalStorage / (5 * 1024 * 1024 * 1024)) * 100)} />
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden />
            Uploads are validated on the server (file header + size) and stored in S3-compatible object storage.
          </p>
        </Card>
      </section>

      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title={t('dash.newProject')}
        description="Projects group scenes, assets, versions and exports."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowNew(false)}>{t('common.cancel')}</Button>
            <Button loading={creating} onClick={createProject as unknown as () => void}>{t('common.create')}</Button>
          </div>
        }
      >
        <form onSubmit={createProject} className="space-y-4">
          <TextField label={t('project.name')} id="project-name" error={formError}>
            <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Forest Ruins" />
          </TextField>
          <TextField label={t('project.engine')} id="project-engine">
            <Select id="project-engine" value={engine} onChange={(e) => setEngine(e.target.value)}>
              {ENGINES.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </Select>
          </TextField>
          <TextField label={t('project.description')} id="project-desc">
            <textarea
              id="project-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 focus-ring"
            />
          </TextField>
        </form>
      </Modal>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
      <p className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-slate-500">
        {icon} {label}
      </p>
      <p className="mt-2 text-2xl font-semibold text-slate-50">{value}</p>
    </div>
  );
}
