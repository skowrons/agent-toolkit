# Workspace Handoff einrichten

[Installation](../README.md#installation) · [Anleitung](user-guide.md) · [Technik](technik.md)

Die Verbindungen stammen aus dem Orca-Profil. Du triffst die Auswahl im Panel für jede Übergabe neu. Es gibt keine eigene Konfigurationsdatei und keinen globalen Schalter für die Mitnahme neuer Dateien.

## Hosts und Projekte

| Bereich | Voraussetzung |
| --- | --- |
| Orca | Zwei unterschiedliche erreichbare Runtimes, die native Codex-Sitzungen und deren Wiederaufnahme unterstützen. Die Kopplungen müssen auf dem Desktop vorliegen, der das Plugin ausführt. |
| Betriebssystem | Native Workspaces mit absoluten Pfaden auf Linux oder macOS, eine POSIX-Shell unter `/bin/sh`, Git und `sha256sum` oder `shasum`. Der Benutzer des Orca-Terminals muss im Workspace temporäre Dateien anlegen können. |
| Git | Das Projekt ist auf beiden Hosts in Orca geöffnet. Jedes Repo hat einen Commit und eine gemeinsame Historie mit seinem Gegenstück. Behebe offene Merge-Konflikte vor dem Transfer. |
| Codex | Auf der Quelle ein nativer, einem Workspace zugeordneter Codex-Chat. Am Ziel braucht der Terminal-Benutzer ein eingerichtetes Codex-Profil. Die Ziel-Runtime muss dessen Sitzungen lesen können. |

### Beispiel für ein Multi-Repo-Projekt

Auf dem Laptop liegt das Projekt unter `/home/alex/shop`, auf dem Server unter `/srv/shop`. Haben beide Projekte die Git-Mitglieder `api` und `clients/web`, passt das Layout. Liegt das zweite Repo am Ziel stattdessen unter `web`, bricht die Prüfung ab. Ordne die Repos in Orca mit denselben relativen Pfaden an. Ein Task Folder mit Mitgliedern ohne Git-Checkout wird abgelehnt.

### Wo Codex die Sitzung findet

Der Worker liest die von Orca gemeldete Sitzungsdatei der Quelle. Beim Import verwendet er auf dem Ziel den Wert von `CODEX_HOME` aus der Terminal-Umgebung, bei fehlendem oder leerem Wert `$HOME/.codex`. Der Import landet unter `sessions/JJJJ/MM/TT/`. Eine abweichende verwaltete Kontoablage kann die Wiederaufnahme verhindern.

Handoff kopiert keine Kontokonfiguration und keine Anmeldedateien des Codex-Profils. Verwende für getrennte Konten passende Benutzer und Orca-Profile. Chatverlauf und Projektdateien können dennoch Geheimnisse enthalten.

## Auswahl pro Übergabe

| Feld | Ausgangswert bei **Neue Übergabe** | Wirkung |
| --- | --- | --- |
| **Quelle** | Lokaler Rechner | Bestimmt die verfügbaren Chats. |
| **Ziel** | Keine Auswahl | Bestimmt die verfügbaren Zielprojekte. Zwei Einträge, die auf dieselbe Runtime zeigen, werden bei der Prüfung abgelehnt. |
| **Chat** und **Zielprojekt** | Bei genau einem Eintrag im jeweiligen Feld automatisch gewählt | Legen Sitzung und Ziel fest. Das Zielprojekt liefert die Basis für einen neuen Workspace. |
| **Neue Dateien mitnehmen** | Aus | Gilt für alle Repos. Ergänzt unversionierte Dateien, die Git nicht ignoriert. Bereits im Index enthaltene neue Dateien gehören auch bei ausgeschaltetem Schalter zum Transfer. |
| **Nächste Aufgabe (optional)** | Leer | Bis zu 8.000 Zeichen. Leer oder nur Leerraum öffnet den Chat ohne Folgeauftrag. Andernfalls sendet Orca die Nachricht mit den Rechten des Zielkontos. |

Eine Vormerkung merkt sich die Route mit Chat und Zielprojekt. Bei der Vorbereitung einer Übergabe oder Rückgabe beginnt die Dateiauswahl wieder mit ausgeschaltetem Schalter und leerem Folgeauftrag.

## Daten und Grenzen

Die folgenden Grenzen sind im Code festgelegt.

| Bereich | Umfang |
| --- | --- |
| Codex | Eine eigenständige, unkomprimierte `rollout-….jsonl` bis 64 MiB aus `sessions/JJJJ/MM/TT/` oder `archived_sessions/`. Verweise auf `history_base` oder `attached_thread` führen zum Abbruch. Separate Anhänge werden nicht übertragen. Alte Pfade im Nachrichtentext bleiben stehen. Orca kann sehr lange Verläufe in der Anzeige kürzen. |
| Git | 1 bis 32 Repos. Insgesamt höchstens 256 MiB für Commit-Bundles und beide Patches aller Repos zusammen. Pro Ziel-Checkout prüft der Worker bis zu 512 Commits entlang der ersten Elternlinie auf eine gemeinsame Basis. |
| Ausgeschlossene Daten | Submodule im Index verhindern die Übergabe. Separate Git-LFS-Objekte, andere lokale Branches, Stashes, ignorierte unversionierte Dateien und Dateien außerhalb der Git-Mitglieder werden nicht kopiert. Prozesse, laufende Datenbanken und die lokale Umgebung werden nicht übernommen. |
| Vorschau | Fünf Minuten gültig. Eine neue Vorschau ersetzt die vorige. Pro Worker läuft höchstens eine Übertragung gleichzeitig. |
| Vormerkungen | Bis zu acht gleichzeitig, einschließlich bereits gemeldeter Vormerkungen. Solange Orca mit aktivem Worker läuft, prüft er offene Vormerkungen etwa alle 20 Sekunden. |
| Lokaler Verlauf | Bis zu 20 Aufgaben mit je zehn Stationen. Bei Platzbedarf entfällt der hinterste Eintrag ohne Vormerkung. Bei mehr als zehn Stationen bleiben die letzten zehn erhalten. |

## Speicher und Zugriffsrechte

Das [Manifest](../../plugins/workspace-handoff/orca-plugin.json) deklariert `storage:own` und `notifications:show`. Der Worker fordert Desktop-Meldungen für Bereitstellung und Transferergebnis an. Über die [Orca-Runtime](../runtime-client.md) liest er Projekt- und Chatdaten, startet für Prüfung und Transfer Hintergrundterminals, führt Shell- und Git-Befehle aus und erstellt Workspaces und Sitzungen.

| Ort | Inhalt |
| --- | --- |
| Lokaler Plugin-Speicher | `handoff.history.v1` enthält seit Version 0.2.0 Titel, Namen, IDs, Zeiten, Git-Prüfsummen, die Vergleichsoption für neue Dateien und den Vormerkstatus. Titel und IDs können Pfade enthalten. Der Verlauf enthält keine Patches, Chatdateien oder Folgeaufträge. Das Panel merkt sich separat das Ticket eines aktiven Auftrags unter `active-job`. |
| Temporäre Ordner im Workspace | `.orca-handoff-…` kann Patches, Dateilisten, Bundles und Chatdaten enthalten. Der Worker räumt eigene Ordner auf. Ein harter Abbruch kann Reste hinterlassen. |
| Zielhost | Neuer Workspace samt Git-Stand sowie importierte Codex-Datei und eigene Orca-Chatansicht. Diese bleiben auch nach Entfernen des lokalen Verlaufseintrags erhalten. |

Prüfe vor dem Transfer, ob Projekt, Zielkonto und eingesetzter Anbieter diese Daten verarbeiten dürfen. Das Plugin prüft keine Provider-Richtlinien und anonymisiert keine Inhalte.
