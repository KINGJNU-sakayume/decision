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
  'climate',
  'society',
  'science_tech',
  'stocks',
  'real_estate',
  'personal',
  'other',
] as const;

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
