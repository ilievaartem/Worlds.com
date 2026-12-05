# WorldsPlayer v0.8: rendering and legacy images

1. Replace the absolutely positioned menu with a real right-hand rail. Check desktop, narrow windows and mobile: menus, room search, yellow chat, resize and dialogs must remain reachable without overlap.
2. Isolate offscreen mirror/portal rendering state. Check scaled and rotated mirrors, room backgrounds, multiple mirrors and portal clipping; preserve renderer targets and clipping planes after every pass.
3. Decode native image sequences once into bounded, cached PNG frames. Preserve explicit ScapePicTexture frame selection and multipart tiles. Hologram sides are camera directions, not a timed animation. Export timed GIF frames and explicit AnimateAction/door sequences with their native timing.
4. Verify original archive samples, native format fixtures, animation pause/resume, room navigation and repeated transitions. Capture settled desktop/mobile scenes and inspect the resulting images.

Do not treat encrypted, corrupt or missing source resources as successfully restored. Record per-resource failures and decoder limits in the import report.

## QA inventory

| Claim | Functional check | Visual evidence |
| --- | --- | --- |
| Usable classic chrome | Menu controls, search, chat input/resize, keyboard and dialogs at desktop/mobile sizes | Settled screenshots with no menu/viewport overlap or horizontal page overflow |
| Stable reflections | Pixel checks with rotated/non-uniform transforms, backgrounds, several mirrors; renderer state restored | Real original mirror room plus synthetic coloured fixture |
| Correct legacy images | Explicit movieFrame, h/v/s selectors, invalid frame bounds and indexed stream tests | Original tiled texture and full bitmap avatar |
| Animation resources | Native action timing, directional holograms, timed image playback and pause/resume | Two distinct frames; avatar side changes with camera direction |
| Navigation remains stable | Repeated room changes and portal rendering alongside mirrors; no page/asset errors | Settled Ground Zero and a non-primary world |

Exploratory cases: return from a mirror room to another world; resize a narrow window while a dialog and chat are open; malformed media must fail with a report instead of silently showing frame zero.
