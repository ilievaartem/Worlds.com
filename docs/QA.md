[Перевірки Expedition та збереження позицій](EXPEDITION.md) · [Попередній звіт](QA-v1.md)

# QA inventory

The first inventory and results below describe v0.1. Current v0.7 checks and
remaining limitations are recorded at the end of this file.

Initial view: the full player frame, 3D scene, navigation, room name, local-only
status and visible movement controls fit inside the viewport without page scroll.

| Claim / control | Functional check | Visual state |
| --- | --- | --- |
| Original room renders | Canvas exists; rendered triangle count > 0; no page errors | Reception after textures load |
| Room navigation | Search and select ChatHall; return to Reception | Both rooms, active list item and address |
| Empty search | Search nonsense; display no-results text; clear search | Empty list |
| Keyboard movement | Focus canvas, move with W; coordinates change | Scene after movement |
| Mouse look | Drag in canvas | Different camera direction |
| Reset | Return to saved original spawn coordinates | Initial scene after reset |
| Touch movement | Hold movement button; release; coordinates stop changing | Narrow viewport |
| Wireframe | Toggle on and off | Scene in both modes |
| Retro filtering | Toggle on and off | Textured scene in both modes |
| Map | Open, inspect original image, close | Map dialog |
| Import | Open report, expand issues, download JSON | Dense report state |
| Help | Open, close with Escape and button | Help dialog |
| Home | Navigate from another room | Reception |
| Narrow layout | Open and close room drawer, navigate | 390×844 viewport |
| Failed import | Intercept missing manifest; retry | Missing-resources screen |

Importer checks: exact consumption of real PERSISTER files including trailer;
truncated input rejected; unsupported classes/versions fail; geometry and references
validated; original archive read only; no original executable is launched.

Known exclusions: exact visual comparison against a running original client,
all original actions, animated avatars, full portal semantics, gravity and original
collision behaviour, networking and multiplayer.

## Results — 2026-11-25

- Importer: 8 tests passed, including three complete original streams, exact
  Reception spawn, modified UTF-8 and truncated/unknown format rejection.
- Playwright: 7 tests passed. A 38-second exploratory journey opened all 25
  rooms and turned the camera in each without JavaScript errors.
- Original import: 2,382 objects, 25 rooms, 45 static models and 113 textures.
- TypeScript and Vite production build passed. The initial JavaScript is split
  into application, React and Three.js chunks.
- npm audit: zero reported vulnerabilities after updating Vite to 6.4.6.
- Reviewed desktop, moved-camera, wireframe, mobile, help, map and report
  screenshots. At 390×844 the viewport, controls and coordinate status fit
  without page overflow. Modal content scrolls inside the dialog when needed.
- Fixed a held-movement focus bug found by Playwright and a development-server
  performance problem caused by polling thousands of research-cache files on
  a Windows bind mount. Excluded research and generated assets from watching.
- The original map is a four-state sprite sheet; the viewer displays its
  normal map state rather than showing all four states together.
- Browser automation ran in Docker Chromium. The host browser launch could not
  establish its debugging pipe; the container tests supplied functional checks
  and screenshots instead. Test browser contexts are closed by the runner.
- The web Docker service is intentionally left running for the user's preview.

Main visible limitation: portal surfaces currently show stored fallback colours
instead of views into adjacent rooms. This prevents a claim of exact fidelity.

## Results — v0.2, 2026-11-25

- Playwright: all 17 tests passed in 2.1 minutes through Docker Chromium.
- Importer: 10 tests passed, including indexed MOV normalization that preserves
  compressed frame payloads and rejects invalid offsets.
- TypeScript and the Vite production build passed.
- npm audit: zero reported vulnerabilities.
- Original import now includes 150 texture resources and six original avatar
  images. All six gallery images are checked for successful browser decoding.
- Portal checks cover room changes, walking back through a paired opening,
  navigation history, rigid round-trip transforms, bounded crossing and unequal
  portal heights. The latter preserves height above the bottom edge.
- Action checks use the actual imported Ground Zero data: Reception's kiosk
  spins and cycles textures; pausing stops the runtime; entering AvatarEnter's
  original proximity zone opens its original sliding door.
