# Torheit

Torheit ist das Spiel, das die Fake-Ads versprechen: Du führst eine wachsende Soldatenhorde durch Rechen-Tore, zerschießt Waffenkisten und überrollst am Ende eine Gegnerarmee. Ein Hyper-Casual-Runner mit Horden-Kampf für den Browser (Handy und Desktop) – bewusst simple Mechanik, schnelle Entscheidungen, riesige Zahlen.

Das vollständige Konzept steht im [Game Design Document](docs/GDD.md).

**Status:** Phase 1 ist fertig: 10 handgebaute Level mit Rechen-Toren, Waffenkisten, Gegnerhorden und Boss. Phase 2 (Spieltiefe) läuft: Dazu kommen Level 11–20 aus dem Level-Generator mit Schießtoren und Hindernissen.

## Spielen

Die aktuelle Version von `main` läuft auf GitHub Pages: <https://freddy811.github.io/torheit/>

Steuerung: Maus oder Finger ziehen, alternativ A/D oder Pfeiltasten. Tippen (oder Enter) startet ein Level und geht nach dem Ergebnis weiter; P oder Esc pausiert. Ins Hauptmenü geht es aus der Pause, vom Ergebnis und aus dem Shop. Den Ton schaltet der Lautsprecher oben rechts im Hauptmenü und in der Pause aus und an. Im Shop (nach jedem Level und im Hauptmenü) gibt es für Münzen dauerhafte Upgrades. Jedes geschaffte Level gibt 1 bis 3 Sterne, je nachdem, wie viele Soldaten übrig sind. Unter „Level“ im Hauptmenü lassen sich geschaffte Level wiederholen, um Sterne nachzuholen; Münzen gibt es dabei nur für ein besseres Ergebnis als bisher. Level, Münzen, Upgrades und Sterne werden im Browser gespeichert und lassen sich im Hauptmenü zurücksetzen. Nach Level 20 beginnt das Spiel wieder bei Level 1.

Debug-Schalter in der URL: `?debug` FPS- und Draw-Call-Anzeige, `?army=300` Start-Armee, `?mg` Start mit Maschinengewehr, `?weapon=laser` Start mit dieser Waffe (`pistol`, `shotgun`, `machineGun`, `rocket`, `laser`), `?level=2` direkt dieses Level (ein Sieg bringt Münzen, setzt den gespeicherten Level-Stand aber nie zurück), `?gates` Testlevel mit Schießtoren, `?obstacles` Testlevel mit Hindernissen, `?weapons` Testlevel mit allen Waffen, `?moving` Testlevel mit Wandertoren, `?vehicles` Testlevel mit Panzern und Hubschraubern, `?boosts` Testlevel mit Upgrades aus Kisten, `?stumble` etwa alle zwei Sekunden stolpert ein Soldat (sonst nur alle 8–15 Sekunden), `?stress` Leistungsmessung.

`?gates` spielt statt der echten Level ein kurzes Testlevel mit Schießtoren, etwa 25 Sekunden lang: <https://freddy811.github.io/torheit/?gates>. Wer erst kurz vor dem ersten Tor die Seite wechselt, verliert, weil dann kein Tor genug Treffer hat. Der Spielstand bleibt unberührt. Der Hinweis „Draufschießen!“, den es sonst nur beim allerersten Schießtor gibt, erscheint hier nach jedem Neuladen.

| Abschnitt | Waffe | Linkes Tor | Rechtes Tor |
| --- | --- | --- | --- |
| 1 | Pistole | wird positiv | steigt, bleibt aber negativ |
| 2 | Pistole | erreicht früh sein Maximum, danach treffen die Schüsse die Kiste dahinter | erreicht sein Maximum später |
| 3 | Kiste mit Maschinengewehr vor dem Tor | zählt schnell hoch | normales Tor (+100): Die Schüsse gehen auf die Horde dahinter |
| 4 | Maschinengewehr, Horde vor dem Tor | erreicht sein Maximum | große Zahlen |

`?obstacles` spielt ein Testlevel mit allen vier Hindernissen, etwa 35 Sekunden lang: <https://freddy811.github.io/torheit/?obstacles>. Bis zum Boss gibt es keine Gegner, jeder Verlust kommt also von einem Hindernis. Wer rechtzeitig die Seite wechselt, verliert niemanden. Der Spielstand bleibt unberührt.

| Abschnitt | Armee | Erst | Dann |
| --- | --- | --- | --- |
| 1 | klein (20) | Sägeblatt links | Hammer rechts |
| 2 | klein (bis 30) | Abgrund links | Walze rechts |
| 3 | groß (über 500) | Sägeblatt links | Hammer rechts |
| 4 | groß | Abgrund links | Walze rechts |
| 5 | groß | Abgrund rechts, 12 Einheiten vor dem besseren Tor (×2): Wer danach gleich nach rechts wechselt, verliert niemanden | |

