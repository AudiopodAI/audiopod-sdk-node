# Changelog

## 2.15.0 — 2026-12-18

### Added — speaker extraction (PLAT-4799)

- `speaker.extract({ file or url, numSpeakers, minSpeakers, maxSpeakers,
  overlapMode })` splits a recording into one audio file per speaker.
  `overlapMode` is `"separate"`, `"duplicate"` or `"exclusive"`. Anything you
  leave out is not sent. `speaker.waitForCompletion(job.id)` returns the job
  with `result.speakers[].download_url`.

### Fixed

- A failed speaker job now throws with the server's reason instead of
  "Unknown error".
- CLI: `audiopod transcribe` and `audiopod stems` sent a local path as if it
  were a URL; they now upload the file.
- CLI: `audiopod transcribe` ignored `--format` and `--out`. It now waits and
  prints or saves the transcript as `text` (default), `srt`, `vtt` or `json`.
- CLI: `audiopod stems --mode sixteen` ran 4 stems. It now runs 16, and an
  unknown mode is an error.
- CLI: `audiopod tts --out` and `audiopod music --out` polled a job id of
  `undefined`.

### Removed

- CLI: `audiopod jobs`. It called `/api/v1/jobs/{id}`, which the API does not
  serve. Use the resource's `get(id)` instead.

## 2.14.0 — 2026-12-14

### Changed — safer requests and polling (PLAT-4805)

- Separate timeouts: `connectTimeout` (new, default 10 s) for opening the
  connection; `timeout` (default 60 s) is now the read timeout.
- Every POST now carries an `Idempotency-Key` header (a UUID4 per call, reused
  on that call's retries). Music submits (`create`, `generate`, `simple`,
  `cover`, `reference`, `extractStem`, `compose`, `recordScore`, `generateV3`,
  `reviseScore`) take `idempotencyKey` to pass your own, so a retry after a lost response returns the original job instead
  of charging for a second one.
- Retries (new; `maxRetries` was accepted but unused): connection errors,
  timeouts and 502/503/504 are retried at most twice (about 1 s, then 3 s,
  with jitter). GETs always; JSON POSTs only on routes that dedupe on the key
  (music today); uploads never. A 4xx is never retried. `maxRetries: 0` turns
  retries off.
- Wait helpers sleep the server's `poll_after_seconds` when the status response
  has it, else the old interval; the music waits keep polling through a
  network blip or 502/503/504 instead of failing. `MusicJob` and `MusicV3Job`
  gain optional `poll_after_seconds` and `estimated_completion_at`.

### Fixed

- `stems.get(id)` called `GET /api/v1/stem-extraction/jobs/{id}`, which the
  API does not serve; it now uses the status route (same as `stems.status`).

### Deprecated

- `client.video` called `/api/v2/video`, which the API does not serve, so every
  call 404ed. Its methods now reject with an `AudioPodError` saying so.

## 2.13.0 — 2026-12-09

### Added — TTS engine choice (WEB-1388)

- `voice.speak({ engine, style, instructions })` — pick the
  engine per request (`"audiosonic"` for AudioSonic, `"gemini_tts"` for
  Gemini TTS, `"openai_tts"` for OpenAI TTS). Omit `engine` to use the voice's
  own engine; a voice the engine cannot speak with is a 422. `style` (at most
  500 characters) and `instructions` (at most 1,000 characters) apply only to
  engines that list those params and are ignored on the others.
- `voice.listTtsEngines()` — the engines available now (`default_engine`
  and `engines`, each with `id`, `label`, `languages` and `params`).
- `voice.list({ engine })` — keep only the voices that engine can speak
  with.

### Changed

- Music: `audiomusic-v1.5` is retired from the `ModelVersion` type; use
  `audiomusic-v2` (PLAT-4776).
- README links the public example repos (PLAT-4047).

### Podcast episodes: stereo master and busy responses (WEB-1370)

- Every podcast episode, API included, is now a mastered stereo file at -16
  LUFS: MP3 192 kbps plus WAV (was mono, MP3 128 kbps).
- While a paid step is running for a project, paid podcast requests and
  outline/transcript saves return 409 with `Retry-After`; nothing is charged.
- Projects report `master_pending` and `master_update_failed` while the
  episode is re-mastered after a single-line re-voice.
- No SDK code change.

## 2.12.0 — 2026-10-16

### Added — sentence-level re-narration (PLAT-3970)

When you edit a paragraph that is already narrated, AudioPod re-narrates only
the sentences you changed when the edit is small (otherwise the whole passage)
and bills only the changed sentences' characters. A passage's first
regeneration is free, and if a sentence-level take does not blend in, the whole
passage is re-narrated at no extra charge beyond the quote.

- `narrateParagraph(id, pid, { mode })` — `'auto'` (server default) narrates
  only the changed sentences when the edit is small, otherwise the whole
  passage; `'sentence'` requires it (409 `sentence_mode_unavailable` with a
  `reason` when not possible); `'passage'` always narrates the whole passage.
- `batchNarrate(id, { mode })` — `'auto'` or `'passage'`. The response adds
  `skipped_no_audible_change` (and types `skipped_needs_review`).
- `costEstimate(id, { chapterId, paragraphId, mode })` — new optional filters
  and `mode` (`'auto'` or `'passage'`).
