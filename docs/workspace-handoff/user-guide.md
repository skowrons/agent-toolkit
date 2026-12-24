# Mit Workspace Handoff den Rechner wechseln

[Installation](../README.md#installation) · [Konfiguration](konfiguration.md) · [Technik](technik.md)

Du arbeitest am Laptop in einem Codex-Chat und willst auf dem Buildserver weitermachen. Workspace Handoff legt dort einen **neuen Workspace** mit dem Chat und dem Git-Arbeitsstand an. Der Laptop behält seine Kopie. Arbeite nach der Übergabe nur am Ziel weiter, damit die Stände nicht auseinanderlaufen.

## Vor dem ersten Wechsel

- Kopple den Server in Orca. Öffne dasselbe Git-Projekt auf beiden Hosts. Bei mehreren Repos müssen die relativen Pfade übereinstimmen, etwa `api/` und `web/`. Prüfe die [Voraussetzungen für beide Hosts](konfiguration.md#hosts-und-projekte).
- Richte Codex im Benutzerkonto des Servers ein. Das Ziel braucht eigene Anmeldedaten, Werkzeuge und Abhängigkeiten. Die Workspace-Erstellung überspringt Setup-Skripte.
- Wähle einen vertrauenswürdigen Host und ein passendes Konto. **Auch der Chat selbst kann Zugangsdaten, Tool-Ausgaben und lokale Pfade enthalten.** Handoff anonymisiert den Verlauf nicht.

## Vom Laptop zum Server

1. Öffne **Workspace Handoff** rechts in Orca. Wenn du bereits **Aufgaben** siehst, wähle **Neue Übergabe**.
2. Wähle unter **Quelle** den Laptop und unter **Ziel** den Buildserver. Mit **Richtung umkehren** tauschst du die Hosts. Du kannst auch zwischen zwei gekoppelten Servern übertragen.
3. Wähle **Chat** und **Zielprojekt**. Bei mehr als acht Chats kannst du über **Chats filtern** nach Titel, Workspace oder Projekt suchen. Arbeitet Codex noch, kannst du jetzt [die Übergabe vormerken](#eine-übergabe-vormerken).
4. Entscheide über **Neue Dateien mitnehmen**. Änderungen an bereits von Git erfassten Dateien und Dateien im Index gehören immer dazu. Der Schalter ergänzt unversionierte, nicht ignorierte Dateien in **allen** beteiligten Repos. Prüfe vorab in jedem Repo mit `git status --short --untracked-files=all`, ob etwa lokale Zugangsdaten dabei wären.
5. Wähle **Übergabe prüfen**. Vergleiche Quellpfad, Zielprojekt, den neuen Namen `handoff-…` sowie Commit und Änderungen je Repo. **Im Index** bedeutet für den nächsten Commit vorgemerkt. **Geändert** sind weitere Bearbeitungen im Arbeitsverzeichnis. Bei **neu** siehst du höchstens sechs Beispielnamen pro Repo. Mit **Zurück** kannst du die Auswahl korrigieren.
6. Entscheide innerhalb von fünf Minuten, wie der Chat am Ziel beginnen soll.

| Ziel | Feld **Nächste Aufgabe (optional)** | Aktion |
| --- | --- | --- |
| Erst Dateien und Umgebung prüfen | Leer lassen | **Jetzt übertragen** öffnet den Chat ohne neue Modellanfrage. |
| Direkt weiterarbeiten lassen | Zum Beispiel „Führe die Tests für das API-Projekt aus.“ | **Übergeben und starten** sendet die Nachricht mit dem Konto und den Berechtigungen des Zielhosts. |

Nach **Workspace übergeben** wähle **Im neuen Fenster öffnen**. Falls Orca kein Fenster öffnen kann, wähle auf dem Zielhost den angezeigten Workspace-Namen. Kontrolliere dort den bisherigen Chat und bei Bedarf mit `git status --short` die übernommenen Änderungen. Wenn die Vorschau eine bereits bekannte Codex-ID meldete, hat die Kopie eine eigene ID erhalten.

## Eine Übergabe vormerken

Wähle **Übergabe vormerken** nach der Auswahl von Chat und Zielprojekt. Für den Rückweg gibt es **Rückgabe vormerken**. Lass Orca mit aktiviertem Plugin laufen. Du kannst die Seitenleiste schließen. Offene Vormerkungen werden nach einem Neustart weiter geprüft.

| Status auf der Aufgabenkarte | Nächster Schritt |
| --- | --- |
| **Arbeitet** | Warte, bis auch laufende Hintergrundaufgaben beendet sind. |
| **Braucht Eingabe** | Öffne den Quellchat und beantworte offene Rückfragen oder Freigaben. |
| **Warteschlange** | Kläre noch ausstehende Nachrichten. |
| **Nicht erreichbar** | Prüfe Hosts, Workspace und Zielprojekt. Wähle dann **Status aktualisieren**. |
| **Chat frei** | Öffne **Übergabe vorbereiten** oder **Rückweg vorbereiten** und prüfe den Git-Stand. |

Die Statusleiste und eine einmalig angeforderte Desktop-Meldung weisen auf die Bereitschaft hin. **Eine Vormerkung startet keine Übertragung und sendet keine Nachricht an Codex.** Wähle Dateien und Folgeauftrag bei der Prüfung erneut. Mit **Vormerkung aufheben** beendest du die Überwachung. Nach erfolgreicher Übergabe entfällt die zugehörige Vormerkung.

## Vom Server zurück zum Laptop

1. Öffne **Aufgaben**, gegebenenfalls über **Zum Verlauf**. Die Karte nennt den letzten Workspace. **Öffnen** bringt dich dorthin. Das angezeigte Alter bezieht sich auf die Station im Verlauf.
2. Wähle am Verzweigungssymbol **Letzte zwei Stände vergleichen**. Der Vergleich prüft jeden Workspace gegen seinen eigenen Git-Stand bei der letzten Übergabe. **Nur das Ziel geändert** passt zum Beispiel, wenn du nur auf dem Server weitergearbeitet hast.
3. Bei **Frühere Quelle geändert** oder **Beide Arbeitsstände geändert** prüfe beide Kopien. Sichere und vereinige benötigte Änderungen selbst. Die Rückgabe legt auf dem Laptop wieder einen neuen Workspace an. Sie überschreibt den alten Branch nicht und führt keinen Merge aus.
4. Wähle **Rückweg vorbereiten**. Das Plugin wählt den letzten Zielchat und das frühere Quellprojekt vor. Prüfe die Dateiauswahl erneut und folge denselben Schritten wie beim Hinweg.

Unter **Verlauf** findest du die einzelnen Stationen. Eine Übergabe aus einer älteren Kopie beginnt nach einer Warnung einen eigenen Verlauf. **Aus Verlauf entfernen → Entfernen** löscht nur den lokalen Eintrag samt Vormerkung. Die Workspaces und Chats bleiben erhalten.

## Wenn etwas schiefgeht

| Meldung oder Situation | Vorgehen |
| --- | --- |
| **Keine übertragbaren Chats** | Prüfe, ob du auf der Quelle einen nativen Codex-Chat in einem nicht archivierten Git-Workspace mit [unterstützter Sitzungsdatei](konfiguration.md#daten-und-grenzen) ausgewählt hast. |
| **Zielprojekt fehlt** oder abweichende Repo-Pfade | Öffne das passende Projekt auf dem Zielhost. Prüfe bei mehreren Repos jeden relativen Pfad und wähle **Neu laden**. |
| Keine gemeinsame Basis | Prüfe, ob das Ziel wirklich ein Klon desselben Repos ist. Aktualisiere den Ziel-Klon und prüfe, ob beide Hosts eine gemeinsame Commit-Historie haben. |
| Vorschau abgelaufen, Stand oder Warnung geändert | Lass Codex und schreibende Prozesse fertig werden. Wähle erneut **Übergabe prüfen** und kontrolliere die neue Vorschau. |
| **Verlauf nicht gespeichert** | Die Übertragung war erfolgreich. Notiere Zielhost und Workspace-Namen und öffne ihn direkt. Eine Wiederholung würde eine weitere Kopie anlegen. |

**Bei Verbindungsabbruch** versuche zuerst **Status abrufen**, falls der Button erscheint. Prüfe dann am Ziel, ob der angezeigte Workspace, die Codex-Sitzung oder ein bereits gestarteter Folgeauftrag vorhanden ist. Eine abgebrochene Übertragung kann Teilstände hinterlassen. Prüfe auf beiden Hosts die gemeldeten temporären Ordner `.orca-handoff-…` auf sensible Daten. Entferne nur eindeutig zugeordnete Reste eines beendeten Vorgangs. Starte erst danach bei Bedarf eine neue Vorschau.