- Multiplayer checks use three independent browser contexts, verify visible
  peers and public messages, verify that a whisper reaches only its recipient,
  and verify room separation and public-history reload without private messages.
- Existing room navigation, movement, dialogs, import failure recovery and the
  390×844 layout remain covered. Exploration visits all 25 rooms.
- Reviewed portal, avatar-gallery, multiplayer and mobile screenshots in Docker
  Chromium. Restarting the web service after import fixes Vite's cached public
  file list; this step is now documented in README.md.

Live portal views replace v0.1's flat placeholders, but fidelity remains
approximate: recursion is limited to two levels, some distant surfaces still
show fallback colours, and special mirror portals are not reproduced exactly.
The provided archive contains client assets rather than an original server;
the new guest room server is independent and keeps chat history in memory.
Avatars use original images with simplified gestures, not the original
articulated skeletons. See FEATURES.md for the complete remaining scope.

## Results — v0.3

- All 23 Playwright tests passed in 6.4 minutes in Docker Chromium, including
  the complete previous regression suite, every prepared world's default room,
  and all 25 Ground Zero rooms. The software WebGL renderer is CPU intensive.
- All 16 importer tests passed. New coverage includes actual Avatar Gallery,
  Dressing Room, AnimalHouse, Worlds Center and BowieWorld streams; local world
  reference resolution; collision-free object IDs; nested content.zip traversal
  bounds and external-file precedence; explicit RWX double-sided materials;
  and actual RIFF audio generated from an original MIDI file.
- TypeScript and the Vite production build passed; npm audit reported zero
  vulnerabilities. Build output includes the generated public resources.
- Imported the default set of 16 worlds, 271 rooms, 23,896 objects, 183 static
  model entries, 1,854 decoded texture resources and 23 resolved audio resources.
  Of 598 archive world files, 555 are readable by the current format reader;
  only the prepared default set was exercised in the browser. The other files
  remain listed with compatibility status or a precise format error.
- Cross-world checks follow original portal 278 from Ground Zero's AvatarEnter
  to Avatar Gallery's ENTRANCEhallway, then use history, bookmarks and the world
  catalogue. Room chat remains separated when a browser enters GroundZero14.
- The MIDI test validates the actual WAV bytes, starts playback through an
  explicit button, observes increasing media time, changes the native volume,
  pauses playback, and verifies cleanup on a world change. The explicit play
  step fixed a source-update/playback race found during the first test run.
- Worlds Center's real AnimatingDoor data is tested for proximity-driven frame
  changes, its original open sound, and closing when the player leaves.
- Multi-browser tests cover emoji delivery, hiding messages locally by name,
  persisted chat height/mute preferences, and restoring hidden messages after
  unmuting. Original public/private messaging checks still pass.
- Reviewed world-catalogue, Atlantis, Reception, audio settings and mobile
  screenshots. Nested asset support restores previously missing skies and many
  other textures. Single-sided RWX rendering prevents the interior of a nearby
  decorative shell from covering the entire Atlantis spawn view.

Known limits remain: original skeletons, clothing, editor/export, accounts,
friends/mail, voice/video, exact lighting/physics/mirrors and all-world visual
parity. Sound attenuation through rooms and CD playback are not reproduced.
Local ignore uses a display name, not an authenticated identity. Browser
MIDI uses the Freepats instrument set rather than the original Windows synth.
See COMPARISON.md and FEATURES.md; no claim of a complete 1922a11 port is made.

## v0.4 verification — 2026-12-01

- The integrated suite passed **50 tests** in Docker (8 minutes), including
  every prepared world/default room, all 25 Ground Zero rooms, original paired
  portal travel, three-browser public/private chat, music and mobile controls.
- After visual review, the self billboard was made to fade when its projected
  size would obstruct the view near a wall, and room-directory entries gained
  the archive world path to distinguish matching display names. The 15 affected
  navigation/camera/client/social scenarios were rechecked. One repeat-run test
  needed a unique action marker because previous public history is intentionally
  retained; that test then passed against the already populated server.
- All **17 Python importer/reader regressions** passed. No source ZIP or imported
  resource was changed, and a fresh import was not required.
- Strict TypeScript checking and the complete production build passed, including
  the unchanged imported public assets. Dependency audit reported **0 vulnerabilities**.
  Copying those assets across the Windows Docker bind mount can take a few minutes.
