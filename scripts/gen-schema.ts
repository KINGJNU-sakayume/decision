// Writes public/decision.schema.json (JSON Schema of the data document) for LLMs and Life Hub.
import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { DecisionDB } from '../src/domain/schema.ts';

const schema = { title: 'Decision data document', ...z.toJSONSchema(DecisionDB, { io: 'input' }) };
writeFileSync(new URL('../public/decision.schema.json', import.meta.url), JSON.stringify(schema, null, 2) + '\n');
console.log('wrote public/decision.schema.json');
