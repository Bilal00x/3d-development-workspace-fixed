import Timeline from '../components/timeline/Timeline';
import { Card } from '../components/ui/Primitives';
import { usePrefs } from '../contexts/PrefsContext';

export default function TimelinePage() {
  const { t } = usePrefs();
  return (
    <Card className="p-4">
      <h1 className="mb-4 text-lg font-semibold text-slate-50">{t('timeline.title')}</h1>
      <Timeline />
    </Card>
  );
}
