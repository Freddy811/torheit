# Torheit – Game Design Document

Dec 18, 2026 · @Frederik

## Überblick

Torheit ist das Spiel, das die Fake-Ads versprechen: Du führst eine wachsende Soldatenhorde durch Rechen-Tore, zerschießt Waffenkisten und überrollst am Ende eine Gegnerarmee. Die Mechanik ist bewusst simpel. Der Reiz liegt in schnellen Entscheidungen und riesigen Zahlen.

Vorbild sind die Werbespots für Strategiespiele wie Last War oder Evony, in denen eine Mini-Spielszene gezeigt wird, die im echten Spiel kaum vorkommt. Torheit macht genau diese Szene zum ganzen Spiel. Der Name spielt auf die Tore und auf die oft absichtlich dummen Entscheidungen in den Ads an.

| Eckdaten | Festlegung |
| --- | --- |
| Genre | Hyper-Casual-Runner mit Horden-Kampf |
| Plattform | Browser (HTML5), Handy und Desktop |
| Format | Hochformat 9:16, am Desktop mittig mit Rand |
| Level-Dauer | 30–60 Sekunden auf dem besten Weg, Level 1–3 höchstens 45 |
| Steuerung | Ein Finger bzw. Maus, nur links/rechts |
| Ton | Bunt und laut, ernst gemeintes faires Spiel mit Augenzwinkern |
| Geschäftsmodell | Keins: privates Projekt, keine Werbung, keine Käufe |

Torheit übernimmt keine Namen, Figuren oder Grafiken der beworbenen Spiele, nur das allgemeine Spielprinzip.

## Core Loop und Level-Ablauf

Jedes Level ist ein kurzer Lauf: Armee aufbauen, Armee einsetzen, Belohnung kassieren, stärker ins nächste Level. Ein Level ist geschafft, wenn der Boss bzw. die Gegnerbasis am Ende fällt. Verloren ist es, sobald die Armee auf 0 sinkt.

Ablauf eines Levels:

1. **Start:** Die Armee beginnt mit der Startgröße aus den Upgrades (anfangs 1 Soldat).
2. **Aufbau-Strecke:** Die Armee läuft automatisch vorwärts. Der Spieler lenkt sie durch Tore und schießt Waffenkisten ab.
3. **Gefechte unterwegs:** Kleinere Gegnergruppen kommen entgegen. Jeder Kontakt kostet Soldaten.
4. **Finale:** Die Strecke endet vor einem Boss oder einer Gegnerbasis mit HP-Zahl. Die Armee greift automatisch an.
5. **Bonus-Treppe:** Überlebende Soldaten laufen eine Treppe mit Multiplikatoren hoch (×1 bis ×5). Je höher sie kommen, desto mehr Münzen gibt es.
6. **Ergebnis:** Münzen, Sterne (1–3 nach Restarmee) und der Weg zum Upgrade-Shop.

