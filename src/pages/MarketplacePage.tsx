import { useEffect, useState } from 'react';
import { ShoppingBag, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import type { MarketplaceItem } from '../lib/types';
import { usePrefs } from '../contexts/PrefsContext';
import { useToast } from '../contexts/ToastContext';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { formatNumber, formatPrice } from '../lib/format';

interface Payouts {
  balance_cents: number;
  items: { id: number; title: string; earned_cents: number }[];
}

export default function MarketplacePage() {
  const { t } = usePrefs();
  const toast = useToast();
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [configured, setConfigured] = useState(false);
  const [payouts, setPayouts] = useState<Payouts | null>(null);

  useEffect(() => {
    api.get<{ items: MarketplaceItem[]; payments_configured: boolean }>('/platform?resource=marketplace')
      .then((res) => {
        setItems(res.items || []);
        setConfigured(res.payments_configured);
      })
      .catch(() => undefined);
    api.get<Payouts>('/platform?resource=payouts')
      .then(setPayouts)
      .catch(() => undefined);
  }, []);

  const buy = async (item: MarketplaceItem) => {
    try {
      await api.post('/platform?resource=marketplace', { action: 'purchase', item_id: item.id });
      toast.success('Purchase complete', item.title);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Purchase failed';
      toast.error(message.includes('STRIPE') ? t('market.notConfigured') : t('common.error'), message);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-50">{t('market.title')}</h1>
        <p className="mt-1 text-sm text-slate-400">Buy and sell scene assets, materials and toolkits.</p>
      </header>

      {!configured && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {t('market.notConfigured')} Set <code className="font-mono">STRIPE_SECRET_KEY</code> on the deployment to enable checkout and creator payouts.
        </p>
      )}

      {payouts && payouts.balance_cents > 0 && (
        <Card className="flex items-center gap-3 p-4">
          <Wallet className="h-5 w-5 text-emerald-400" aria-hidden />
          <div>
            <p className="text-xs text-slate-400">{t('market.payouts')}</p>
            <p className="text-lg font-semibold text-slate-50">{formatPrice(payouts.balance_cents)}</p>
          </div>
        </Card>
      )}

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={<ShoppingBag className="h-6 w-6" aria-hidden />} title={t('common.empty')} description="Publish assets from the asset library to list them here." />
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
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-100">{item.title}</h2>
                    <Badge tone="neutral">{item.category}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.description}</p>
                  <div className="mt-auto flex items-center gap-2 pt-3">
                    <span className="text-sm font-semibold text-slate-50">{formatPrice(item.price_cents, item.currency)}</span>
                    <span className="text-[11px] text-slate-500">{formatNumber(item.downloads)} downloads</span>
                    <Button size="sm" className="ms-auto" onClick={() => buy(item)}>{t('market.buy')}</Button>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-600">by {item.creator_name}</p>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