`?weapons` spielt ein Testlevel, in dem jede Waffe einmal vorkommt, über Waffentore (violett, mit Symbol und Name der Waffe) und Kisten, etwa 35 Sekunden lang: <https://freddy811.github.io/torheit/?weapons>. Jeder Weg gewinnt. Mit `?weapons&weapon=rocket` beginnt es mit dem Raketenwerfer statt der Pistole. Der Spielstand bleibt unberührt.

| Abschnitt | Waffe | Linkes Tor | Rechtes Tor | Danach |
| --- | --- | --- | --- | --- |
| 1 | Pistole, gleich eine Kiste mit der Schrotflinte | Schrotflinte: Die hat die Armee schon, also „+10 % FEUERRATE“ | ×3 | eine Horde stürmt heran: Die Schrotflinte trifft aus der Nähe mit jeder Kugel |
| 2 | Schrotflinte | Laser | +40 | eine zähe Kiste (+40) und eine lange Horde: Der Laser geht durch die Kiste hindurch in die Horde |
| 3 | Laser oder Schrotflinte | ×2 | Maschinengewehr, für den Laser ein Rückschritt | eine Kiste mit dem Laser: Wer ihn noch hat, bekommt +10 % Feuerrate |
| 4 | Laser | Schießtor | +50 | jeder Strahl zählt das Tor um 1 hoch und trifft die Kiste mit dem Raketenwerfer dahinter. Der ist nicht besser: Der Laser bleibt, +10 % Feuerrate |
| 5 | Laser | Raketenwerfer | +100 | Boss: Mit dem Raketenwerfer fällt er schneller |

`?moving` spielt ein Testlevel mit sechs Wandertoren, etwa 35 Sekunden lang: <https://freddy811.github.io/torheit/?moving>. Es gibt keine Gegner vor dem Boss, und jeder Weg gewinnt. Der Spielstand bleibt unberührt.

| Abschnitt | Armee | Wandertor | Wo die Armee es trifft |
| --- | --- | --- | --- |
| 1 | klein (10) | +20: treffen | ganz rechts |
| 2 | klein | ÷3: verfehlen | links, gleitet noch nach außen |
| 3 | klein | Maschinengewehr | links, kommt schon zurück |
| 4 | groß (über 400, aus der Kiste davor) | Schießtor: Wer davor bleibt, bekommt alle Treffer | rechts, gleitet noch nach außen |
| 5 | groß | ÷2: verfehlen | links, gleitet noch nach außen |
| 6 | groß | ×2: treffen | links, hat gerade gewendet |

`?vehicles` spielt ein Testlevel mit Panzern und Hubschraubern aus Kisten, etwa 40 Sekunden lang: <https://freddy811.github.io/torheit/?vehicles>. Jeder Weg gewinnt. Der Spielstand bleibt unberührt.

| Abschnitt | Armee | Was kommt | Worauf achten |
| --- | --- | --- | --- |
| 1 | klein (12) | Kisten mit Panzer und Hubschrauber, dann ×2 oder +27 | Dazu kommen nur Soldaten, die Fahrzeuge bleiben einzeln |
| 2 | klein | −32 auf beiden Seiten, dahinter eine Horde | Erst fallen die Soldaten, dann ist der Panzer beschädigt: dunkler, seine Zahl sinkt unter 10 |
| 3 | klein | Kisten mit dem zweiten Panzer und dem zweiten Hubschrauber, dann +500 oder ×20 | Zwei Panzer hintereinander, einer beschädigt |
| 4 | groß | Abgrund rechts, dann Sägeblatt links | Wer hineinläuft, verliert den Panzer ganz, die Hubschrauber fliegen darüber |
| 5 | groß | +50 oder −20, eine zähe Kiste (+100), eine lange Horde, dann der Boss | Granaten explodieren mit Radius 2, Hubschrauber schießen nur auf die Kiste |

`?boosts` spielt ein Testlevel mit Upgrades aus Kisten, etwa 35 Sekunden lang: <https://freddy811.github.io/torheit/?boosts>. Jedes Upgrade kommt zweimal vor: gelb Feuerrate +15 %, orange Schaden +25 %, türkis Reichweite +20 %. Jeder Weg gewinnt. Mit `?boosts&weapon=laser` beginnt es mit dem Laser. Der Spielstand bleibt unberührt.

| Abschnitt | Kisten | Tore | Worauf achten |
| --- | --- | --- | --- |
| 1 | Feuerrate links, dann Schaden rechts | danach +30 oder ×2 | Farbe und Symbol sind früh zu erkennen, der Text steigt über der Armee auf |
| 2 | Reichweite, dahinter Stürmer mit Schilden | davor Schrotflinte oder ×3 | Die Upgrades gelten auch mit der Schrotflinte |
| 3 | Panzer, dann Reichweite | danach Schießtor oder +60 | Auch der Panzer schießt weiter. Das Schießtor zählt früher hoch |
| 4 | Feuerrate links und Schaden rechts, dicht hintereinander, dahinter eine lange Horde | davor +50 | Zwei Upgrades kurz nacheinander |
| 5 | Maschinengewehr | davor ×2 oder +150 | Alle Upgrades bleiben, der Boss fällt schnell |

