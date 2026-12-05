# v0.8 — classic UI, reflections and image resources

The React/TypeScript client and Node server remain the existing application.
Run development, conversion and tests in Docker as documented in the README.

## Interface

The menu is a child of the narrow blue right rail. Its height follows its
contents, replacing the absolute overlay and matching sidebar padding. Chat
keeps its pale yellow background; controls have readable contrasting states.
The rail includes the original local universe-map image and a mobile drawer.
New profiles start in the chase view; saved camera preferences still apply.
Home stays reachable in the address bar. The minimap includes authored room
environments and draws native mirrors as walls instead of travel buttons.

## Rendering

- Native archived mirrors are self-connected `Portal` objects with flag `4`.
  They now use the reflection pass and are excluded from travel destinations.
- Reflections include the separately rendered room background and the player's
  avatar, including first-person mode. Camera fade and material state are restored.
- Inverse-transpose normals support scaled and sheared native surface transforms.
- All visible mirrors can update; the previous two-update budget starved others.
- Mirror and portal passes restore render targets, viewport, clipping planes,
  temporary visibility and materials. Mirrors can render through a portal, and
  reflected portal views use distinct render targets.
- Rectangles cull their back faces, eliminating the narrow false surfaces visible
  in Reception's auxiliary room. Collision raycasts still check both sides.
- Native UV flip flags and tile-relative offsets are applied. Decoded PNGs use
  native top-origin UV coordinates, including model and hologram images.
- Bitmap sprites use their own texture orientation, preserving upright avatars.
- Invalid authored spawn positions outside a room's floor use an actual floor
  triangle for direct walking visits; source coordinates and portal arrivals are
  unchanged. ChatHall's generic spawn was outside its 250-unit-wide floor.

## Media

The importer decodes all LzH2 images into cached PNG frames. File extension does
not determine playback: an image may be a tile, a directional side, an explicitly
selected material frame, or part of a timed action. `1s*` is the first side;
embedded `movieFrame` is zero-based. Numeric basenames such as `sky1` remain intact.

- MOV h/v tiles are assembled before selecting a side. Extra source groups are
  retained; an incomplete requested group fails explicitly.
- Hologram sides follow the viewing direction for main, portal and mirror
  cameras. Their original centred geometry is preserved. Connected corner matte
  removal is used for native bitmap holograms, without cropping their canvas.
- All six bitmap profile avatars retain both vertical MOV tiles, including
  their original silhouettes and shadows, instead of just the upper tile.
- Native CMP multipart names follow descending rows (`21`, `22`, `11`, `12`).
  A missing high-resolution set can retain its original base image with a report.
- GIF and Pillow-supported FLI/FLC frames retain duration and repeat metadata.
  Pause freezes the playback clock, and resuming continues from that point.
  GIF without a loop extension plays once.
- LzH3 container demultiplexing follows NihAV's published layout and extracts
  only its LzH2 video data; embedded member paths are never used as file paths.
- Decode results are bounded to 512 frames and 64 million pixels per resource;
  individual decoder processes have a timeout. Failures remain in the report.
- The damaged STtest sky is recovered from a unique archived binary whose bytes
  match exactly after the observed CRLF loss transformation. No compressed bytes
  are guessed. Empty assets and ambiguous matches are not repaired.

## Limits

This is not certification of every original engine feature. Mirror-in-mirror
updates stop at one level, up to 16 mirror surfaces are built per room, portal
recursion remains bounded, and native video,
QuickTime MOV, KAMv v1, LzH3 audio and external streams are outside this change.
Some original models/texture bindings are unavailable. Encrypted worlds remain
unavailable. The supplied archive contains LzH2 MOV/CMP, not QuickTime movies.

Corner matte removal is an approximation of native bitmap transparency. Exact
mask/palette behaviour and all native hologram sizing modes need further work.

## Sources

- Local archived decompiled `Material`, `ScapePicTexture`, `Hologram`, `Portal`,
  `Mirror`, `Rect` and `Surface` classes: selectors, frame indices, UVs and flags.
- [NihAV Game Tool](https://nihav.org/game_tool.html): pinned 0.6.0 image decoder
  and its `kamov2.rs` / `archives/lzh3.rs` format implementations.
- [Decoder author's format notes](https://codecs.multimedia.cx/2026/08/again-on-knowledge-adventure-mov/):
  distinction between KAMv, LzH2 and LzH3.

## Validation

Recorded after final verification in [QA.md](QA.md), with generated screenshots
and machine-readable reports under ignored `artifacts/`.
