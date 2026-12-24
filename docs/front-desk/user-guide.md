# Front Desk nutzen

Mit Front Desk lässt du einen Bot offene Entscheidungen sammeln. Er kann sie dir im Chat vorlegen oder für einen vereinbarten Rückruf [Voice Calls](../voice-calls/user-guide.md) verwenden.

## 1. Skill einrichten

Kopiere den Ordner [skills/front-desk](../../skills/front-desk) in das Skill-Verzeichnis deines Clients oder verlinke ihn. In Codex kannst du im Repo-Stamm so eine Verknüpfung für dein Benutzerkonto anlegen.

```sh
mkdir -p "$HOME/.agents/skills"
test -e "$HOME/.agents/skills/front-desk" || ln -s "$PWD/skills/front-desk" "$HOME/.agents/skills/front-desk"
```

Prüfe bei einer bestehenden Verknüpfung zuerst das Ziel. Starte eine neue Sitzung und wähle `$front-desk`. Wenn dein Bot keine Skills laden kann, übernimm die für dich passenden Anweisungen aus [SKILL.md](../../skills/front-desk/SKILL.md) in seine Regeln.

## 2. Im Chat prüfen

Starte mit einem einzelnen freigegebenen Projekt. Du kannst die Prüfung mit diesem Auftrag starten.

> Nutze $front-desk. Prüfe für das Projekt „Musterbau“ auf dem lokalen Orca-Host, welche Aufgaben gerade meine Entscheidung brauchen. Fasse doppelte Fragen zusammen und antworte ausschließlich hier im Chat.

Prüfe, ob jede Frage zur richtigen Aufgabe gehört und sich seit der letzten Meldung etwas geändert hat. Wenn eine Frage inzwischen beantwortet wurde, sollte sie beim nächsten Durchlauf entfallen. Bei fehlendem Hostzugriff soll der Bot die Lücke nennen.

## 3. Einen Rückruf simulieren

Gib dem Bot den MCP-Server frei. Prüfe, dass die Beschreibung von `request_call` den Modus `simulate` nennt. Du kannst einen Test auch ohne echte Blockade auslösen.

> Nutze $front-desk. Simuliere einmalig eine Rückfrage an owner. Frage, ob wir für den Testaufbau Blau oder Grün nehmen. Verwende nur den Simulationsmodus. Melde mir die Vorgangs-ID und das Ergebnis im Chat.

Erwarte bei zulässigem Versuch eine `call_id` und den Status `simulated`. Niemand wurde angerufen. Eine Sperre wie `quiet_hours` ist ebenfalls ein gültiges Ergebnis. Der Bot soll sie dir melden. Mit `list_calls` kannst du kontrollieren, dass höchstens ein neuer Vorgang entstanden ist.

## 4. Spätere Rückrufe vereinbaren

Richte das passende Ereignis oder den Zeitplan im Bot ein. Hinterlege dort [Empfänger, Gültigkeit und Ausnahmen](konfiguration.md). Eine Beispielregel für einen einzelnen Build ist

> Wenn der Build für „Musterbau“ endgültig fehlschlägt, prüfe, ob du ohne meine Antwort weiterkommst. Nur wenn eine Entscheidung offen bleibt, rufe owner für diesen Build einmal an. Bündle Rückfragen dazu. Melde Erfolg und Zwischenstände im Chat. Bei Nichterreichen schreib mir hier.

Wechsle erst nach dem Test mit Einverständnis des Kontakts zur [Live-Konfiguration](../voice-calls/konfiguration.md#echte-anrufe-einschalten). Prüfe nach einem Rückruf im ursprünglichen Chat, welche Antwort der Bot verstanden hat. Bestätige sensible Aktionen dort ausdrücklich.

## Wenn der Rückruf ausbleibt

| Beobachtung | Prüfe als Nächstes |
| --- | --- |
| Der Skill fehlt | Kontrolliere den Pfad zur Datei `front-desk/SKILL.md` im ausführenden Client und lade die Sitzung neu. |
| Der Bot startet nicht | Prüfe das Ereignis oder den Zeitplan im Bot. Der Skill selbst läuft nur bei einem Auftrag. |
| Die Aufgabenliste ist unvollständig | Prüfe den Host, die freigegebenen Projekte und den Zugriff auf die Orca-CLI. |
| Der Bot antwortet nur im Chat | Prüfe die Gültigkeit der Rückrufregel, den MCP-Zugang und die [Sperrgründe](../voice-calls/user-guide.md#wenn-etwas-schiefgeht). |
| Das Telefonat ist beendet, die Antwort fehlt | Lass den Bot mit derselben `call_id` und demselben Zugang nachsehen. Ist die Antwort nicht mehr verfügbar, kläre die Frage im Chat. |

[Konfiguration](konfiguration.md) · [Technik](technik.md) · [Übersicht](../README.md)
