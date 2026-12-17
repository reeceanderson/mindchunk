export function firstUrlClient(text: string): string | null {
  return text.match(/https?:\/\/[^\s<>"')]+/i)?.[0] ?? null;
}