- The fixture camera tests cover logical pose invariance, FOV/distance limits,
  camera-wall/portal collision, close-avatar fading, closed animated-door travel
  prevention and cancelled pointers. Runtime tests cover original archive actions
  plus bounded property interpolation, final frames, legacy loops, action owners,
  source-graph immutability and media lifecycle/distance attenuation.
- API/WebSocket tests cover the live directory, room-scoped typing expiry and AFK,
  malformed join IDs, identical room names in separate worlds, public action
  replay, strict whisper recipient validation, no private-history leakage and
  preservation of received whispers when editing the profile.
- Client checks exercise native-coordinate URLs, portable bookmark files and
  malformed imports, corrupt/disabled storage, real loopback Clipboard, preference
  persistence, minimap geometry and local chat commands.
- Reviewed `artifacts/v04-third-person-minimap.png`, `v04-directory.png`,
  `v04-camera-settings.png` and `v04-mobile.png`. Regenerate using:
  `docker compose --profile test run --rm test node tools/capture_v04.mjs`.

An initial overlapping build restarted the web service during one browser run;
its network failures were discarded and the complete suite rerun on stable
services. Do not restart `web` while a test container shares its network namespace.

Limits remain: bitmap avatars rather than skeletons, a static geometry minimap,
ephemeral guest chat, no historical accounts, editor/export, complete MOV, exact
mirrors/physics/lighting, stereo panning or cross-room sound propagation.

## v0.5 — 2026-12-02

- The complete **54-test Playwright suite passed** in 8.6 minutes, including
  all previous world/navigation, portal, media, chat, social, storage and API
  checks plus original avatar, wardrobe and two-browser rig tests.
- After separating wardrobe preview selection from the in-world motion menu,
  the **four affected avatar/server tests passed again**. Previewing a gesture
  no longer leaves the world selector with an option it cannot display.
- All **21 Python checks passed**: the prior 17 importer regressions plus numeric
  BOD/SEQ decoding, truncated/cyclic input rejection, all six complete source
  rigs, all 56 source sequences and exported material references.
- Strict TypeScript and the full production build passed. The final UI state
  adjustment was typechecked and rebundled using the already copied public
  assets. `npm audit --audit-level=high` reported **0 vulnerabilities**.
- Browser checks render Tre, Simon, Paul, Jing, Julie and Roxanne, validate their
  16-bone rigs and bounds, play every exported motion, observe real quaternion
  changes and vertical poses, and verify that changing an outfit changes mesh
  geometry. Saved wardrobe choices survive reload.
- Two browser contexts validate peer rig construction, changing clothing,
  timestamped gestures and removal on disconnect. The WebSocket regression
  rejects unknown/foreign wardrobe IDs, extra fields, remote URLs and malformed
  appearances without replacing the active session.
- Visually reviewed `artifacts/avatar-tre.png`, `avatar-jing.png`,
  `avatar-roxanne.png`, `avatar-mixed-wardrobe.png`,
  `avatar-wardrobe-dialog.png` and `avatar-peer-wave.png`. BOD attachment pivots,
  repeating/top-down UVs and the original right-leg material selectors were
  corrected during these checks.

Current avatar coverage is six source BODs and all 56 archived SEQ files.
Remaining avatar gaps include other model formats/catalogue entries, arbitrary
customization codes, facial expression timing and animated world mannequins.
Horizontal animation root motion stays in-place under the navigation controller;
vertical displacement and whole-body orientation are retained.

## v0.6 — 2026-12-03

- Imported 594 of the 598 main archive worlds: 4,903 rooms, 336,176 graph
  objects, 2,568 model conversion results. The catalogue also includes the 21
  encrypted extra.zip world entries. Four main files still require missing
  CustomDrone, WorldData or CreateCharacter layouts.
- All packets and 11,456 local asset references passed integrity checks:
  no missing generated files, duplicate object namespaces or broken catalogue
  room references. The production asset snapshot passed the same checks.
- Python: 27 passing tests, including original archive regressions, binary RWG,
  transforms, namespacing, nested archives and hiding corrupt native matrices.
