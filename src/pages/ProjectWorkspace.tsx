import { useEffect, useState } from 'react';
import { NavLink, Outlet, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Boxes, MessagesSquare } from 'lucide-react';
import { api } from '../lib/api';
import type { Comment, Project } from '../lib/types';
import { SceneProvider } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { Badge, Card } from '../components/ui/Primitives';

const TABS = [
  { to: '', labelKey: 'nav.scene', end: true },
  { to: 'assets', labelKey: 'nav.assets' },
  { to: 'timeline', labelKey: 'nav.timeline' },
  { to: 'scripts', labelKey: 'nav.scripts' },
  { to: 'export', labelKey: 'nav.export' },
  { to: 'versions', labelKey: 'nav.versions' },
  { to: 'team', labelKey: 'nav.team' },
  { to: 'comments', labelKey: 'nav.comments' },
  { to: 'analytics', labelKey: 'nav.analytics' },
];

export default function ProjectWorkspace() {
  const { id } = useParams();
  const projectId = Number(id);
  const { t } = usePrefs();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [unresolved, setUnresolved] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    (async () => {
      try {
        const res = await api.get<{ project: Project }>('/projects', { id: projectId });
        setProject(res.project);
        const comments = await api.get<{ comments: Comment[] }>('/comments', { project_id: projectId });
        setUnresolved((comments.comments || []).filter((c) => !c.resolved).length);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId]);

  return (
    <SceneProvider projectId={projectId}>
      <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-5 lg:py-6">
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100 focus-ring"
            aria-label={t('common.back')}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
          <span
            className="grid h-9 w-9 place-items-center rounded-xl text-xs font-bold text-slate-950"
            style={{ background: project?.color || '#6366f1' }}
          >
            <Boxes className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold text-slate-50">{project?.name || '…'}</h1>
            <p className="truncate text-xs text-slate-500">{project?.description || ''}</p>
          </div>
          <div className="ms-auto flex items-center gap-2">
            {project?.role && <Badge tone={project.role === 'owner' ? 'indigo' : 'neutral'}>{project.role}</Badge>}
            <Badge tone="neutral">{project?.engine}</Badge>
            {unresolved > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                <MessagesSquare className="h-3.5 w-3.5" aria-hidden /> {unresolved}
              </span>
            )}
          </div>
        </header>

        <nav className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-slate-900/50 p-1" aria-label="Project sections">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to || 'scene'}
              to={tab.to ? `/project/${projectId}/${tab.to}` : `/project/${projectId}`}
              end={tab.end}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition focus-ring ${
                  isActive ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`
              }
            >
              {t(tab.labelKey)}
            </NavLink>
          ))}
        </nav>

        {loading ? (
          <Card className="h-64 animate-pulse" />
        ) : (
          <Outlet />
        )}
      </div>
    </SceneProvider>
  );
}
