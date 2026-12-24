export interface Shortcut {
  keys: string;
  label: string;
  category: 'Scene' | 'Assets' | 'Navigation' | 'General';
}

/** Global shortcut registry — rendered in the cheat sheet dialog. */
export const SHORTCUTS: Shortcut[] = [
  { keys: 'G', label: 'Toggle the scene hierarchy', category: 'Scene' },
  { keys: 'W', label: 'Move tool', category: 'Scene' },
  { keys: 'E', label: 'Rotate tool', category: 'Scene' },
  { keys: 'R', label: 'Scale tool', category: 'Scene' },
  { keys: 'F', label: 'Frame the selected object', category: 'Scene' },
  { keys: 'Ctrl/Cmd + D', label: 'Duplicate the selected object', category: 'Scene' },
  { keys: 'Delete', label: 'Remove the selected object', category: 'Scene' },
  { keys: 'Ctrl/Cmd + S', label: 'Save a scene version', category: 'Scene' },
  { keys: '1 / 2 / 3', label: 'Studio / sunset / night lighting', category: 'Scene' },
  { keys: 'Ctrl/Cmd + U', label: 'Open the upload panel', category: 'Assets' },
  { keys: 'Ctrl/Cmd + K', label: 'Focus the asset search', category: 'Assets' },
  { keys: 'Ctrl/Cmd + B', label: 'Toggle the asset grid / list view', category: 'Assets' },
  { keys: '/', label: 'Open the assistant', category: 'General' },
  { keys: '?', label: 'Show the keyboard cheat sheet', category: 'General' },
  { keys: 'Ctrl/Cmd + ,', label: 'Open settings', category: 'Navigation' },
  { keys: 'Shift + ?', label: 'Switch between English and Arabic', category: 'General' },
  { keys: 'Esc', label: 'Close dialogs and deselect', category: 'General' },
];

export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}
