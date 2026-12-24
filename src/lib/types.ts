import type { SceneDocument } from './scene';

export type ProjectRole = 'owner' | 'editor' | 'viewer';

export interface Project {
  id: number;
  name: string;
  slug: string;
  description: string;
  engine: string;
  status: string;
  owner_email: string;
  owner_id: string | null;
  color: string;
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
  role?: ProjectRole;
  storage_bytes?: number;
  asset_count?: number;
}

export interface ProjectMember {
  id: number;
  project_id: number;
  user_email: string;
  user_id: string | null;
  role: ProjectRole;
  status: 'active' | 'invited';
  invited_by: string | null;
  created_at: string;
}

export type AssetKind = 'model' | 'texture' | 'audio' | 'scene' | 'archive' | 'other';

export interface Asset {
  id: number;
  project_id: number;
  folder_id: number | null;
  name: string;
  original_name: string;
  kind: AssetKind;
  mime_type: string;
  extension: string;
  size_bytes: number;
  storage_path: string | null;
  public_url: string | null;
  thumbnail_url: string | null;
  source_url: string | null;
  width: number | null;
  height: number | null;
  tags: string[];
  status: 'ready' | 'processing' | 'failed';
  version: number;
  uploaded_by: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Folder {
  id: number;
  project_id: number;
  name: string;
  parent_id: number | null;
  color: string;
  created_at: string;
}

export interface SceneVersion {
  id: number;
  project_id: number;
  asset_id: number | null;
  version: number;
  label: string;
  note: string | null;
  data: SceneDocument;
  autosave: boolean;
  size_bytes: number;
  created_by: string;
  created_at: string;
}

export interface Comment {
  id: number;
  project_id: number;
  asset_id: number | null;
  node_id: string | null;
  node_name: string | null;
  body: string;
  author_email: string;
  author_name: string;
  resolved: boolean;
  created_at: string;
}

export interface ApiKey {
  id: number;
  name: string;
  key_prefix: string;
  scopes: string[];
  last_used_at: string | null;
  revoked: boolean;
  created_at: string;
}

export interface Webhook {
  id: number;
  project_id: number;
  url: string;
  events: string[];
  secret: string;
  active: boolean;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  user_email: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  created_at: string;
}

export interface GalleryItem {
  id: number;
  asset_id: number | null;
  title: string;
  description: string;
  author_email: string;
  author_name: string;
  cover_url: string | null;
  published: boolean;
  likes: number;
  views: number;
  downloads: number;
  created_at: string;
  liked?: boolean;
  followed?: boolean;
}

export interface MarketplaceItem {
  id: number;
  title: string;
  description: string;
  category: string;
  price_cents: number;
  currency: string;
  cover_url: string | null;
  creator_email: string;
  creator_name: string;
  downloads: number;
  rating: number;
  published: boolean;
  created_at: string;
}

export interface DocEntry {
  id: number;
  slug: string;
  title: string;
  category: string;
  body: string;
  tags: string[];
  read_minutes: number;
  level: string;
  author: string;
  created_at: string;
}

export interface ExportRecord {
  id: number;
  project_id: number;
  asset_id: number | null;
  format: string;
  engine: string;
  name: string;
  size_bytes: number;
  storage_path: string;
  download_url: string;
  status: string;
  created_by: string;
  created_at: string;
}

export interface Profile {
  id: number;
  user_id: string | null;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: string;
  created_at: string;
}

export interface UploadSession {
  id: number;
  upload_id: string;
  project_id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  chunk_size: number;
  total_chunks: number;
  received: number[];
  status: string;
  signature: string;
  user_email: string;
  created_at: string;
}