`?stress` startet sofort eine Szene mit voller Last: 300 Soldaten mit Maschinengewehr, vier bis fünf Horden zu je 300 Figuren in Sicht, Dauerfeuer. Nach einer Minute steht unten links das Ergebnis: Bilder pro Sekunde im Schnitt und im langsamsten Prozent, längstes Bild, Rechenzeit pro Bild (JS), Draw Calls. Ist die Bildrate niedrig, die Rechenzeit aber klein, bremst die Grafik und nicht der Code. Der Spielstand bleibt unberührt.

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
| `npm run levels` | Level 11–20 und den Maßstab der Bonus-Treppe neu erzeugen (siehe unten), dauert einige Minuten auf der Hälfte der Prozessorkerne. `npm run levels -- 15 17` erzeugt nur Level 15–17 neu |

### Aufbau von `src/`

Der Code ist in einen modusneutralen Kern und Spielmodi getrennt, damit der geplante Modus „Kanone“ den Kern wiederverwenden kann. Importiert wird nur von rechts nach links:

`core` ← `app` ← `modes/<name>` ← `main.ts`

| Ordner | Was hineingehört |
| --- | --- |
| `core/` | Was jeder Modus braucht: Armee und Formation, Lenk-Trägheit und Eingabe, Tore, Kisten, Gegnergruppen und 1:1-Kampf, Hindernisse, Waffen und Schüsse, Zahlenanzeige, Effekte, Münzen, Upgrades mit Preis und Wirkung. Kennt keinen Modus: Positionen und Feldbreite kommen von außen, Ergebnisse gehen als Rückgabewert oder Ereignis zurück. |
| `app/` | Der Rahmen um die Modi: Hauptmenü, Level-Auswahl, Spielablauf mit Pause und Speicherstand, HUD, Ergebnis-Bildschirm, Shop, Bühne (Renderer, Licht), FPS-Anzeige. Kennt ebenfalls keinen Modus. |
| `modes/runner/` | Der Runner: Strecke, Auto-Lauf, Kamera, Level-Format und Level-Daten, Finale mit Boss. `runner.ts` ist der Einstieg, `logic/level-check.ts` prüft, ob ein Level schaffbar ist. |
| `main.ts` | Steckt alles zusammen: URL-Schalter, Bedienung des Ablaufs, Bildschleife. |

In jedem Bereich liegt reine Logik ohne DOM und Three.js in `logic/`, die Darstellung in `render/`, die Eingabe in `input/` und die Tonausgabe in `audio/`. Klänge sind keine Dateien: `core/logic/sound-synth.ts` berechnet sie, `sound-cues.ts` legt fest, wann und wie laut sie klingen. Tests liegen daneben (`*.test.ts`). Die Regeln für alle Level stehen in `modes/runner/testing/` und laufen in Zehnergruppen (`levels-1-10.test.ts` und so weiter), damit die Tests auf mehrere Prozesse verteilt sind. `src/boundaries.test.ts` prüft diese Regeln und läuft in der CI mit.

Einen neuen Modus anlegen:

1. Ordner `modes/<name>/` mit `logic/`, `render/` und einer Einstiegsklasse nach dem Vorbild von `runner.ts` (`load`, `step`, `settled`, `draw`).
2. Bausteine aus `core/` nutzen. Nie aus einem anderen Modus importieren: Was zwei Modi brauchen, zieht in den Kern um.
3. In `main.ts` anschließen.

### Level-Generator

Level 11–20 baut `modes/runner/logic/level-generator.ts` aus den Bausteinen in `level-blocks.ts`, jeder mit einem Mindest-Level. Sie liegen fertig geprüft in `generated-levels.json`, das Spiel selbst erzeugt nichts. Wer am Generator, an den Bausteinen oder an Spielwerten etwas ändert, das diese Level betrifft, bekommt einen roten Test und erzeugt die Datei mit `npm run levels` neu.

Derselbe Befehl schreibt `best-armies.json`: die Restarmee auf dem besten Weg jedes Levels, auch der handgebauten. Daran misst die Bonus-Treppe (`stairs.ts`) den Multiplikator. Ein Test wird rot, sobald die Werte nicht mehr stimmen.

Jeder Push und Pull Request läuft durch die CI (Typecheck, Tests, Build). Ein Push auf `main` deployt automatisch nach GitHub Pages.

## Lizenz

[MIT](LICENSE)
