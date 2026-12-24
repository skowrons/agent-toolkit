# Host Monitor nutzen

[Installation](../README.md#installation) · [Konfiguration](konfiguration.md) · [Technik](technik.md)

Mit Host Monitor kannst du zum Beispiel herausfinden, ob dein Build den lokalen Rechner oder den gekoppelten Server auslastet. **Messungen und Meldungen laufen nur bei geöffnetem Panel.**

## Einen langsamen Build untersuchen

1. Wähle in Orca den Workspace, in dem der Build läuft. Öffne rechts über das Aktivitätssymbol **Host Monitor**.
2. Suche die Karte **Aktiv**. Das ist der Host des ausgewählten Workspace, sofern Orca ihn zuordnen kann. **Lokal** markiert den Desktop. Prüfe bei mehreren Hosts den Namen auf der Karte.
3. Starte den Build und beobachte CPU, RAM und Laufwerke. Jede Kurve zeigt die letzten fünf Minuten auf einer Skala von 0 bis 100 %. Der Pfeilkreis **Aktualisieren** fragt sofort ab. Auf dem Server liefert er die letzte vollständige Messung, die du eventuell schon siehst.
4. Öffne **Top 5 Prozesse**. Vergleiche unter **CPU** und **RAM** die jeweils fünf größten Verbraucher. Die Zahl neben dem Namen ist die Prozess-ID (PID). Bei mehreren gleichnamigen Prozessen lässt sich so die richtige Instanz zuordnen.
5. Klicke auf die Kopfzeile eines anderen Hosts, um ihn einzuklappen. Die Kurzfassung bleibt aktuell. Wenn ein Server überhaupt nicht abgefragt werden soll, entferne unter **Einstellungen** sein Häkchen und wähle **Speichern**.

## Werte richtig lesen

- **CPU** ist der Anteil an der gesamten Rechenleistung. Ein Prozess, der einen von acht gleich leistungsfähigen logischen Kernen auslastet, kann deshalb bei ungefähr 12,5 % liegen.
- **RAM** zeigt die geschätzte Belegung des Hosts. In der Prozessliste siehst du den residenten Speicher des einzelnen Prozesses. Die fünf Einträge erklären nur einen Teil des Gesamtwerts.
- **Laufwerke** zeigen die Belegung pro eingebundenem Dateisystem. Halte den Mauszeiger über einen Balken, um den verfügbaren Platz zu sehen. Für die Kurzfassung zählt das prozentual vollste Laufwerk.

Die linke Statusleiste fasst den aktiven sichtbaren Host zusammen. Kann Orca ihn nicht zuordnen oder ist er ausgeblendet, zählt der erste sichtbare Host in **Orcas Hostliste**. Die mit den Pfeilen eingestellte Reihenfolge gilt für die Karten im Panel.

## Bei knappem Speicher benachrichtigen lassen

Öffne **Einstellungen**. Setze zum Beispiel unter **RAM** die Warnung auf `80` und **Kritisch** auf `95`. Aktiviere **Bei kritischer Auslastung benachrichtigen** und speichere. Ab 80 % erscheint die Warnstufe, ab 95 % kann eine Meldung erscheinen. Der Schalter gilt auch für CPU und Laufwerke. Die [Melderegeln](konfiguration.md#desktop-meldungen) erklären, wann der Worker erneut benachrichtigt.

## Wenn Werte fehlen

| Anzeige | Was du tun kannst |
| --- | --- |
| **Pausiert** | Öffne das Panel erneut. Nach dem Schließen enden die Abfragen und beim nächsten Öffnen beginnt ein neuer Verlauf. |
| **Alle Hosts ausgeblendet** | Öffne **Einstellungen**, setze die gewünschten Häkchen und speichere. |
| **Orca-Verbindungen nicht verfügbar** | Die lokale Messung bleibt möglich. Prüfe die Desktop-Installation und die Kopplungen in deinem Orca-Profil. |
| **Kein nativer Git-Workspace · nur RAM** | Öffne auf dem gekoppelten Host einen dort lokal ausgecheckten Git-Workspace. Der nächste Versuch, ein Messterminal zu öffnen, erfolgt nach etwa einer Minute bei geöffnetem Panel. |
| **Messprozess nicht verfügbar · nur RAM** | Prüfe, ob auf dem Host ein Orca-Terminal mit `/bin/sh` und den [Systemwerkzeugen](konfiguration.md) starten kann. |
| **Offline oder Messung fehlgeschlagen** | Prüfe die Verbindung zum Host und wähle **Aktualisieren**. **Zuletzt** nennt den Zeitpunkt der letzten gelungenen Messung. |
| **–** bei einem Messwert | Dieser Wert fehlt. Ein Strich bedeutet keine gemessenen 0 %. |
