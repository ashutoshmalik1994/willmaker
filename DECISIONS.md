# DECISIONS.md

Six decisions that shaped this build. For each: the choice, the alternatives
I weighed, and why I landed where I did.

---

## 1. The validity engine is one pure function

**Choice.** `validity.ts` exports a single pure `validateWill(will)` → `ValidityReport`. No database, no NestJS, no I/O. It is called by the service layer at the completion gate and by the controller before PDF generation.

**Alternatives considered.** (a) Database constraints / triggers for the rules. (b) Scattering the checks across controllers as they come up.

**Why a pure function won.** The brief explicitly cares _where_ these checks live and whether the three states stay separate. A single pure function gives exactly one place to read all the rules, makes the three-state model (`incomplete` / `error` / `warning`) impossible to blur, and is trivially unit-testable — see `validity.spec.ts`, 6 tests, no mocks. DB constraints were rejected because "shares must total 100%" must be _allowed to be violated_ on a half-finished draft; a hard constraint would block saving progress, which Part 2 explicitly forbids. The rule belongs in a _gate_, not a _constraint_.

---

## 2. Three states are modelled as data, not booleans

**Choice.** Every issue carries an explicit `level: 'incomplete' | 'error' | 'warning'`. `canComplete` is derived (`no incomplete && no error`). A warning never blocks completion.

**Alternative considered.** A boolean `isValid` plus a separate `warnings[]` list.

**Why this won.** The brief draws a sharp line between "not finished yet," "has a real problem," and "just a warning." A boolean collapses the first two — a user with an unfinished will and a user with a genuine error would see the same "invalid," which is confusing and wrong. Modelling the level as data lets the UI render each tier differently (grey "still needed," red "problem," amber "warning") and lets the completion gate reason precisely. The witness- who-is-also-a-beneficiary check is the canonical `warning`: surfaced clearly, but the user can still finish and download.

---

## 3. Plain SQL with a thin repository, not an ORM

**Choice.** A single `pg` connection pool and a hand-written `WillsRepository`. No TypeORM / Prisma.

**Alternative considered.** An ORM with entity classes and migrations.

**Why plain SQL won.** The interesting part of this schema is the asset → share → beneficiary join and the per-asset "sum to 100%" query. With SQL those are explicit and a reviewer can see exactly what runs. An ORM would hide the one query that actually matters behind lazy-loading and relation decorators. The repository pattern still keeps SQL out of the services and controllers, so the boundary is clean. For a schema this size, an ORM's migration tooling is overhead I don't need — `schema.sql` + `setup.ts` is enough and starts faster in Docker.

Honest trade-off: no automatic migrations. For a real product past the MVP I would adopt a migration tool; for this slice, a single idempotent schema file is the right amount of machinery.
