import { ChartCandlestick, Clapperboard, Cpu, GraduationCap, HeartPulse, Landmark, Shapes, Trophy, TrendingUp, User, Users, type LucideIcon } from 'lucide-react';

/** Domain → icon + gradient used for automatic covers and list icons. */
export const DOMAIN_STYLE: Record<string, { icon: LucideIcon; from: string; to: string }> = {
  politics: { icon: Landmark, from: '#5e5ce6', to: '#3634a3' },
  economy: { icon: TrendingUp, from: '#30b0c7', to: '#0071a4' },
  society: { icon: Users, from: '#ff9f0a', to: '#c93400' },
  science_tech: { icon: Cpu, from: '#64d2ff', to: '#0a84ff' },
  sports: { icon: Trophy, from: '#34c759', to: '#248a3d' },
  stocks: { icon: ChartCandlestick, from: '#ff6482', to: '#d30f45' },
  career: { icon: GraduationCap, from: '#ac8e68', to: '#7f6545' },
  culture: { icon: Clapperboard, from: '#ffd60a', to: '#c99400' },
  health: { icon: HeartPulse, from: '#63e6be', to: '#0a8f89' },
  personal: { icon: User, from: '#bf5af2', to: '#8944ab' },
  other: { icon: Shapes, from: '#8e8e93', to: '#636366' },
};

export const domainStyle = (d: string) => DOMAIN_STYLE[d] ?? DOMAIN_STYLE.other!;

/** Domain line icon in the domain colour, no background (thicker stroke so it reads at small sizes). */
export function DomainIcon({ domain, size = 22, className }: { domain: string; size?: number; className?: string }) {
  const Icon = domainStyle(domain).icon;
  return <Icon size={size} strokeWidth={2.4} className={className} style={{ color: domainColor(domain) }} aria-hidden />;
}

export const domainColor = (d: string) => `var(--d-${d in DOMAIN_STYLE ? d : 'other'})`;
