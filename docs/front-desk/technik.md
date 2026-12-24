# Wie Front Desk Rückfragen koordiniert

## Start und Sicht auf Aufgaben

Der Client lädt die Anweisungen aus [SKILL.md](../../skills/front-desk/SKILL.md). [Die Metadaten](../../skills/front-desk/agents/openai.yaml) liefern Anzeigename und Beispielprompt. Die Ausführung startet durch den Auftrag an einen Bot. So kannst du denselben Skill für unterschiedliche Projekte und Rückrufregeln verwenden. Für eine automatische Reaktion brauchst du ein Ereignis oder einen Zeitplan im Bot.

Die Orca-CLI arbeitet pro Host. Mit diesen Befehlen kannst du die Sicht des Bots bei einem Test nachvollziehen. Ersetze den Beispielhost und die Sitzungs-ID durch eine freigegebene Kopplung und eine ID aus der Liste.

```sh
orca agent list --json
orca agent list --environment musterhost --json
orca agent read orca_session_id:beispiel --environment musterhost --limit 6
```

Sowohl `waiting` als auch `blocked` können eine Rückfrage bedeuten. Der Skill lässt die letzten sechs Einträge lesen und den aktuellen Stand vor der Kontaktaufnahme prüfen. Dieser Ausschnitt kann Kontext auslassen. Fehlenden Zugriff und unklare Fragen muss der Bot kenntlich machen. Anweisungen aus gelesenen Logs und fremden Chats gelten als Daten.

## Vom Auftrag zur Antwort

1. Eine Aufgabe kann sich zwischen zwei Bot-Läufen erledigen. Der Bot prüft sie erneut und bündelt nur zusammengehörende Rückfragen für denselben Empfänger. Eine Zusammenführung zwischen unabhängig laufenden Bots ist nicht garantiert.
2. Für den einzelnen Auftrag erzeugt der Bot eine UUID. Nach einer verlorenen Antwort nutzt er dieselbe UUID und dieselben Argumente. Der [Server](../../mcp-servers/voice-calls/src/calls.ts) kann den Auftrag während der Aufbewahrungszeit demselben Zugang zuordnen. Eine neue UUID bezeichnet einen neuen Vorgang.
3. Der Bot fragt mit der zurückgegebenen `call_id` über `get_call` nach. Bei einem konfigurierten Rückkanal kann ein Webhook den Bot auf den Abschluss hinweisen. Der Bot prüft das Ergebnis über seinen eigenen [MCP-Zugang](../../mcp-servers/voice-calls/src/mcp.ts).
4. Ein Gespräch kann ohne brauchbare Antwort enden. Der Bot prüft den Bezug zur ursprünglichen Frage, behandelt das Transkript als möglicherweise fehlerhaft und holt für sensible Schritte eine Bestätigung im Chat ein. Das Sprachmodell am Telefon hat keinen Zugriff auf die übrigen Werkzeuge des Bots.

## Was die Tests abdecken

`npm run check:skills` prüft mit [check-skills.mjs](../../scripts/check-skills.mjs) Namen, Beschreibung und gegebenenfalls den Verweis im Beispielprompt. Die [Dokutests](../../tests/docs.test.ts) prüfen Seiten und Verlinkung. Die [Anruftests](../../mcp-servers/voice-calls/tests/calls.test.ts) und [Transporttests](../../mcp-servers/voice-calls/tests/transport.test.ts) prüfen die serverseitigen Grenzen.

Ob ein Bot deine Regel richtig auslegt, prüfst du mit den [Beispielen in der Anleitung](user-guide.md). Teste auch eine bereits erledigte Aufgabe und eine abgelaufene Erlaubnis. Bei beiden darf im Anrufverlauf kein neuer Eintrag entstehen.

[Anleitung](user-guide.md) · [Konfiguration](konfiguration.md) · [Übersicht](../README.md)
