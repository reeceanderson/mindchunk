/** Mirrors the web server's Chunk shape (apps/web/src/lib/chunks.ts). */
export type Chunk = {
  id: string;
  raw: string;
  title: string | null;
  summary: string | null;
  kind: string;
  tags: string[];
  items: { text: string; done: boolean }[];
  due_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  remind_status: string | null;
  url: string | null;
  link_title: string | null;
  link_image: string | null;
  source: string;
  status: "processing" | "ready" | "failed";
  done: boolean;
  pos_x: number | null;
  pos_y: number | null;
  created_at: string;
  updated_at: string;
};

export type ChunkLink = { a: string; b: string; reason: string | null; created_by: string };

export type User = { id: string; email: string; name: string | null; timezone: string; telegram_chat_id: string | null };
