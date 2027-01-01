-- Preview-only configuration. No voice sample is stored in D1.
CREATE TABLE IF NOT EXISTS mama_family_voice (
  id TEXT PRIMARY KEY,
  voice_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('attempted','active','failed')),
  provider_code TEXT,
  usage_count INTEGER
);
