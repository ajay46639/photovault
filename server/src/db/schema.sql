-- Run this once in your Neon SQL Editor (Phase 1)

CREATE TABLE IF NOT EXISTS accounts (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  refresh_token TEXT NOT NULL,
  vault_folder_id VARCHAR(255),
  used_bytes BIGINT DEFAULT 0,
  total_bytes BIGINT DEFAULT 16106127360, -- 15 GB default
  is_active_target BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS media_items (
  id SERIAL PRIMARY KEY,
  sha256_hash VARCHAR(64) UNIQUE NOT NULL,
  filename VARCHAR(512) NOT NULL,
  mime_type VARCHAR(128) NOT NULL,
  size_bytes BIGINT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  drive_file_id VARCHAR(255) NOT NULL,
  thumbnail_link TEXT,
  web_content_link TEXT,
  taken_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_hash ON media_items(sha256_hash);
CREATE INDEX IF NOT EXISTS idx_media_account ON media_items(account_id);
