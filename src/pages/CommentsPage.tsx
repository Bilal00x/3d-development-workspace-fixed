import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { api } from '../lib/api';
import supabase from '../lib/supabase';
import type { Comment } from '../lib/types';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { relativeTime } from '../lib/format';

export default function CommentsPage() {
  const { projectId, selectedNode, selectedId } = useScene();
  const { t } = usePrefs();
  const toast = useToast();
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ comments: Comment[] }>('/comments', { project_id: projectId });
      setComments(res.comments || []);
    } catch (err) {
      console.error(err);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
    // Live updates: new comments appear without a refresh.
    const channel = supabase
      .channel(`comments-${projectId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'comments', filter: `project_id=eq.${projectId}` },
        () => void load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [projectId, load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      await api.post('/comments', {
        project_id: projectId,
        body: body.trim(),
        node_id: pinned ? selectedId : null,
        node_name: pinned ? selectedNode?.name : null,
      });
      setBody('');
      await load();
    } catch (err) {
      toast.error('Could not post the comment', err instanceof Error ? err.message : undefined);
    }
  };

  const toggleResolved = async (comment: Comment) => {
    try {
      await api.put('/comments', { id: comment.id, resolved: !comment.resolved });
      await load();
    } catch (err) {
      toast.error('Could not update the comment', err instanceof Error ? err.message : undefined);
    }
  };

  const remove = async (id: number) => {
    try {
      await api.del('/comments', { id });
      await load();
    } catch (err) {
      toast.error('Could not delete the comment', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <Card className="p-4">
      <h1 className="mb-3 text-lg font-semibold text-slate-50">{t('nav.comments')}</h1>

      <form onSubmit={submit} className="mb-4 space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder={selectedNode ? `Comment on ${selectedNode.name}…` : 'Add a comment…'}
          aria-label="Comment body"
          className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 focus-ring"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="h-3.5 w-3.5 accent-indigo-500" />
            Pin to the selected object
          </label>
          {selectedNode && <Badge tone="indigo">{selectedNode.name}</Badge>}
          <Button type="submit" size="sm" className="ms-auto" icon={<Send className="h-3.5 w-3.5" aria-hidden />}>
            {t('common.create')}
          </Button>
        </div>
      </form>

      {comments.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-6 w-6" aria-hidden />} title={t('common.empty')} description="Comments are pinned to scene objects and stream in real time." />
      ) : (
        <ul className="space-y-2">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-xl border border-white/10 bg-slate-900/40 p-3">
              <div className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-500/20 text-[11px] font-semibold text-indigo-200">
                  {(comment.author_name || comment.author_email).slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
                    {comment.author_name || comment.author_email}
                    <span className="text-[11px] text-slate-600">{relativeTime(comment.created_at)}</span>
                    {comment.node_name && <Badge tone="indigo">{comment.node_name}</Badge>}
                    {comment.resolved && <Badge tone="emerald">resolved</Badge>}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-400">{comment.body}</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => toggleResolved(comment)} className="text-[11px] text-indigo-300 hover:text-indigo-200 focus-ring">
                      {comment.resolved ? 'Reopen' : 'Resolve'}
                    </button>
                    <button type="button" onClick={() => remove(comment.id)} className="text-[11px] text-slate-500 hover:text-rose-300 focus-ring">
                      {t('common.delete')}
                    </button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
