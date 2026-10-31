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
- `sim/route.test.ts` drives the full exam route with a rule-abiding robot and expects zero faults; keep it passing after changing roads, route legs or rule checks. Why: catches false-positive faults.
- Dev-only debug hook: `window.__game` (the live Game, with `sim(seconds)` for fixed-step advancing). Why: lets browser checks deep-link into states despite slow sandbox rendering.
- The game route is client-only (`ssr: false` on `/`). Why: three.js canvas and browser APIs.
- Powertrain lives in `sim/transmission.ts` (manual clutch/engine model and automatic P/R/N/D); `Game.step` feeds its acceleration into `stepCar` via `DriveInput.engine`, while the legacy pedal path in `stepCar` stays for tests and the menu car. Feel constants are in `GEARBOX`; `transmission.test.ts` pins stall/pull-away behaviour. Why: gearbox tuning must not silently break the exam route or rule checks.
- First-person interior (`scene/Cockpit.tsx`) renders mirrors into small render targets, one mirror per frame, with shadow-map updates paused. Mouse look offsets live in `scene/look.ts`. Why: keeps the extra render cost low on integrated GPUs.
- Player preferences (transmission, camera) persist in localStorage via `ui/services.ts` (`loadSettings`/`saveSettings`). Why: the camera choice must be remembered between sessions.
- Controller input: `src/game/input/gamepad.ts` holds pure Gamepad-API mapping (standard layout, dead zones, curves, default bindings); `ui/useGamepads.ts` polls once per frame and writes analog values to `Game.pad`, which `Game.step` merges with the keyboard (keyboard steer wins when pressed). Why: one physics path for keyboard and pads, and mapping stays unit-testable.
- Hardware abstraction: every device is a `RawDevice` (axes/buttons) from a `RawDeviceProvider` (`ui/hardwareStore.ts`: Gamepad API now; a native bridge provider can be appended). `input/hardware.ts` maps raw channels via a saved `HardwareConfig` (wheel axis + 180/540/900 range, calibrated pedal rest/full travel, H-shifter buttons, wheel buttons) into `HardwareInput` (`Game.pad`). Real pedals set `clutchPedal` (direct pedal travel), wheels set `steerAbsolute` (no speed-based lock reduction), shifters set `shifterGear` (engage only with clutch down; grind = fault + neutral). Why: keyboard, pads and wheels share one physics path, and new hardware only needs a provider.
- AI practice plan: `game/coach/plan.ts` is the pure request/response contract (fault tallies, `normalizePlan` clamps model output); `game/coach/practicePlan.functions.ts` is the server function (zod-bounded input); `src/server/ai/practice-plan.server.ts` holds the prompt and the streamed AI Gateway Responses call with a strict JSON schema. History entries store per-type fault tallies so exams can be submitted later; the latest plan is kept in localStorage. Why: prompt and key stay server-side, and the UI never renders unvalidated model output.
- Remappable controls: `input/controls.ts` (pure) owns key actions, default keys, pad button bindings, steering settings, conflict rules (a key does one thing; pad buttons swap; Escape always pauses) and `sanitizeControls`. `ui/controlsStore.ts` persists them and feeds the keyboard handler (`buildKeyMap`), `resolveInput` (pad bindings + stick tuning) and `Game.steerTuning`. Why: every input path reads one saved config and remapping stays unit-testable.
- Maps: the Game talks to the active area only through `WorldMap` (`sim/maps/index.ts`). The grid circuit wraps `world.ts`; real areas use `RoadNetwork` (`sim/maps/network.ts`) built from baked OpenStreetMap JSON (`santcugat.json`, regenerated by `extract_osm.py.txt`). Grid junction-box rules run only on the circuit; real maps use stop lines (OSM traffic signals / STOP nodes) and junction circles. Why: real geometry is not axis-aligned, and the exam route and its robot test must keep working on the circuit.
- AI right of way (`traffic.ts` `stepAI`): follow the car in our lane; otherwise yield to roundabout traffic, then priority to the right, ignore oncoming lanes, and a deadlock breaker after a few seconds. `maps/santcugat.test.ts` asserts no AI car stays stopped over 45 s on any map. Why: symmetric yielding froze traffic.
