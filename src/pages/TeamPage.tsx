import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link2, Trash2, UserPlus, Webhook as WebhookIcon } from 'lucide-react';
import { api } from '../lib/api';
import type { ProjectMember, Webhook } from '../lib/types';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Badge, Card } from '../components/ui/Primitives';
import { formatDate } from '../lib/format';

export default function TeamPage() {
  const { projectId } = useScene();
  const { t } = usePrefs();
  const toast = useToast();
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [hookUrl, setHookUrl] = useState('');
  const [hookEvent, setHookEvent] = useState('asset.uploaded');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [membersRes, hooksRes] = await Promise.all([
        api.get<{ members: ProjectMember[] }>('/projects', { id: projectId }),
        api.get<{ webhooks: Webhook[] }>('/collaboration?resource=webhooks', { project_id: projectId }),
      ]);
      setMembers(membersRes.members || []);
      setWebhooks(hooksRes.webhooks || []);
    } catch (err) {
      console.error(err);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) {
      toast.error('Enter a valid email address');
      return;
    }
    setBusy(true);
    try {
      await api.post('/projects?action=invite', { project_id: projectId, email: email.trim(), role });
      setEmail('');
      await load();
      toast.success('Invitation sent');
    } catch (err) {
      toast.error('Invite failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (memberId: number, nextRole: string) => {
    try {
      await api.put('/projects?action=member', { member_id: memberId, role: nextRole });
      await load();
    } catch (err) {
      toast.error('Could not update the role', err instanceof Error ? err.message : undefined);
    }
  };

  const removeMember = async (memberId: number) => {
    try {
      await api.del('/projects?action=member', { member_id: memberId });
      await load();
      toast.success('Member removed');
    } catch (err) {
      toast.error('Could not remove the member', err instanceof Error ? err.message : undefined);
    }
  };

  const addWebhook = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.post<{ webhook: { secret: string } }>('/collaboration?resource=webhooks', {
        project_id: projectId,
        url: hookUrl.trim(),
        events: [hookEvent],
      });
      setHookUrl('');
      await load();
      // The signing secret is only returned on creation, so show it now.
      toast.success('Webhook registered', `Signing secret (shown once): ${created.webhook.secret}`);
    } catch (err) {
      toast.error('Could not register the webhook', err instanceof Error ? err.message : undefined);
    }
  };

  const removeWebhook = async (id: number) => {
    try {
      await api.del('/collaboration?resource=webhooks', { id });
      await load();
    } catch (err) {
      toast.error('Could not delete the webhook', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-100">{t('project.members')}</h2>
        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {members.map((member) => (
            <li key={member.id} className="flex items-center gap-3 bg-slate-900/40 px-3 py-2.5">
              <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{member.user_email}</span>
              <Badge tone={member.status === 'active' ? 'emerald' : 'amber'}>{member.status}</Badge>
              <Select
                value={member.role}
                onChange={(e) => changeRole(member.id, e.target.value)}
                aria-label={`Role for ${member.user_email}`}
                className="h-8 w-24 text-[11px]"
              >
                <option value="owner">{t('project.roleOwner')}</option>
                <option value="editor">{t('project.roleEditor')}</option>
                <option value="viewer">{t('project.roleViewer')}</option>
              </Select>
              {member.role !== 'owner' && (
                <button
                  type="button"
                  onClick={() => removeMember(member.id)}
                  className="rounded-md p-1 text-slate-500 hover:text-rose-300 focus-ring"
                  aria-label={t('common.delete')}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </li>
          ))}
          {members.length === 0 && <li className="bg-slate-900/40 px-3 py-6 text-center text-xs text-slate-500">{t('common.empty')}</li>}
        </ul>

        <form onSubmit={invite} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex-1 space-y-1 text-[11px] text-slate-400">
            <span>{t('project.inviteEmail')}</span>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="artist@studio.com" className="h-9 text-xs" />
          </label>
          <label className="space-y-1 text-[11px] text-slate-400">
            <span>{t('dash.role')}</span>
            <Select value={role} onChange={(e) => setRole(e.target.value)} className="h-9 text-xs">
              <option value="viewer">{t('project.roleViewer')}</option>
              <option value="editor">{t('project.roleEditor')}</option>
            </Select>
          </label>
          <Button type="submit" size="sm" loading={busy} icon={<UserPlus className="h-3.5 w-3.5" aria-hidden />}>
            {t('project.invite')}
          </Button>
        </form>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100">
          <WebhookIcon className="h-4 w-4 text-indigo-400" aria-hidden /> {t('settings.webhooks')}
        </h2>
        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {webhooks.map((hook) => (
            <li key={hook.id} className="flex items-center gap-3 bg-slate-900/40 px-3 py-2.5">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[11px] text-slate-200">{hook.url}</span>
                <span className="block text-[10px] text-slate-500">{(hook.events || []).join(', ')}</span>
              </span>
              <span className="text-[10px] text-slate-600">{formatDate(hook.created_at)}</span>
              <button
                type="button"
                onClick={() => removeWebhook(hook.id)}
                className="rounded-md p-1 text-slate-500 hover:text-rose-300 focus-ring"
                aria-label={t('common.delete')}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
          {webhooks.length === 0 && <li className="bg-slate-900/40 px-3 py-6 text-center text-xs text-slate-500">{t('common.empty')}</li>}
        </ul>

        <form onSubmit={addWebhook} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex-1 space-y-1 text-[11px] text-slate-400">
            <span>URL</span>
            <Input value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} placeholder="https://example.com/hooks/scenehub" className="h-9 text-xs" />
          </label>
          <label className="space-y-1 text-[11px] text-slate-400">
            <span>Event</span>
            <Select value={hookEvent} onChange={(e) => setHookEvent(e.target.value)} className="h-9 text-xs">
              <option value="asset.uploaded">asset.uploaded</option>
              <option value="asset.created">asset.created</option>
              <option value="export.created">export.created</option>
              <option value="scene.version_saved">scene.version_saved</option>
            </Select>
          </label>
          <Button type="submit" size="sm" variant="secondary">{t('common.create')}</Button>
        </form>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          Webhook deliveries are signed with HMAC-SHA256 in the <code className="font-mono">X-SceneHub-Signature</code> header.
        </p>
      </Card>
    </div>
  );
}
