import { AiProvider, CompletionRequest } from './ai.provider';

/**
 * Deterministic, key-free provider so reviewers can exercise the
 * whole flow offline. It does NOT use an LLM -- it inspects the last
 * user message with simple heuristics and emits the same structured
 * JSON envelope a real model would, so the interview engine,
 * patch application, validity gate and preview all work unchanged.
 *
 * It is intentionally not clever. It just keeps the demo runnable.
 */
export class MockProvider implements AiProvider {
  async complete(req: CompletionRequest): Promise<string> {
    const lastUser =
      [...req.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const text = lastUser.toLowerCase();

    // The interview engine asks for a JSON envelope; we return one.
    const envelope = {
      reply: '',
      patch: { ops: [] as any[] },
      summaryUpdate: '',
      nextTopic: 'testator',
    };

    if (!lastUser.trim()) {
      envelope.reply =
        "Hello! I'll help you write your will. To begin, what is your " +
        'full legal name, and how old are you?';
      envelope.nextTopic = 'testator';
      return JSON.stringify(envelope);
    }

    // crude name + age extraction
    const ageMatch = text.match(/\b(\d{2})\b/);
    if (/(name is|i am|i'm|call me)/.test(text) || ageMatch) {
      const nameGuess =
        lastUser.match(/(?:name is|i am|i'm|call me)\s+([A-Z][a-zA-Z .]+)/i)?.[1]?.trim();
      envelope.patch.ops.push({
        op: 'set_testator',
        ...(nameGuess ? { fullName: nameGuess } : {}),
        ...(ageMatch ? { age: Number(ageMatch[1]) } : {}),
      });
      envelope.reply =
        'Thank you. What is your full residential address?';
      envelope.summaryUpdate =
        `Testator details captured${nameGuess ? ' (' + nameGuess + ')' : ''}.`;
      envelope.nextTopic = 'assets';
      return JSON.stringify(envelope);
    }

    // fallback
    envelope.reply =
      "Could you tell me a bit more? For example, the assets you own " +
      'and who you would like to inherit them.';
    envelope.nextTopic = 'assets';
    return JSON.stringify(envelope);
  }
}
