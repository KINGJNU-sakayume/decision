import { USER } from './constants';
import type { Author, Review, StructuredReview, TargetType } from './schema';
import { DomainError, type Ctx } from './util';

export interface ReviewInput {
  targetType: TargetType;
  targetId: string;
  body?: string;
  structured?: StructuredReview | null;
}

/** Reviews are immutable once saved; author separates user-written from LLM-generated text. */
export function createReview(input: ReviewInput, ctx: Ctx, author: Author = USER): Review {
  const body = (input.body ?? '').trim();
  const structured = input.structured ?? null;
  if (!body && !structured) throw new DomainError('text_required');
  if (author.kind === 'llm' && !author.model?.trim()) throw new DomainError('model_required');
  return {
    id: ctx.id(),
    createdAt: ctx.now(),
    targetType: input.targetType,
    targetId: input.targetId,
    author: author.kind === 'llm' ? { kind: 'llm', model: author.model!.trim(), importedAt: author.importedAt ?? ctx.now() } : author,
    kind: structured ? 'structured' : 'free',
    body,
    structured,
  };
}
