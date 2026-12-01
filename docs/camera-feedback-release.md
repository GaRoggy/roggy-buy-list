# Layne camera feedback and learning handoff

**Status date:** 2026-12-01
**Scope:** Front-door camera capture, image and event truth, owner feedback, and candidate learning.

## Coordination status

The camera-only website commit `88ef5a256c9c69fb963f82a389430a02f1035a0c` was pushed to `main` before the later instruction to hold shared production releases. GitHub Pages serves the feedback page and JavaScript, but a read-only check found that its `styles.css?v=127` response lacks the camera panel rules. The missing camera-only CSS is now present on this isolated local branch and has not been pushed. The Supabase migration was also applied and `push-notifications` was deployed as version 8 with JWT verification enabled. LocalAgent was gracefully restarted once and its health endpoint and feedback route were checked.

Do not repeat those production actions. This document records the already-live state; it does not authorize another push, migration, deployment, or service restart. No rollback was attempted because that would also change shared production state. Coordinate with the session investigating voice and deployment before changing the running Bridge or the shared website.

The original `C:\Codex\roggy-buy-list` worktree contains separate uncommitted Finance, voice/history, and questions-shelf changes alongside its camera edits. They were excluded from the camera release commit and must not be reset, overwritten, or folded into a camera-only follow-up.

The Bridge source has the new `/camera/front-door/feedback/interpret` proxy route, but the shared Bridge process was not restarted or otherwise confirmed to have loaded it. The UI's interpretation request may therefore remain unavailable until that session coordinates a Bridge release. Saving structured owner feedback uses the deployed Edge Function independently.

## Implementation

- LocalAgent records each retained frame independently from whether the event detector reports a person. Frames keep their own filename and image hash; several frames may share one stable visit/event identifier. Trigger time stays distinct from image time when known.
- Camera feedback interpretation uses the existing registered `camera_vision` worker and its bounded local request path. It respects Gaming Mode and resource limits, uses a resized image, and returns candidate suggestions only. It does not add a resident model or automatically change detector thresholds or weights.
- The website fetches the private image through the owner-authenticated Bridge, computes SHA-256 over the fetched bytes, and submits feedback bound to that exact image ID and hash. Supabase stores metadata and feedback, not image bytes. A previously stored hash must match before a review or interpretation is accepted.
- Image visibility, description accuracy, and capture effectiveness are stored separately from event-level person presence and detector correctness. Revisions are append-only; edits and deletions invalidate dependent candidates. Learning examples are deduplicated and remain `candidate` until separately validated and promoted.
- The Edge Function keeps notifications restricted to verified person evidence. A capture without a verified person can still be retained as an image.
- No speech code was included in the camera website commit. It adds the Bridge route but does not change voice behavior.

## Changed files and interfaces

Website commit `88ef5a2` contains only the camera release files:

- `app.js`, `index.html`, `styles.css`, and `sw.js` for the camera shelf, separate image/event facts, review panel, learning summary, and cache assets.
- `camera-feedback.js` for structured owner corrections, natural-language notes, exact-image hashing, candidate interpretation, and lifecycle display.
- `front-door-evidence.js` and `camera/test/camera-evidence.test.mjs` for retaining valid frame events separately from verified person events.
- `ai/bridge/server.mjs` and `ai/test/bridge.test.mjs` for the owner-authenticated feedback interpretation proxy.
- `supabase/functions/push-notifications/index.ts` for capture, feedback, interpretation, and candidate storage.
- `supabase/migrations/20261201010000_camera_visual_feedback.sql` for event/image separation, feedback revisions, predictions, candidate examples, owner RLS, and security-invoker views.

LocalAgent implementation and technical docs are in `C:\Codex\LocalAgent`, including `local_agent/camera/service.py`, `event_store.py`, `models.py`, `workers/ollama.py`, `workers/models.py`, `api.py`, `tests/test_camera.py`, and `docs/camera-feedback.md` / `docs/camera-vision.md`.

## Validation

- LocalAgent camera and vision tests: **39 passed**.
- Website bridge and camera evidence tests: **30 passed** after running with loopback access.
- Website static build: **passed**, 40 allowlisted files.
- Edge TypeScript and changed JavaScript syntax checks: **passed**.
- Remote schema validation: all 7 new camera tables have RLS enabled; owner-select policies are installed; current views use `security_invoker`.
- The migrated database has 1,177 event rows and 1,177 linked image rows with one-to-one legacy record links. All existing event truth is `unknown`; there are 0 owner image-feedback revisions, 0 event-feedback revisions, and 0 learning examples. Legacy images have no stored content hash or known original image timestamp; the first owner review establishes a hash from the exact fetched bytes.
- After the LocalAgent restart, `/health` returned `ok`, and an empty authenticated POST to the interpretation route returned validation status `422` without running vision inference.
- The live Pages root and cache-busted camera JavaScript returned HTTP 200 and included the camera feedback UI.
- The live cache-busted stylesheet also returned HTTP 200, but it did not include the camera selectors. The isolated fix adds those rules to `styles.css`; local build passed after the fix. The shared site still needs a coordinated deployment to receive them.
- Live Ollama interpretation was **not verified**. The `Ask-Ollama.ps1` attempt was denied access to `127.0.0.1:11434`; no owner corrections exist to evaluate, so no accuracy improvement can be claimed.

## Production records

- Pre-change snapshot: `2026-12-01_023839_before-camera-feedback-deployment`.
- Supabase project: `dplvxsniyqkwlmdzqbyg`.
- Applied migration ledger entry: `camera_visual_feedback_20261201` (version `20261201171946`). Check the ledger before any future migration work; do not apply the file again blindly.
- Edge Function: `push-notifications`, active version 8, `verify_jwt=true`.
- Website commit on `main`: `88ef5a256c9c69fb963f82a389430a02f1035a0c`.
- Website: <https://garoggy.github.io/roggy-buy-list/>.

## Release readiness

The camera code passed isolated tests and the missing CSS is fixed on the local release branch. It is not a pending release candidate: the website code and database changes are already live, while the CSS correction and Bridge runtime update are not. Before any further rollout, reconcile the live commit and migration with the concurrent voice/deployment work, and coordinate the Bridge runtime separately. No validated learning outcome exists yet; owner reviews must be collected and independently evaluated before promoting a candidate.
