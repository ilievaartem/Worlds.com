# Worlds v1 roadmap

Use the shared viewer as a local preview. Only join a room after Play or an explicit link. Preserve the existing React entry points, room IDs and server contracts. Keep inputs in the viewer and overlay state in React. Changes to persistent data require migrations and API tests.

| Phase | Priority | Depends on | Size | Acceptance | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Baseline | P0 | archive | M | Run classic and API checks, inventory assets | Completed and verified, 8 tests and 594 worlds |
| 2 Launcher | P0 | 1 | M | Preview both editions, start, resume and return | Completed and verified with Playwright |
| 3 Gameplay | P0 | 2 | L | Full viewport, contextual interaction, control presets, movement tests | Partially implemented |
| 4 Environment | P1 | 3 | XL | Independent material overrides and measured quality presets | Partially implemented |
| 5 Characters | P1 | 3 | XL | Rigged variants, animation blending and appearance persistence | Partially implemented |
| 6 Legacy | P1 | 1 | XL | Verify archive, repair media and batch render rooms | Partially implemented |
| 7 Persistence | P1 | 1 | L | Durable chat and positions, reconnect and retention tests | Partially implemented |
| 8 Moderation | P1 | 7 | L | Roles, reports and audited enforcement | Partially implemented |
| 9 WorldsShaper | P2 | 7,8 | XL | Create, edit, save, reopen, export and validate projects | Partially implemented |
| 10 Media | P2 | 7,8 | XL | Opt-in voice, video and spatial propagation tests | Partially implemented |
| 11 Deployment | P1 | all | L | Benchmarks, regression suite and local production rehearsal | Partially implemented |

See [the verification report](QA-v1.md) for phase results, measured performance and remaining work.

## Persistence plan

Use an additive migration for public room history, moderation records and private creator drafts. Isolate chat by room, omit whispers and keep a bounded history. Apply permissions in the account service and keep Prisma writes in the repository. Use role checks for moderation and creator operations and optimistic version checks for editor saves. Verify each new route with Playwright.
