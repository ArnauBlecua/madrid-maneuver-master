# Roadmap — AUTOESCUELA 3D improvements

User brief: extend (never rebuild) the game in phases; finish one phase, report, wait for go-ahead.

- [x] Phase 1 — Manual / automatic transmission (clutch, gears N/1-5/R, RPM, stalling, restart), camera selection before start, remembered camera, C toggle, cockpit with gauges, mouse look and mirrors
- [x] Phase 2 — PRACTICAR APARCAMIENTO on real Sant Cugat streets / car parks: en línea, en batería (Hospital General), salir del aparcamiento; APARCAMIENTO CORRECTO/INCORRECTO with movements, time, touches, kerb gap, angle; optional guides
- [x] Phase 3 — Sant Cugat del Vallès real road network from OpenStreetMap (centre), zone choice in practice setup (Residencial / Rotondas shown as unavailable)
- [x] Fix: AI cars freezing face to face / at junctions
- [x] Phase 4a — Sant Cugat exam route on real streets (generated instructions, pull-over at the kerb, 25 min limit)
- [x] Phase 4b — Results screen with the path driven and every fault numbered on the map (exam, practice, free driving, parking)
- [x] Conducción libre (sin examinador; errores solo en el resumen final)
- [x] Mapa ampliado: todo Mira-sol y el Hospital General de Catalunya; aparcamientos al aire libre de OSM
- [x] Más tráfico, sobre todo en autopista (≈4× coches)
- [x] Extra faults: inappropriate gear, unsafe reversing (F4)
- [ ] Later — lane position fault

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

## Ronda: examen variado y realismo (nov 2026)
- [x] Examen: arreglar que el examinador se quede atascado en un punto
- [x] Examen: punto de salida y ruta cambian cada vez
- [x] Examen: indicaciones más claras (flecha/distancia, ruta en minimapa)
- [x] Aparcamiento: profesor paso a paso con referencias, sensores con pitido, salida sin chocar
- [x] Puentes y túneles más parecidos a los reales

## Realistic simulator brief (Nov 2026)
- [x] F1 quality setting, progressive loading, asphalt, signs, traffic lights
- [x] F3 AI turn indicators
- [x] F4 safety-distance fault (provisional, 1 s gap)
- [x] F2 inappropriate-gear fault (provisional), shift hint on HUD, 6th gear via sequential shift
- [x] F3 pedestrians crossing outside zebras (AI brakes for them)
- [ ] F3b AI lane changes on multi-lane roads (fixed-loop AI paths need lane-offset support)
- [x] F5a Barcelona Eixample + Gràcia (practice and free driving)
- [x] F5b Madrid neighbourhood (Retiro/Salamanca) done; Valencia and exams outside Sant Cugat pending
- [x] Piscinas exteriores registradas en OSM junto a las casas, con contornos reales en las tres ciudades
- [x] Acabado cinematográfico: carrocerías perfiladas, pintura y cristales PBR, llantas y luces detalladas, asfalto/pintura desgastados, vegetación y contraste mejorados
- [x] Ferrocarril protegido: impedir circular por las vías, trenes circulando y mucho más tráfico en autopista
- [x] Autopista: coches que se atravesaban en incorporaciones (separación y avance lento seguro)
- [x] Rótulos reales de comercios (Mercadona, Telepizza, Domino's, bancos…) desde OpenStreetMap en las tres ciudades
