# 🎰 Pleite & Partner

Ein Koop-Casino-Spiel fürs lokale Netzwerk. Ihr teilt euch **ein Konto** und **einen Schuldenberg** – schafft ihr es, die Schulden abzubauen, bevor das Inkasso klingelt?

## Starten

```
python3 pleite_und_partner.py        # Port 8080
python3 pleite_und_partner.py 9000   # anderer Port
```

Die angezeigte Adresse (z. B. `http://192.168.x.x:8080`) im Browser öffnen. Nur der Host braucht Python 3 – keine Abhängigkeiten.

## Regeln

- Start: 5.000 € Konto, 30.000 € Schulden, 6 Tage.
- Am Ende jedes Tages: Rate (Tag × 2.000 €) wird fällig, danach 10 % Zinsen auf die Restschuld. Rate nicht bezahlbar → Game Over.
- Ein neuer Tag beginnt, wenn alle aktiven Spieler „Tag beenden“ gedrückt haben.
- 🦈 Kredithai: 1× pro Tag +5.000 € Konto, +8.000 € Schulden.
- Spiele: Münzwurf, Würfel, Roulette, Slots, Rakete, Blackjack.

Einstellungen (Schulden, Tage, Zinsen …) stehen oben in der Datei.
