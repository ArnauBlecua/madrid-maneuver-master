<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules

- The game lives in `src/game/`: `sim/` is pure TypeScript (world layout, car physics, traffic, rules, exam route, evaluation) with no React/three imports; `scene/` only draws sim state; `ui/` holds DOM menus and HUD. Why: rules stay unit-testable and visuals can change without breaking logic.
- One `Game` instance (`sim/game.ts`) owns all per-frame state; a single `useFrame` stepper (priority -1) advances it and the HUD polls it on a timer instead of React state. Why: avoids 60 Hz re-renders.
- World conventions: X east, Z south, yaw 0 faces +Z, positive steer turns left, right-hand traffic, roundabouts counter-clockwise on the map. Why: every rule check and AI path depends on these signs.
- Fault catalogue and pass/fail thresholds live only in `sim/rules-config.ts` and are labelled provisional (not official DGT). Why: the user asked for configurable, clearly non-official criteria.
- Dev-only debug hook: `window.__game` (the live Game, with `sim(seconds)` for fixed-step advancing). Why: lets browser checks deep-link into states despite slow sandbox rendering.
- The game route is client-only (`ssr: false` on `/`). Why: three.js canvas and browser APIs.
- First-person interior (`scene/Cockpit.tsx`) renders mirrors into small render targets, one mirror per frame, with shadow-map updates paused. Mouse look offsets live in `scene/look.ts`. Why: keeps the extra render cost low on integrated GPUs.
- Player preferences (transmission, camera) persist in localStorage via `ui/services.ts` (`loadSettings`/`saveSettings`). Why: the camera choice must be remembered between sessions.
- AI practice plan: `game/coach/plan.ts` is the pure request/response contract (fault tallies, `normalizePlan` clamps model output); `game/coach/practicePlan.functions.ts` is the server function (zod-bounded input); `src/server/ai/practice-plan.server.ts` holds the prompt and the streamed AI Gateway Responses call with a strict JSON schema. History entries store per-type fault tallies so exams can be submitted later; the latest plan is kept in localStorage. Why: prompt and key stay server-side, and the UI never renders unvalidated model output.
- Subdirectories `src/game/sim/` and `src/game/input/` have their own `AGENTS.md`; read them before changing files there.
- Theory test: `src/game/theory/` is pure (question bank `questions.ts`, `THEORY_CONFIG` format, `drawExam`/`gradeExam` in `exam.ts`, tested by `exam.test.ts`); `ui/TheoryScreen.tsx` holds the exam/topic UI and stores results in localStorage. Why: grading rules stay testable and the bank can grow without touching UI.
- Car sound is synthesized in `game/audio/carAudio.ts` (one Web Audio graph with a limiter, created on the first click/key) and fed each frame by `AudioRig`; body pitch/roll and accelerations live in `scene/feel.ts`, written once per frame by `VehicleFeel`. Why: one source for camera sway, body lean and tyre/engine sound.
- Real-street scene layers: `scene/Structures.tsx` draws bridges, tunnels, cuttings and railways from network heights; cuttings punch the ground with a stencil mask (renderOrder -0.5, Canvas `stencil: true`), so every ground-level surface material there must spread `GROUND_STENCIL` from `scene/geom.ts`. Parked cars (`scene/StreetLife.tsx`) are instanced and only drawn near the player. Why: one flat ground plane can show trenches without polygon holes, and thousands of parked cars stay cheap.
- Full-screen map: `ui/BigMap.tsx` opens from the minimap, pauses the Game while open and swallows all keys in the capture phase (Esc / M close); its drawing helpers are reused by `ui/ResultsMap.tsx`; it also lists every shop of the city (search + dots) and "Ir aquí" calls `Game.teleportNear` (never in exams). Why: driving keys must never reach the car behind the map, and both maps look the same.
- Session results: every mode ends in one `ExamResult` (`kind` exam / practice / free / parking, with `mapId`, sampled `trail` and violations with x/z); only exams go to the history. Why: one results screen marks faults on the map for every mode.
- Graphics quality presets live in `src/game/graphics.ts` (pure data, saved in Settings.quality); `GameCanvas` remounts the Canvas when the preset changes, and `SantCugatCity` reveals its layers in stages (streets first, then buildings, trees/signs, details). Why: weak GPUs get a usable preset and the first picture appears quickly.
- Outdoor pools use baked OSM footprints in `scene/pools.json`, selected by map origin and rendered as two merged ground-stencilled meshes in `scene/Pools.tsx`; exclude explicitly indoor, rooftop and non-ground-level pools. Why: real locations remain reproducible without inventing pools or adding hundreds of draw calls.
- Trains are pure kinematic state in `sim/trains.ts` on `RoadNetwork.rails`, drawn by `scene/Trains.tsx`; `RoadNetwork.railPush` and the fences in `Structures.tsx` share the `RAILWAY` corridor so road crossings and different height levels stay open. Why: train movement, drawing and collision cannot disagree.
- Shop signs: `scene/shops.json` holds OSM shops/restaurants/banks plus, in Sant Cugat, real shops OSM lacks from Overture Maps Places (`bake_overture_shops.py.txt`, rerun after re-baking OSM shops; no invented names; every sign stays at its real place) (brand or name) baked onto the nearest building edge with the building index (`scene/fetch_shops.py.txt` + `bake_shops.py.txt`); `scene/Shops.tsx` draws only the 600 nearest as canvas-texture fascias (brand colours table) and buildings carrying a shop get a shop-front ground floor. Why: real names appear where they are without thousands of draw calls.
- Sant Cugat buildings: OSM footprints first, then Catastro footprints that overlap no OSM building are appended (`sim/maps/add_catastro_missing.py.txt`). Why: OSM misses whole housing estates.
