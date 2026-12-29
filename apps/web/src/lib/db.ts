import "server-only";

/**
 * A tiny query layer that works with two backends:
 *  - real Postgres (Supabase, Neon, Docker…) when DATABASE_URL is set
 *  - PGlite (Postgres compiled to WASM, stored in ./data) when it isn't,
 *    so `npm run dev` works with zero setup.
 *
 * Every query uses $1, $2… placeholders and returns plain row objects.
 */

type Row = Record<string, unknown>;
type QueryFn = <T extends Row = Row>(text: string, params?: unknown[]) => Promise<T[]>;

const SCHEMA = /* sql */ `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  name text,
  timezone text not null default 'UTC',
  telegram_chat_id text,
  created_at timestamptz not null default now()
);

create table if not exists login_codes (
  email text primary key,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null
);

create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  raw text not null,
  title text,
  summary text,
  kind text not null default 'note',
  tags text[] not null default '{}',
  items jsonb not null default '[]',
  due_at timestamptz,
  remind_status text,
  url text,
  link_title text,
  link_image text,
  source text not null default 'web',
  status text not null default 'processing',
  done boolean not null default false,
  pos_x double precision,
  pos_y double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Added for the calendar (safe to re-run on existing databases).
alter table chunks add column if not exists ends_at timestamptz;
alter table chunks add column if not exists all_day boolean not null default false;
-- Who sorted it last: 'llm', 'rules', or 'user' (edited by hand, so never re-sorted on its own).
alter table chunks add column if not exists sorted_by text;
alter table chunks add column if not exists sorted_at timestamptz;
alter table chunks add column if not exists sort_attempts int not null default 0;
alter table chunks add column if not exists description text;
-- Repeating reminders: 'daily' | 'weekly' | 'monthly' | 'yearly', counted from repeat_from.
alter table chunks add column if not exists repeat text;
alter table chunks add column if not exists repeat_from timestamptz;
-- When it was marked done: done captures wait in the archive for 7 days, then are deleted.
alter table chunks add column if not exists done_at timestamptz;
-- Pictures: uploaded ones (role 'image', listed in chunks.images in order) and saved link
-- previews (role 'link'). A file whose capture is gone, or that was taken off it, is
-- deleted from disk a day after it was uploaded.
alter table chunks add column if not exists images text[] not null default '{}';
create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  chunk_id uuid references chunks(id) on delete set null,
  role text not null default 'image',
  mime text not null,
  ext text not null,
  bytes int not null,
  created_at timestamptz not null default now()
);
create index if not exists files_chunk on files(chunk_id);
-- Subtasks: a card can sit under one other card (one level deep).
alter table chunks add column if not exists parent_id uuid references chunks(id) on delete set null;
-- Your own order for cards in the feed (dragged by importance); unranked ones show first, newest first.
alter table chunks add column if not exists rank double precision;
update chunks set done_at = now() where done and done_at is null;
-- Captures from before sorted_by existed whose only tags are the rules' filler tags were rule-sorted.
update chunks set sorted_by = 'rules' where sorted_by is null and status = 'ready'
  and tags <@ array['inbox','notes','reminders','events','tasks','lists','links','ideas']::text[];

create index if not exists chunks_user_idx on chunks(user_id, created_at desc);
create index if not exists chunks_due_idx on chunks(remind_status, due_at);

create table if not exists chunk_links (
  user_id uuid not null references users(id) on delete cascade,
  a uuid not null references chunks(id) on delete cascade,
  b uuid not null references chunks(id) on delete cascade,
  reason text,
  created_by text not null default 'ai',
  primary key (a, b)
);

create table if not exists telegram_link_codes (
  code text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists push_tokens (
  token text primary key,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists kv (
  key text primary key,
  value text not null
);

-- Where you dragged each tag bubble on the map, so every device shows the same map.
create table if not exists tag_positions (
  user_id uuid not null references users(id) on delete cascade,
  tag text not null,
  x double precision not null,
  y double precision not null,
  primary key (user_id, tag)
);
`;

async function createBackend(): Promise<QueryFn> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(url, { max: 10, onnotice: () => {} });
    await sql.unsafe(SCHEMA);
    return async <T extends Row>(text: string, params: unknown[] = []) =>
      (await sql.unsafe(text, params as never[])) as unknown as T[];
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? "./data/pglite";
  const { mkdirSync } = await import("node:fs");
  mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir);
  await db.exec(SCHEMA);
  return async <T extends Row>(text: string, params: unknown[] = []) =>
    (await db.query<T>(text, params)).rows;
}

// Survive Next.js hot reloads in dev: keep one connection per process.
const globalForDb = globalThis as unknown as { __mindDb?: Promise<QueryFn> };

function backend(): Promise<QueryFn> {
  if (!globalForDb.__mindDb) {
    globalForDb.__mindDb = createBackend().catch((err) => {
      globalForDb.__mindDb = undefined;
      throw err;
    });
  }
  return globalForDb.__mindDb;
}

export async function query<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const q = await backend();
  return q<T>(text, params);
}

export async function queryOne<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
