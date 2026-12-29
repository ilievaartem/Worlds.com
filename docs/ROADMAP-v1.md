# Worlds v1 roadmap

Use the shared viewer as a local preview. Only join a room after Play or an explicit link. Preserve the existing React entry points, room IDs and server contracts. Keep inputs in the viewer and overlay state in React. Changes to persistent data require migrations and API tests.

| Phase | Priority | Depends on | Size | Acceptance | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Baseline | P0 | archive | M | Run classic and API checks, inventory assets | Completed and verified, 8 tests and 594 worlds |
| 2 Launcher | P0 | 1 | M | Preview both editions, start, resume and return | Completed and verified with Playwright |
| 3 Gameplay | P0 | 2 | L | Full viewport, contextual interaction, control presets, movement tests | Implemented but partially verified, see 3a–3d |
| 4 Environment | P1 | 3 | XL | Independent material overrides and measured quality presets | Partially implemented |
| 5 Characters | P1 | 3 | XL | Rigged variants, animation blending and appearance persistence | Partially implemented |
| 6 Legacy | P1 | 1 | XL | Verify archive, repair media and batch render rooms | Partially implemented |
| 7 Persistence | P1 | 1 | L | Durable chat and positions, reconnect and retention tests | Implemented but partially verified, see 7a–7b |
| 8 Moderation | P1 | 7 | L | Roles, reports and audited enforcement | Partially implemented |
| 9 WorldsShaper | P2 | 7,8 | XL | Create, edit, save, reopen, export and validate projects | Partially implemented |
| 10 Media | P2 | 7,8 | XL | Opt-in voice, video and spatial propagation tests | Partially implemented |
| 11 Deployment | P1 | all | L | Benchmarks, regression suite and local production rehearsal | Partially implemented |

See [the Expedition report](EXPEDITION.md) and [the previous verification report](QA-v1.md) for phase results, measured performance and remaining work.

## Verified milestones

- **3a · Completed and verified.** Shared Esc menu with resume, edition switching, controls, avatar, room browser and leave. WASD and arrow presets, configurable slow walk and crouched pose, persistent bindings and input conflict feedback. The eight Playwright cases in classic, controls, editions, expedition and launcher passed together. Crouch currently affects presentation and speed. Low-clearance collision is tracked in 3c.
- **3b · Completed and verified for keyboard.** Hold the mapped interaction key for independent click sensors. A short press preserves combined legacy behavior. A Playwright fixture verified separate choices and prevented stale actions after leaving reach. Added line-of-sight checks, an active reticle, separate vertical look sensitivity and optional smoothing. Pointer and standard gamepad inputs share the interaction timer. Physical device verification is pending.
- **3c · Completed and verified in a synthetic room.** A ceiling clearance ray and shorter collision checks allow crouching through a 111-unit opening and prevent standing inside it. The fixture checks movement, released input and automatic recovery after exit. Moving platforms and varied slopes need more coverage.
- **3d · Implemented and partially verified.** The 360px Playwright menu case passed holding and releasing crouch, jumping, reopening the menu and switching to Classic. A physical touchscreen and controller remain unverified.
- **4a · Completed and verified in GroundZero.** Checked instanced canopy, deck and portal trim, optional high-quality directional shadows, contact shading and the camera-relative mountain background in Reception, ReceptionView1 and ChatHall. Tested Classic restoration and the new menu at desktop and mobile widths. Other worlds retain archive geometry.
- **5a · Implemented but partially verified.** Joint-local batching for the two Expedition characters, updated crouch poses, secondary pack and scarf motion, blinking and airborne poses. Visual review covered both characters. Full skeletal wardrobe remaster remains open.

- **4b · Completed and measured.** Added projected portal scissors in Modern, simplified small rounded details and distant terrain and expanded the browser probe with quality selection and JS heap sampling. Modern Auto at 1280×720 on software rendering improved from 7.5 to 19.4 FPS in Reception and 17.5 to 29.5 FPS in ChatHall during this iteration. This remains slower than the previous lighter build.
- **5b · Completed and verified for six imported rigs.** Added three Expedition suits with indexed weighted geometry attached to the original 16-bone skeleton. Playwright checked all 18 combinations, deformation during dance, costume restoration after reload and switching editions, and remote AFK/return. These are fitted archive characters, not a replacement human rig library. Attachment clipping on unusual poses, reference-video review and physical GPU profiling remain open.
- **5c · Implemented and partially verified.** Added G movement selection, remote heading interpolation, speed-dependent walking cadence, AFK nameplates and idle snooze. The server validates allowed suits and actions. Two-browser tests cover gestures and presence. Idle portal refreshes are staggered in Modern while moving views still use a full pass.
- **6a · Completed and verified for baseline scenes.** Room traversal checked the 25 GroundZero entries and 16 baseline worlds. Two scenes were inspected in both editions on Auto and High. Archive-wide visual verification remains pending.
- **7a · Completed and verified.** A concurrent database fixture reproduced the retention race (59 rows). Serializing trim and insert by channel kept exactly 50 rows in three repeated runs.

