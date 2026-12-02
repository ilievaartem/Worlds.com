# Original avatar formats and browser runtime

The v0.5 converter reads only the supplied archive. It never loads an original
DLL, runs a legacy executable, deserializes Java classes in a JVM, or downloads
avatar resources from the URLs in the cache index. Research scripts and static
decompiler/disassembly output stay in the ignored `tools/.cache` directory.

## Evidence and recovery

The archive contains six BOD files, 56 SEQ files, cached MOV atlases, the
animation registry, the permitted-avatar material codes and a Java-serialized
cache index. Its stored local filenames refer to an older cache numbering.
`javaobj-py3` reads that index as data; the importer resolves only unique
extension/byte-size matches to actual ZIP members. Every exported model retains
its real source path, SHA-256 and original permitted-avatar code. The recovery
method is included in `public/imported/avatars/report.json`. Ambiguous motion
aliases retain their cache ID and internal figure name rather than a guessed
action name. No filesystem path from the index is opened.

The default six avatar codes use T (texture), material references, Q (subclump),
S (scale) and D (expression timing). T/Q/S and the default material bindings are
converted; D timing is retained as a known gap, not represented by invented
facial animation. The independent [articulated avatar guide](https://kangworlds.net/tutorials/rwg)
also describes the body-part/material-code system. The implementation is grounded
in the actual archive layouts and the statically read original reader behavior.

## Reader layouts

- BOD v1: little-endian part index; tagged clumps; upper 24 bits of IEEE floats;
  quantized position/UV planes; bit-packed relative triangle indices. Empty
  tagged attachment records carry the next part's pivot and are merged with its
  indexed geometry, producing 16 bones without duplicate joints.
- SEQ `0x7f7f7f79` / `0x7f7f7f7a`: big-endian names, keys, quaternion tracks and
  nine scalar or four scalar/quaternion global channels.
- Compressed SEQ v1: byte frame deltas, initial little-endian quaternion and
  four signed six-bit deltas per three bytes. Quantization magnitudes follow
  `0.0025*n + 0.001938*n*(n+1)`; scalar channels use signed seven-bit deltas
  and coefficient `0.0001035`. Float32 accumulation and normalized quaternions
  preserve their original timing; key frames are sampled at 30 fps.

Readers bound lengths, counts, coordinates, triangle references and hierarchy
depth and reject truncated or unconsumed data. Original avatar MOV frame
selection is adapted to the converter's zero-based side selection. Avatar UVs
repeat and use the original top-to-bottom image convention; room textures keep
their existing convention. No geometry or motion asset is fabricated.

## Runtime and wardrobe

`AvatarAssets` caches local JSON promises. Each `AvatarActor` owns its Three.js
Bone/Skeleton tree, rigid mesh parts, materials and AnimationMixer state.
Disposal releases geometry/materials and rejects stale asynchronous selections.
Scene and wardrobe previews use the same actor. Peers have independent mixers;
server timestamps align emote playback, including a peer that loads late.

Wardrobe choices select original geometry and material bindings for upper body,
lower body, footwear and head from the three available models in the same body
group. The service validates every slot against the imported catalogue. Unknown
IDs, foreign body groups, URLs and extra fields cannot replace the active
appearance. Browser preferences preserve only bounded known appearance fields.

Walking/idle loops blend between original clips. Explicit motions play once;
held poses retain the final frame until reset or replaced. Vertical root motion
uses the source metre convention (100 room units/metre), and whole-figure
orientation/legacy scale tracks are retained. Horizontal root motion remains
in-place so the animated figure does not bypass collision/navigation or silently
change the player's network coordinates. Eye/camera coordinates remain separate
from the visual skeleton.

## Verification

`tools/test_avatars.py` checks numeric triangle/quaternion decoding, truncated
inputs, all six source rigs, all 56 source sequences and exported material paths.
`tests/avatars.spec.ts` renders the six models, plays every exported motion,
checks real bone and geometry changes, vertical posing, persistence and two
browser peer appearance/gesture updates. `tests/server-avatars.spec.ts` verifies
WebSocket appearance validation, atomic rejection and timestamped motion state.
Screenshots are generated under ignored `artifacts/avatar-*.png`.
