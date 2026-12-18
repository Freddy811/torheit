# Torheit – Modus 2: Kanone

18\. Dez. 2026 · @Frederik

## Auftrag an Claude Code

Baue in Torheit einen zweiten Spielmodus „Kanone“: Eine feste Kanone am unteren Rand schickt Soldaten nach oben, die durch Tore wachsen und eine Gegnerbasis zerstören, während Gegnerwellen von oben anstürmen. Dieses Dokument ergänzt das Torheit-GDD; alles, was hier nicht geregelt ist, gilt von dort.

Voraussetzungen, bevor du anfängst:

- Phase 1 bis 3 aus dem GDD sind fertig und der Runner-Modus läuft.
- Der gemeinsame Kern (Armee, Tore, Blöcke mit HP, Kampf, Waffen, Zahlenanzeige, Effekte, Shop) ist vom Runner getrennt. Ist er das nicht, zuerst diese Trennung herstellen und den Runner-Modus danach unverändert testen.

Grundregeln:

- Den Kern wiederverwenden, nicht kopieren. Erweiterungen am Kern so bauen, dass der Runner weiter funktioniert.
- Alle Zahlen in diesem Dokument sind Startwerte fürs Balancing und gehören in eine zentrale Konfigurationsdatei.
- In der Reihenfolge aus Abschnitt „Umsetzung“ arbeiten und nach jedem Schritt die Abnahmekriterien prüfen.
- Keine Namen, Figuren oder Grafiken aus echten Spielen übernehmen.

## Spielprinzip und Ablauf

Eine Runde ist ein Tauziehen auf einem festen Spielfeld: Wer zuerst die Basis des anderen erreicht und zerstört, gewinnt. Eine Runde dauert 60 bis 180 Sekunden.

1. **Start:** Unten steht die eigene Kanone, oben die Gegnerbasis mit HP-Zahl. Dazwischen liegt das Spielfeld mit Toren und Blöcken.
2. **Feuern:** Solange der Spieler hält, schießt die Kanone in festem Takt einzelne Soldaten nach oben.
3. **Wachsen:** Soldaten laufen geradeaus nach oben. Jedes Tor, das sie passieren, verändert ihre Zahl (aus 1 Soldat werden z. B. 3).
4. **Gegenwehr:** Die Basis schickt in Wellen Gegner nach unten. Treffen Soldaten und Gegner aufeinander, fallen beide 1:1.
5. **Koloss:** Jeder abgefeuerte Soldat lädt eine Leiste. Ist sie voll, kann der Spieler einen Koloss abfeuern.
6. **Ende:** Sieg bei 0 HP der Basis, Niederlage wenn Gegner die Kanone erreichen. Danach Belohnung wie im Runner-Modus.

## Steuerung und Kamera

Der Spieler steuert nur die seitliche Position der Kanone und ob sie feuert.

| Eingabe | Handy | Desktop |
| --- | --- | --- |
| Kanone verschieben und feuern | Finger halten und seitlich ziehen | Maustaste halten und ziehen, oder A/D bzw. Pfeiltasten plus Leertaste |
| Feuer stoppen | Finger loslassen | Taste loslassen |
| Koloss abfeuern | Auf die volle Leiste tippen | Klick auf die Leiste oder E |
| Pause | Pause-Knopf | Esc |

- Die Kanone fährt auf einer Schiene am unteren Rand, mit derselben Trägheit wie die Armee im Runner.
- Die Kamera ist fest: schräg von unten hinter der Kanone, das ganze Spielfeld bis zur Basis im Bild, Hochformat.
- Nur bei Sieg oder Niederlage fährt die Kamera kurz an die Basis bzw. die Kanone heran.

## Spielfeld-Elemente

Anders als im Runner sind Soldaten hier einzelne Figuren, die unabhängig laufen. Tore wirken deshalb auf jeden Soldaten einzeln, der sie durchläuft.

| Element | Verhalten | Startwerte |
| --- | --- | --- |
| Kanone | Schiebt sich auf der Schiene, feuert beim Halten einzelne Soldaten | 4 Soldaten pro Sekunde |
| Tor ×N | Jeder durchlaufende Soldat wird zu N Soldaten | ×2, ×3 |
| Tor +N | Jeder durchlaufende Soldat bekommt N Begleiter dazu | +1, +3 |
| Tor −N, ÷N | Nimmt Soldaten weg, Rest läuft weiter | −2, ÷2 |
| Wandertor | Wie die Tore oben, gleitet aber seitlich hin und her | Eine Seite zur anderen in 3 s |
| Block | Steht im Weg, trägt HP-Zahl; jeder Soldat, der hineinläuft, zieht 1 HP ab und verschwindet | 50–500 HP |
| Gegner (normal) | Läuft nach unten, fällt 1:1 gegen Soldaten | 1 Leben |
| Gegner (Brocken) | Langsamer, braucht mehrere Soldaten | 5 Leben |
| Gegnerbasis | Oben, HP-Zahl, schickt Gegnerwellen | 300–5000 HP, Welle alle 6 s |
| Koloss | Große eigene Einheit aus der vollen Leiste, läuft langsam, zählt wie 20 Soldaten | 20 Leben, wird von Toren nicht vervielfältigt |

Wichtige Regel für die Umsetzung: Jeder Soldat merkt sich, welche Tore er schon passiert hat. Neue Soldaten aus einem Tor erben diese Liste. So löst ein Tor für dieselbe Gruppe nie zweimal aus und es entsteht keine Endlosvermehrung.

