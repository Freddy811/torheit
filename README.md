# Torheit

Torheit ist das Spiel, das die Fake-Ads versprechen: Du führst eine wachsende Soldatenhorde durch Rechen-Tore, zerschießt Waffenkisten und überrollst am Ende eine Gegnerarmee. Ein Hyper-Casual-Runner mit Horden-Kampf für den Browser (Handy und Desktop) – bewusst simple Mechanik, schnelle Entscheidungen, riesige Zahlen.

Das vollständige Konzept steht im [Game Design Document](docs/GDD.md).

**Status:** Grundgerüst – eine laufende Platzhalter-Szene, noch keine Spielmechanik.

## Spielen

Die aktuelle Version von `main` läuft auf GitHub Pages: <https://freddy811.github.io/torheit/>

Steuerung: Maus oder Finger ziehen, alternativ A/D oder Pfeiltasten. Tippen (oder Enter) startet ein Level und geht nach dem Ergebnis weiter; P oder Esc pausiert, von dort geht es auch ins Hauptmenü. Das erreichte Level wird im Browser gespeichert und lässt sich im Hauptmenü zurücksetzen.

Debug-Schalter in der URL: `?debug` FPS- und Draw-Call-Anzeige, `?army=300` Start-Armee, `?mg` Start mit Maschinengewehr, `?level=2` direkt dieses Level.

## Entwicklung

Voraussetzung: Node.js 22 oder neuer (die CI nutzt die Version aus `.nvmrc`).

| Befehl | Zweck |
| --- | --- |
| `npm install` | Abhängigkeiten installieren |
| `npm run dev` | Dev-Server mit Hot Reload unter http://localhost:5173/torheit/ (FPS-Anzeige immer an) |
| `npm run build` | Produktions-Build nach `dist/` |
| `npm run preview` | Den Build lokal ansehen |
| `npm test` | Unit-Tests (Vitest) einmal ausführen; `npm run test:watch` im Watch-Modus |
| `npm run typecheck` | TypeScript prüfen |

Aufbau von `src/`:

- `logic/` – reine Spiellogik ohne DOM und Three.js (Tor-Rechnung, Steuerung, Formation), Tests liegen daneben (`*.test.ts`)
- `render/` – alles mit Three.js: Bühne, Strecke, Armee als `InstancedMesh`, FPS-Anzeige
- `input/` – Eingaben von Maus, Touch und Tastatur
- `main.ts` – verbindet alles und enthält die Spielschleife

Jeder Push und Pull Request läuft durch die CI (Typecheck, Tests, Build). Ein Push auf `main` deployt automatisch nach GitHub Pages.

## Lizenz

[MIT](LICENSE)
