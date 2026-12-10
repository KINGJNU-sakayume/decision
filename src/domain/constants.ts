/**
 * Runtime constants that do not need zod. Kept apart from schema.ts so the app shell can
 * load without the validation library; schema.ts (zod) is loaded on demand to validate
 * stored data, imports and LLM responses.
 */
import type { Author, DecisionDB, Workspace } from './schema';

export const SCHEMA_VERSION = 1 as const;

export const USER: Author = { kind: 'user' };

export const FORECAST_DOMAINS = [
  'politics',
  'economy',
  'society',
  'science_tech',
  'sports',
  'stocks',
  'career',
  'culture',
  'health',
  'personal',
  'other',
] as const;

/** Domains that were removed from the list, with the domain their records move to when data is read. */
const LEGACY_DOMAINS: Record<string, string> = { climate: 'other', real_estate: 'economy' };

/** Maps a removed domain to its replacement; any other value (including custom ones) is kept as is. */
export const normDomain = (d: string) => LEGACY_DOMAINS[d] ?? d;

export function emptyDB(workspace: Workspace, now: string): DecisionDB {
  return {
    app: 'decision',
    schemaVersion: SCHEMA_VERSION,
    workspace,
    createdAt: now,
    updatedAt: now,
    retrospectives: [],
    decisions: [],
    forecasts: [],
    reviews: [],
    events: [],
  };
}
