import { useState } from 'react';
import {
  Box, ChevronDown, ChevronRight, Copy, Eye, EyeOff, FolderPlus, Plus, Trash2,
} from 'lucide-react';
import { flattenNodes, type SceneNode } from '../../lib/scene';

interface Props {
  nodes: SceneNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onAddChild: (parentId: string) => void;
  collapsed?: Set<string>;
  onToggleCollapse?: (id: string) => void;
}

const KIND_ICON: Record<string, string> = {
  group: '▣',
  model: '◆',
  primitive: '●',
  light: '✦',
};

/**
 * Selectable scene hierarchy with inline actions.
 */
export default function HierarchyTree({
  nodes,
  selectedId,
  onSelect,
  onToggleVisible,
  onDuplicate,
  onRemove,
  onAddChild,
  collapsed,
  onToggleCollapse,
}: Props) {
  const [internalCollapsed, setInternalCollapsed] = useState<Set<string>>(new Set());
  const isCollapsed = (id: string) => (collapsed ? collapsed.has(id) : internalCollapsed.has(id));
  const toggle = (id: string) => {
    if (onToggleCollapse) return onToggleCollapse(id);
    setInternalCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const rows = flattenNodes(nodes);

  return (
    <div className="space-y-0.5">
      {rows.length === 0 && (
        <p className="px-3 py-6 text-center text-xs text-slate-500">
          No objects yet — import a model or add a primitive.
        </p>
      )}
      {rows.map(({ node, depth }) => {
        const active = node.id === selectedId;
        const hasChildren = node.children.length > 0;
        return (
          <div
            key={node.id}
            className={`group flex items-center gap-1 rounded-lg px-1.5 py-1.5 transition ${
              active ? 'bg-indigo-500/20 ring-1 ring-indigo-400/50' : 'hover:bg-white/5'
            }`}
            style={{ paddingInlineStart: `${depth * 12 + 6}px` }}
          >
            <button
              type="button"
              onClick={() => toggle(node.id)}
              className="rounded p-0.5 text-slate-500 hover:text-slate-200 focus-ring"
              aria-label={hasChildren ? 'Toggle children' : 'Leaf node'}
              aria-expanded={hasChildren ? !isCollapsed(node.id) : undefined}
            >
              {hasChildren ? (
                isCollapsed(node.id) ? <ChevronRight className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <span className="block h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelect(node.id)}
              className="flex min-w-0 flex-1 items-center gap-2 text-start focus-ring"
              aria-current={active}
            >
              <span className="text-[11px] text-slate-500" aria-hidden>{KIND_ICON[node.kind] ?? '•'}</span>
              <span className={`truncate text-xs ${active ? 'text-indigo-200' : 'text-slate-300'}`}>{node.name}</span>
              {node.stats?.triangles ? (
                <span className="ms-auto shrink-0 text-[10px] text-slate-600">
                  {node.stats.triangles > 999 ? `${(node.stats.triangles / 1000).toFixed(1)}k` : node.stats.triangles}
                </span>
              ) : null}
            </button>

            <div className="flex shrink-0 items-center opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                onClick={() => onToggleVisible(node.id)}
                className="rounded p-1 text-slate-500 hover:text-slate-200 focus-ring"
                aria-label={node.visible ? `Hide ${node.name}` : `Show ${node.name}`}
              >
                {node.visible ? <Eye className="h-3.5 w-3.5" aria-hidden /> : <EyeOff className="h-3.5 w-3.5" aria-hidden />}
              </button>
              <button
                type="button"
                onClick={() => onAddChild(node.id)}
                className="rounded p-1 text-slate-500 hover:text-slate-200 focus-ring"
                aria-label={`Add child to ${node.name}`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onDuplicate(node.id)}
                className="rounded p-1 text-slate-500 hover:text-slate-200 focus-ring"
                aria-label={`Duplicate ${node.name}`}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onRemove(node.id)}
                className="rounded p-1 text-slate-500 hover:text-rose-300 focus-ring"
                aria-label={`Delete ${node.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          </div>
        );
      })}
      <div className="mt-2 flex gap-2 px-1.5">
        <button
          type="button"
          onClick={() => onAddChild('')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400 transition hover:border-indigo-400/40 hover:text-slate-200 focus-ring"
        >
          <Box className="h-3.5 w-3.5" aria-hidden /> Add object
        </button>
        <button
          type="button"
          onClick={() => onAddChild('__group__')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400 transition hover:border-indigo-400/40 hover:text-slate-200 focus-ring"
        >
          <FolderPlus className="h-3.5 w-3.5" aria-hidden /> Group
        </button>
      </div>
    </div>
  );
}
