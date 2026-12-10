import { useNavigate } from 'react-router';
import { History, Plus, Scale, Target } from 'lucide-react';
import { forecastStatus } from '../domain/forecast';
import type { Decision, Forecast } from '../domain/schema';
import { daysBetween } from '../domain/util';
import { useT, type TFn } from '../i18n/i18n';
import { Menu } from '../ui/Menu';
import { Badge } from '../ui/ui';

export function StatusBadge({ f, today }: { f: Forecast; today: string }) {
  const t = useT();
  const s = forecastStatus(f, today);
  if (s === 'resolved') {
    const o = f.resolution!.outcome;
    return <Badge tone={o === 'yes' ? 'good' : o === 'no' ? 'bad' : 'neutral'}>{t(`fc.outcomeShort.${o}`)}</Badge>;
  }
  return <Badge tone={s === 'overdue' ? 'warn' : s === 'cancelled' ? 'neutral' : 'accent'}>{t(`fc.status.${s}`)}</Badge>;
}

export function deadlineText(t: TFn, f: Pick<Forecast, 'resolveBy'>, today: string) {
  const d = daysBetween(today, f.resolveBy);
  return d > 0 ? t('fc.deadlineIn', { n: d }) : d === 0 ? t('fc.deadlineToday') : t('fc.deadlinePast', { n: -d });
}

export function DecisionStatus({ d }: { d: Decision }) {
  const t = useT();
  return <Badge tone={d.status === 'draft' ? 'neutral' : d.status === 'decided' ? 'accent' : 'good'}>{t(`dc.status.${d.status}`)}</Badge>;
}

/** The "+" that fans out the three ways to add something. */
export function QuickAddMenu() {
  const t = useT();
  const nav = useNavigate();
  return (
    <Menu
      label={t('common.quickAdd')}
      filled
      trigger={<Plus size={22} strokeWidth={2.4} />}
      items={[
        { label: t('fc.new'), hint: t('qa.forecastHint'), icon: <Target size={20} />, onSelect: () => nav('/forecasts/new') },
        { label: t('dc.new'), hint: t('qa.decisionHint'), icon: <Scale size={20} />, onSelect: () => nav('/decisions/new') },
        { label: t('rt.new'), hint: t('qa.retroHint'), icon: <History size={20} />, onSelect: () => nav('/retro/new') },
      ]}
    />
  );
}

/** Locale date like "12월 10일 목요일" / "Thursday, December 10". */
export function longDate(date: string, lang: 'ko' | 'en') {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(y, m - 1, d));
}
