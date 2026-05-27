import { Inject, Injectable, Logger } from '@nestjs/common';
import { AI_PROVIDER, AiProvider, ChatMessage } from '../ai/ai.provider';
import { WillsRepository } from '../wills/wills.repository';
import { InterviewResult, WillPatch } from '../wills/patch.types';
import { validateWill } from '../wills/validity';
import { buildKnownFacts, SYSTEM_PROMPT } from './interview.prompt';

/**
 * The AI interview engine (Part 3) -- the heart of the project.
 *
 * processTurn() is the whole loop:
 *   1. record the user's message
 *   2. build a COMPACT prompt (system + DB snapshot + summary +
 *      last few raw turns) -- not the full history
 *   3. ask the model for a structured JSON envelope
 *   4. apply the returned patch to the database (DB = source of truth)
 *   5. persist the refreshed rolling summary
 *   6. recompute validity and return everything to the caller
 */
@Injectable()
export class InterviewService {
  private readonly log = new Logger('InterviewService');
  // Only this many raw turns go in the prompt; older context lives
  // in the rolling summary. Keeps token cost flat over a long chat.
  private readonly RAW_TURN_WINDOW = 6;

  constructor(
    @Inject(AI_PROVIDER) private readonly ai: AiProvider,
    private readonly repo: WillsRepository,
  ) {}

  /** Generate the opening question for a brand-new will. */
  async start(willId: string) {
    const turns = await this.repo.getAllTurns(willId);
    if (turns.length === 0) {
      // produce a first question without a user message
      const result = await this.askModel(willId, null);
      await this.repo.appendTurn(willId, 'assistant', result.reply);
      await this.repo.saveInterviewState(
        willId, result.summaryUpdate, result.nextTopic);
    }
    return this.snapshot(willId);
  }

  /** Process one user message and return the updated state. */
  async processTurn(willId: string, userMessage: string) {
    await this.repo.appendTurn(willId, 'user', userMessage);

    const result = await this.askModel(willId, userMessage);

    // 4. apply the patch -- the backend is the source of truth.
    try {
      await this.repo.applyPatch(willId, result.patch);
    } catch (e) {
      this.log.error(`patch apply failed for will ${willId}`, e as Error);
      // We still continue: the model's reply is shown, the will is
      // simply not mutated. Better than failing the whole turn.
    }

    await this.repo.appendTurn(willId, 'assistant', result.reply);
    await this.repo.saveInterviewState(
      willId, result.summaryUpdate, result.nextTopic);

    return this.snapshot(willId, result.reply);
  }

  // ----------------------------------------------------------------

  /** Build the compact prompt, call the model, parse the envelope. */
  private async askModel(
    willId: string,
    userMessage: string | null,
  ): Promise<InterviewResult> {
    const [will, state, recent] = await Promise.all([
      this.repo.getWillView(willId),
      this.repo.getInterviewState(willId),
      this.repo.getRecentTurns(willId, this.RAW_TURN_WINDOW),
    ]);

    const knownFacts = buildKnownFacts(will);
    const system =
      `${SYSTEM_PROMPT}\n\n${knownFacts}\n\n` +
      `CONVERSATION SUMMARY SO FAR: ${state.summary || '(nothing yet)'}\n` +
      `CURRENT TOPIC TO PURSUE: ${state.current_topic}`;

    // last few raw turns for tone; the just-sent user message included
    const messages: ChatMessage[] = recent.map((t) => ({
      role: t.role,
      content: t.content,
    }));
    if (userMessage !== null) {
      messages.push({ role: 'user', content: userMessage });
    } else if (messages.length === 0) {
      // cold start needs a user turn for providers that require one
      messages.push({ role: 'user', content: '(begin the interview)' });
    }

    const raw = await this.ai.complete({
      system,
      messages,
      temperature: 0.3,
      maxTokens: 1024,
    });

    return this.parseEnvelope(raw);
  }

  /**
   * Parse the model's JSON envelope defensively. Models occasionally
   * wrap JSON in prose or ```fences; we strip and recover. If parsing
   * truly fails we degrade gracefully rather than 500 the request.
   */
  private parseEnvelope(raw: string): InterviewResult {
    const fallback: InterviewResult = {
      reply:
        "Sorry, I didn't quite catch that. Could you rephrase your last answer?",
      patch: { ops: [] },
      summaryUpdate: '',
      nextTopic: 'testator',
    };

    try {
      // pull the first {...} block out of any surrounding text
      const start = raw.indexOf('{');
      const end = raw.lastIndexOf('}');
      if (start === -1 || end === -1) return fallback;
      const parsed = JSON.parse(raw.slice(start, end + 1));

      const patch: WillPatch =
        parsed.patch && Array.isArray(parsed.patch.ops)
          ? { ops: parsed.patch.ops }
          : { ops: [] };

      return {
        reply: typeof parsed.reply === 'string' ? parsed.reply : fallback.reply,
        patch,
        summaryUpdate:
          typeof parsed.summaryUpdate === 'string' ? parsed.summaryUpdate : '',
        nextTopic:
          typeof parsed.nextTopic === 'string' ? parsed.nextTopic : 'testator',
      };
    } catch (e) {
      this.log.warn(`could not parse model envelope: ${(e as Error).message}`);
      return fallback;
    }
  }

  /** Assemble the response the controller hands to the frontend. */
  private async snapshot(willId: string, lastReply?: string) {
    const will = await this.repo.getWillView(willId);
    const validity = validateWill(will);
    const turns = await this.repo.getAllTurns(willId);
    return {
      will,
      validity,
      messages: turns.map((t) => ({ role: t.role, content: t.content })),
      lastReply,
    };
  }
}
