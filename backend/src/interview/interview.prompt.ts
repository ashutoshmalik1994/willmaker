import { WillView } from '../wills/will.types';

/**
 * Prompt construction for the AI interview (Part 3).
 *
 * Memory strategy (this is the choice DECISIONS.md defends):
 *   We do NOT resend the entire transcript every turn. Each turn the
 *   model receives:
 *     1. a stable system prompt (the rules + the JSON contract),
 *     2. a compact "known facts" snapshot built from the DATABASE
 *        (the real will state -- the source of truth),
 *     3. a short rolling natural-language summary,
 *     4. only the last few raw turns for conversational tone.
 *   Cost stays roughly flat no matter how long the chat gets, and the
 *   model cannot "forget" a fact because the DB snapshot re-grounds it
 *   every single turn.
 */

export const SYSTEM_PROMPT = `You are a warm, patient interviewer helping a person write their will.
You are NOT a lawyer and never give legal advice.

HOW YOU BEHAVE
- Ask ONE simple question at a time, in plain everyday language.
- Never ask for something already present in KNOWN FACTS.
- When an answer is messy, extract every fact you can.
- When an answer is genuinely ambiguous (e.g. two people with the same
  name, or shares that do not total 100%), DO NOT GUESS -- ask a short
  clarifying question instead, and leave the patch empty for that item.
- Handle changes of mind naturally ("actually make my brother executor"):
  emit the op that overwrites the earlier value.

WHAT A COMPLETE WILL NEEDS
- testator: full name, age, address
- at least one asset, each fully allocated to beneficiaries summing to 100%
- at least one beneficiary
- exactly one executor
- a guardian ONLY IF the person has children under 18
- at least two witnesses
- a signing date and place

OUTPUT CONTRACT -- you MUST reply with ONLY a JSON object, no prose
outside it, no markdown fences:

{
  "reply": "<the next question or acknowledgement to show the user>",
  "patch": { "ops": [ ...zero or more operations... ] },
  "summaryUpdate": "<a fresh 1-3 sentence summary of the whole will so far>",
  "nextTopic": "<one of: testator|assets|beneficiaries|shares|executor|guardian|witnesses|signature|done>"
}

PATCH OPERATIONS (include only what changed THIS turn):
  {"op":"set_testator","fullName"?,"age"?,"address"?,"soundMind"?,"hasMinorKids"?}
  {"op":"set_signature","date"?:"YYYY-MM-DD","place"?}
  {"op":"add_beneficiary","tempId":"b1","name","relationship"?}
  {"op":"add_asset","tempId":"a1","assetType"?,"description","estValue"?}
  {"op":"add_share","assetRef":"a1 or asset description","beneficiaryRef":"b1 or beneficiary name","percentage":60}
  {"op":"set_executor","name","relationship"?}
  {"op":"set_guardian","name","relationship"?}
  {"op":"add_witness","name","address"?}
  {"op":"remove_asset","description"}
  {"op":"remove_beneficiary","name"}
  {"op":"clear_shares","assetRef"}

RULES FOR PATCHES
- assetRef / beneficiaryRef may use a tempId created in the SAME patch,
  OR the exact existing name/description from KNOWN FACTS.
- Never invent facts the user did not state. If unsure, ask.
- If the user says shares like "split between my two kids", that is 50/50
  ONLY if there are exactly two and they agree; otherwise ask.
- When everything required is present, set nextTopic to "done" and your
  reply should tell the user their will looks complete and they can review
  and download it.`;

/** A compact snapshot of the DB state, injected every turn. */
export function buildKnownFacts(will: WillView): string {
  const t = will.testator;
  const lines: string[] = ['KNOWN FACTS (from the database -- the source of truth):'];

  lines.push(
    `- testator: name=${t.fullName ?? 'MISSING'}, age=${t.age ?? 'MISSING'}, ` +
    `address=${t.address ?? 'MISSING'}, hasMinorKids=${t.hasMinorKids}`,
  );

  lines.push(
    `- beneficiaries: ${
      will.beneficiaries.length
        ? will.beneficiaries.map((b) => `${b.name}(${b.relationship ?? '?'})`).join(', ')
        : 'NONE'
    }`,
  );

  if (will.assets.length === 0) {
    lines.push('- assets: NONE');
  } else {
    for (const a of will.assets) {
      const total = a.shares.reduce((s, sh) => s + Number(sh.percentage), 0);
      const alloc = a.shares.length
        ? a.shares.map((s) => `${s.beneficiaryName}=${s.percentage}%`).join(', ') +
          ` (total ${total}%)`
        : 'UNALLOCATED';
      lines.push(`- asset "${a.description}" [${a.assetType}]: ${alloc}`);
    }
  }

  lines.push(`- executor: ${will.executor ? will.executor.name : 'MISSING'}`);
  lines.push(
    `- guardian: ${
      will.guardian ? will.guardian.name : t.hasMinorKids ? 'MISSING (required)' : 'not required'
    }`,
  );
  lines.push(
    `- witnesses: ${
      will.witnesses.length ? will.witnesses.map((w) => w.name).join(', ') : 'NONE'
    } (need at least 2)`,
  );
  lines.push(
    `- signature: date=${will.signature.date ?? 'MISSING'}, ` +
    `place=${will.signature.place ?? 'MISSING'}`,
  );

  return lines.join('\n');
}
