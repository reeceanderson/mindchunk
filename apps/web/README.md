# Mindchunk web + server

See the [main README](../../README.md) for setup. Day to day:

```bash
npm run dev      # dev server on :3000 (PGlite database in ./data)
npm run build && npm start
npm run lint
```

- `src/lib/ai.ts`: sorting through an OpenAI-compatible endpoint, plus the rule-based fallback
- `src/lib/chunks.ts`: the capture pipeline (save → sort → unfurl → link)
- `src/lib/worker.ts`: the reminder loop and Telegram polling, started from `src/instrumentation.ts`
- `src/components/`: the mind map (`MindMap.tsx`, `mapLayout.ts`, `nodes.tsx`), capture bar, sidebar, detail panel, feed
