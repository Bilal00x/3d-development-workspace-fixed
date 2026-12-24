import { api } from './api';
import type { Asset } from './types';

export type UploadStatus = 'queued' | 'preparing' | 'uploading' | 'processing' | 'done' | 'error' | 'canceled';

export interface UploadTask {
  id: string;
  file: File;
  name: string;
  size: number;
  mime: string;
  status: UploadStatus;
  progress: number;
  error?: string;
  previewUrl?: string;
  asset?: Asset;
  outputSize?: number;
  converted?: boolean;
  chunks?: { received: number; total: number };
}

export interface UploadSettings {
  resizeImages: boolean;
  maxDimension: number;
  quality: number;
  convertHeic: boolean;
  chunkThreshold: number;
}

export const DEFAULT_UPLOAD_SETTINGS: UploadSettings = {
  resizeImages: true,
  maxDimension: 2048,
  quality: 0.82,
  convertHeic: true,
  // Vercel caps request bodies (~4.5 MB) and base64 adds 33%: stay well below.
  chunkThreshold: 3 * 1024 * 1024,
};

export const MAX_FILE_BYTES = 200 * 1024 * 1024;

const ALLOWED = [
  'glb', 'gltf', 'fbx', 'obj', 'json', 'mtl', 'png', 'jpg', 'jpeg', 'webp',
  'ktx2', 'basis', 'exr', 'hdr', 'tga', 'mp4', 'webm', 'wav', 'txt', 'blend', 'usdz',
];

export function extensionOf(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop()!.replace(/[^a-z0-9]/g, '') : '';
}

export function isImageMime(type: string): boolean {
  return type.startsWith('image/');
}

export function isHeic(file: File): boolean {
  const ext = extensionOf(file.name);
  return ext === 'heic' || ext === 'heif' || file.type === 'image/heic' || file.type === 'image/heif';
}

/* ------------------------------------------------------------------ *
 * Binary helpers                                                     *
 * ------------------------------------------------------------------ */

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.readAsDataURL(blob);
  });
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
  }
  return btoa(binary);
}

/* ------------------------------------------------------------------ *
 * Client-side image pipeline (resize / compress / HEIC conversion)   *
 * ------------------------------------------------------------------ */

export interface ProcessedImage {
  blob: Blob;
  width: number;
  height: number;
  previewUrl: string;
  converted: boolean;
}

export async function processImage(file: File, settings: UploadSettings): Promise<ProcessedImage> {
  let source: Blob = file;
  let converted = false;

  if (isHeic(file)) {
    if (!settings.convertHeic) {
      throw new Error('HEIC files are disabled by the upload settings');
    }
    const decoded = await decodeBlob(file).catch(() => null);
    if (!decoded) {
      throw new Error('HEIC_UNSUPPORTED');
    }
    source = await encodeBitmap(decoded, 'image/jpeg', settings.quality);
    converted = true;
  }

  if (!settings.resizeImages || !isImageMime(source.type)) {
    return {
      blob: source,
      width: 0,
      height: 0,
      previewUrl: URL.createObjectURL(source),
      converted,
    };
  }

  const decoded = await decodeBlob(source);
  const scale = Math.min(1, settings.maxDimension / Math.max(decoded.width, decoded.height));
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(decoded as CanvasImageSource, 0, 0, width, height);

  const outputType = source.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), outputType, settings.quality),
  );
  if (!blob) throw new Error('Image encoding failed');

  return { blob, width, height, previewUrl: URL.createObjectURL(blob), converted };
}

/** Draw a decoded image onto a canvas and encode it as a Blob. */
async function encodeBitmap(image: ImageBitmap | HTMLImageElement, type: string, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(image as CanvasImageSource, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
  if (!blob) throw new Error('Image encoding failed');
  return blob;
}

async function decodeBlob(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* fall through to <img> decoding */
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image'));
    };
    img.src = url;
  });
}

/* ------------------------------------------------------------------ *
 * Uploader: sequential queue with per-file progress, cancel & retry   *
 * ------------------------------------------------------------------ */

export interface UploadContext {
  projectId: number;
  folderId?: number | null;
  settings: UploadSettings;
  onChange: (tasks: UploadTask[]) => void;
  onComplete: (asset: Asset, task: UploadTask) => void;
  onError: (task: UploadTask, message: string) => void;
}

export class Uploader {
  private tasks: UploadTask[] = [];
  private controllers = new Map<string, AbortController>();
  private ctx: UploadContext;
  private running = false;

  constructor(ctx: UploadContext) {
    this.ctx = ctx;
  }

  get list(): UploadTask[] {
    return this.tasks;
  }

  /** Update project, folder or optimisation settings for files queued from now on. */
  updateContext(patch: Partial<Pick<UploadContext, 'projectId' | 'folderId' | 'settings'>>) {
    this.ctx = { ...this.ctx, ...patch };
  }

  private emit() {
    this.ctx.onChange([...this.tasks]);
  }

  enqueue(files: FileList | File[]): UploadTask[] {
    const incoming = Array.from(files).map((file) => ({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      name: file.name,
      size: file.size,
      mime: file.type || 'application/octet-stream',
      status: 'queued' as UploadStatus,
      progress: 0,
    }));
    this.tasks = [...this.tasks, ...incoming];
    this.emit();
    void this.run();
    return incoming;
  }