- Playwright coverage: 61 tests checked across the full suite and focused
  reruns of corrected scenarios. Existing fixture assumptions were updated to
  scope Worlds Center by world ID and to select the named peer when a real
  visitor is also online. Lazy-load failure/retry, stale navigation, parallel
  FIRST behavior and both portal regressions have dedicated checks.
- TypeScript and the Vite production build passed. The production output with
  the referenced resource snapshot is available in `dist/` (ignored by Git).
- The normal Docker importer was rerun successfully from its persistent cache;
  it published the full catalogue with stable counts and asset references.

The automated browser audit renders each world's default room, waits for bounded
portal preload waves and textures, then saves a screenshot. Animations are paused
for this static comparison. `artifacts/world-audit/results.json` records results;
`sheet-01.jpg` through `sheet-20.jpg` form the visual review set.

Final browser result: 594/594 defaults opened and captured, zero failed visits,
zero page errors and zero HTTP errors for generated imported resources. All 20
initial contact sheets were inspected; representative sheets were checked again
after the portal-surface correction and the final captures replaced them.

Visual review distinguishes opening a scene from matching the original engine.
Some worlds still show missing surfaces, fallback colours or incomplete geometry,
particularly among MGM-BR/texas fragments and scenes with unavailable models.
Video and exact mirrors remain static surfaces; MOV variants and RWG texture
bindings are incomplete. Eight corrupt objects are deliberately hidden.
Every one of the 4,903 rooms was parsed/indexed; this is not a screenshot review
of every room or a side-by-side comparison against the native client.

## v0.7 — classic chrome and engine changes

- 28 focused Playwright checks passed for navigation, classic UI, actors,
  original actions, multiplayer, music and 16 baseline world defaults.
- A further 11 UI/avatar checks passed after the MOV sprite update; these
  cover desktop and mobile layouts, profile persistence, peer rigs, room search,
  dialogs, report downloads, movement and the Ground Zero room walk-through.
- Mirror regression reads the actual half-float render target and verifies a
  reflected red wall behind the camera. Postspin has a numeric pivot/drift test.
- Python: 28 tests passed, including the native penguin's 110×175 complete body
  and transparent corner. TypeScript and the 44-module production build passed.
- Browser audit: all 594 defaults opened with no page or imported-resource HTTP
  errors after adding the mirror/model-lighting code. This audit checks scenes,
  not all classic UI controls and not exact parity with the original client.
- Reviewed `artifacts/classic-desktop.png`, desktop/mobile player screenshots,
  `classic-mirror.png` and the reconstructed `penguin-full.png`.

This release intentionally does not certify complete native physics, all MOV
layouts, all original actions, recursive mirrors, or pixel-identical rendering.

## v0.8 — automated checks

- 40 Python tests passed in the importer Docker image. Fixtures cover original
  LzH2 frames, a real LzH2 movie multiplexed into LzH3, BMP/PNG conversion,
  multipart CMP rows, selectors, embedded frame indices, GIF looping/cache,
  FLI/FLC palette pixels and delays, and exact archive-copy recovery.
- The full Playwright suite passed: 79 tests. A subsequent minimap correction
  passed all 7 client-tools checks, including the added environment/mirror case.
- All six bitmap avatars retain both original tiles and correct aspect ratios;
  the five remaining cropped sprites were exported with complete silhouettes.
  The final export passed 3 additional original-model, wardrobe and profile UI checks.
- Reflection regressions read actual GPU pixels for scaled/sheared mirrors,
  several simultaneous mirrors, sky backgrounds, first-person avatar reflection,
  portals inside mirrors and mirrors inside portals. A high-DPI offscreen pass
  checks physical viewport restoration. An asymmetric sprite verifies head/feet
  orientation; invalid-spawn repair preserves the archived coordinates.
- TypeScript checks and the 46-module Vite production build passed. The bundled
  production application passed a separate browser smoke test for rendering,
  generated resources, WebSocket connectivity and repaired room navigation.

## v0.8 — archive integrity

- Published catalogue: 594 worlds, 4,903 rooms, 336,176 objects, 12,181 referenced
  local assets. No missing generated assets, room namespace collisions or broken
  room references. All six skeletal avatars and 56 SEQ resources remain available.
