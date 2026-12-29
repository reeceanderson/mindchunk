# Mindchunk

Text it, forget it, find it. Send yourself a thought, a link, a list or "remind me…", and it is sorted by AI and placed on a living mind map.

```
 Capture                    Server (Next.js, your home server)              You browse
 ─────────                  ──────────────────────────────────              ──────────
 Web quick-add  ─┐          ┌─ save raw text instantly                      Web: mind map
 Telegram bot   ─┼─► API ──►├─ AI sort via OpenAI-compatible endpoint ──►   + feed + calendar
 Expo app       ─┘          │   (kind, title, tags, list items, links)      Expo app: capture,
                            ├─ chrono resolves "friday 7-9pm" in your TZ      map, upcoming
                            ├─ link previews (title + image)
                            └─ reminder worker → Telegram + push notification
```

| Folder | What it is |
| --- | --- |
| [`apps/web`](apps/web) | The server and web app: Next.js 16, React Flow mind map, Motion animations, Postgres or built-in PGlite |
| [`apps/mobile`](apps/mobile) | The phone app: Expo SDK 58, built in the cloud with EAS, so you need no Mac |

## Run it locally

```bash
cd apps/web
npm install
npm run dev            # http://localhost:3000
```

No setup is needed. The database is PGlite (Postgres in WASM), stored in `apps/web/data/`. Sign-in codes print in the terminal until you add an email key. Without an LLM endpoint, captures are sorted by built-in rules.

## AI sorting with your own endpoint

Sorting goes to any **OpenAI-compatible** `/v1/chat/completions` endpoint: your freellmapi aggregator, LiteLLM, Ollama, LM Studio, vLLM, OpenRouter and so on. Set these in `apps/web/.env` (copy `.env.example`):

```bash
LLM_BASE_URL=http://192.168.1.10:8080/v1   # the aggregator's base URL, ending in /v1
LLM_API_KEY=                               # if it wants one
LLM_MODEL=auto                             # whatever model name it expects
LLM_JSON_MODE=false                        # true sends response_format json_object
```

Free and aggregated models vary a lot, so the server makes every step tolerant:

