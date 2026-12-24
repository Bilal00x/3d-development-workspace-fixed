import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { answer, SUGGESTED_PROMPTS, type AssistantMessage } from '../../lib/ai';
import type { SceneDocument } from '../../lib/scene';
import { usePrefs } from '../../contexts/PrefsContext';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface Props {
  doc: SceneDocument;
  onClose?: () => void;
}

/**
 * On-device assistant. It analyses the real scene document and answers
 * questions about errors, scripts, optimisation and scene structure.
 */
export default function AssistantPanel({ doc, onClose }: Props) {
  const { t } = usePrefs();
  const [messages, setMessages] = useState<AssistantMessage[]>([
    { role: 'assistant', text: 'Ask me about import errors, scripts, optimisation or the structure of this scene.' },
  ]);
  const [input, setInput] = useState('');

  const ask = (question: string) => {
    const q = question.trim();
    if (!q) return;
    const reply = answer(q, doc);
    setMessages((prev) => [...prev, { role: 'user', text: q }, { role: 'assistant', text: reply.text, suggestions: reply.suggestions }]);
    setInput('');
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Sparkles className="h-4 w-4 text-indigo-400" aria-hidden />
          {t('ai.title')}
        </h2>
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-500 hover:text-slate-200 focus-ring" aria-label={t('common.close')}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto" aria-live="polite">
        {messages.map((message, index) => (
          <div key={index} className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
            message.role === 'user' ? 'bg-indigo-500/15 text-indigo-100' : 'bg-slate-900/70 text-slate-300'
          }`}>
            <p className="whitespace-pre-wrap">{message.text}</p>
            {message.suggestions && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {message.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => ask(suggestion)}
                    className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400 transition hover:border-indigo-400/50 hover:text-slate-200 focus-ring"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => ask(prompt)}
              className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-slate-400 transition hover:border-indigo-400/50 hover:text-slate-200 focus-ring"
            >
              {prompt}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="flex gap-2"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('ai.placeholder')}
            aria-label={t('ai.placeholder')}
          />
          <Button type="submit" size="sm">{t('ai.ask')}</Button>
        </form>
        <p className="text-[10px] text-slate-600">{t('ai.local')}</p>
      </div>
    </div>
  );
}
