import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { api } from '../lib/api';
import type { Asset, Folder } from '../lib/types';
import { useScene } from '../contexts/SceneContext';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import AssetBrowser from '../components/assets/AssetBrowser';
import UploadPanel from '../components/assets/UploadPanel';
import Modal from '../components/ui/Modal';
import { Card } from '../components/ui/Primitives';
import { createModelNode } from '../lib/scene';

export default function AssetsPage() {
  const { projectId, addNode, setSelectedId } = useScene();
  const { t } = usePrefs();
  const toast = useToast();
  const navigate = useNavigate();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [activeFolder, setActiveFolder] = useState<number | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [assetsRes, foldersRes] = await Promise.all([
        api.get<{ assets: Asset[] }>('/assets', { project_id: projectId }),
        api.get<{ folders: Folder[] }>('/assets', { resource: 'folders', project_id: projectId }),
      ]);
      setAssets(assetsRes.assets || []);
      setFolders(foldersRes.folders || []);
    } catch (err) {
      toast.error('Could not load assets', err instanceof Error ? err.message : undefined);
    }
  }, [projectId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const createFolder = async (name: string) => {
    try {
      await api.post('/assets?resource=folders', { project_id: projectId, name });
      await load();
    } catch (err) {
      toast.error('Could not create the folder', err instanceof Error ? err.message : undefined);
    }
  };

  const bulkDelete = async (ids: number[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      await api.del('/assets', { ids: ids.join(',') });
      setSelected([]);
      await load();
      toast.success(`${ids.length} assets deleted`);
    } catch (err) {
      toast.error('Delete failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const bulkTag = async (ids: number[], tag: string) => {
    try {
      await api.put('/assets', { ids, tags: [tag] });
      await load();
      toast.success(`Tagged ${ids.length} assets`, tag);
    } catch (err) {
      toast.error('Tagging failed', err instanceof Error ? err.message : undefined);
    }
  };

  const bulkMove = async (ids: number[], folderId: number | null) => {
    try {
      await api.put('/assets', { ids, folder_id: folderId });
      await load();
      toast.success(`Moved ${ids.length} assets`);
    } catch (err) {
      toast.error('Move failed', err instanceof Error ? err.message : undefined);
    }
  };

  const addToScene = (asset: Asset) => {
    const node = createModelNode(asset);
    addNode(node);
    setSelectedId(node.id);
    navigate(`/project/${projectId}`);
    toast.success(`${asset.name} added to the scene`);
  };

  const download = async (asset: Asset) => {
    if (!asset.public_url) {
      toast.error('This asset has no stored file', 'Sample assets are referenced by URL only.');
      return;
    }
    window.open(asset.public_url, '_blank', 'noopener');
  };

  return (
    <Card className="p-4">
      <AssetBrowser
        assets={assets}
        folders={folders}
        selected={selected}
        onSelected={setSelected}
        onOpenUpload={() => setUploadOpen(true)}
        onAddToScene={addToScene}
        onDelete={bulkDelete}
        onTag={bulkTag}
        onMove={bulkMove}
        onCreateFolder={createFolder}
        onSelectFolder={setActiveFolder}
        activeFolder={activeFolder}
        onDownload={download}
        busy={busy}
      />

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title={t('upload.title')} size="lg">
        <UploadPanel
          projectId={projectId}
          folderId={activeFolder}
          onUploaded={(asset) => {
            setAssets((prev) => [asset, ...prev]);
            void load();
          }}
        />
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600">
          <Upload className="h-3.5 w-3.5" aria-hidden />
          Uploads are added to the library immediately and validated on the server.
        </p>
      </Modal>
    </Card>
  );
}
