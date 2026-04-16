# pdf-api

A PDF processing API powered by [pdfcpu](https://pdfcpu.io), built with [Hono](https://hono.dev) and [Bun](https://bun.sh).

## Setup

```sh
bun install
cp .env.example .env
```

## Development

```sh
bun run dev
```

Open http://localhost:1140

## Routes

| Method | Path | Description |
| ------ | ---- | ----------- |
| `GET` | `/api` | App info |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/pdf` | List available PDF operations and their parameters |
| `POST` | `/api/pdf` | Process a PDF operation (multipart/form-data) |

## PDF operations

Send a `POST` request to `/api/pdf` as `multipart/form-data` with at least a `file` field (the PDF) and an `operation` field.

Send a `GET` to `/api/pdf` for full parameter details.

| Operation | Description | Key parameters |
| --------- | ----------- | -------------- |
| `info` | Get PDF metadata (returns JSON) | `pages` |
| `split` | Split a PDF into multiple files (returns ZIP) | `mode` (span/bookmark/page), `span`, `pages` |
| `merge` | Merge multiple PDFs into one | Upload 2+ files in the `file` field |
| `rotate` | Rotate pages | `rotation` (±90/180/270), `pages` |
| `trim` | Extract selected pages | `pages` |
| `optimize` | Optimize and compress | - |
| `validate` | Validate against PDF spec (returns JSON) | `mode` (strict/relaxed) |
| `resize` | Resize pages | `description` (e.g. `scale:0.5`, `form:A4`) |
| `crop` | Crop pages | `description` (e.g. `[0 0 200 200]`) |
| `encrypt` | Encrypt with password | `opw` (required), `upw`, `mode`, `key`, `perm` |
| `decrypt` | Remove password protection | `upw`, `opw` |
| `collect` | Reorder/duplicate pages | `pages` (e.g. `5,4,3,2,1`) |

### Encrypted input files

Any operation accepts optional `upw` and `opw` form fields to provide passwords for reading an encrypted input PDF.

### Examples

Get PDF info:

```sh
curl -X POST http://localhost:1140/api/pdf \
  -F "operation=info" \
  -F "file=@document.pdf"
```

Rotate all pages 90°:

```sh
curl -X POST http://localhost:1140/api/pdf \
  -F "operation=rotate" \
  -F "rotation=90" \
  -F "file=@document.pdf" \
  -o rotated.pdf
```

Split into single pages:

```sh
curl -X POST http://localhost:1140/api/pdf \
  -F "operation=split" \
  -F "file=@document.pdf" \
  -o pages.zip
```

Merge two PDFs:

```sh
curl -X POST http://localhost:1140/api/pdf \
  -F "operation=merge" \
  -F "file=@first.pdf" \
  -F "file=@second.pdf" \
  -o merged.pdf
```

Trim to pages 1-190:

```sh
curl -X POST http://localhost:1140/api/pdf \
  -F "operation=trim" \
  -F "pages=1-190" \
  -F "file=@document.pdf" \
  -o trimmed.pdf
```

Validate a PDF:

```sh
curl -X POST http://localhost:1140/api/pdf \
  -F "operation=validate" \
  -F "file=@document.pdf"
```

## Environment variables

All variables are optional. Defaults are used when not set.

| Variable | Description | Default |
| -------- | ----------- | ------- |
| `PORT` | Port the API listens on | `1140` |
| `MAX_FILE_SIZE_MB` | Maximum upload file size in MB | `200` |
| `RATE_LIMIT_WINDOW_MS` | Main rate limit window (ms) | `900000` (15 min) |
| `RATE_LIMIT_MAX` | Max requests per main window | `100` |
| `HEALTH_RATE_LIMIT_WINDOW_MS` | Health endpoint rate limit window (ms) | `500` |
| `HEALTH_RATE_LIMIT_MAX` | Max requests per health window | `1` |

## Rate limiting

Rate limiting is handled by [hono-rate-limiter](https://github.com/rhinobase/hono-rate-limiter). Limits are global - they apply to all clients as a single shared bucket, not per-IP.

Two separate limiters are configured:

- **Main** - covers all routes except `/api/health`. Defaults to 100 requests per 15 minutes.
- **Health** - covers `/api/health` only. Defaults to 1 request per 500ms.

## Docker

Commit `bun.lock` for reproducible container builds. If it is missing, the Docker image will still install dependencies, but without `--frozen-lockfile`.

The Docker image includes [pdfcpu](https://pdfcpu.io) and `zip` (for split results).

```sh
docker compose up --build
```
