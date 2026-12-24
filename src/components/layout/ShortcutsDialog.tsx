import Modal from '../ui/Modal';
import { SHORTCUTS } from '../../lib/shortcuts';
import { usePrefs } from '../../contexts/PrefsContext';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Keyboard cheat sheet. */
export default function ShortcutsDialog({ open, onClose }: Props) {
  const { t } = usePrefs();
  const categories = Array.from(new Set(SHORTCUTS.map((s) => s.category)));

  return (
    <Modal open={open} onClose={onClose} title={t('shortcuts.title')} size="lg">
      <div className="space-y-5">
        {categories.map((category) => (
          <section key={category}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{category}</h3>
            <ul className="divide-y divide-white/5 rounded-xl border border-white/10">
              {SHORTCUTS.filter((s) => s.category === category).map((shortcut) => (
                <li key={shortcut.keys + shortcut.label} className="flex items-center justify-between gap-4 px-3 py-2">
                  <span className="text-xs text-slate-300">{shortcut.label}</span>
                  <kbd className="shrink-0 rounded-md border border-white/15 bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {shortcut.keys}
                  </kbd>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
