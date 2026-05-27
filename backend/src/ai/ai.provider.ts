/**
 * AI provider abstraction.
 *
 * The interview engine depends only on this interface, so the actual
 * model (Claude / OpenAI / a deterministic mock) is swappable via the
 * AI_PROVIDER env var. This also makes the engine unit-testable
 * without spending tokens.
 */

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  system: string;
  messages: ChatMessage[];
  /** Lower = more deterministic. The interview wants ~0.3. */
  temperature?: number;
  maxTokens?: number;
}

export interface AiProvider {
  /** Returns the raw text completion. */
  complete(req: CompletionRequest): Promise<string>;
}

export const AI_PROVIDER = 'AI_PROVIDER';
