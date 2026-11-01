# Roadmap — AUTOESCUELA 3D improvements

User brief: extend (never rebuild) the game in phases; finish one phase, report, wait for go-ahead.

- [x] Phase 1 — Manual / automatic transmission (clutch, gears N/1-5/R, RPM, stalling, restart), camera selection before start, remembered camera, C toggle, cockpit with gauges, mouse look and mirrors
- [ ] Phase 2 — PRACTICAR APARCAMIENTO (parallel, perpendicular fwd/rev, leaving a space), parking evaluation, guides in practice only (waits on user go-ahead)
- [x] Phase 3 — Sant Cugat del Vallès real road network from OpenStreetMap (centre), zone choice in practice setup (Residencial / Rotondas shown as unavailable)
- [x] Fix: AI cars freezing face to face / at junctions
- [x] Phase 4a — Sant Cugat exam route on real streets (generated instructions, pull-over at the kerb, 25 min limit)
- [ ] Phase 4b — Results with transmission/camera and clickable fault locations on a map (waits on user go-ahead)
- [ ] Later — full main menu rework (EXAMEN PRÁCTICO, CONDUCCIÓN LIBRE, …), extra faults (inappropriate gear, unsafe reversing, lane position)

## Controllers brief (separate track)
- [x] C1 — Gamepad API, PlayStation/Xbox detection ("Mando conectado"), analog stick/triggers, default bindings, pause on disconnect, headlights + hazard lights
- [x] C2 — Control settings screen: keyboard + pad remapping, steering sensitivity
- [x] C3 — Hardware abstraction, steering wheel / pedal / H-shifter calibration screen, diagnostic screen, 5 or 6 gears, analog clutch
- [ ] C3b — Native hardware bridge for devices the browser cannot see (design only so far)
- [ ] C4 — Physics refinements and force-feedback/vibration investigation (waits on user go-ahead)

- [x] AI practice plan: submit exam results, get a personalised plan (Lovable AI)
- [x] Theory test (permiso B): 30 questions / 30 min / max 3 errors, topic practice with explanations

## Realismo general
- [x] Sonido: motor según revoluciones, rodadura, viento, chirrido de ruedas, claxon (B), golpes, ambiente
- [x] Sensación: balanceo y cabeceo de la carrocería, vibración de cámara
- [x] Tráfico: más coches, furgonetas; peatones por las aceras
- [x] Ciudad: bordillos, farolas, árboles en avenidas, plantas bajas, cielo degradado
- [x] Puentes y túneles con altura (capas OSM), rampas con pendiente, vías del tren; motos, autobuses con paradas; coches aparcados
- [x] Mapa grande al pulsar el minimapa (todo Sant Cugat, posición, ruta del examen)
