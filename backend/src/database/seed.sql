-- =============================================================
--  Sample data (Part 2 requirement + "ready-made demo user")
-- =============================================================
--  Demo login:  demo@lawyered.test / Demo1234!
--  The hash below is bcrypt("Demo1234!", 10).
-- =============================================================

-- Fixed UUIDs so the seed is idempotent and easy to reference.
INSERT INTO users (id, email, password_hash) VALUES
  ('11111111-1111-1111-1111-111111111111',
   'demo@lawyered.test',
   '$2b$10$mIX06NM47/tTKzBbDLciGuY0Qi1dUGoFC6EpcviYeGHqpw9.a8kMK')
ON CONFLICT (id) DO NOTHING;

-- ---- Will A: a fully completed will, downloadable immediately ----
INSERT INTO wills
  (id, user_id, full_name, age, address, sound_mind, has_minor_kids,
   sign_date, sign_place, status)
VALUES
  ('22222222-2222-2222-2222-222222222222',
   '11111111-1111-1111-1111-111111111111',
   'Anil Kumar Sharma', 58, '14 Rose Lane, Koregaon Park, Pune 411001',
   TRUE, FALSE, '2026-05-20', 'Pune', 'completed')
ON CONFLICT (id) DO NOTHING;

INSERT INTO beneficiaries (id, will_id, name, relationship) VALUES
  ('b0000001-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-222222222222', 'Priya Sharma', 'daughter'),
  ('b0000002-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-222222222222', 'Rohan Sharma', 'son')
ON CONFLICT (id) DO NOTHING;

INSERT INTO assets (id, will_id, asset_type, description, est_value) VALUES
  ('a0000001-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-222222222222',
   'property', 'Residential house at 14 Rose Lane, Pune', 9000000.00),
  ('a0000002-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-222222222222',
   'bank_account', 'HDFC Bank savings account', 3000000.00)
ON CONFLICT (id) DO NOTHING;

-- House: 60% daughter, 40% son  -> sums to 100
-- Bank:  50% / 50%              -> sums to 100
INSERT INTO shares (id, asset_id, beneficiary_id, percentage) VALUES
  ('50000001-0000-0000-0000-000000000001',
   'a0000001-0000-0000-0000-000000000001',
   'b0000001-0000-0000-0000-000000000001', 60.00),
  ('50000002-0000-0000-0000-000000000002',
   'a0000001-0000-0000-0000-000000000001',
   'b0000002-0000-0000-0000-000000000002', 40.00),
  ('50000003-0000-0000-0000-000000000003',
   'a0000002-0000-0000-0000-000000000002',
   'b0000001-0000-0000-0000-000000000001', 50.00),
  ('50000004-0000-0000-0000-000000000004',
   'a0000002-0000-0000-0000-000000000002',
   'b0000002-0000-0000-0000-000000000002', 50.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO executors (will_id, name, relationship) VALUES
  ('22222222-2222-2222-2222-222222222222', 'Suresh Mehta', 'brother-in-law')
ON CONFLICT (will_id) DO NOTHING;

INSERT INTO witnesses (id, will_id, name, address) VALUES
  ('70000001-0000-0000-0000-000000000001',
   '22222222-2222-2222-2222-222222222222',
   'Deepak Joshi', '8 MG Road, Pune'),
  ('70000002-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-222222222222',
   'Kavita Rao', '22 FC Road, Pune')
ON CONFLICT (id) DO NOTHING;

INSERT INTO interview_state (will_id, summary, current_topic) VALUES
  ('22222222-2222-2222-2222-222222222222',
   'Testator Anil Kumar Sharma, 58, of Pune. Two assets (house, bank account) split between daughter Priya and son Rohan. Executor Suresh Mehta. Two witnesses recorded. Will complete.',
   'done')
ON CONFLICT (will_id) DO NOTHING;

-- ---- Will B: an empty draft, so reviewers can run the interview ----
INSERT INTO wills (id, user_id, status) VALUES
  ('33333333-3333-3333-3333-333333333333',
   '11111111-1111-1111-1111-111111111111', 'draft')
ON CONFLICT (id) DO NOTHING;

INSERT INTO interview_state (will_id) VALUES
  ('33333333-3333-3333-3333-333333333333')
ON CONFLICT (will_id) DO NOTHING;