## Persistence plan

**7b · Completed and verified.** Added one checkpoint per authenticated account with an additive migration. Read and write check room access and catalogue membership. A Playwright test against the built Next.js client and an isolated NestJS process restored ChatHall in a new browser context, rejected foreign writes and invalid coordinates, and confirmed the launcher save status. Guests stay local. Concurrent devices use last write wins.

Use an additive migration for public room history, moderation records and private creator drafts. Isolate chat by room, omit whispers and keep a bounded history. Apply permissions in the account service and keep Prisma writes in the repository. Use role checks for moderation and creator operations and optimistic version checks for editor saves. Verify each new route with Playwright.

## Remaster checkpoint

- [x] 1. [Reference and code audit](VIDEO-REFERENCE-ANALYSIS.md). Existing BOD and SEQ, suiting, paired portal collision, directory, camera, bindings and Esc work are the baseline. Preserve previous tests. High priority defects include held dance timing, manual-only AFK and per-tick repeated presence packets.
- [ ] 2–3. Detailed deforming rigs and motion layers, dance controls and synchronization.
- [ ] 4. Presence states and sleep markers.
- [ ] 5–7. Travel, gallery, inventory, input and camera.
- [ ] 8–10. Scene fidelity, performance and verification.

### Partial progress and reproducible checks

- [x] 2a. Six original BOD rigs × three Expedition suits tested for vertex weights, hand articulation and deformation. The original 16 joints are extended to 41 only on Modern suited humans. New geometry, extra bones and motion in SuitRig and ExpeditionSuit are authored here. Original head geometry and SEQ tracks still come from the supplied local archive. The weighted toe joints compensate ankle pitch during walk and run clips. Facial upgrades, GLB retargeting and terrain IK remain open.
- [x] 3a (remaster). Separate timed emotes, held poses and loops. The server validates speed and broadcasts timestamps. A session test covers a late join and room transfer. Reference choreography and beat sync are unverified.
- [x] 4a. Server presence thresholds in seconds via WORLDS_IDLE_SECONDS=60,180,300. Three Classic and two Modern sleep glyphs verified on a two-browser fixture. The clock test covers inactivity without real-time waiting. DND is a status, not a notification filter. Long reconnect and hidden-tab tests remain open.
- [x] 5a. Modern map now uses six confirmed archive IDs, selectable shortcuts and count summaries. Retain the original Classic map and WorldMarks. Map orbit is a layout, not a portal topology.
- [x] 6a. Suit accent validation and rotating/zoomable preview. Full layered inventory and body masking remain open.
- [x] 7a. Separate bindings, Classic interaction and compact mobile pause layout. Playwright checked the 360 × 720 pause menu after correcting a clipped exit control.
- [x] 7b. Individual action reset and optional middle and side mouse bindings in both presets. The middle-button test checks duplicate rejection, reload, activation and reset. Browser-reserved side buttons still need device tests.
- [x] 9a. [Distant suit index ranges and benchmarks](PERFORMANCE-REPORT.md). Occupied rooms omit unchanged presence snapshots. Close crowds, physical GPU measurement and large room profiling remain open.
- [ ] 8 and 10. Review every location and action against more complete evidence. No general sign-off on mirrors in arbitrary worlds, full human fidelity, multiplayer scale or stable hardware FPS.

### Verification handoff

The 49 focused cases passed including portals, mirror fixtures, player targeting, switching editions, chat, mobile Esc, maps, presence and ten layout captures. Modern club lighting was visually reviewed in AnimalHouse/AHclub.world, room CLUB. Archive Rect5 provides the floor bounds. A single additive pass respects the animation switch and system reduced motion. The orbit map and motion wheel have separate search, favorites and selection. Archive clips are filtered by manifest. The test identified and removed an unavailable jive shortcut. The public directory now excludes restricted session counts.

Later changes added independent boots, trousers, backpack visibility and browser presets per profile and avatar. Bind transforms are now captured after finger fitting. Two focused tests passed on those changes, including bind-pose vertex and outfit validation. TypeScript, Next export and a Vite production smoke run using mounted imported assets passed. The latest Vite application bundle reuses previously copied imports. Refresh the full asset tree after any new world import.

The disposable QA stack now installs locked dependencies before the server migrates its temporary PostgreSQL database. This fixed a missing reflect-metadata dependency in a cached web image. It exposes no host ports. The two-browser friends and mail test now waits for both room connections and passed its isolated rerun. The expanded wardrobe, map and bindings case passed.

