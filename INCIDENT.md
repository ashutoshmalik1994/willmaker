# INCIDENT.md

**Incident:** Users report the AI "forgets" answers they gave ~10 minutes ago.
AI replies have slowed from ~2s to ~12s.
**Role:** On-call engineer.

This is written as the runbook I would actually follow, in order, with the
reasoning at each step — not a tidy after-the-fact summary.

---

## 1. Frame it before touching anything

Two symptoms reported together: **wrong output** (forgetting) and **slow
output** (12s). The instinct is to treat them as one bug. I resist that.
They might share a cause, but assuming so can send me down the wrong path.
I write both down separately and keep them separate until evidence links them.

Quick triage questions I answer from dashboards:

- **Impact.** All users, or some? One region? Started when?
- **Did we ship something?** Cross-reference the latency step against the deploy log. This is the single highest-value check and takes 30 seconds.
- **Is anything actually erroring?** 12s replies that still succeed is a different problem from 12s replies that then 500. Latency is a performance issue; latency + errors is often a saturation/timeout issue.

I post an initial note in the incident channel: symptoms, blast radius,
"investigating," and a next-update time. Communication is part of the job.

---

## 1. The "forgetting" symptom — and why my design narrows it fast

This is where the architecture pays off. Because the will state lives in Postgres, not in the model's context, there are only a few places a fact can be lost. I can check each:

**the patch isn't being applied.**
The model returns a patch; `WillsRepository.applyPatch` writes it in a transaction. If that transaction is silently rolling back, the chat would look fine (the model replied) but the will wouldn't update — exactly "it forgot."

- _Check:_ query `conversation_turns` vs the actual `assets`/`beneficiaries` rows for an affected will. If the turns exist but the rows don't, the patch layer is the culprit.

- In `interview.service.ts` I deliberately wrapped `applyPatch` in a try/catch that logs and continues. That was a UX choice — don't fail the whole turn — but it means a _persistently_ failing patch would be **invisible without logs**. First action: grep the backend logs for `patch apply failed`. If that line is firing, I have my answer and root cause in one step.

**the patch is applied but the snapshot is stale.**
The model is re-grounded each turn by `buildKnownFacts(will)`. If that read hits a stale replica, or a caching layer was added in the suspect deploy, the model would be told "executor: MISSING" even though the row exists — and would re-ask. → Check whether `getWillView` reads from primary or a lagging replica.

Given the symptoms arrived _together_, my lead hypothesis is below — but I'd still confirm A first because the log check is 30 seconds and definitive.

---

## 2. The "12 seconds" symptom — usual suspects, in likelihood order

1. **The AI provider itself is slow.** Upstream latency from Anthropic, or we're being rate-limited and the SDK is retrying with backoff — retries would turn one 2s call into ~12s. → Check provider status page; check the logs for 429s and retry lines. This is the most common cause and not something we can fix in code, only route around.

2. **The prompt got huge.** If something regressed the memory strategy — say a change made us re-send the full transcript instead of the 6-turn window — then long conversations send massive prompts. That is _slower_ (more tokens) **and** _more forgetful_ (the real fact buried under 40 turns of chatter, or pushed out of the window).

3. **The database.** A missing index, lock contention, or connection-pool exhaustion. `getWillView` fires several queries per turn; under load with a small pool, turns queue. → Check pool wait time and slow-query logs. The indexes in `schema.sql` cover the foreign keys, so this is lower on my list unless traffic spiked.

4. **A slow consumer holding connections.** PDF generation is CPU-bound; a burst of downloads could starve the pool. → Check concurrent request mix.