  cancel(id: string) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    this.controllers.get(id)?.abort();
    this.update(id, { status: 'canceled', progress: 0 });
  }

  remove(id: string) {
    this.tasks = this.tasks.filter((t) => t.id !== id);
    this.controllers.delete(id);
    this.emit();
  }

  retry(id: string) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    this.update(id, { status: 'queued', progress: 0, error: undefined });
    void this.run();
  }

  private update(id: string, patch: Partial<UploadTask>) {
    this.tasks = this.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
    this.emit();
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      let guard = 0;
      while (guard < 500) {
        guard += 1;
        const next = this.tasks.find((t) => t.status === 'queued');
        if (!next) break;
        await this.process(next);
      }
    } finally {
      this.running = false;
    }
  }

  private async process(task: UploadTask) {
    const controller = new AbortController();
    this.controllers.set(task.id, controller);
    try {
      // 1. Client-side validation (never trust the browser MIME alone).
      const ext = extensionOf(task.file.name);
      if (!ALLOWED.includes(ext)) {
        throw new Error(`Unsupported file type ".${ext || 'unknown'}"`);
      }
      if (task.file.size > MAX_FILE_BYTES) {
        throw new Error('File exceeds the 200 MB upload limit');
      }
      if (task.file.size === 0) throw new Error('File is empty');

      // 2. Optional in-browser image processing.
      let payload: Blob = task.file;
      let previewUrl: string | undefined;
      let converted = false;
      let width: number | undefined;
      let height: number | undefined;

      if (isImageMime(task.file.type) || isHeic(task.file)) {
        this.update(task.id, { status: 'preparing', progress: 2 });
        const processed = await processImage(task.file, this.ctx.settings);
        payload = processed.blob;
        previewUrl = processed.previewUrl;
        converted = processed.converted;
        width = processed.width || undefined;
        height = processed.height || undefined;
      }

      if (controller.signal.aborted) throw new Error('canceled');

      // 3. Upload.
      const useChunked = payload.size > this.ctx.settings.chunkThreshold;
      this.update(task.id, { status: 'uploading', progress: 5, previewUrl, converted });

      const asset = useChunked
        ? await this.chunkedUpload(task, payload, controller.signal, { width, height })
        : await this.singleUpload(task, payload, controller.signal, { width, height });

      this.update(task.id, { status: 'done', progress: 100, asset });
      this.ctx.onComplete(asset, { ...task, asset, previewUrl, status: 'done' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      if (message === 'canceled' || controller.signal.aborted) {
        this.update(task.id, { status: 'canceled', progress: 0 });
      } else {
        const friendly = message === 'HEIC_UNSUPPORTED'
          ? 'HEIC_UNSUPPORTED'
          : message;
        this.update(task.id, { status: 'error', error: friendly });
        this.ctx.onError({ ...task, status: 'error', error: friendly }, friendly);
      }
    } finally {
      this.controllers.delete(task.id);
    }
  }

  private async singleUpload(
    task: UploadTask,
    blob: Blob,
    signal: AbortSignal,
    extra: { width?: number; height?: number },
  ): Promise<Asset> {
    const base64 = await blobToBase64(blob);
    if (signal.aborted) throw new Error('canceled');
    const res = await api.post<{ asset: Asset }>(
      '/uploads',
      {
        project_id: this.ctx.projectId,
        folder_id: this.ctx.folderId ?? null,
        filename: task.file.name,
        name: task.name,
        mime_type: blob.type || task.mime,
        size: blob.size,
        data: base64,
        width: extra.width ?? null,
        height: extra.height ?? null,
      },
    );
    this.update(task.id, { progress: 100 });
    return res.asset;
  }

  /** Chunked + resumable upload: init -> chunk -> complete. Aborted server-side on failure. */
  private async chunkedUpload(
    task: UploadTask,
    blob: Blob,
    signal: AbortSignal,
    extra: { width?: number; height?: number },
  ): Promise<Asset> {
    const init = await api.post<{
      upload_id: string;
      chunk_size: number;
      total_chunks: number;
      received: number[];
      resumed: boolean;
    }>('/uploads?action=init', {
      project_id: this.ctx.projectId,
      filename: task.file.name,
      mime_type: blob.type || task.mime,
      size: blob.size,
      last_modified: task.file.lastModified,
    });

    const received = new Set(init.received || []);
    const total = init.total_chunks;
    this.update(task.id, { chunks: { received: received.size, total } });

    const abortSession = () => {
      void api.post('/uploads?action=abort', { upload_id: init.upload_id }).catch(() => {});
    };

    try {
      for (let index = 0; index < total; index += 1) {
        if (signal.aborted) throw new Error('canceled');
        if (received.has(index)) continue;
        const start = index * init.chunk_size;
        const end = Math.min(start + init.chunk_size, blob.size);
        const slice = await blob.slice(start, end).arrayBuffer();
        const data = arrayBufferToBase64(slice);
        const res = await api.post<{ received_count: number; total_chunks: number; progress: number }>(
          '/uploads?action=chunk',
          { upload_id: init.upload_id, index, data },
        );
        received.add(index);
        this.update(task.id, {
          chunks: { received: res.received_count, total: res.total_chunks },
          progress: Math.min(96, Math.round(res.progress * 0.96)),
        });
      }
    } catch (err) {
      abortSession();
      throw err;
    }

    if (signal.aborted) {
      abortSession();
      throw new Error('canceled');
    }

    this.update(task.id, { status: 'processing', progress: 97 });
    // folder_id / dimensions must travel with "complete": the server reads them there.
    const done = await api.post<{ asset: Asset }>('/uploads?action=complete', {
      upload_id: init.upload_id,
      name: task.name,
      folder_id: this.ctx.folderId ?? null,
      width: extra.width ?? null,
      height: extra.height ?? null,
    });
    return done.asset;
  }
}