Für die Bonus-Treppe gilt (#33):

- Maßstab ist die Restarmee, die auf dem besten Weg des Levels übrig bleibt. Feste Soldatenzahlen wären in jedem Level anders schwer.

| Stufe | Restarmee, gemessen am besten Weg |
| --- | --- |
| ×1 | jeder Sieg |
| ×2 | ab 10 % |
| ×3 | ab 20 % |
| ×4 | ab 40 % |
| ×5 | ab 80 % |

- So sieht es aus (#34): Nach dem Sieg wächst die Treppe an der Stelle des Bosses aus der Brücke, die Kamera zeigt sie ganz. Für jede Stufe bleiben die Soldaten, die sie kostet, auf der Stufe davor stehen und jubeln. Reicht der Rest nicht für die nächste Stufe, endet der Lauf, die erreichte Stufe leuchtet auf. Das dauert knapp 2 Sekunden bei ×1 und unter 4 Sekunden bei ×5.
- Die Schwellen verdoppeln sich, weil ein falsches Tor meist einen Faktor kostet. So kommen alle Stufen vor, und ab Level 4 erreicht ×5 fast nur, wer den besten Weg nimmt.
- Der Maßstab ist pro Level fest und wächst nicht mit der Startarmee. Upgrades machen ×5 also leichter, das ist gewollt.

Für die Sterne gilt (#49):

- Jeder Sieg bringt mindestens 1 Stern. Ab 50 % der Restarmee auf dem besten Weg sind es 2, ab 90 % sind es 3. Der Maßstab ist derselbe wie bei der Bonus-Treppe, also ohne Upgrades und ohne Hilfe. Eine Niederlage bringt keine Sterne.
- 3 Sterne verlangen damit mehr als ×5 (80 %), verzeihen auf dem besten Weg aber noch ein paar verlorene Soldaten. Ohne Upgrades schafft das etwa jeder vierte Weg, der gewinnt.
- Pro Level zählt der beste Wert. Er kann steigen, aber nie sinken, auch nicht, wenn das Spiel nach dem letzten Level wieder vorne beginnt. Gespeichert wird er zusammen mit den Münzen.
- Der Ergebnis-Bildschirm zeigt die Sterne dieses Siegs, das Hauptmenü die Summe („★ 18 / 60“), sobald es Fortschritt gibt.
- Wer schon vor den Sternen gespielt hat, bekommt für jedes geschaffte Level 1 Stern.

*Diagram: Jeder Sieg macht die nächste Startarmee stärker (Core Loop · ein Level bis zum nächsten)*

Oben läuft das Level selbst, unten die Belohnung. Der Shop schließt den Kreis, weil er die Startarmee des nächsten Levels vergrößert.

## Steuerung und Kamera

Der Spieler steuert nur die seitliche Position der Armee. Laufen und Schießen passieren automatisch.

| Eingabe | Handy | Desktop |
| --- | --- | --- |
| Armee verschieben | Finger halten und seitlich ziehen | Maus ziehen, A/D oder Pfeiltasten |
| Pause | Pause-Knopf oben rechts | Esc |
| Fortsetzen nach Ergebnis | Tippen | Klick oder Leertaste |

- Die Armee folgt dem Finger mit leichter Trägheit, damit sie nicht ruckelt.
- Drückt der Spieler sie gegen den Rand und hält sie dort, wird sie zusammengequetscht: schmaler und länger, beim Loslassen federt sie zurück. Rein optisch (#96).
- Die Kamera sitzt schräg hinter und über der Armee und blickt die Strecke hinunter.
- Wächst die Armee, zoomt die Kamera langsam heraus, damit die Horde ins Bild passt.
- Im Finale schwenkt die Kamera kurz seitlich auf den Boss und zeigt dessen HP-Zahl groß.
- Keine Zahl wird breiter als 70 % des Bildes. Eine Zahl, die herunterzählt, wächst dabei nicht mit jeder Stelle, die wegfällt (#110).

## Mechaniken

Alles im Spiel ist eine Zahl, die der Spieler sieht: Armeegröße, Torwert, Kisten-HP, Gegneranzahl, Boss-HP. Entscheidungen sind dadurch Kopfrechnen unter Zeitdruck.

### Tore

Tore stehen meist paarweise nebeneinander, die Armee passt nur durch eins. Der Effekt gilt sofort für die ganze Armee.

| Tor | Effekt | Beispiel |
| --- | --- | --- |
| +N (blau) | Addiert Soldaten | 12 Soldaten durch +20 → 32 |
| −N (rot) | Zieht Soldaten ab | 12 durch −15 → 0, Level verloren |
| ×N (blau) | Multipliziert | 12 durch ×3 → 36 |
| ÷N (rot) | Teilt, abgerundet | 12 durch ÷4 → 3 |
| Schießtor | Startet negativ, jeder Treffer erhöht den Wert um 1, bis zum Maximum des Tors | Startet bei −30, nach 45 Treffern +15 |
| Wandertor | Ein einzelnes Tor, gleitet seitlich hin und her | Wie jedes andere Tor, nur schwerer zu treffen oder zu verfehlen |
| Waffentor | Wechselt die Waffe statt der Anzahl, violett mit dem Namen der Waffe | „SCHROT“, „RAKETE“ |

Schießtore sind das Markenzeichen der Ads: Wer genügend Feuerkraft hat, macht ein schlechtes Tor zum guten. Die Farbe wechselt live von Rot zu Blau, sobald der Wert positiv wird. Für sie gilt (#23):

- Jedes Schießtor hat ein eigenes Maximum, das im Level steht. Ist es erreicht, gehen weitere Schüsse aufs nächste Ziel. Ohne Maximum würde eine große Armee jedes Tor um Tausende hochzählen.
- Die Armee beschießt nur das Tor des Paars, vor dem sie gerade läuft. Von der anderen Seite gehen die Schüsse am Schießtor vorbei auf das nächste Ziel.
- Sonst gilt wie überall: Das nächste Ziel kommt zuerst. Kisten und Horden vor dem Tor fangen die Schüsse ab.
- Ein Treffer zählt immer 1, egal wie viel Schaden die Waffe macht. Bei der Schrotflinte zählt jede Kugel, die trifft, als eigener Treffer. Eine Rakete zählt 1, ihre Explosion zählt am Tor nicht. Ein Laserstrahl zählt 1 und geht durch das Tor hindurch auf das Ziel dahinter (#26).
- Die Zahl am Tor steigt, wenn die Schüsse sichtbar einschlagen. Bei Treffern leuchtet das Tor auf und die Zahl hüpft (#24).
- Schießtore sind von Weitem zu erkennen: ein großes Fadenkreuz über dem Tor und gelb-schwarz gestreifte Pfosten statt weißer. Steht ein normales Tor daneben, ist der mittlere Pfosten halb gestreift, halb weiß (#129).
- Ihr Balken oben füllt sich mit den Einschlägen vom Startwert bis zum Maximum. Eine weiße Markierung zeigt, wo das Tor blau wird, der leere Teil dahinter ist dunkelblau. Ist das Maximum erreicht, ist der ganze Balken golden (#129).
- Kommt das allererste Schießtor in Schussweite (normalerweise in Level 11), erscheint einmal für gut zwei Sekunden „Draufschießen!“. Das Spiel läuft dabei weiter. Der Hinweis wird im Spielstand gemerkt und kommt erst nach „Fortschritt zurücksetzen“ wieder (#129).

Die Zahl eines Tors ist nie breiter als das Tor (#129).

Ein Waffentor (#26) ändert die Armee nicht, sondern gibt allen Soldaten ab sofort seine Waffe. Es ist violett, weil es weder gut noch schlecht ist, und trägt statt einer Zahl das Symbol der Waffe (#28) und darunter ihren Kurznamen: MG, SCHROT, RAKETE oder LASER. In den Leveln stehen immer zwei Waffen nebeneinander, der Spieler muss also wählen (#164). Zeigt ein Tor die eigene Waffe, steht dort gleich die Stufe, die es bringt, zum Beispiel „MG 2“.

Für Wandertore gilt (#25):

- Ein Wandertor steht allein und ersetzt in seinem Abschnitt das Torpaar. Es ist halb so breit wie die Brücke, daneben ist frei.
- Wie überall zählt nur die Mitte der Armee. Geht sie am Tor vorbei, passiert nichts, auch wenn der Rand der Armee es streift. Das Tor bleibt dann stehen und gleitet weiter. Ein gutes Tor will man treffen, ein schlechtes verfehlen.
- Es braucht 3 Sekunden von einer Seite zur anderen und ist an den Rändern langsamer. Bei 6 Sekunden zwischen zwei Toren sieht der Spieler es einmal hin- und zurückgleiten. Wo es beim Durchlaufen sein wird, ist nicht markiert.
- Jede Armee hat die Wahl: Auch die breiteste muss das Tor treffen und verfehlen können. Sie kann ihre Mitte nur gut 1 nach links und rechts schieben, deshalb steht das Tor beim Durchlaufen nie in der Mitte der Brücke, sondern mindestens 0,8 daneben. Das Level-Format prüft das.
- Die Armee läuft immer gleich schnell und trifft ein Wandertor deshalb immer an derselben Stelle seines Wegs. Wo das ist, legt das Level fest, nicht der Zufall.
- Jedes Tor kann gleiten, auch Schießtore und Waffentore. Ein gleitendes Schießtor bekommt nur Treffer, solange die Mitte der Armee davor ist, sonst gehen die Schüsse auf das nächste Ziel. Wer ihm folgt, bekommt alle Treffer.
- Zu erkennen ist es an zwei Pfeilen über dem Tor und an einer dunklen Schiene quer über die Brücke. Bei einem Schießtor steht das Fadenkreuz zwischen den Pfeilen.

### Waffenkisten

- Kisten stehen auf der Strecke und tragen eine HP-Zahl (z. B. 150).
- Die Armee schießt automatisch auf alles vor ihr. Jeder Schuss zieht HP ab.
- Bei 0 HP platzt die Kiste und gibt ihren Inhalt frei: eine Waffenstufe, ein Upgrade (siehe „Upgrades im Lauf“), ein Fahrzeug oder Soldaten.
- Eine Waffenkiste hebt die Waffe, die die Armee gerade trägt, um eine Stufe (#164). Vorne stehen das Symbol dieser Waffe und „STUFE +1“, darüber schwebt die Waffe selbst. Wechselt die Armee vorher die Waffe, wechselt auch das Bild.
- Erreicht die Armee eine Kiste mit HP übrig, prallt sie ab und verliert Soldaten in Höhe der Rest-HP geteilt durch 10.

### Gegnerhorden

- Gegnergruppen kommen entgegen und zeigen ihre Anzahl über sich.
- Abgeschossene Gegner sterben vor dem Kontakt. Bei Kontakt fallen beide Seiten 1:1.
- Gruppen sind große rote Horden, oft größer als die eigene Armee. Langsame Wellen fallen im Beschuss, wenn die Armee groß genug ist. Dazwischen stürmen schnelle Horden an, von denen ein Teil durchkommt.
- Ab Level 4 tragen die stürmenden Horden Schilde: Jeder Gegner braucht 5 Treffer der Pistole, die Horden sind dafür viel kleiner. So kostet ein fehlender Soldat etwa einen Soldaten und nicht die ganze Armee (#117). Langsame Wellen und Level 1–3 haben keine Schilde.
- Ab Level 7 sind die Schilde so dick, wie es zur Waffe auf dem besten Weg passt (#164). Gleich dicke Schilde für alle Waffen gehen nicht: Rakete und Laser schießen sie fast alle ab, und dann entscheiden wieder ein paar Soldaten über die ganze Armee.
- Der Schild ist eine Metallplatte vor dem Gegner, je dicker, desto größer: grau bis 24 HP, bronzefarben bis 99, golden ab 100 (#164). Ein Treffer lässt ihn hell aufblitzen und den Gegner zurückwanken, auch wenn niemand fällt. Im Nahkampf zählt ein Schildträger wie jeder andere, also 1:1.
- Unter Beschuss rücken die hinteren Gegner auf: Die Horde wird kürzer, aber ihre Front kommt weiter näher.
- Horden stehen und laufen immer auf der Brücke. Schnelle Horden warten dort, bis die Armee nah genug ist, die letzte direkt vor dem Boss, und stürmen dann los (#110).
- Eine Horde ist höchstens so breit wie die Brücke und wird mit höchstens 300 Figuren gezeichnet. Getroffene Gegner fallen sichtbar um, meist vorne. Größere Horden bleiben zuerst dicht, weil neue Gegner sichtbar von hinten nachlaufen; ab der Hälfte ihrer Zahl werden sie kürzer (#122).
- Gegner können eigene Typen haben: schnelle Läufer, gepanzerte Schilde (siehe oben), Bogenschützen aus der Distanz.

### Hindernisse

Sägeblätter, Hammer, Abgründe und Walzen nehmen Soldaten weg, die sie berühren. Sie zwingen die Armee seitlich, oft weg vom besseren Tor.

| Hindernis | Bewegung | Breite × Tiefe |
| --- | --- | --- |
| Sägeblatt | Gleitet seitlich hin und her (0,4 zu jeder Seite, 1,6 s hin und zurück) | 1,2 × 0,3 |
| Hammer | Schlägt alle 1,2 s zu, liegt 0,36 s unten und trifft nur dann | 1,8 × 1,8 |
| Abgrund | Keine | 2 × 4 |
| Walze | Rollt längs der Strecke vor und zurück (2 in jede Richtung, 3 s) | 2 × 1 |

Das sind Startwerte, jedes Level kann eigene setzen. Für Hindernisse gilt (#31):

- Wer berührt wird, fällt, aber höchstens einmal pro Hindernis. Bis 300 Soldaten zählt jede Figur einzeln, darüber steht jede Figur für den gleichen Anteil der Armee. Der Verlust ist also der Anteil der Formation, den das Hindernis überdeckt, egal wie groß die Armee ist.
- Wer rechtzeitig wegzieht, verliert nur, was schon berührt wurde. Überlebende rücken erst hinter dem Hindernis in die Lücken nach: Ein langer Abgrund kostet nicht mehr als ein kurzer.
- Jede Armee kommt an jedem Hindernis ohne Verlust vorbei. Auf einer Seite bleibt immer Platz für die breiteste Armee, deshalb reicht ein Hindernis samt Bewegung höchstens gut 2 vom Rand in die 7 breite Brücke. Zwischen Hindernissen auf verschiedenen Seiten ist Platz zum Wechseln. Das Level-Format prüft das.
- Vom Ende der Fläche, die ein Hindernis je bedeckt, bis zum nächsten Tor sind es mindestens 12 Einheiten (#135). So bleiben auch der größten Armee 0,6 Sekunden, in denen sie ohne Verlust auf die andere Seite wechseln kann. Das Level-Format prüft auch das.
- Wer zu spät ausweicht, verliert wenig: eine große Armee bei 0,1–0,2 Sekunden Verspätung etwa 5–12 %, das verzeiht ein Level meist. Wer gar nicht ausweicht, verliert am Hammer etwa 20 %, an der Säge ein Drittel, an Walze und Abgrund 40–50 %, eine kleine Armee manchmal alles. Das kostet meist das Level.
- Was gefährlich aussieht, trifft auch: Die gelb-schwarzen Warnstreifen zeigen, wo man berührt wird. Der Hammer schwingt sichtbar über den Brückenrand hoch, weg von der freien Seite (#32).
- Getroffene fallen am Hindernis: in den Abgrund hinein, unter dem Hammer platt, sonst umgeworfen. Nahe einem Hindernis wird die Armee nicht gequetscht und zieht nicht nach, damit zu sehen ist, wer getroffen wird.
- Hindernisse sind unzerstörbar. Schüsse gehen darüber hinweg auf das nächste Ziel.
- Hubschrauber fliegen darüber und verlieren nichts. Ein Panzer, der berührt wird, ist ganz weg, wie ein Soldat (#29).
- Die Armee läuft immer gleich schnell und trifft einen Hammer deshalb immer im selben Moment seines Takts. Ob er trifft, legt das Level fest, nicht der Zufall.

### Finale und Bosse

- Der Boss hat eine große HP-Zahl. Schaden pro Sekunde = Soldaten × Waffenschaden × Feuerrate.
- Der Boss schlägt in festen Abständen zu und vernichtet dabei einen Teil der Armee.
- Alternative zum Boss: eine Gegnerbasis mit Mauer, Türmen und Nachschub, die nach Zeit stärker wird.

## Einheiten, Waffen und Upgrades

Die Armee hat immer genau eine Waffe für alle Soldaten. Fahrzeuge kommen als Sondereinheiten dazu und zählen mehrfach.

### Einheiten

| Einheit | Zählt als | Besonderheit |
| --- | --- | --- |
| Soldat | 1 | Standard, trägt die aktuelle Waffe |
| Panzer | 10 | Langsamer Schuss mit Flächenschaden, fällt erst nach 10 Gegnerkontakten |
| Hubschrauber | 5 | Fliegt über Hindernisse, schießt auf Kisten in Reichweite |

Für Fahrzeuge gilt (#29):

- **Zahl:** Die Armee-Zahl ist Soldaten plus Fahrzeuge: 12 Soldaten und ein Panzer sind 22. Mit dieser Zahl rechnen auch Boss, Bonus-Treppe und Münzen.
- **Tore:** Alle Tore rechnen mit der ganzen Zahl, ×3 macht aus 22 also 66. Was dazukommt, sind immer Soldaten. Fahrzeuge werden nie vervielfacht.
- **Verluste:** Bei −, ÷, Nahkampf, Bossschlag und Aufprall auf eine Kiste fallen zuerst Soldaten, dann Panzer, zuletzt Hubschrauber. Ein beschädigtes Fahrzeug zählt nur noch, was es aushält (ein Panzer nach 3 Kontakten 7), schießt aber voll weiter. So bleibt jeder Kampf 1:1. Repariert wird nichts.
- **Hindernisse:** Panzer fahren auf der Mittellinie der Armee, der erste vorn, der zweite hinten. Berührt ein Hindernis einen Panzer, ist er sofort weg.
- **Waffen:** Fahrzeuge haben eigene Waffen, ein Waffenfund ändert sie nicht. Feuerrate und Schaden aus dem Shop und alle Upgrades aus Kisten gelten auch für sie. Sie laden ständig nach und schießen, sobald ein Ziel in Reichweite ist.
- **Ziele:** Der Panzer schießt auf dasselbe Ziel wie die Soldaten, an einem Schießtor zählt sein Schuss 1. Der Hubschrauber schießt nur auf die nächste Kiste, auch über Horden hinweg, und tut im Bosskampf nichts.
- **Darstellung (#30):** Fahrzeuge tragen eine kleine Zahl mit dem, was sie gerade zählen. So ist zu sehen, warum die Armee-Zahl höher ist als die sichtbaren Soldaten. Ein beschädigtes Fahrzeug ist zusätzlich dunkler. Der Panzer steht genau dort, wo ihn ein Hindernis trifft, die Soldaten machen ihm Platz. Hubschrauber schweben links und rechts über dem hinteren Teil der Armee und verdecken nichts, was vor ihr liegt.
- **Bonus-Treppe:** Fahrzeuge steigen mit. Auf den unteren Stufen bleiben zuerst Soldaten zurück, dann Panzer, zuletzt Hubschrauber, wie bei Verlusten. Wer zurückbleibt, bleibt auf seiner Stufe stehen. Multiplikator und Münzen hängen nur von der Armee-Zahl ab (#30).
- **Höchstzahl:** Ein Level enthält höchstens 2 Panzer und 2 Hubschrauber, das Level-Format prüft das.

| Fahrzeug | Schaden | Feuerrate | Reichweite | Wirkung |
| --- | --- | --- | --- | --- |
| Panzer | 60 | 0,5 Schüsse/s | 30 | Explosion, Radius 2: 21 Gegner pro Schuss. 30 Schaden/s auf Kiste und Boss, so viel wie 5 Maschinengewehre |
| Hubschrauber | 5 | 3 Schüsse/s | 30 | 15 Schaden/s auf Kisten, so viel wie 2 bis 3 Maschinengewehre |

Ein Panzer ist damit etwa so viel wert wie 10 Soldaten, ein Hubschrauber etwas weniger als 5. Beide machen ein Level vor den ersten Toren viel leichter und nach Tor 3 kaum noch, weil die Tore jeden Vorsprung vervielfachen.

### Waffen

| Waffe | Schaden | Feuerrate | Reichweite | Besonderheit | Stärke |
| --- | --- | --- | --- | --- | --- |
| Pistole | 1 | niedrig (1 Schuss/s) | 30 | – | Startwaffe |
| MP | 1 | hoch (3 Schüsse/s) | 30 | – | Gekaufte Startwaffe |
| Schrotflinte | 3 pro Kugel, 5 Kugeln | niedrig (1 Schuss/s) | 24 | Streuung | Nahe Gegnergruppen |
| Maschinengewehr | 2 | hoch (3 Schüsse/s) | 30 | – | Weit entfernte Horden, Schießtore |
| Raketenwerfer | 20 | niedrig (1 Schuss/s) | 30 | Explosion, Radius 1 | Dicke Schilde, Kisten, Bosse |
| Laser | 5 | mittel (1,5 Schüsse/s) | 30 | durchdringt 4 Ziele | Lange Gegnerreihen |

Die Werte sind Startpunkte fürs Balancing, keine festen Zahlen. Für die Besonderheiten gilt (#26):

- **Streuung:** Bis 11,5 Einheiten Abstand trifft jede Kugel der Schrotflinte, und zwar jede einen anderen Gegner. Weiter weg trifft nur der Anteil (11,5 ÷ Abstand)², bei 20 also ein Drittel.
- **Explosion:** Eine Rakete tötet in einer Horde alle Gegner im Halbkreis ihres Radius hinter der Front, beim Radius 1 sind das 5. Gezählt wird nach Plätzen in der Formation, nicht danach, für wie viele Gegner eine gezeichnete Figur einer großen Horde steht. Sonst würden wenige Raketen eine Horde von Tausenden auslöschen. Andere Kisten, Horden und der Boss im Radius bekommen den vollen Schaden mit.
- **Durchdringung:** Ein Laserstrahl trifft bis zu 4 Ziele hintereinander: jeden Gegner, durch den er geht, höchstens so viele, wie in der Horde hintereinander stehen, außerdem Kisten, Schießtore und den Boss. Bei einer Horde ab etwa 15 Gegnern reicht ein Strahl für 4.

Für Wahl und Stufen gilt (#164):

- **Start:** Jedes Level beginnt mit der Pistole, nach der „Aufrüstung“ im Shop mit der MP.
- **Wahl:** Ein Waffentor stellt zwei Waffen nebeneinander, zuerst Schrotflinte oder Maschinengewehr, in schweren Leveln später noch Raketenwerfer oder Laser. Welche besser ist, hängt davon ab, was dahinter kommt.
- **Hinweis:** Kommen dicke Schilde, steht über den beiden Toren ein Schild mit ihren HP. Die Horden selbst sind so früh noch nicht zu sehen.
- **Stufen:** Jede Waffe hat 3 Stufen. Jede Stufe über der ersten bringt 30 % mehr Schaden und 30 % mehr Feuerrate, bezogen auf Stufe 1. Bonus aus Shop und Upgrade-Kisten kommt obendrauf.
- **Stapeln oder wechseln:** Ein Tor mit der eigenen Waffe und jede Waffenkiste heben sie um eine Stufe. Wer eine andere Waffe nimmt, beginnt mit ihr bei Stufe 1. Raketenwerfer und Laser sind auf Stufe 1 gegen Horden mindestens so gut wie ein Maschinengewehr auf Stufe 3.
- **Anzeige:** Unter der Armee-Zahl stehen Symbol, Waffe und Stufe. Steigt die Stufe, steigt sie zusätzlich groß über der Armee auf.

Leistung pro Soldat auf Stufe 1: Jede der vier Waffen aus den Toren schlägt in ihrem Feld die, die neben ihr steht (Tests in `weapon-traits.test.ts` und, für ganze Level, in `levels.test.ts`).

| Waffe | Schaden/s, ein Ziel nah | Schaden/s auf den Boss (20 entfernt) | Tote/s, Gruppe nah (10 entfernt) | Tote/s, lange Horde (20 entfernt) | Schießtor-Treffer/s (20 entfernt) |
| --- | --- | --- | --- | --- | --- |
| Pistole | 1 | 1 | 1 | 1 | 1 |
| MP | 3 | 3 | 3 | 3 | 3 |
| Schrotflinte | **15** | 5,0 | **5** | 1,7 | 1,7 |
| Maschinengewehr | 6 | 6 | 3 | **3** | **3** |
| Raketenwerfer | **20** | **20** | 5 | 5 | 1 |
| Laser | 7,5 | 7,5 | bis 6 | **6** | 1,5 |

### Upgrades im Lauf

Kisten geben Upgrades, die nur bis zum Levelende gelten (#27):

| Upgrade | Wirkung | Kiste |
| --- | --- | --- |
| Feuerrate | +15 % | gelb, Doppelpfeil |
| Schaden | +25 % | orange, Explosion |
| Reichweite | +20 % | türkis, Fadenkreuz |

- **Stapeln:** Prozente addieren sich ohne Obergrenze, auch mit dem Shop. Ein Level enthält höchstens 2 Kisten je Upgrade, das Level-Format prüft das.
- **Waffen:** Die Upgrades gelten für jede Waffe, auch nach einem Waffenwechsel, und für Fahrzeuge.
- **Schaden:** Hilft gegen Kisten, Bosse und Schilde. An einem Schild zählen nur ganze Treffer: Mit der Pistole spart eine Kiste einen von 5.
- **Reichweite:** Bei der Schrotflinte wächst der Bereich mit, in dem jede Kugel trifft.
- **Darstellung:** Die Kisten sind farbig statt aus Holz. Vorne stehen Symbol und Prozentzahl, darüber schwebt das Symbol. Platzt die Kiste, steigt über der Armee zum Beispiel „+15 % FEUERRATE“ auf.
- **Level:** Die Level 1–20 enthalten keine Upgrade-Kisten, sie kommen ab Level 21 (#146). Horden und Boss-HP sind dort auf die Armee mit den Upgrades ausgelegt.

Auch Fahrzeuge kommen aus Kisten (siehe „Einheiten“).

### Permanente Upgrades

Im Shop zwischen den Leveln kauft der Spieler mit Münzen dauerhafte Verbesserungen (siehe Meta-Progression).

## Level-Design und Schwierigkeit

Level werden aus festen Bausteinen zusammengesetzt und mit einem Seed generiert. Jedes Level muss auf dem besten Weg schaffbar sein; ein automatischer Prüfer spielt alle Torkombinationen durch und verwirft unschaffbare Level.

Für den Prüfer gilt (#38):

- Er spielt jeden Weg mit der echten Spiellogik durch, samt Kisten, Horden und Boss, und rechnet nichts vereinfacht. Was er für schaffbar hält, ist im Spiel schaffbar.
- Angenommen wird nur, wie der Spieler lenkt: Er wechselt gleich nach einem Tor auf die Seite des nächsten und bleibt dort. Schießtore bekommen so alle Treffer, die möglich sind.
- Bei einem Wandertor probiert er beides: hindurch und vorbei. Für den Weg hindurch bleibt er die ganze Zeit vor dem Tor, für den Weg vorbei läuft er auf der Seite, die beim Durchlaufen frei ist (#25).
- Ein späterer Seitenwechsel lässt sich einstellen. Er kostet nur vor Schießtoren etwas, und zwar ab etwa 3 Sekunden vor dem Tor.
- Hindernissen weicht er eine halbe Sekunde vorher aus und kehrt danach zurück. Weil das nächste Tor weit genug weg ist, erreicht er danach beide Tore ohne Verlust (#31, #135).
- Tricks wie das Ausweichen vor einer Kiste zwischen zwei Toren probiert er nicht.

Für den Generator gilt (#39):

- Level 1–6 sind handgebaut, ab Level 7 kommen sie aus dem Generator (#164). Level 7–30 sind vorab erzeugt und werden fertig ausgeliefert, damit im Spiel nichts hängt und alle dieselben geprüften Level spielen.
- Er plant einen besten Weg und macht jede Horde und Kiste so groß, wie es die Armee an dieser Stelle gerade verträgt. Jeder Nahkampf kostet dort 6–7 % der Armee (bis Level 30 steigend auf 8,5 %).
- Die langsamen Wellen halten falsche Wege auf (#117). Sie sind so groß, dass die geplante Armee 86–92 % ihrer Feuerkraft dafür braucht. Eine etwas zu kleine Armee schafft sie noch, eine deutlich zu kleine wird überrannt. Ein einzelnes knapp falsches Tor ist damit oft verzeihlich, ein klar falsches meistens nicht.
- Angenommen wird ein Level nur, wenn der geplante Weg der beste ist, 3 bis 4 der 64 Wege gewinnen (ab Level 15 mit sieben Toren 4 bis 7 von 128, mit acht Toren 4 bis 14 von 256) und die meisten Wege vor dem Boss enden. Dasselbe muss gelten, wenn der Spieler erst 1 Sekunde vor jedem Tor die Seite wechselt.
- Kleine Fehler dürfen den Sieg nicht kosten: 1 Soldat mehr oder weniger nach dem ersten Tor oder 5 % nach einem späteren ändern die Restarmee höchstens um 15 % (#117). In den handgebauten Leveln 4–6 sind es höchstens 25 %.
- Schon die erste Stufe der Hilfe nach Niederlagen (5 % kleinere Horden) muss mehr Wege gewinnen lassen.
- Hindernisse stehen nie vor dem zweiten und nie hinter dem letzten Tor, zwischen zwei Toren höchstens eins (#135). Neue kommen einzeln: Level 11 Säge, 12 Hammer, 13 Walze, 14 Abgrund, jeweils zweimal. Ab Level 15 sind es drei verschiedene, eins davon als Falle „Gier bestraft“.
- Die Horden hinter einem Hindernis sind so groß wie ohne. Sonst würde das Level für alle leichter, die ausweichen (#135).
- Ab Level 21 kommt jede neue Art zuerst allein (#146): Level 21 Wandertore, 22 Upgrade-Kisten, 23 Fahrzeuge, 24 ein drittes Waffentor. Dort stapelt man den Raketenwerfer oder Laser oder wechselt. Level 25–30 mischen alles: Fahrzeug und Upgrades in jedem Level, dazu ein Wandertor oder das dritte Waffentor (26 und 28).
- Für ein Wandertor oder das dritte Waffentor gibt es ein achtes Tor. Sonst bliebe zu wenig Platz, um die Armee wachsen zu lassen.
- Das letzte Tor hat ab Level 21 ein großes Plus, das besser ist als das × daneben (#146). Ein Plus gleicht aus: Kleine Fehler schaukeln sich sonst über die Nahkämpfe auf und kosten vor dem Boss den Sieg.
- Das letzte Waffentor ist ab Level 21 für den Raketenwerfer geplant oder für einen Laser, der dort Stufe 3 erreicht (#146). Beide schaden dem Boss etwa gleich viel. Ein Boss für einen Laser auf Stufe 1 fiele mit dem Raketenwerfer nach weniger als 2 Sekunden.
- Ab Level 21 wird auch die Schwierigkeit geprüft (#146), und zwar für jemanden, der an jedem Tor mit 70 % richtig liegt. Er gewinnt ohne Einkäufe mindestens 17 %, mit MP und 5 Startsoldaten mindestens 36 % und mit je 3 Stufen Feuerrate und Schaden dazu mindestens 48 %. Der Boss hält auch dann auf dem geplanten Weg mindestens 2 Sekunden, mit beiden Waffen des letzten Waffentors.
- Der Hammer schlägt genau dann zu, wenn die Armee unter ihm ist, damit er auch kleine Armeen trifft.
- Das erste Tor hat ab Level 7 zwei ähnliche Pluswerte, etwa +12 neben +8, und nie einen Multiplikator (#164). Sonst würde es die gekauften Startsoldaten vervielfachen: Aus 5 wurden bis zu 75, und der Boss fiel nach etwa einer Sekunde.
- Waffen kommen nach und nach (#164): Level 7–10 haben ein Tor mit Schrotflinte oder Maschinengewehr, Level 11–14 dazu eine Waffenkiste, ab Level 15 dazu ein Tor mit Raketenwerfer oder Laser. Damit die Armee trotzdem genauso wächst, haben Level ab 15 ein siebtes Tor.
- Zwischen Schrotflinte und Maschinengewehr kostet die falsche Wahl allein nie das Level: Auf dem besten Weg gewinnt auch die andere Waffe, sie lässt aber höchstens 90 % der Soldaten übrig. Zwischen Raketenwerfer und Laser darf sie das Level kosten, denn dort steht über dem Tor, was kommt.
- Dieses Zeichen ist ein Schild mit den HP der nächsten Schildträger: „140“ heißt Raketenwerfer, „40“ heißt Laser. Es erscheint nur, wenn die Schilde mindestens 25 HP haben.
- Ein Soldat mit der geplanten Waffe durchbricht während eines Ansturms höchstens etwa 0,45 Schilde. Danach richtet sich, wie dick sie sind.
- Die Boss-HP folgen aus der Armee und der Waffe, mit der sie auf dem besten Weg ankommt: Er fällt dort genau zwischen zwei Schlägen. In Level 7–10 schlägt er 30 % der Armee weg und fällt nach dem ersten Schlag, ab Level 11 sind es 10 % pro Schlag und vier Schläge, der Kampf dauert gut 6 Sekunden.
- Die Armee vor dem Boss wächst ab Level 11 pro Level um 3,5 %, und der Boss schlägt schneller zu.
- Nach dem letzten Level geht es wieder bei Level 1 los. Kommen später Level dazu, geht es für alle, die zuletzt das letzte Level geschafft haben, mit dem ersten neuen weiter.

### Aufbau einer Strecke

- 3 bis 8 Abschnitte, jeder mit einem Torpaar oder einem Wandertor, optional Kiste, Gegnergruppe oder Hindernis.
- Danach das Finale mit Boss oder Basis, dann die Bonus-Treppe.
- Jedes 10. Level ist ein handgebautes Boss-Level mit eigenem Gegnertyp. Bis Level 20 und 30 eins haben (#47), kommen sie aus dem Generator.

### Fallen wie in den Ads

Die Ads leben davon, dass die offensichtliche Wahl falsch ist. Torheit baut solche Momente gezielt ein:

- **Große Zahl, schlechte Wahl:** +50 neben ×3 bei 30 Soldaten. Das ×3 bringt 90, das +50 nur 80.
- **Kleine Armee, falscher Multiplikator:** ×5 bei 2 Soldaten bringt weniger als +20.
- **Rot ist nicht immer schlecht:** Ein Schießtor bei −10 wird mit dem Maschinengewehr schnell zu +25.
- **Gier bestraft:** Das bessere Tor liegt hinter einem Sägeblatt oder einem anderen Hindernis. Es verlangt Geschick, kostet aber keinen, der rechtzeitig wechselt (#135).
- **Reihenfolge zählt:** Erst addieren, dann multiplizieren lohnt sich mehr als umgekehrt.

### Schwierigkeitskurve

| Level | Neues Element | Ziel |
| --- | --- | --- |
| 1–3 | Nur +N und ×N, Horden und Soldaten-Kisten zum Abschießen, höchstens ein kleiner Nahkampf | Steuerung lernen |
| 4–6 | −N, ÷N, anstürmende Horden, die durchkommen | Rechnen lernen |
| 7–10 | Waffentore, erster Boss | Feuerkraft verstehen |
| 11–14 | Schießtore, Hindernisse, Waffenkisten | Abwägen zwischen Schießen und Ausweichen |
| 15–20 | Zweites Waffentor mit Raketenwerfer oder Laser | Die Waffe nach den Gegnern wählen |
| 21–30 | Wandertore, Upgrade-Kisten, Fahrzeuge, drittes Waffentor; Gegnertypen folgen (#45, #46) | Alles kombinieren |
| ab 31 | Endlos generiert, steigende Boss-HP | Wiederspielwert |

Zum Tempo gilt:

- Die Armee läuft 10 Einheiten/s. Auf jedem Weg, der gewinnt, vergehen nie mehr als 3 Sekunden, ohne dass etwas passiert: ein Tor, ein zerstörtes Ziel, ein Kampf oder ein Bossschlag.
- Schon in Level 1 wächst die Armee auf über 1000. In Level 1–3 kostet ein einzelnes falsches Tor noch nicht den Sieg.
- Begründung: Beim ersten Handy-Test (#79) waren 60–120 Sekunden mit bis zu 15 Sekunden Leerlauf zwischen zwei Toren zu langsam und langweilig.

Zu den Gegnergruppen gilt (#98):

- Ab Level 4 kommt in fast jedem Abschnitt eine Horde bis zur Armee durch, auch auf dem besten Weg. Jeder dieser Nahkämpfe kostet dort etwa 5–10 % der Armee, im ganzen Level höchstens ein Viertel der Soldaten.
- Schlechte Wege verlieren viel oder alles: Die meisten enden vor dem Boss. Es gibt aber in jedem Level mehrere Wege zum Sieg.
- Die Hordengrößen richten sich nach der Armee auf dem besten Weg. Wer ein Tor, eine Kiste oder eine Waffe ändert, muss alle Horden dahinter nachziehen.
- Ein Kampf geht bei jeder Bildrate gleich aus.

Damit niemand festhängt, hilft das Spiel nach drei Niederlagen im selben Level (#40):

- Nach der dritten Niederlage sind alle Horden in diesem Level 5 % kleiner, mit jeder weiteren Niederlage 5 Prozentpunkte mehr, höchstens 20 %. Vorher ändert sich nichts.
- Statt des Spruchs steht dann auf dem Niederlagen-Bildschirm, um wie viel die Horden kleiner werden.
- Gezählt wird pro Level und über einen Neustart hinweg. Ein Sieg setzt den Zähler des Levels zurück. Ein Abbruch ins Hauptmenü zählt nicht als Niederlage, eine Niederlage beim Wiederholen aus der Level-Auswahl auch nicht. Beim Wiederholen sind die Horden immer voll groß (#160).
- Münzen und Bonus-Treppe bleiben gleich. Auch der Maßstab der Treppe ist weiter die Restarmee auf dem besten Weg ohne Hilfe.

## Meta-Progression und Ökonomie

Münzen sind die einzige Währung. Es gibt sie für jedes geschaffte Level, multipliziert mit der erreichten Stufe der Bonus-Treppe.

Für die Münzen gilt (#35):

- Münzen = Grundbetrag × Stufe der Bonus-Treppe × (1 + Münzbonus). Eine Niederlage bringt keine Münzen, kostet aber auch keine.
- Der Grundbetrag ist 50 in Level 1 und steigt pro Level um 10 (Level 10: 140, Level 20: 240).
- Ein Level aus der Level-Auswahl zu wiederholen zahlt nur die Differenz zur besten Treppenstufe, die dort schon erreicht wurde: Wer von ×3 auf ×5 kommt, bekommt zwei Grundbeträge, sonst gibt es nichts (#160). Der Ergebnis-Bildschirm sagt, warum: „Treppe ×5 statt ×3“ oder „bis ×5 schon ausgezahlt“.
- Alte Spielstände kennen die beste Stufe nicht. Dann gilt die kleinste, die zu den Sternen passt: ×1 bei 1 Stern, ×4 bei 2, ×5 bei 3.
- Wer nach dem letzten Level über „Weiter“ wieder vorne beginnt, bekommt den vollen Betrag.
- Gutgeschrieben wird, sobald der Sieg feststeht, nicht erst nach der Treppe.

| Shop-Upgrade | Wirkung pro Stufe | Max. Stufe | Grundpreis |
| --- | --- | --- | --- |
| Startarmee | +1 Soldat zu Beginn | 20 | 1000 |
| Feuerrate | +5 % | 20 | 1000 |
| Schaden | +10 % des Waffenschadens | 10 | 300 |
| Münzbonus | +10 % Münzen | 10 | 300 |
| Aufrüstung | MP statt Pistole als Startwaffe | 1 | 2000 |

Für die Upgrades gilt (#36):

- Preis der nächsten Stufe = Grundpreis × 1,3^(gekaufte Stufen), auf 10 gerundet. So verteilen sich Upgrades breit.
- Startarmee und Feuerrate sind am teuersten, weil schon eine Stufe deutlich mehr falsche Tore verzeiht. Auf dem besten Weg bleiben damit am Ende im Mittel 5–20 % mehr Soldaten übrig (#117).
- Schaden wirkt anteilig, damit jede Waffe gleich viel davon hat. Er hilft gegen Kisten und Bosse, aber nicht gegen normale Gegner mit 1 HP. Gegen Schilde hilft er, sobald ein ganzer Treffer wegfällt, mit der Pistole ab Stufe 3 (4 statt 5 Treffer).
- Prozente zählen vom Grundwert der Waffe und addieren sich: 3 Stufen Feuerrate sind +15 %. Sie gelten im ganzen Level für jede Waffe.
- Die MP gilt bis zum ersten Waffentor (#164). Wer früher eine Startwaffe gekauft hatte, besitzt jetzt die MP und bekommt den Rest einmalig in Münzen zurück: bezahlte Stufen (2000, 4000, 8000, 16000) minus 2000.
- Gekauft wird nur zwischen den Leveln. Ein Kauf gilt ab dem nächsten Levelstart und wird sofort gespeichert.

Für den Shop gilt (#37):

- Der Knopf „Shop“ steht auf dem Ergebnis, nach Sieg und nach Niederlage, und im Hauptmenü, dort nur, wenn es Fortschritt gibt. „Weiter“ bzw. „Nochmal“ bleibt der große Knopf: Wer den Shop ignoriert, braucht keinen Tipp mehr.
- Vom Ergebnis führt der Shop direkt zum nächsten Level (nach einer Niederlage zum selben), vom Hauptmenü zurück ins Menü.
- Vom Ergebnis und aus dem Shop führt der kleine Knopf „Menü“ direkt ins Hauptmenü (#165).
- Jede Zeile zeigt Stufe, Wirkung jetzt und nach dem Kauf, einen Satz Erklärung und den Preis. Ist der Preis zu hoch, ist der Knopf grau und darunter steht, wie viel fehlt. Ein voll ausgebautes Upgrade hat statt des Knopfes „Voll ausgebaut“ in Gold.
- Der Shop sagt, dass Schaden für Kisten und Bosse zählt und erst ab Stufe 3 auch gegen Schilde, und dass die MP nur bis zum ersten Waffentor gilt.
- Kaufen geht erst eine halbe Sekunde nach dem Öffnen, damit ein Doppeltipp nichts kauft.

Außerdem:

- Skins für Soldaten und Banner sind rein optisch und werden mit Sternen freigeschaltet.
- Fortschritt wird im Browser gespeichert (localStorage), optional später mit Export-Code.
- Bestwerte (bestes Level, meiste Münzen in einem Lauf, größte Armee) werden nur lokal im Browser gespeichert. Es gibt keine Online-Bestenliste und keinen Server.

## Look & Feel

Torheit sieht aus wie ein Ad: klare Farben, riesige Zahlen und ständig passiert etwas. Lesbarkeit der Zahlen geht vor Detail. Der Humor steckt in Texten, Sound und Juice, nicht in inszenierten Fail-Momenten.

- **Stil:** Low-Poly-3D mit einfachen Figuren ohne Gesicht, heller Boden, Strecke wie eine schwebende Brücke.
- **Farben:** Eigene Armee blau, Gegner rot, gute Tore blau-transparent, schlechte rot-transparent.
- **Zahlen:** Fette, weiße Zahl mit dunklem Rand über Armee, Toren, Kisten und Boss.
- **Juice:** Zahlen-Popups bei jedem Tor, Konfetti bei ×-Toren, Kistensplitter, kurzer Kamera-Shake bei Treffern, Zeitlupe beim letzten Boss-Treffer. Ab und zu stolpert ein Soldat beim Laufen und fängt sich wieder. Spöttische Kommentare bei offensichtlich dummen Torentscheidungen sind erlaubt.
- **Schussbilder:** Jede Waffe ist an ihren Schüssen zu erkennen (#28). Pistole: einzelne gelbe Kugeln. Maschinengewehr: dichter Strom dünner orangeroter Striche. Schrotflinte: kurze rote Kugeln, fünf pro Schuss, die sich zum Fächer öffnen. Raketenwerfer: sichtbare Raketen, deren Explosion so groß ist wie ihr echter Radius. Laser: grüner Strahl, sofort in voller Länge, der durch seine Ziele hindurchleuchtet und an jedem Treffer aufblitzt. Panzer: eine dicke, glühende Granate, deren Explosion größer ist als die der Rakete. Hubschrauber: hellblaue Striche aus zwei Rohren (#30). Bei großen Armeen wird nur ein Teil der Schüsse gezeichnet. Explosionen und Strahlen verdecken nie eine Zahl.
- **Sound:** Sattes „Pling“, je nach Torwert höher, bei ×-Toren als Dreiklang. Jede Waffe, der Panzer und der Hubschrauber haben ein eigenes Schussgeräusch. Es ist gedrosselt: Eine große Armee klingt dichter und voller, nie ein Klang pro Soldat. Bei Sieg ein kurzer Bläser-Jingle, bei einer Niederlage eine traurige Posaune. Eigene Klänge haben auch schlechte Tore, platzende Kisten, eine neue Waffe oder mehr Feuerrate, fallende Soldaten, der Schlag des Bosses und der Kauf im Shop. Alle Klänge entstehen im Code, ohne Dateien (#43).
- **Musik:** Leiser Grundbeat, der im Finale lauter wird (#44).
- **Ton an und aus:** Der Ton ist beim ersten Start an und ab der ersten Berührung zu hören. Ein Lautsprecher-Knopf oben rechts im Hauptmenü und in der Pause schaltet ihn aus. Das bleibt gespeichert, auch über „Fortschritt zurücksetzen“ hinaus. In der Pause und bei verstecktem Tab ist Ruhe. Der Stummschalter am iPhone gilt auch fürs Spiel, eigene Musik läuft weiter (#43).
- **UI:** Level-Nummer oben, Pause oben rechts, sonst nichts während des Laufs. Einzige Ausnahme ist der einmalige Hinweis beim ersten Schießtor (#129).
- **Hauptmenü:** Titel und ein großer Knopf („Spielen“ bzw. „Weiter: Level N“), der das Level direkt startet. Klein darunter „Fortschritt zurücksetzen“ mit Rückfrage, nur wenn es Fortschritt gibt. Erreichbar beim Öffnen, aus der Pause, vom Ergebnis und aus dem Shop (#165). Wer einfach weiterspielt, sieht es zwischen den Leveln nicht. Unter dem großen Knopf stehen „Level“ (#160) und „Shop“ (#37), beide nur mit Fortschritt. Unter dem Titel steht klein die Summe der Sterne (#49). Platz für die Modusauswahl ist frei gehalten.
- **Level-Auswahl:** Ein Raster mit fünf Spalten zeigt jedes Level mit seinen besten Sternen, das aktuelle blau, noch nicht erreichte mit Schloss. 30 Level passen auf eine Seite, ab dem 31. wird mit Pfeilen neben „Zurück“ geblättert. Ein Tipp startet das Level. Nach einem Sieg geht es zurück zur Auswahl, nach einer Niederlage mit „Nochmal“ ins selbe Level oder mit „Level“ zur Auswahl. Eine Wiederholung ändert nie, wo „Weiter: Level N“ weitermacht (#160).

## Technik und Umsetzung

Torheit läuft als statische Web-Seite ohne Server-Logik. Die größte technische Hürde sind Hunderte Figuren gleichzeitig auf dem Handy.

| Bereich | Vorschlag |
| --- | --- |
| Sprache und Build | TypeScript mit Vite |
| Rendering | Three.js (3D) |
| Figuren | Instanced Meshes: alle Soldaten in einem Draw Call |
| Physik | Keine Physik-Engine, eigene einfache Kollision auf der Strecke |
| Speicherstand | localStorage |
| Hosting | Beliebiger Webspace oder eigener Server, nur statische Dateien |

### Viele Einheiten flüssig halten

- Die Armee ist intern nur eine Zahl plus Position. Figuren sind reine Darstellung.
- Es werden höchstens 300 Figuren gezeichnet. Darüber wächst nur die Zahl, die Formation wird dichter.
- Figuren stellen sich in einer Spirale bzw. einem Kreis um den Mittelpunkt auf und schieben nach, wenn welche fallen.
- Schüsse werden aus einem Objekt-Pool genommen, nicht neu erzeugt.
- Ziel: 60 fps auf einem Mittelklasse-Handy, Messung im Browser von Anfang an eingebaut.

### Gemeinsamer Kern für mehrere Modi

Später kommt ein zweiter Spielmodus mit fester Kanone dazu. Deshalb wird der Code schon jetzt in einen Kern und den Runner-Modus getrennt.

- **Kern:** Armee als Zahl plus Darstellung, Tore und ihre Rechnung, Kisten und Blöcke mit HP, 1:1-Kampf, Waffen, Zahlenanzeige, Effekte, Münzen und Shop.
- **Runner-Modus:** Strecke, Auto-Lauf, Kamera, Level-Aufbau und Finale.
- Der Kern kennt keinen Modus. Er bekommt Positionen und Ereignisse von außen und meldet Ergebnisse zurück.
- Den zweiten Modus jetzt noch nicht bauen, nur diese Trennung einhalten.

### Entwicklung mit KI

Das Spiel lässt sich gut per Vibe Coding bauen, weil die Regeln klar und testbar sind. Hilfreich sind automatische Tests für die Tor-Rechnung, den Kampf und den Level-Prüfer, damit Änderungen nichts unbemerkt kaputt machen.

## MVP und Roadmap

Das MVP ist erreicht, wenn 10 Level von Anfang bis Ende spielbar sind und sich ein Lauf wie ein Ad anfühlt.

### Phase 1: MVP

- [x] Strecke mit Auto-Lauf, Steuerung per Finger und Maus
- [x] Tore +N, −N, ×N, ÷N
- [x] Waffenkisten mit HP und 2 Waffen (Pistole, Maschinengewehr)
- [x] Gegnergruppen mit 1:1-Kampf
- [x] Ein Boss als Finale
- [x] 10 handgebaute Level, Sieg- und Niederlagen-Bildschirm
- [x] Bis zu 300 Figuren bei 60 fps (gemessen auf einem iPhone 17 Pro, Mittelklasse-Handy steht noch aus)

### Phase 2: Spieltiefe

- [x] Schießtore und Wandertore
- [ ] Alle 5 Waffen, Panzer und Hubschrauber
- [x] Hindernisse
- [ ] Bonus-Treppe, Münzen und Upgrade-Shop
- [ ] Level-Generator mit Prüfer

### Phase 3: Politur

- [ ] Juice, Sound und Musik
- [ ] Weitere Gegnertypen und Boss-Level alle 10 Level
- [ ] Skins und Sterne
- [ ] Endlos-Modus ab Level 31

### Phase 4: Modus 2 „Kanone“

Zweiter Spielmodus mit fester Kanone und anstürmenden Gegnern. Beschrieben im eigenen Dokument [Torheit – Modus 2: Kanone](modus-2-kanone.md). Erst beginnen, wenn Phase 1 bis 3 fertig sind.

## Entscheidungen

- **Darstellung:** 3D mit Three.js statt 2D von oben (#52).
- **Ton:** Ernst gemeintes, faires Spiel mit Augenzwinkern; Humor nur in Texten, Sound und Juice, keine inszenierten Fail-Momente (#53).
- **Name:** „Torheit“ bleibt (#54).
- **Tempo:** Kurze, dichte Level statt 60–120 Sekunden, Ziele zum Abschießen ab Level 1 (#79).
- **Gegnergruppen:** Große Horden mit spürbaren Verlusten auch auf dem besten Weg. Dafür halbe Feuerrate (Pistole 1 statt 2, Maschinengewehr 3 statt 6 Schüsse/s), damit ein Kampf nicht bei kleinen Unterschieden zwischen „kein Verlust“ und „alles verloren“ kippt (#98).
- **Schilde:** Stürmende Gegner halten 5 Treffer aus. Vorher machten fünf Nahkämpfe hintereinander aus einem fehlenden Soldaten eine verlorene Armee, weil jeder fehlende Soldat auch alle seine Abschüsse kostete. Mit Schilden verzeiht das Spiel kleine Fehler, falsche Tore bestraft es wie zuvor (#117).
- **Testen:** Desktop zuerst, nach jedem gemergten Feature kurzer Handy-Check über die Pages-URL; das 60-fps-Ziel gilt fürs Mittelklasse-Handy (#55).
- **Bestenlisten:** Nur lokale Bestwerte im Browser (localStorage), keine Online-Bestenliste, kein Server (#56).
- **Fahrzeuge:** Tore vervielfachen sie nicht, sonst wären es nach wenigen Toren Dutzende. Soldaten fallen zuerst, sonst wäre ein Panzer meist nach dem ersten Nahkampf weg (#29).
- **Upgrades:** Hohe Preise, weil das Spiel nicht leichter werden soll. Schaden +10 % statt +1, weil +1 die Pistole verdoppelt und dem Raketenwerfer fast nichts bringt (#36).
- **Waffen:** Wählen statt Leiter (#164). Mit der festen Reihenfolge aus #154 gab es im Lauf nichts zu entscheiden, und eine gekaufte Startwaffe machte die Waffenkisten wertlos. Deshalb verkauft der Shop nur noch die MP, und die starken Waffen gibt es im Level.
- **Upgrades aus Kisten:** Feuerrate +15 %, Schaden +25 % und Reichweite +20 % helfen etwa gleich viel. Feuerrate +25 % wäre klar die beste Kiste gewesen, und mehr Schaden als +25 % bringt kaum noch etwas (#27).
- **Shop:** Auch nach einer Niederlage und im Hauptmenü, nicht nur nach einem Sieg. Wer festhängt, braucht ein Upgrade am ehesten (#37).
- **Level wiederholen:** Zahlt nur die Differenz zum besten Ergebnis. Bei vollen Münzen hätte Level 3 ohne Upgrades pro Minute mehr gebracht als jedes Level von 4 bis 14 (#160).
- **Fortschritt zurücksetzen:** Löscht immer den ganzen Speicherstand, auch Münzen, Upgrades, Sterne und gezählte Niederlagen (#101, #35, #40, #49).
- **Hilfe nach Niederlagen:** Kleinere Horden statt weniger Boss-HP. Die meisten falschen Wege enden vor dem Boss, deshalb halfen selbst 99 % weniger Boss-HP kaum, 5 % kleinere Horden dagegen deutlich (#40).
