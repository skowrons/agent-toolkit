# Front Desk konfigurieren

[Der Skill](../../skills/front-desk/SKILL.md) übernimmt Anlass und Grenzen aus deinem aktuellen Auftrag oder den dauerhaft hinterlegten Bot-Regeln. Er hat keine eigene Einstellungsseite, Datenbank oder Hintergrundausführung. Ohne eindeutige Erlaubnis zur Telefonie bleibt die Rückfrage im Chat.

## Was du im Bot festlegst

| Entscheidung | Geeignete Angabe | Geltungsbereich |
| --- | --- | --- |
| Start | Manueller Auftrag, Ereignis oder Zeitplan des Bots | Ein manueller Auftrag startet einen Durchlauf. Für spätere Ausführungen muss der Bot erneut gestartet werden. |
| Aufgaben | Erlaubte Hosts, Projekte und gegebenenfalls ein einzelner Build | Fehlt der Zugriff auf einen Host, bleibt dessen Stand offen. Vertrauliche Informationen anderer Projekte gehören nicht in die Frage. |
| Anlass | Eine konkrete Blockade oder ein ausdrücklich gewünschter Abschlussbericht | Ein freigeschaltetes Werkzeug allein erteilt keine Erlaubnis. Für Zwischenstände genügt üblicherweise der Chat. |
| Empfänger | Ein vom MCP-Zugang angebotener Alias wie `owner` | Zielnummern pflegst du ausschließlich beim Server. Wähle pro Bot nur die benötigten Kontakte aus. |
| Dauer und Wiederholung | Etwa „für diesen Build einmal“ oder „bis Freitag 16 Uhr Ortszeit“ mit Zeitzone | Definiere ein Ende. Nach Ablauf, Widerruf oder einem unklaren Ausgang fragt der Bot im Chat nach. |
| Rückmeldung | Ursprünglicher Chat und Aufgabe, gegebenenfalls ein konfigurierter Webhook | Eine belegte Antwort kann den Vorgang klären. Für sensible Aktionen brauchst du eine Bestätigung im authentifizierten Chat. |

Entferne für eine Pause den Auslöser oder widerrufe die Regel beim Bot. Wenn du Anrufe technisch unterbinden möchtest, entziehe ihm den MCP-Zugriff. Prüfe einen schon laufenden Anruf separat mit `get_call` und beende ihn bei Bedarf mit `cancel_call`, bevor du den Zugang entfernst.

## Rechte und gespeicherte Daten

Für den Überblick in Orca braucht der Bot Zugriff auf die CLI und die freigegebenen Sitzungen des jeweiligen Hosts. Für die reine Chat-Variante braucht er keinen Telefonzugang. Wenn du einen stdio-Zugang teilst, können die beteiligten Bots denselben Verlauf sehen. Verwende für getrennte Rechte [HTTP-Zugänge](../voice-calls/konfiguration.md#http-und-zugänge).

Der Bot soll `request_id`, `call_id` und die zugehörige Aufgabe zusammenhalten. Wie lange diese Angaben und eine Antwort im Chat bleiben, hängt vom jeweiligen Client ab. Der Skill selbst legt keine Dateien mit Anrufdaten an. Beim Server gelten eigene [Aufbewahrungszeiten und feste Grenzen](../voice-calls/konfiguration.md#speicherung). Eine Bot-Regel kann diese Grenzen nicht aufheben.

[Anleitung](user-guide.md) · [Technik](technik.md) · [Übersicht](../README.md)