- [x] 3b. Private two-person dance invitations, cancellation, decline, 20-second expiry and shared server start. Confirmed across independent Classic and Modern contexts and with server fixtures for replay, transfers, moderation and DND. Leaving, changing avatar or choosing another gesture invalidates pending consent. Movement is never transferred to another player. Animal and billboard gestures now use translated server time and speed.
- [ ] Larger groups, synchronizing to a music beat and an account-wide block list remain open.

```powershell
docker compose up -d --build web realtime
docker compose -f compose.qa.yaml up --abort-on-container-exit --exit-code-from test
```

### Latest checkpoint

- [x] 2b. Weighted forefeet and ankle pivots on the six suited rigs. All 18 suit and body pairs passed bind-pose and toe-deformation checks. Wait for textures before comparing heads. Reviewed the six-character close-up and corrected collar height and zipper placement.
- [x] 10a. Isolated PostgreSQL stack. The first 106-case pass had 103 successes. Friends/mail, whispers after avatar change and the suit round trip timed out during initial loading or concurrent development. All three passed with the rig test on the clean four-case rerun. QA disables hot reload and the slow multi-browser tests wait for room membership. The 12-case dance suite and 10-case input and rig suite passed separately. Counts overlap. Six new cases raise the suite to 112. No single uninterrupted 112-case pass yet.
- [x] 2c. Local third-person Modern humans sample floor normals and different heights at each ankle. Leg flex, root height and ankle tilt ease into the support pose and release in the air or during timed gestures. Three fixture tests cover height, heading, loss of contact and frame rates. No change to Classic tracks. Full terrain IK and remote foot locking remain open.
- [x] 2d. Six archive face textures retain their original features. Modern adds normal-based shading, eye highlights and animated eyelid shading in face UV space. Reviewed all six heads. These are texture effects. Facial geometry and expression rigs remain open.
- [x] 8b. Modern High uses packed bump, roughness and metallic maps for selected station finishes, additional instanced light-rail fins, quality-scaled planar mirror targets, filtered bright-pass bloom and warm-highlight/cool-shadow grading. A 12-sample depth-limited volume follows the Reception rail. The HDR pass requires floating point render targets. Classic and other quality levels bypass the post-processing. Reviewed Reception High and ran the existing mirror fixtures.
- [x] 9b. Distant suit animation skips finger control and eager matrix updates. A third geometry range beyond 3000 units restores the middle range below 2600. Hidden archive layers are detached after fitting. See [measurements](PERFORMANCE-REPORT.md).
- [ ] Next, verify uneven floor contact with authored staircases and moving platforms. Profile a populated room on physical GPUs, including high-quality reflections and HDR. Continue with additional wardrobe layers, nonhuman gestures, larger parties, reconnection and location-by-location comparison.

### Private alpha website

- [x] worlds.reboot launch branding, static Ukrainian homepage and player guide, social preview, compressed Reception WebP, private crawl defaults and public URL configuration. See [release notes](RELEASE.md). Next export and Vite production smoke passed. Playwright passed three site checks on Next and four site and launcher checks on Vite, including the same three site checks. The local 390 × 844 Chromium sample measured 112 ms LCP for both pages. This measures initial content, not game readiness. The guide requested seven resources and no world assets. The launcher requested 126 resources.
- [ ] Verify public DNS, access policy, sharing previews, real mobile PageSpeed and search console ownership once a public site is authorized. No deployment or external submission.

### Low-end PC and private alpha checkpoint

- [x] Limit Low preset canvas pixels and portal resolution. Split slow movement frames into bounded collision steps, integrate acceleration over time and reset elapsed time on tab visibility changes.
- [x] Client and server type checks, production Next build and 26 focused Playwright checks passed on the final revision. The private alpha rejected anonymous requests to four routes. A browser with the invite loaded the Low preset and connected to Reception.
- [ ] Profile Reception on a physical integrated GPU. Compare longer movement traces with [the short software samples](PERFORMANCE-REPORT.md). Review the requested video technique when the clip is available.

### Camera visibility checkpoint

- [x] Reviewed the Alt Video Reel and added per-instance camera culling for large Modern Low architecture batches. Both TypeScript checks and 28 focused tests passed. See the [turn comparison](PERFORMANCE-REPORT.md).
- [ ] Repeat on physical integrated graphics, including sustained camera turns and mirror-heavy locations. No sustained FPS gain confirmed yet.

### Interface language selection

- [x] Launcher, pause menu and settings share a browser-local language preference in Classic and Modern. English is the default for new or invalid preferences. Ukrainian, Polish, Spanish, French, Brazilian Portuguese, Simplified Chinese and Hindi are selectable. Room data, chat content, saved names and network identifiers stay unchanged.
- [x] The language tests check all eight launcher choices at mobile width, fallback for a malformed preference, reload persistence and switching in a connected room.
- [ ] Extend the catalog to the static guide, WorldsShaper, remaining secondary panels, runtime prompts and server feedback. Review translations with native speakers.
