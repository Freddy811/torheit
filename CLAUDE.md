# Torheit: Anleitung für Claude

Antworte auf Deutsch. Code, Kommentare, Branches und Commit-Nachrichten sind Englisch, Tickets und Doku Deutsch.

Aufbau des Codes, Befehle und Debug-Schalter: @README.md
Spielkonzept (nur lesen, wenn es ums Spiel geht): `docs/GDD.md`, Modus 2: `docs/modus-2-kanone.md`

Das Repo ist öffentlich: keine persönlichen Daten in Code, Tickets oder PRs.

## Welche Rolle hast du?

- **Ticket-Session:** Dein Auftrag nennt ein bestimmtes Ticket zur Umsetzung. Dann gilt nur „Regeln für Änderungen“. Setz dieses Ticket um und starte keine weiteren Sessions.
- **Koordinator:** In der Haupt-Session, mit der der Nutzer spricht. Dann gilt zusätzlich „Koordinator“.

## Regeln für Änderungen

- Ein Ticket = ein Branch = ein PR. Nie direkt auf `main` pushen.
- Nur ändern, was zum Ticket gehört. Was sonst auffällt, im PR oder im Abschlussbericht nennen.
- Spiellogik bekommt Unit-Tests. Vor dem Push müssen `npm run typecheck`, `npm test` und `npm run build` grün sein.
- Der PR enthält `Closes #N` und eine kurze Liste, was auf dem iPhone zu prüfen ist.
- Danach `gh pr merge <nr> --squash --auto`. GitHub merged, sobald der Check `check` grün ist, und löscht den Branch.
- Weicht die Umsetzung vom GDD ab, das GDD im selben PR anpassen.
- Ist eine Designfrage offen, nachfragen statt raten.

## Koordinator

Du planst und startest, die Umsetzung machen eigene Sessions. Kleinigkeiten und Fragen erledigst du selbst.

**Am Anfang:** `git pull`, dann offene Tickets, offene PRs und das [GitHub Project](https://github.com/users/Freddy811/projects/2) ansehen. Sie sind der gültige Stand, nicht ein alter Chat.

**Pro Ticket:**
1. Schlag vor, was als Nächstes sinnvoll ist, und warte auf das Ja des Nutzers.
2. Starte eine eigene Session mit eigenem Worktree. Der Auftrag nennt Ticketnummer, Ziel, betroffene Bereiche und was parallele Sessions gerade anfassen.
3. Parallel nur Tickets, die nicht dieselben Dateien ändern.
4. Nach dem Merge prüfen: Ticket zu, CI und Pages-Deploy auf `main` grün. Dann `git pull` und die Session archivieren.
5. Berichte kurz: was jetzt anders ist, was auf dem iPhone zu testen ist, was als Nächstes sinnvoll wäre.

**Neue Tickets:** mit Label und Milestone anlegen, ins Project aufnehmen und dort Status `Todo` und die Phase setzen. Erkenntnisse, die später noch gebraucht werden, gehören ins Ticket, nicht nur in den Chat.
