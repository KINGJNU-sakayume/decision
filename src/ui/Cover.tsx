import { useState } from 'react';
import type { Forecast } from '../domain/schema';
import { domainStyle } from './icons';
import { cx } from './ui';

/**
 * Card artwork for Overview only (never on detail pages).
 * Shows the forecast's image URL when it loads; otherwise — no URL, offline, or a broken
 * link — an automatic cover built from the domain's icon and colours.
 */
export function Cover({ forecast, className, iconSize = 28 }: { forecast: Pick<Forecast, 'imageUrl' | 'domain'>; className?: string; iconSize?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const s = domainStyle(forecast.domain);
  const Icon = s.icon;
  const url = forecast.imageUrl;
  const showImg = !!url && failed !== url;
  return (
    <div
      className={cx('relative shrink-0 overflow-hidden', className)}
      style={{ background: `linear-gradient(135deg, ${s.from}, ${s.to})` }}
      data-testid="cover"
    >
      {showImg ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(url)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <Icon size={iconSize} strokeWidth={1.8} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-white/90" aria-hidden />
      )}
    </div>
  );
}
