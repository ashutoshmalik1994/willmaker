import OpenAI from 'openai';
import { AiProvider, CompletionRequest } from './ai.provider';

/** OpenAI implementation of the AiProvider interface. */
export class OpenAiProvider implements AiProvider {
  private readonly client: OpenAI;
  private readonly model: string;

  constructor() {
    this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    this.model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  }

  async complete(req: CompletionRequest): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      temperature: req.temperature ?? 0.3,
      max_tokens: req.maxTokens ?? 1024,
      messages: [
        { role: 'system', content: req.system },
        ...req.messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });
    return res.choices[0]?.message?.content ?? '';
  }
}
