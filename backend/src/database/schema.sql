-- =============================================================
--  AI-Assisted Will Maker -- database schema (Part 2)
-- =============================================================
--  Design notes (the reasoning behind the shape):
--
--  * A will is saveable while half-finished. Every child table is
--    optional and nullable where it can be; `wills.status` tracks
--    lifecycle, not the presence of data.
--
--  * The asset -> share -> beneficiary chain is the crux. A `share`
--    is the join row: it says "beneficiary B gets X% of asset A".
--    Shares hang off assets (not beneficiaries) because the Part 4
--    rule "each asset's shares sum to 100%" is naturally an
--    asset-scoped query. A beneficiary with no share yet is still
--    valid (half-done will).
--
--  * Percentages are stored as NUMERIC(5,2) -- exact, no float drift,
--    so SUM(...) = 100.00 comparisons are reliable.
--
--  * One executor and (optional) one guardian per will -> kept as
--    columns / a 1:1 table rather than generic "people". Witnesses
--    and beneficiaries are many, so they are their own tables.
-- =============================================================

DROP TABLE IF EXISTS witnesses        CASCADE;
DROP TABLE IF EXISTS shares            CASCADE;
DROP TABLE IF EXISTS assets            CASCADE;
DROP TABLE IF EXISTS beneficiaries     CASCADE;
DROP TABLE IF EXISTS guardians         CASCADE;
DROP TABLE IF EXISTS executors         CASCADE;
DROP TABLE IF EXISTS conversation_turns CASCADE;
DROP TABLE IF EXISTS interview_state   CASCADE;
DROP TABLE IF EXISTS wills             CASCADE;
DROP TABLE IF EXISTS users             CASCADE;

-- ---------------------------------------------------------------
-- users (Part 1)
-- ---------------------------------------------------------------
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,        -- bcrypt; never the raw password
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------
-- wills -- one per "will document"; a user can own several
-- ---------------------------------------------------------------
CREATE TABLE wills (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- testator (the person). Nullable: the will starts empty.
  full_name      TEXT,
  age            INTEGER CHECK (age IS NULL OR age >= 18),
  address        TEXT,
  sound_mind     BOOLEAN NOT NULL DEFAULT TRUE,
  has_minor_kids BOOLEAN NOT NULL DEFAULT FALSE,  -- drives the guardian rule

  -- fixed legal lines (defaults provided, editable)
  revocation_text TEXT NOT NULL DEFAULT
    'I hereby revoke all wills and codicils previously made by me.',

  -- signature section
  sign_date      DATE,
  sign_place     TEXT,

  -- lifecycle: 'draft' = still being built, 'completed' = passed Part 4
  status         TEXT NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'completed')),

  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wills_user ON wills(user_id);

-- ---------------------------------------------------------------
-- beneficiaries -- the people who inherit
-- ---------------------------------------------------------------
CREATE TABLE beneficiaries (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  will_id      UUID NOT NULL REFERENCES wills(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  relationship TEXT,            -- "son", "wife", "friend" ...
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_beneficiaries_will ON beneficiaries(will_id);

-- ---------------------------------------------------------------
-- assets -- things the testator owns
-- ---------------------------------------------------------------
CREATE TABLE assets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  will_id     UUID NOT NULL REFERENCES wills(id) ON DELETE CASCADE,
  -- 'bank_account' | 'property' | 'vehicle' | 'jewellery' | 'other'
  asset_type  TEXT NOT NULL DEFAULT 'other',
  description TEXT NOT NULL,         -- "House in Pune", "HDFC savings a/c"
  est_value   NUMERIC(14,2),        -- optional rupee value
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_assets_will ON assets(will_id);

-- ---------------------------------------------------------------
-- shares -- THE join: who gets what slice of which asset
-- ---------------------------------------------------------------
CREATE TABLE shares (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id        UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  beneficiary_id  UUID NOT NULL REFERENCES beneficiaries(id) ON DELETE CASCADE,
  percentage      NUMERIC(5,2) NOT NULL
                  CHECK (percentage > 0 AND percentage <= 100),
  -- a beneficiary cannot appear twice on the same asset
  UNIQUE (asset_id, beneficiary_id)
);
CREATE INDEX idx_shares_asset       ON shares(asset_id);
CREATE INDEX idx_shares_beneficiary ON shares(beneficiary_id);

-- ---------------------------------------------------------------
-- executors -- exactly one trusted person carries out the will.
--  Modelled as its own table (1:1 with will) so it can be absent
--  on a half-done will without nullable columns sprawling on `wills`.
-- ---------------------------------------------------------------
CREATE TABLE executors (
  will_id      UUID PRIMARY KEY REFERENCES wills(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  relationship TEXT
);

-- ---------------------------------------------------------------
-- guardians -- required only when has_minor_kids = true. 1:1 with will.
-- ---------------------------------------------------------------
CREATE TABLE guardians (
  will_id      UUID PRIMARY KEY REFERENCES wills(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  relationship TEXT
);

-- ---------------------------------------------------------------
-- witnesses -- at least two needed before completion
-- ---------------------------------------------------------------
CREATE TABLE witnesses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  will_id    UUID NOT NULL REFERENCES wills(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  address    TEXT
);
CREATE INDEX idx_witnesses_will ON witnesses(will_id);

-- ---------------------------------------------------------------
-- interview_state -- the AI's "tidy memory" (see DECISIONS.md).
--  We persist a running SUMMARY of the conversation rather than
--  relying on re-sending every message. 1:1 with will.
-- ---------------------------------------------------------------
CREATE TABLE interview_state (
  will_id      UUID PRIMARY KEY REFERENCES wills(id) ON DELETE CASCADE,
  summary      TEXT NOT NULL DEFAULT '',   -- rolling natural-language summary
  -- next topic the interviewer should pursue; helps the model stay on track
  current_topic TEXT NOT NULL DEFAULT 'testator',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------
-- conversation_turns -- full transcript, kept for audit / preview.
--  NOTE: we do NOT blindly resend all of these to the model.
--  Only the last few raw turns + the summary go in the prompt.
-- ---------------------------------------------------------------
CREATE TABLE conversation_turns (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  will_id    UUID NOT NULL REFERENCES wills(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_turns_will ON conversation_turns(will_id, created_at);