- The prompt asks for one JSON object. The reply is cleaned up (code fences, `<think>` blocks, chatter around it), then the first balanced `{…}` is parsed and checked with zod.
- The model never does date arithmetic. It copies the time phrase ("next friday at 3"), and [chrono](https://github.com/wanasit/chrono) resolves it in your time zone.
- If the endpoint is down, slow (`LLM_TIMEOUT_MS`) or replies with junk, the capture is still sorted by the rule-based sorter, and nothing is lost.
- The model sees your existing tags and recent titles, so it reuses tags (which keeps clusters on the map together) and suggests links between related chunks.

## Run it on your home server

```bash
cp apps/web/.env.example .env      # set LLM_*, ALLOWED_EMAILS, TELEGRAM_BOT_TOKEN, UPDATER_TOKEN…
docker login ghcr.io               # once; see "Updates" below
docker compose up -d               # http://<server>:3000
```

Data lives in `./data`; back up that folder.

**HTTPS with nginx in the same stack:** put your certificate and key in `deploy/certs/mindchunk.crt` and `deploy/certs/mindchunk.key`, set `server_name` in `deploy/nginx.conf`, then run `docker compose --profile proxy up -d`. To use an nginx you already run instead, copy `deploy/nginx.conf` into it and point `proxy_pass` at port 3000. Either way, nginx must send `X-Forwarded-Proto`: the app uses it to mark the sign-in cookie HTTPS-only. Over plain `http://` the cookie is left without that flag so LAN sign-in still works. `COOKIE_SECURE=true|false` overrides the guess.

If the aggregator runs on the same machine, use `LLM_BASE_URL=http://host.docker.internal:<port>/v1`. Without Docker: `cd apps/web && npm ci && npm run build && npm start`.

**Reaching it from your phone away from home:** the simplest safe route is [Tailscale](https://tailscale.com) on the server and the phone, plus `tailscale serve 3000`, which gives you an HTTPS address. A Cloudflare Tunnel works too. Avoid opening port 3000 on your router. Set `ALLOWED_EMAILS` so only you can sign in.

## Updates

Every push to `main` builds a new image in GitHub Actions (`.github/workflows/image.yml`) and pushes it to `ghcr.io/reeceanderson/mindchunk`, tagged `latest` and `sha-<commit>`. The server pulls it from there; GitHub never has to reach your network. The image knows which commit it was built from, so **Settings → Version** shows what's running.

**One-time setup on the server.** The repo is private, so its image is too, and the server needs a read-only login:

1. On GitHub: your avatar → **Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (classic)**. Give it a name like "mindchunk server", pick an expiry, and tick **only `read:packages`**. Copy the token.
2. On the server, in the Mindchunk folder, as the user that runs `docker compose` (root, if you use `sudo docker compose`):
   ```bash
   echo '<the token>' | docker login ghcr.io -u <your GitHub username> --password-stdin
   ```
   This saves it in `~/.docker/config.json`. Do it before the first `docker compose up`: the updater mounts that folder and won't start without it. If the login lives somewhere else, set `DOCKER_CONFIG_DIR` in `.env`.
3. Put a random `UPDATER_TOKEN` in `.env` (`openssl rand -hex 32`), then `docker compose up -d`.

**Updating with the button.** The app checks for a new image when it loads and every 30 minutes; a dot on the Settings gear means one is ready. Settings → Version shows its commit message and an **Update** button. Pressing it pulls the image and restarts the app (your data in `./data` stays put); the page reloads by itself when the new version answers. The work is done by a small `updater` service in `docker-compose.yml`. It is the only container with the Docker socket, publishes no port, answers only requests carrying `UPDATER_TOKEN`, and only ever runs `docker pull` and `docker compose pull web` / `up -d web` on this project. `docker compose logs updater` shows what it did.

**Updating by itself.** Set `AUTO_UPDATE=true` in `.env`. The updater then checks every `AUTO_UPDATE_EVERY_MINUTES` (30) and installs a new version only between `AUTO_UPDATE_HOURS` (`3-5` means 03:00 to 05:00; `23-2` wraps past midnight), in the time zone `TZ` (UTC if unset). Run `docker compose up -d` after changing `.env`.

**By hand.** `docker compose pull web && docker compose up -d web`. Or, to build from this checkout instead of using the image: `git pull && docker compose up -d --build`. Without `UPDATER_TOKEN`, Settings shows the `git pull` way instead of the button.

**Rolling back.** Find the build you want on the repo's **Packages** page (or in the Actions log): each has a `sha-<commit>` tag. Pin it in `.env` and restart the app:

```bash
MINDCHUNK_IMAGE=ghcr.io/reeceanderson/mindchunk:sha-abc1234
docker compose up -d web
```

While pinned, the app reports itself up to date. Delete the line and run `docker compose pull web && docker compose up -d web` to follow `latest` again. Database changes are applied by the app on startup, so check that an older build still copes with your data before you roll back far; a backup of `./data` first is the safe move.

## Telegram capture bot

1. Message [@BotFather](https://t.me/BotFather), run `/newbot`, and put the token in `TELEGRAM_BOT_TOKEN`.
2. In the web app, open **Settings → Connect Telegram** and press **Start** in Telegram.
3. Text the bot anything. It replies with how it filed the capture ("⏰ Reminder · Call the dentist · I'll remind you Fri 09:00") and sends reminders when they're due.

`TELEGRAM_MODE=polling` (the default) needs no public URL, which suits a home server. `webhook` mode is for public hosting (`/api/telegram/webhook` + `TELEGRAM_WEBHOOK_SECRET`).

## The phone app, without a Mac

See [`apps/mobile/README.md`](apps/mobile/README.md). In short:

- **Try it today on your iPhone:** `cd apps/mobile && npm install && npx expo start`, then scan the QR code with the camera (it opens in Expo Go). This works from Windows or Linux.
- **Real installable builds:** `npx eas-cli@latest build -p ios` (or `-p android`) builds in Expo's cloud. iOS needs an Apple Developer account ($99/yr) to install outside Expo Go (TestFlight or ad-hoc). Android can be a plain APK.

## Calendar

Anything with a time lands on the **Plan** view (sidebar → Plan), next to the map and the feed.

- **Events** are a kind of their own. "dinner with Sam friday 7-9pm" is filed as an event from 7 to 9 pm; "dentist on the 21st" (a day with no time) becomes an all-day item.
- **Week view** is a time grid: drag a block to move it (15-minute snaps, with a preview of where it will land), drag its bottom edge to change the end, drop it on the "all day" row to make it all-day. Click an empty slot to add something at that time; it is still sorted by AI, but keeps the time you clicked.
- **Month view** shows the whole month; drag an item to another day and it keeps its time of day. "+N more" opens that week.
- **Unscheduled** (the tray on the right, on wide screens) lists everything without a time. Drag one onto the calendar to plan it; drop a calendar item on the tray to take its time away.
- The detail panel's **When** field sets the start, an end time, or all day. Moving the start keeps an event's length. Moving something into the future arms its reminder again; moving it into the past doesn't send one.
- On a phone-width screen the week view shows three days at a time.

In the phone app, **Upcoming** has a two-week strip (a dot per busy day; tap a day to see only that day), and the detail sheet has date and time pickers.

## API

Every endpoint takes the web cookie or `Authorization: Bearer <token>` (the token comes from `/api/auth/verify`).

| Method | Path | |
| --- | --- | --- |
| POST | `/api/auth/request` `{email}` | Emails a 6-digit code |
| POST | `/api/auth/verify` `{email, code}` | Returns `{token, user}` and sets the cookie |
| GET / POST | `/api/chunks` `{text, due_at?, ends_at?, all_day?}` | List everything / capture (sorted in the background). A given time is kept unless the text names another |
| GET / PATCH / DELETE | `/api/chunks/:id` | Read, edit (`title`, `kind`, `tags`, `items`, `due_at`, `ends_at`, `all_day`, `done`, `resort: true`…), delete |
| POST | `/api/links` `{a, b, connected}` | Connect two chunks by hand |
| GET / PATCH | `/api/me` | Profile, features; set `timezone` |
| GET / POST | `/api/version` | Running version and whether a newer image exists (`?refresh=1` skips the 5-minute cache) / start an update |
| POST | `/api/push-tokens` `{token}` | Register an Expo push token |
| GET | `/api/cron/reminders` | For serverless hosts only; needs `CRON_SECRET` |

So a shortcut, script or anything else can capture: `curl -H "Authorization: Bearer $T" -d '{"text":"…"}' -H 'content-type: application/json' https://…/api/chunks`.

## What's next

Following the build order from the planning board, these are done: 1 (web + sign-in), 2 (Telegram), 3 (AI sorting + reminders), 4 (mind map) and most of 5 (Expo app). Still open:

- **Share sheet** in the Expo app (needs a config plugin such as `expo-share-intent` and a development build)
- **Voice notes and photos** from Telegram (transcribe through your aggregator if it serves a Whisper-style endpoint)
- **Search by meaning**: pgvector + an embeddings endpoint (add a `vector` column to `chunks`; PGlite supports pgvector too)
- **More inputs**: email forwarding, a Chrome extension, WhatsApp/SMS
- A proper app icon and splash (both are still Expo's defaults)
- **Calendar sync**: an iCal feed (`/api/calendar.ics?token=…`) so the plan shows up in Google/Apple Calendar, or two-way CalDAV
- Ideas from dashboard-style "second brain" layouts that would fit: a **Today** page (this week's tasks, today's events, habits), **habits** with streaks, monthly **goals** that chunks can link to, a **focus timer** on a task, and **reading / watching** lists built from captured links
