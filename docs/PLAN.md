# Worlds browser restoration — first milestone

Work lives in `D:\Study\For future\worlds`. The supplied ZIP is read-only input.
Local development and build commands run in Docker Compose.

## Architecture

- React + TypeScript: recreate the desktop player's frame and controls.
- Three.js: render imported geometry, textures, room switching and navigation.
- Offline Python importer: read archive entries without executing bundled code;
  decode the PERSISTER object graph and convert supported assets to browser data.
- No database or online accounts in this milestone. Future server features belong
  in a separate Node service; multi-user support is a later milestone.

## Acceptance

1. Import a real original world, including room geometry and local textures.
2. Display it in a browser with keyboard movement, mouse look and room selection.
3. Keep clear records of unsupported or missing assets; never present invented
   geometry or fake online users as restored original content.
4. Verify importer bounds and references, type-check/build in Docker, and exercise
   visible controls with Playwright at desktop and smaller viewports.

## Boundaries

This is an experimental viewer, not a complete reproduction of the original
runtime. Legacy scripts, network servers and embedded URLs are not executed.
Original resource licensing is independent of the new viewer source.

## Second milestone: core interactive client

User priority: transitions, animations, avatars and chat. Preserve the same local
Docker command and original resources. Add:

- Real-time portal windows and paired-portal camera transforms, walking through
  openings, room navigation history and local bookmarks.
- A bounded interpreter for the original startup/click/proximity sensors and
  Move/Animate/Sequence/Wait/Visibility/Teleport actions. No arbitrary legacy code.
- Walking/floor collision plus an explicit exploration mode.
- Original billboard avatars, selection and gestures; actual room presence and
  room chat over a new local WebSocket server. This is an independent server,
  not access to the historical network.
- Node HTTP controller, room service and in-memory session store as separate
  modules. No database or user accounts in this milestone. Add API tests with
  each endpoint and multi-browser Playwright checks for presence/chat.

Track remaining compatibility gaps honestly in FEATURES.md; this milestone does
not establish that every feature of all 598 archived worlds is implemented.

## Third milestone — 2026-11-29

Compare the available client family (1922a11 in the WorldsPlayer community
catalogue) with the current browser implementation. The supplied resources are
still v1890; do not label them as assets from 1922. The source-editor repository
is a decompile/recompile tool, not an original source-code distribution.

Implement a browsable archive catalogue, import compatible worlds, and connect
original inter-world portals and teleports. Keep primary Ground Zero IDs stable;
namespace other object IDs and model keys so matching room names cannot mix
geometry, presence or chat. Resolve only local archive entries. Unsupported
worlds remain visible with a precise import error instead of fabricated rooms.

Extend the data reader for original sound actions and common world object
layouts, import local WAV/MP3/MIDI, and provide explicit sound/volume controls.
Add chat resizing, emoji insertion and local mute controls. Test API changes
with Playwright, archive references with Python regressions, and cross-world
travel/isolation with multiple browser contexts. Update the capability matrix
and README with verified results and remaining gaps.

## Fourth milestone — 2026-12-01

Extend the established renderer, bounded action runtime and independent guest
room service. Keep the same v1890 resources and room namespaces; no database,
historical accounts or arbitrary script execution is introduced.

Add first/third-person camera and self billboard, collision-aware chase camera,
FOV/distance preferences, original-geometry minimap, portable bookmarks and room
pose URLs. Expose live occupancy through a controller/service directory endpoint;
add room-scoped actions, typing and AFK with strict private recipient validation.
Fix real archive animation/audio semantics and reset runtime-private state on
room entry. Verify with original archive regressions, synthetic camera/action
fixtures, API/WebSocket isolation checks and full browser journeys. Document
remaining skeleton, editor, accounts and exact-rendering gaps explicitly.

## Fifth milestone — 2026-12-02

Restore original articulated avatars from the supplied v1890 archive. Keep the
archive reader/converter, Three.js avatar runtime and appearance UI separate.
Inspect BOD/RWG, SEQ, the animation registry and original WearAction material
operations before implementing their supported layouts. Export bounded local
JSON assets with provenance, preserve joint hierarchy, and report unavailable
resources explicitly. Do not execute legacy binaries or fetch avatar resources
from the original servers. Retain the six existing billboard choices.

Add original model selection, independent joint animation, movement/gesture
playback, persistent wardrobe settings, and validated appearance synchronization
for self and peers. Cover numeric conversion, malformed inputs, original archive
regressions, renderer behavior and two-client wardrobe changes in Docker.

## Sixth milestone — 2026-12-03

Audit every archived world, distinguish navigable worlds from object templates,
and implement missing persisted layouts from static format evidence. Add binary
RenderWare geometry and the text commands actually used by the remaining scenes.
Report asset coverage separately from parsing and visual verification.

Export per-world payloads plus a compact catalogue so importing the whole archive
does not force every visitor to download all geometry. Preserve existing primary
IDs/bookmarks and multiplayer room isolation. Load world packets before navigation,
portals and teleports; bound scene caches and ignore stale navigation requests.
Keep original resources local, never execute embedded scripts or native binaries,
and record unavailable resources instead of labelling incomplete worlds perfect.

Import the complete compatible catalogue, validate references/resources, exercise
all new world defaults automatically and visually inspect representative scenes
and contact sheets. Extend format, loader, API and browser regression coverage;
document precise counts and any remaining unsupported behavior.

## Seventh milestone — original player presentation and engine fidelity

Recreate blue compact chrome, narrow right navigation/people rail and pale chat
using the supplied screenshot and original local assets. Preserve responsive
controls and dialogs. Retain React/TypeScript and Node. Add bounded planar
mirrors and data-only actions; check collisions using synthetic fixtures.
Document fidelity limits rather than claiming the entire engine is reproduced.
