-- Enquiry pipeline for the Lawgistics Practice Operations Pilot.
--
-- Applied automatically by Netlify Database on deploy, by `npm run dev` locally, and by
-- `npm run db:migrate` against any other Postgres. Never edit this file once it has been deployed:
-- add a new migration instead.

CREATE TABLE enquiries (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference             text NOT NULL UNIQUE,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  -- Bumped on every change, so two people editing the same enquiry cannot silently overwrite each other.
  version               integer NOT NULL DEFAULT 1,

  -- What the person told us.
  name                  text NOT NULL,
  firm_name             text NOT NULL,
  email                 text NOT NULL,
  phone                 text NOT NULL DEFAULT '',
  team_size             text NOT NULL,
  current_tools         text NOT NULL DEFAULT '',
  main_problem          text NOT NULL,
  timing                text NOT NULL,

  -- How it reached us, and the consent recorded at the time.
  source                text NOT NULL DEFAULT 'website'
                        CHECK (source IN ('website', 'existing_relationship', 'referral', 'event', 'outreach', 'other')),
  source_detail         text NOT NULL DEFAULT '',
  consent_at            timestamptz,
  consent_wording       text NOT NULL DEFAULT '',
  privacy_notice_version text NOT NULL DEFAULT '',

  -- Where it stands.
  stage                 text NOT NULL DEFAULT 'new'
                        CHECK (stage IN ('new', 'qualified', 'discovery', 'proposal', 'pilot_agreed', 'active', 'completed', 'closed')),
  stage_changed_at      timestamptz NOT NULL DEFAULT now(),
  -- The furthest point this enquiry ever reached (0 = new ... 6 = completed), kept when it is later closed.
  furthest_rank         integer NOT NULL DEFAULT 0 CHECK (furthest_rank BETWEEN 0 AND 6),
  closed_reason         text NOT NULL DEFAULT '',
  segment               text NOT NULL DEFAULT 'unknown'
                        CHECK (segment IN ('unknown', 'setting_up', 'small_firm', 'other')),
  owner                 text NOT NULL DEFAULT '',
  next_action           text NOT NULL DEFAULT '',
  next_action_on        date,

  -- PROPOSED values only, in sen. Money actually received is recorded in revenue_entries.
  proposal_fee_sen      integer CHECK (proposal_fee_sen IS NULL OR proposal_fee_sen >= 0),
  proposal_monthly_sen  integer CHECK (proposal_monthly_sen IS NULL OR proposal_monthly_sen >= 0),
  proposal_sent_on      date
);

CREATE INDEX enquiries_stage_idx ON enquiries (stage);
CREATE INDEX enquiries_next_action_idx ON enquiries (next_action_on) WHERE next_action_on IS NOT NULL;
CREATE INDEX enquiries_email_idx ON enquiries (lower(email));

-- Everything that happened to an enquiry, in order: notes, stage moves, field edits.
CREATE TABLE enquiry_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  enquiry_id  uuid NOT NULL REFERENCES enquiries (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  actor       text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('created', 'note', 'stage', 'details', 'revenue', 'draft')),
  body        text NOT NULL DEFAULT '',
  from_stage  text,
  to_stage    text
);

CREATE INDEX enquiry_events_enquiry_idx ON enquiry_events (enquiry_id, created_at);

-- Confirmed revenue: money that has actually been received. Entries are voided, never edited or deleted,
-- so the record of what was confirmed and when stays intact.
CREATE TABLE revenue_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id   uuid NOT NULL REFERENCES enquiries (id) ON DELETE RESTRICT,
  received_on  date NOT NULL,
  amount_sen   integer NOT NULL CHECK (amount_sen > 0),
  kind         text NOT NULL CHECK (kind IN ('pilot_fee', 'support_fee', 'other')),
  reference    text NOT NULL DEFAULT '',
  note         text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   text NOT NULL,
  voided_at    timestamptz,
  voided_by    text NOT NULL DEFAULT '',
  void_reason  text NOT NULL DEFAULT ''
);

CREATE INDEX revenue_entries_enquiry_idx ON revenue_entries (enquiry_id);

-- One editable follow-up draft and one editable proposal draft per enquiry. Nothing is ever sent from here.
CREATE TABLE drafts (
  enquiry_id  uuid NOT NULL REFERENCES enquiries (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('follow_up', 'proposal')),
  subject     text NOT NULL DEFAULT '',
  body        text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text NOT NULL,
  PRIMARY KEY (enquiry_id, kind)
);

-- Fixed-window counters for the public form and the sign-in page. Keys are salted hashes, never raw IP addresses.
CREATE TABLE rate_limits (
  bucket        text NOT NULL,
  window_start  timestamptz NOT NULL,
  hits          integer NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, window_start)
);