- World packets reference 24,908 decoded frames/tile groups and 2,237 directional
  holograms. These sums include resources reused across different world packets.
- The only remaining texture-decode failures are two empty original files:
  `talent_world/tex/floor_2ndfbsh.cmp` and `talent_world/tex/jack_in_the_pulpit.mov`.
  Other missing source references and unsupported RWG bindings remain reported.
- Reports: `artifacts/import-integrity-v08.json` and
  `artifacts/published-integrity-v08.json`.

## v0.8 — browser and visual review

- All 594 world defaults opened and were captured with zero failed visits,
  JavaScript page errors or HTTP failures for generated imported resources.
  Evidence: `artifacts/world-audit/results.json` and 20 contact sheets.
- Inspected original Reception, ChatHall, MountBlue/MENS1 and ReceptionView1
  reflections; desktop and 390×844 mobile/drawer screenshots have no page overflow.
  Evidence: `artifacts/player-v08/` and `artifacts/production-v08.png`.
- Representative contact sheets 01, 04, 08, 12, 16 and 20 were reviewed.
  MGM-BR/texas fragments still contain incomplete geometry, untextured models
  and fallback colours. Opening every default room does not certify visual
  parity or inspect all 4,903 rooms. See RELEASE-v0.8 for remaining engine limits.

## v0.9 — accounts and social verification

- Docker/Playwright: **14 passed** across accounts, room authorization,
  classic desktop/mobile UI and existing room-social regressions.
- Two isolated browser contexts register, send/accept a friend request,
  exchange an internal letter, reload and mark it read. HTML-like text remains
  plain text. Screenshot of the account dialog: `artifacts/accounts-ui.png`.
- API checks cover duplicate accounts, wrong passwords, malformed Origin,
  profile persistence after logout/login, private mail ownership and USER denial
  for administrative access changes. An additional focused rerun passed after
  adding concurrent reciprocal friend requests (one success, one conflict).
- A separate real PostgreSQL/HTTP/WebSocket probe verified ADMIN grants,
  private-room guest denial, permitted member identity and access revocation.
  Its temporary accounts and private-room flag were removed afterwards.
- WebSocket identity comes from the session cookie; forged client names are
  replaced. Logout closes authenticated connections.
- Frontend and server TypeScript checks passed. Vite production build passed
  (existing Three.js chunk-size warning). Dependency audit: zero known
  vulnerabilities in the installed dependency tree at verification time.
- Account data uses PostgreSQL's named Docker volume. This does not migrate
  historical Worlds.com accounts or persist ordinary room-chat history.
  SMTP, password recovery, email verification, 2FA and moderation remain future
  work. Room grants protect online presence/chat, not public imported assets.

## v0.10 — Player modes, rendering and account checks

- Across focused runs, Playwright covered 88 tests including camera collision,
  nested portals and mirrors, historic media, account APIs and multi-browser
  private messages. The mode switch test checks unchanged coordinates, the chat
  draft, one canvas, animated movement, persistence, mobile controls and
  restoring classic mode. Browser screenshots are local to `artifacts/`.
- The Next.js export runs against the same NestJS HTTP and WebSocket application
  as the Vite client. After building, run the browser checks against port 5174
  from the Compose network with the command below.

```powershell
docker compose --profile test run --rm --no-deps -e BASE_URL=http://realtime:5174 test npx playwright test tests/editions.spec.ts tests/accounts.spec.ts tests/server.spec.ts tests/classic.spec.ts
```

- The PostgreSQL grant check exercises a missing recipient, denied guest,
  member grant and revocation. Failed account lookup leaves the room public.
  Run it in the local test database with
  `docker compose exec realtime npx tsx tools/check-account-access.ts`.
  The dependency audit reported zero known advisories. This is a defensive
  regression suite and does not establish that the service is safe to expose.
- All 41 importer tests passed. Structural verification counted 594 worlds,
  4,903 rooms, 336,176 objects and 12,181 local assets without missing
  generated files, namespace collisions or broken room references.
  Only selected rooms were checked visually. The source still has 456 missing
  texture references (previously 507), two texture decode failures, 545
  missing model references and 125 model decode failures. The PolyGram
  hhatwl textures are local substitutes for absent files of the same name.
  Their historical appearance cannot be verified from this archive alone.
