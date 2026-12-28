# Character rendering measurements

## Isolated test

Playwright Chromium, SwiftShader, Docker Desktop. 960 × 540 orthographic stage, static camera at z=5000. No room, network sessions, image textures, HUD, mirrors or shadows. Each actor uses Paul, Alpine and dancex2. The control used the original full geometry at the same camera placement. The new build selects a reduced index range at distances over 1350, switching back below 1100. The viewer also limits distant skeleton updates to about 15 Hz. This benchmark intentionally runs every mixer each frame. Local characters always use full detail.

Run `docker compose --profile test run --rm --no-deps test npx tsx tools/crowd.ts` with the web service running. The historic baseline was collected before implementing the new rig and switching to the reduced range. The RUN variable only names the output. Count increases cumulatively. Load measures setup of the additional batch, including cold assets on the first step. CPU measures JS update and render submission, including any blocking, not GPU elapsed time. Textures include bone data. Memory is CDP used JS heap, subject to GC. No per-frame GPU timing available.

| Build | Rigs | FPS | 1% low | p95 ms | p99 ms | CPU ms | Calls | Triangles | Textures | Heap MiB | Load ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Base | 1 | 60.0 | 59.5 | 16.7 | 16.8 | 0.49 | 9 | 7682 | 1 | 7.5 | 90 |
| Base | 10 | 60.0 | 59.9 | 16.7 | 16.7 | 1.38 | 90 | 76820 | 10 | 16.0 | 84 |
| Base | 25 | 60.0 | 59.5 | 16.7 | 16.8 | 2.65 | 225 | 192050 | 25 | 19.7 | 126 |
| Base | 50 | 26.1 | 8.6 | 83.3 | 116.7 | 5.39 | 450 | 384100 | 50 | 35.4 | 312 |
| Base | 100 | 11.8 | 4.3 | 150.1 | 233.2 | 10.06 | 820 | 760780 | 100 | 24.0 | 571 |
| LOD | 1 | 60.0 | 59.5 | 16.8 | 16.8 | 0.79 | 7 | 1654 | 1 | 6.2 | 178 |
| LOD | 10 | 60.0 | 59.5 | 16.7 | 16.8 | 1.07 | 70 | 16540 | 10 | 12.0 | 61 |
| LOD | 25 | 60.0 | 59.5 | 16.7 | 16.8 | 2.67 | 175 | 41350 | 25 | 15.3 | 51 |
| LOD | 50 | 60.0 | 59.9 | 16.7 | 16.7 | 6.11 | 350 | 82700 | 50 | 24.0 | 70 |
| LOD | 100 | 60.0 | 59.5 | 16.7 | 16.8 | 11.26 | 640 | 161380 | 100 | 41.9 | 208 |

Five warm-up frames and 40 measured frames per step. The 1% low estimate is the reciprocal of the longest frame in this short run. Repeat with longer samples before setting budgets. At 100 actors the original full suit used 760780 triangles, the new full suit used 609380 and achieved 10.5 FPS in an intermediate run. Distant LOD gives the largest gain. JS memory and animation submission remain bottlenecks. The scene does not represent a crowded room at close range. No physical GPU results or sustained frame-rate guarantee.

## Room probe

Previous Modern Auto, Paul Alpine, 1280 × 720, internal scale 0.50 on SwiftShader. ChatHall averaged 34.13 FPS with p95 50 ms and Reception averaged 20.18 FPS with p95 166.6 ms. Both probes sampled only about 1.8 s after loading.

Latest short room sample, same room probe, during the large asset build. ChatHall averaged 30.54 FPS at scale 0.65, p95 50 ms, 16 draw calls, 6,592 triangles, 1,850 ms load and 9,882,993 bytes transferred. Reception averaged 19.64 FPS at scale 0.50, p95 150 ms, 55 calls, 22,504 triangles, 1,939 ms load and 9,770,230 bytes transferred. Adaptive scale and concurrent disk activity differ from baseline. Neither room shows an average FPS gain. The isolated crowd results predate the final locomotion and bind-pose corrections. Repeat the crowd and room probes on a physical GPU before release.

## Paired probe with 41-joint Expedition suits