## Kampf, Sieg und Niederlage

Die Regeln nutzen den 1:1-Kampf aus dem Kern, erweitert um Leben pro Figur.

- **Begegnung:** Berühren sich ein Soldat und ein Gegner, verlieren beide 1 Leben. Wer bei 0 ist, verschwindet.
- **Basis treffen:** Jeder Soldat, der die Basis erreicht, zieht 1 HP ab und verschwindet. Der Koloss zieht 20 HP ab.
- **Sieg:** Basis-HP auf 0. Alle verbleibenden Gegner verschwinden sofort.
- **Niederlage:** Ein Gegner erreicht die Kanone. Kein Leben-System, ein Treffer reicht.
- **Zeitlimit:** Nach 180 Sekunden kommen die Wellen doppelt so schnell, damit keine Runde ewig dauert.
- **Sterne:** 3 Sterne bei Sieg unter 90 s, 2 unter 140 s, sonst 1.

## Level-Aufbau und Schwierigkeit

Jedes Kanonen-Level ist eine handgebaute Datei (JSON): Feldbreite, Positionen der Tore und Blöcke, Basis-HP und Wellenplan. Der Modus hat seine eigene Level-Reihe neben dem Runner.

- Das Feld ist in 3 bis 5 Spuren gedacht. Tore liegen nebeneinander, damit der Spieler zwischen guten und schlechten Wegen wählt.
- Gute Tore liegen oft hinter einem Block oder neben einem ÷-Tor, damit Zielen sich lohnt.
- Ein Wellenplan legt fest, wann welche Gegner in welcher Spur starten.

| Level | Neues Element |
| --- | --- |
| 1–3 | Nur ×- und +-Tore, schwache Wellen |
| 4–6 | −- und ÷-Tore, Blöcke |
| 7–10 | Koloss, Brocken-Gegner |
| 11–20 | Wandertore, dichtere Wellen |
| ab 21 | Mischungen, Basis-HP steigt pro Level um etwa 15 % |

Nach drei Niederlagen im selben Level sinken Basis-HP und Wellenstärke leicht, wie im Runner.

## Progression und Shop

Beide Modi teilen Münzen, Sterne, Skins und den Shop. Der Shop bekommt einen eigenen Bereich „Kanone“.

| Kanonen-Upgrade | Wirkung pro Stufe | Max. Stufe |
| --- | --- | --- |
| Feuerrate | +0,25 Soldaten pro Sekunde | 12 |
| Koloss-Leiste | Lädt 8 % schneller | 10 |
| Koloss-Stärke | +2 Leben und +2 Basis-Schaden | 10 |
| Doppelschuss | Chance, dass ein Schuss 2 Soldaten abfeuert, +3 % | 10 |

- Münzen gibt es für jeden Sieg, mehr für mehr Sterne.
- Der neue Modus wird im Hauptmenü freigeschaltet, sobald der Runner Level 10 geschafft hat.

## Umsetzung

In dieser Reihenfolge bauen. Jeder Schritt ist erst fertig, wenn seine Abnahmekriterien erfüllt sind und der Runner-Modus weiter läuft.

1. **Kern prüfen:** Sicherstellen, dass Armee-Darstellung, Tor-Rechnung und Kampf ohne Runner-Code nutzbar sind.
   - Abnahme: Runner-Tests laufen unverändert grün.
2. **Spielfeld und Kanone:** Festes Feld, Kamera, Kanone auf der Schiene, Soldaten laufen nach oben.
   - Abnahme: 4 Soldaten pro Sekunde, Kanone folgt Finger und Maus.
3. **Tore pro Soldat:** ×, +, −, ÷ mit der Merkliste aus „Spielfeld-Elemente“.
   - Abnahme: Ein Soldat durch ×3 und danach +1 ergibt genau 6 Soldaten. Kein Tor löst doppelt aus.
4. **Basis, Wellen, Kampf:** Basis mit HP, Wellenplan, 1:1-Kampf, Sieg und Niederlage.
   - Abnahme: Ein Testlevel ist gewinnbar und verlierbar.
5. **Blöcke, Koloss, Brocken, Wandertore.**
   - Abnahme: Jedes Element hat einen eigenen Test.
6. **Level 1–10, Shop-Bereich, Freischaltung im Menü.**
   - Abnahme: Level 1–10 sind am Stück durchspielbar.
7. **Leistung:** Bis zu 600 Figuren gleichzeitig (Soldaten plus Gegner).
   - Abnahme: 60 fps auf einem Mittelklasse-Handy; darüber werden Figuren zusammengefasst wie im Runner.

Automatische Tests mindestens für: Tor-Rechnung pro Soldat, Merkliste der Tore, Kampf mit Leben, Basis-Schaden, Sieg- und Niederlage-Bedingung.

## Offene Fragen

Bis diese Fragen geklärt sind, gelten die Startwerte oben. Claude Code fragt bei Bedarf nach.

- Sollen die Waffen aus dem Runner hier eine Rolle spielen, z. B. als Munitionsart der Kanone?
- Soll es Waffenkisten auf dem Feld geben, die Soldaten aufbrechen?
- Gefallen 3D-Ansicht und Hochformat auch hier, oder lieber flache Draufsicht?
- Soll der Modus einen eigenen Namen im Menü bekommen?