- An edit with no audible change (quote marks, spacing) returns
  `status: 'skipped'` with `billing.reason === 'no_audible_change'`, no charge;
  `task_id` is then `null`.
- `billing` gains `mode`, `billed_chars`, `passage_chars`,
  `changed_sentences`, `reason`, `skipped`. New exported types:
  `NarrationMode`, `BatchNarrationMode`, `CostEstimateParams`,
  `AudiobookParagraphTake` (`kind`, `base_take_id`, `changed_ranges`) and
  `AudiobookSentenceEditsBreakdown` (`breakdown.sentence_edits` on the
  project cost).
- `getCost(projectId)` — new: `GET /audiobook/projects/{id}/cost`, the book's
  actual cost (`totals`, `breakdown`, `chapters`, `partial`, `notes`, `as_of`),
  typed as `AudiobookProjectCost`.
- Invalid `mode` values throw before any request.

### Tests — object `detail` errors show `detail.message` (PLAT-3961)

`APIError` already reads `detail.message` when the API returns a structured
error; a regression test now pins it (no `[object Object]`).

## 2.11.0 — 2026-10-14

### Added — `voice.create({ ..., waitForReady: true })` (PLAT-3976)

A new clone is `PENDING` while it processes, and speech with it fails until it
is `COMPLETED`. `voice.create` now takes `waitForReady` (default `false`),
`timeout` and `pollInterval` (milliseconds) and polls the voice status until it
is usable; a failed or cancelled clone, or a timeout, throws `AudioPodError`
with the reason. The poll is also public as `client.voice.waitForReady(voiceOrId)`.
`audiopod clone` now waits too. `Voice` gains optional `uuid`, `status` and
`error_message`.

### Changed — 401 and 402 errors say how to fix them

`AuthenticationError` now says to set `AUDIOPOD_API_KEY` and where to create a
key. `InsufficientBalanceError` explains that API-key calls are paid from the
prepaid API wallet first and then the account's credits, and how to top up
either, and now reads the server's message and `requiredCents` /
`availableCents` from the nested `detail` object (the message used to be
`[object Object]` and the amounts `undefined`). Error classes are unchanged.
`AGENTS.md` ships in the package.

### Fixed — `denoiser.denoise({ url })` sends a form (PLAT-3976)

A URL denoise was posted as JSON, but the API reads form fields, so the job
arrived without its URL and was rejected. It now goes as a form, like a file
upload. New optional `mode` (`"balanced"`, `"studio"` or `"ultra"`) is sent as
the API's `quality_mode`; leave it unset for the server default (`"studio"`).

### Fixed — `voice.generate()` and `music.generate()` wait on the right job

`POST /voice/voices/{id}/generate` answers `{ job_id }` and the music create
endpoints answer `{ job: { id }, message }`; both helpers read `job.id` and
polled `undefined` (422). They now read the id each endpoint actually returns.

### Fixed — `speaker.diarize({ url, numSpeakers })`

A URL job was posted as JSON, but the API reads `url` from a form and
`num_speakers` from the query string, so both were lost. It now sends a form
plus a query parameter (file uploads also send `num_speakers` in the query).

### Docs

README opens with a one-call quickstart per task and a "Using with AI agents"
section; `examples/` adds `node-tts`, `next-tts` and `stems-cli`.

## 2.10.1

### Fixed — an empty selection no longer means "the whole book" (PLAT-3944)

`autoDirect`, `batchNarrate`, `startNarration` and `startExport` (and the
wrappers built on them) now throw for an explicitly empty `chapterIds`,
`paragraphIds` or `includeChapters` array, e.g.
`chapterIds is empty; pass undefined to use the whole book`. Previously
`autoDirect(id, { chapterIds: [] })` dropped the array and directed the whole
book again. Omit the field to use the whole book; the API itself now rejects an
empty array with 400 `empty_selection`.

## 2.10.0

### Added — Score-first music (v3)

New `client.music` methods for AudioMusic v3, where the song is written as an
editable score (ABC notation) first and the audio is rendered from it:

- `v3Availability()` — `{ available, revise }`: whether v3, and score
  revision, are offered for your account.
- `compose()` — write a score only, no audio (`POST /music/v3/plan`). Bring
  your own `lyrics`, or send a `description` (with optional `targetSeconds`
  30–300 and `language`) and AudioPod writes the lyrics first.
- `reviseScore()` — change a score in plain English (`POST /music/v3/revise`),
  narrowed by `section` or `bars`; returns a new score-only job whose
  `score_comparison.changed_bars` is `{ voice: [[start, end], ...] }`. Available
  when enabled for your account. `idempotencyKey` is sent as the
  `Idempotency-Key` header.
- `recordScore()` — render audio from a score (`POST /music/v3/edit`). Omit
  `abc` to record the source job's score as it is (fetched via `getScore()`).
- `generateV3()` — score and audio in one call (`POST /music/v3/generate`).
- `getV3Job()`, `getScore()`, `listV3Jobs()`, `waitForV3Job()`.
- Typed `MusicV3*` params and response interfaces, and a `ValidationError`
  thrown before any request when arguments break the server's limits.

### Changed

- The `quality` option on the v2 music methods is deprecated and no longer
  needed: every plan now gets the highest-quality music model at the standard
  rate. It is still accepted and is only sent when set.
- `VERSION` and the `User-Agent` now report the package version.
