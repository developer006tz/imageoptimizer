# Media Optimizer

A local-first web app for compressing videos and images to the smallest size that still looks right.
Upload, choose the versions you want, preview them next to the original, download, open in Finder,
delete. Everything you see in the browser maps to real files on disk.

- **Videos**: AV1 (`.webm`, smallest) and H.264 (`.mp4`, plays everywhere) at 1080p, 720p and 480p
- **Images**: WebP and AVIF at 1900, 1600, 960 and 480 px wide
- Never upscales. Phone videos and photos keep their orientation. GPS and device metadata are stripped.

## Requirements

- Node.js 22+
- `ffmpeg` and `ffprobe` with `libsvtav1`, `libx264` and `libopus` (Homebrew's `ffmpeg` has all three)

## Run it

```bash
npm install
npm run local      # builds the UI, then serves everything at http://127.0.0.1:4317
```

While working on the code:

```bash
npm run dev        # API on :4317 + Vite with hot reload on http://localhost:5173
```

## How it works

```
browser ──upload (XHR, progress)──▶ server ──▶ data/app/media/<kind>s/<name>-<id>/original.ext
   ▲                                   │            probe + poster/thumbnail → SQLite row
   │                                   ▼
   │                              job queue (SQLite)
   │                                   │  one video encode at a time (ffmpeg uses every core),
   │                                   │  two image encodes at a time
   │                                   ▼
   └────── live events (SSE) ◀── progress, done, failed, deleted
```

- **The server is the source of truth.** The UI never polls: every change (upload analyzed, encode
  progress, version finished, file deleted) is pushed to every open tab. After a reconnect the UI
  reloads a fresh snapshot, so nothing is missed.
- **Interrupted work resumes.** Stop the server mid-encode and the job goes back to the queue on the
  next start. Half-written files (`*.part`) are never shown as finished.
- **Deleting really deletes.** Deleting a version removes its file; deleting an item removes its whole
  folder (original + versions). Running encodes are stopped first.
- **Files deleted outside the app** are detected on startup and marked failed, so you can regenerate them.

## Project layout

```
engine/     encoding (ffmpeg / sharp): shared by the web app and the CLI
server/     Express API, SQLite (better-sqlite3), job queue, live events
web/        React + Vite + Tailwind UI
cli/        command-line versions (watch a folder, no UI)
data/       everything the app stores; not in git
  app/        web app: app.db + media/
  cli/        CLI input/output folders
```

## Settings

All optional, as environment variables:

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `4317` | HTTP port |
| `HOST` | `127.0.0.1` (`0.0.0.0` in production) | Interface to listen on |
| `DATA_DIR` | `./data/app` | Where the database and media live |
| `APP_PASSWORD` | unset | When set, the whole app asks for this password (any username) |
| `ALLOW_REVEAL` | `true` locally, `false` in production | "Show in folder" buttons |
| `MAX_UPLOAD_MB` | `20480` | Largest accepted upload |
| `VIDEO_CONCURRENCY` | `1` | Videos encoded at the same time |
| `IMAGE_CONCURRENCY` | `2` | Images encoded at the same time |
| `AV1_PRESET` | `5` | SVT-AV1 speed: lower = smaller files, slower |
| `H264_PRESET` | `slow` | x264 speed preset |

Quality settings (CRF per resolution, image quality and size caps) live at the top of
`engine/video.js` and `engine/image.js`.

## Deploying online

```bash
npm ci && npm run build
APP_PASSWORD='something-long' DATA_DIR=/var/lib/media-optimizer npm start
```

- Set `APP_PASSWORD`: without it anyone with the URL can upload and delete.
- "Show in folder" is turned off automatically in production.
- Behind nginx, allow big uploads and don't buffer the live events:
  `client_max_body_size 20g;` and `proxy_buffering off;` on the `/api/events` location.
- Encoding is CPU-heavy: AV1 1080p runs at a fraction of real time on small servers.

## Command line

The original folder-watching scripts still work and use the same engine:

```bash
npm run cli:video            # data/cli/videos/input  → data/cli/videos/output
npm run cli:video -- --once  # process and exit
npm run cli:image            # data/cli/images/input  → data/cli/images/output
```