Same isolated stage, 5 warmup and 40 measured frames per count on SwiftShader. This time both runs use the same code, pose and camera. Only the suit index range changes. These are short, separate runs and scheduling varies. The reported 1% low is the slowest of 40 frames. The stage has no player network traffic. GPU time is unavailable.

| Range | Rigs | FPS | 1% low | p95 ms | p99 ms | CPU ms | Calls | Triangles | Textures | Heap MiB | Load ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| full | 1 | 60.01 | 59.5 | 16.7 | 16.8 | 1.00 | 7 | 6150 | 1 | 5.4 | 155 |
| full | 10 | 60.01 | 59.5 | 16.7 | 16.8 | 1.92 | 70 | 61500 | 10 | 8.4 | 118 |
| full | 25 | 50.00 | 15.0 | 50.0 | 66.7 | 3.95 | 175 | 153750 | 25 | 19.0 | 83 |
| full | 50 | 13.79 | 5.5 | 116.8 | 183.3 | 7.22 | 350 | 307500 | 50 | 17.8 | 131 |
| full | 100 | 6.40 | 2.4 | 383.4 | 416.7 | 13.28 | 700 | 615000 | 100 | 35.8 | 262 |
| lod | 1 | 60.00 | 59.5 | 16.7 | 16.8 | 1.18 | 7 | 1654 | 1 | 5.5 | 137 |
| lod | 10 | 60.00 | 59.5 | 16.8 | 16.8 | 2.40 | 70 | 16540 | 10 | 8.6 | 89 |
| lod | 25 | 60.01 | 59.5 | 16.7 | 16.8 | 3.36 | 175 | 41350 | 25 | 12.9 | 90 |
| lod | 50 | 60.00 | 59.5 | 16.7 | 16.8 | 8.10 | 350 | 82700 | 50 | 22.8 | 95 |
| lod | 100 | 28.57 | 8.6 | 83.4 | 116.7 | 15.45 | 700 | 165400 | 100 | 46.3 | 328 |

At 100 characters the distant range cut triangles by 73% and the measured average rose from 6.40 to 28.57 FPS. The 83.4 ms p95, 700 calls and 15.45 ms CPU time still leave little headroom. The earlier 60 FPS sample used a different rig and build. No evidence of stable 30 FPS at 100 actors or in real rooms. Next measure head material batching and distance throttling with room lighting enabled.

Reproduce with the web service running.

```powershell
docker compose --profile test run --rm --no-deps -e RUN=full test npx tsx tools/crowd.ts
docker compose --profile test run --rm --no-deps -e RUN=lod test npx tsx tools/crowd.ts
```

## Distant mesh and animation update

Same isolated SwiftShader setup at 5000 units with RUN=lod. The earlier baseline used the middle range at this distance. Two intermediate 100-actor runs before adding the third range averaged 50.0 and 23.8 FPS. The final change reduced 100 visible actors from 165400 to 83800 triangles. Close characters still use their full range. The 700 calls are unchanged. No room, HDR lighting, real users or physical GPU were measured here. Each 40-frame sample is too short to establish sustained FPS.

