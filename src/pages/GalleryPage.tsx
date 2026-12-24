import { useCallback, useEffect, useState } from 'react';
import { Eye, Heart, MessageSquare, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import type { GalleryItem } from '../lib/types';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import Modal from '../components/ui/Modal';
import { relativeTime } from '../lib/format';

export default function GalleryPage() {
  const { t } = usePrefs();
  const toast = useToast();
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [feedbackFor, setFeedbackFor] = useState<GalleryItem | null>(null);
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ items: GalleryItem[] }>('/collaboration?resource=gallery');
      setItems(res.items || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const like = async (item: GalleryItem) => {
    try {
      const res = await api.post<{ item: GalleryItem }>('/collaboration?resource=gallery', {
        action: item.liked ? 'unlike' : 'like',
        item_id: item.id,
      });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, liked: !item.liked, likes: res.item.likes } : x)));
    } catch (err) {
      toast.error('Could not update the like', err instanceof Error ? err.message : undefined);
    }
  };

  const follow = async (item: GalleryItem) => {
    try {
      await api.post('/collaboration?resource=gallery', {
        action: item.followed ? 'unfollow' : 'follow',
        creator_email: item.author_email,
      });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, followed: !item.followed } : x)));
    } catch (err) {
      toast.error('Could not update the follow', err instanceof Error ? err.message : undefined);
    }
  };

  const sendFeedback = async () => {
    if (!feedbackFor || !feedback.trim()) return;
    try {
      await api.post('/collaboration?resource=gallery', {
        action: 'feedback',
        item_id: feedbackFor.id,
        body: feedback.trim(),
        rating: 5,
      });
      setFeedback('');
      setFeedbackFor(null);
      toast.success('Feedback sent');
    } catch (err) {
      toast.error('Could not send the feedback', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-50">{t('gallery.title')}</h1>
        <p className="mt-1 text-sm text-slate-400">{t('gallery.subtitle')}</p>
      </header>

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={<Heart className="h-6 w-6" aria-hidden />} title={t('common.empty')} description="Publish an asset from your library to share it with the community." />
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex h-full flex-col overflow-hidden">
                <div className="flex aspect-video items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
                  {item.cover_url ? (
                    <img src={item.cover_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="text-4xl text-slate-700">◆</span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h2 className="text-sm font-semibold text-slate-100">{item.title}</h2>
                  <p className="line-clamp-2 text-xs text-slate-500">{item.description}</p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <Badge tone="neutral">{item.author_name}</Badge>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Eye className="h-3.5 w-3.5" aria-hidden /> {item.views}
                    </span>
                    <button
                      type="button"
                      onClick={() => like(item)}
                      className={`inline-flex items-center gap-1 text-[11px] transition focus-ring ${item.liked ? 'text-rose-400' : 'text-slate-500 hover:text-rose-300'}`}
                      aria-pressed={!!item.liked}
                    >
                      <Heart className="h-3.5 w-3.5" aria-hidden /> {item.likes}
                    </button>
                    <button
                      type="button"
                      onClick={() => follow(item)}
                      className={`inline-flex items-center gap-1 text-[11px] transition focus-ring ${item.followed ? 'text-indigo-300' : 'text-slate-500 hover:text-indigo-300'}`}
                      aria-pressed={!!item.followed}
                    >
                      <UserPlus className="h-3.5 w-3.5" aria-hidden /> {item.followed ? 'Following' : t('gallery.follow')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedbackFor(item)}
                      className="ms-auto inline-flex items-center gap-1 text-[11px] text-slate-500 transition hover:text-slate-200 focus-ring"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden /> {t('gallery.feedback')}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-600">{relativeTime(item.created_at)}</p>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={feedbackFor !== null}
        onClose={() => setFeedbackFor(null)}
        title={t('gallery.feedback')}
        description={feedbackFor?.title}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFeedbackFor(null)}>{t('common.cancel')}</Button>
            <Button onClick={sendFeedback}>{t('common.create')}</Button>
          </div>
        }
      >
        <Input
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="What works well? What should change?"
          aria-label="Feedback"
        />
      </Modal>
    </div>
  );
}
