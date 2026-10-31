# Roadmap — AUTOESCUELA 3D improvements

User brief: extend (never rebuild) the game in phases; finish one phase, report, wait for go-ahead.

- [x] Phase 1 — Manual / automatic transmission (clutch, gears N/1-5/R, RPM, stalling, restart), camera selection before start, remembered camera, C toggle, cockpit with gauges, mouse look and mirrors
- [ ] Phase 2 — PRACTICAR APARCAMIENTO (parallel, perpendicular fwd/rev, leaving a space), parking evaluation, guides in practice only (waits on user go-ahead)
- [ ] Phase 3 — Sant Cugat del Vallès real road network (OpenStreetMap geometry if Google Maps terms forbid reuse), zone selection screen (waits on user go-ahead)
- [ ] Phase 4 — Sant Cugat exam routes, richer examiner instructions, clickable fault locations on a map (waits on user go-ahead)
- [ ] Later — full main menu rework (EXAMEN PRÁCTICO, CONDUCCIÓN LIBRE, …), extra faults (inappropriate gear, unsafe reversing, lane position)

## Controllers brief (separate track)
- [x] C1 — Gamepad API, PlayStation/Xbox detection ("Mando conectado"), analog stick/triggers, default bindings, pause on disconnect, headlights + hazard lights
- [ ] C2 — Rebinding PlayStation/Xbox pad buttons and pad sensitivity sliders (wheel calibration + diagnostics already done in C3)
- [x] C3 — Hardware abstraction, steering wheel / pedal / H-shifter calibration screen, diagnostic screen, 5 or 6 gears, analog clutch
- [ ] C3b — Native hardware bridge for devices the browser cannot see (design only so far)
- [ ] C4 — Physics refinements and force-feedback/vibration investigation (waits on user go-ahead)

- [x] AI practice plan: submit exam results, get a personalised plan (Lovable AI)