| Build | Rigs | FPS | 1% low | p95 ms | p99 ms | CPU ms | Calls | Triangles | Textures | Heap MiB | Load ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Previous 1 | 1 | 60.0 | 59.5 | 16.7 | 16.8 | 1.09 | 7 | 1654 | 1 | 5.6 | 178 |
| Previous 1 | 10 | 60.0 | 59.5 | 16.7 | 16.8 | 1.95 | 70 | 16540 | 10 | 12.9 | 67 |
| Previous 1 | 25 | 60.0 | 59.5 | 16.7 | 16.8 | 3.87 | 175 | 41350 | 25 | 16.8 | 62 |
| Previous 1 | 50 | 60.0 | 59.5 | 16.7 | 16.8 | 6.68 | 350 | 82700 | 50 | 17.2 | 101 |
| Previous 1 | 100 | 34.3 | 8.6 | 66.7 | 116.6 | 12.65 | 700 | 165400 | 100 | 39.2 | 263 |
| Updated 1 | 1 | 60.0 | 59.5 | 16.7 | 16.8 | 0.88 | 7 | 838 | 1 | 8.2 | 112 |
| Updated 1 | 10 | 60.0 | 59.9 | 16.7 | 16.7 | 2.38 | 70 | 8380 | 10 | 8.4 | 122 |
| Updated 1 | 25 | 60.0 | 59.5 | 16.7 | 16.8 | 2.41 | 175 | 20950 | 25 | 18.5 | 121 |
| Updated 1 | 50 | 60.0 | 59.5 | 16.8 | 16.8 | 5.26 | 350 | 41900 | 50 | 17.4 | 111 |
| Updated 1 | 100 | 60.0 | 59.5 | 16.7 | 16.8 | 9.61 | 700 | 83800 | 100 | 41.1 | 228 |
| Updated 2 | 1 | 60.0 | 59.9 | 16.7 | 16.7 | 0.94 | 7 | 838 | 1 | 8.3 | 491 |
| Updated 2 | 10 | 60.0 | 59.9 | 16.7 | 16.7 | 2.29 | 70 | 8380 | 10 | 8.5 | 96 |
| Updated 2 | 25 | 60.0 | 59.9 | 16.7 | 16.7 | 2.48 | 175 | 20950 | 25 | 18.4 | 66 |
| Updated 2 | 50 | 60.0 | 59.9 | 16.7 | 16.7 | 5.34 | 350 | 41900 | 50 | 24.5 | 98 |
| Updated 2 | 100 | 50.0 | 20.0 | 33.4 | 50.0 | 10.30 | 700 | 83800 | 100 | 25.2 | 211 |

## Low preset and movement timing

Docker QA, Chromium 141, SwiftShader, i5-13450HX, 1280 × 720, Modern with rig enabled.
Run `tools/inspect-rooms.ts` with `QUALITY=low REFRESH=1 RIG=1 WORLD=GroundZero/groundzero.world ROOMS=Reception,ChatHall`.
Each cell is one short sample of browser animation frame callbacks over at least 1.8 seconds. These are not physical GPU results or sustained game FPS.

| Room | Before FPS / P95 ms | Reduced pixels and movement steps | Final including stationary fast path | Draw calls |
| --- | --- | --- | --- | --- |
| ChatHall | 28.9 / 66.7 | 35.5 / 50.0 | 35.2 / 50.0 | 16 |
| Reception | 21.5 / 133.3 | 21.5 / 83.3 | 20.0 / 99.9 | 55 |

The main 3D buffer has a 360,000 pixel cap at most 0.75 device scale. The full 1280 × 720 case drops from 960 × 540 to 800 × 450. Text and controls retain their original resolution. Portal targets have smaller width limits. Both scenes passed the non-black frame check without reported errors. Reception still needs longer runs on integrated graphics because its average dipped in the last run despite a shorter P95. Profile its geometry and portal draws before reducing resolution further.

## Camera visibility on Modern Low

The [Alt Video Reel](https://www.instagram.com/reel/DhWdBsGq4rO/) shows shelf visibility changing with camera direction in the overhead view. It does not establish which algorithm the author used. Worlds uses camera frustum tests on individual static architectural instances inside batches of at least 64. The main view, mirror and portal passes each supply their own camera. Shadows on High, gameplay objects and collision meshes keep their existing paths.

In isolated Docker QA, Chromium 141 with SwiftShader, 1280 × 720, Reception, Paul in Alpine, the same browser turned the camera 360° in 90 steps of 4° per run. Each run warmed up for 10 frames. The test switched the compaction condition in the QA browser only. Triangle counts are from the main renderer pass, excluding earlier portal passes.

| Run | Compaction | Mean triangles | FPS | P95 ms |
| --- | --- | ---: | ---: | ---: |
| 1 | Off | 18,032 | 21.52 | 100 |
| 2 | On | 10,520 | 19.50 | 100 |
| 3 | On | 10,520 | 21.18 | 100 |
| 4 | Off | 18,032 | 18.56 | 100 |

This reduces submitted triangles by 41.7% during the turn. FPS ranges overlap and P95 is unchanged. An earlier stationary sample fell from 20.7 to 15.1 FPS in Reception during overlapping QA work. The control room ChatHall also slowed from 31.9 to 27.0 FPS with its triangle count unchanged. Verify sustained performance and power use on integrated graphics before extending this beyond Low.
