# 🎰 Pleite & Partner

Ein Koop-Casino-Spiel fürs lokale Netzwerk. Ihr teilt euch **ein Konto** und **einen Schuldenberg**. Schafft ihr es, alles abzubezahlen, bevor das Inkasso klingelt?

## Starten

```
python3 pleite_und_partner.py        # Port 8080
python3 pleite_und_partner.py 9000   # anderer Port
```

Die angezeigte Adresse (z. B. `http://192.168.x.x:8080`) im Browser öffnen. Nur der Host braucht Python 3, es gibt keine Abhängigkeiten.
Alle treten in der Lobby bei, danach drückt einer auf **Spiel starten**.

## Regeln

- Schulden und Startkapital richten sich nach der Spielerzahl.
- **5 Tage.** Jeden Abend ist eine Rate fällig, danach kommen 5 % Zinsen. **Am letzten Tag ist die komplette Restschuld fällig.**
- Jeder Spieler hat pro Tag eine begrenzte Zahl an **Spielzügen** (kleine Teams bekommen mehr). Das **Tischlimit** liegt bei 25 % vom Konto.
- 💼 **Arbeiten:** einmal pro Tag sicheres Geld.
- 🦈 **Kredithai:** einmal pro Tag schnelles Geld zu miesen Konditionen.
- 🕶️ **Schwarzmarkt:** Ohne Perks gewinnt auf Dauer das Casino (Gewinnquote 93–99 %). Mit dem passenden Perk dreht sich das (ca. 105–117 %).
- Ein Tag endet, wenn alle aktiven Spieler auf **Tag beenden** gedrückt haben.

## Spiele

| Spiel | Besonderheit |
|---|---|
| 🚀 Rakete | Echtzeit-Multiplikator. Mit dem Button oder der **Leertaste** aussteigen, bevor sie explodiert. Optional mit Auto-Ausstieg. |
| 🃏 Blackjack | Karte, Halten, Verdoppeln. Blackjack zahlt 3:2. |
| 🎡 Roulette | Europäischer Kessel mit Animation. |
| 🎰 Slots | 3 Walzen, Jackpot 7️⃣7️⃣7️⃣ x600. |
| 🎲 Würfel | Tief, Sieben oder Hoch. |
| 🪙 Münzwurf | Kopf oder Zahl. |

## Balancing

Getestet mit einer Simulation (je 1500–3000 Spiele):

| Strategie | 1 Spieler | 2 | 3 | 4 | 6 |
|---|---|---|---|---|---|
| Naiv (nur zocken, keine Perks) | ~12 % | ~11 % | ~10 % | ~7 % | ~4 % |
| Klug (früh Perks kaufen, Einsätze dosieren) | ~49 % | ~65 % | ~67 % | ~73 % | ~81 % |

Alle Zahlen (Schulden, Zinsen, Perk-Preise …) stehen oben in `pleite_und_partner.py`.

## Dateien

- `pleite_und_partner.py` – Server und Spiellogik
- `static/` – Oberfläche (HTML, CSS, JS)
