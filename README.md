# AI-Assisted Will Maker

A working slice of an AI-assisted will-writing product, built for the Lawyered Tech Lead assignment.

A person signs up, chats with an AI interviewer that asks one question at a time, and the system quietly assembles a structured, legally-shaped will behind the scenes. A live preview updates as the conversation goes, validity rules gate completion, and a clean PDF is generated at the end.

**Stack:** NestJS · Next.js · PostgreSQL · TypeScript · Docker Compose · Anthropic Claude

---

## Run it in under 5 minutes

You need Docker + Docker Compose. That is the only hard requirement.

```bash
# 1. Clone, then copy the env template
cp .env.example .env

# 2. Put your AI key in .env  (ONE of these two)
#    ANTHROPIC_API_KEY=sk-ant-...      <-- default provider
#    OPENAI_API_KEY=sk-...             <-- set AI_PROVIDER=openai to use this

# 3. Bring everything up
docker compose up --build
```

That single command starts:

| Service    | URL                   | Notes                              |
| ---------- | --------------------- | ---------------------------------- |
| PostgreSQL | localhost:5432        | schema + sample data auto-loaded   |
| Backend    | http://localhost:3001 | NestJS API, migrations run on boot |
| Frontend   | http://localhost:3000 | Next.js app                        |

Open **http://localhost:3000** and log in with the ready-made demo user:

```
email:    demo@lawyered.test
password: Demo1234!
```

The demo user already owns **one completed will** (downloadable immediately) and you can start a fresh one to exercise the interview.

> **No AI key?** The app still runs. The interview falls back to a deterministic scripted engine
> (`AI_PROVIDER=mock`) so reviewers can see the full flow without spending tokens. The README
> assumes a real key for the genuine experience.

### Running without Docker (optional)

```bash
# Postgres must be running locally and matching .env
cd backend  && npm install && .env && npm run db:setup && npm run start:dev
cd frontend && npm install && npm run dev
```

---

## What is built (Parts 1–7) and what is not

| Part | Item                       | Status                                                                                                               |
| ---- | -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1    | Sign up / log in           | Done — bcrypt hashing, JWT                                                                                           |
| 2    | Database design            | Done — schema + setup script + sample data                                                                           |
| 3    | AI interview               | Done — the core; see DECISIONS.md                                                                                    |
| 4    | Validity rules             | Done — three-state engine (incomplete/error/warn)                                                                    |
| 5    | Will document              | Done — PDF generation, gated on Part 4                                                                               |
| 6    | The screen                 | Done — split chat / live preview                                                                                     |
| 7    | DECISIONS.md + INCIDENT.md | Done — in repo root                                                                                                  |
| 8    | Optional bonus             | Done — build a small test that runs a few sample people through the interview and checks the AI got the facts right. |

---

## Where AI tools helped, and where one got it wrong

I used **Claude** (via the Claude CLI) and provided the PDF to scaffold the NestJS and NextJS code and modules and draft the first version of the system prompt for the interview engine. Then I reviewd and fix some of the functionality and code as per the requirement.

**One thing it got wrong that I caught:** the first draft of the extraction prompt asked the model to return the _entire_ updated will JSON on every turn. In testing this caused the model to occasionally _drop_ previously-collected assets when the user's new message was unrelated to assets — a classic "forgets answers" bug. I changed the contract so the model returns a **patch** (a list of typed operations: `add_asset`, `set_executor`, `update_share`, …) which the backend applies to the stored will. The backend, not the model, is the source of truth. This is described in DECISIONS.md and is directly relevant to the INCIDENT.md scenario.

---

## Repo layout

```
will-maker/
├── docker-compose.yml
├── .env.example
├── DECISIONS.md            # Part 7
├── INCIDENT.md             # Part 7
├── backend/                # NestJS
│   ├── src/
│   │   ├── auth/           # Part 1
│   │   ├── wills/          # Parts 2, 4, 5
│   │   ├── interview/      # Part 3  <-- the heart
│   │   ├── ai/             # provider abstraction (Claude / OpenAI / mock)
│   │   └── database/       # schema.sql + seed
│   └── ...
└── frontend/               # Next.js  (Part 6)
```

## Useful commands

```bash
docker compose up --build      # everything
docker compose down -v         # stop + wipe the database volume
docker compose logs -f backend # tail backend logs

# inside backend/
npm run db:setup               # (re)create schema + seed sample data
npm test                       # unit tests for the validity engine
```
