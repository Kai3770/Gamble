# 🎲 Gamble – Spiele fürs Firmennetz

Zwei Multiplayer-Spiele, nur mit Python-Standardbibliothek. Gespielt wird im Browser.

| Spiel | Start | Port |
|---|---|---|
| 🎰 **Pleite & Partner** – Koop-Casino gegen den Schuldenberg | `python3 pleite_und_partner.py` | 8080 |
| 🤠 **Lügenbaron** – Bluff-Kartenspiel mit Revolver-Roulette | `python3 luegenbaron/luegenbaron.py` | 8081 |
| 🧟 **Blutnacht** – Koop-Zombie-Shooter, 1–8 Spieler, Echtzeit | `python3 zombies/blutnacht.py` | 8082 |

Beide können gleichzeitig laufen.

---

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

---

# 🤠 Lügenbaron

Ein Bluff-Kartenspiel im Wildwest-Saloon für 2–6 Spieler.

```
python3 luegenbaron/luegenbaron.py        # Port 8081
```

## Regeln

1. Jeder bekommt 5 Karten: ⭐ Sterne, 🌙 Monde, ☀️ Sonnen und ein paar 🃏 Joker.
2. Jede Runde gibt es eine **Tischkarte**.
3. Wer dran ist, legt **1–3 Karten verdeckt** und behauptet, es seien Tischkarten. **Joker passen immer.**
4. Der Nächste legt selbst oder ruft **„LÜGNER!“**. Dann wird aufgedeckt.
5. Wer falsch lag, muss **den Revolver ziehen**: 6 Kammern, 1 Kugel. Die Chance steigt mit jedem Schuss.
6. Wer keine Karten mehr hat, kann nur noch zweifeln.
7. Der Letzte am Tisch ist der **Lügenbaron**.

## Details

- 30 Sekunden pro Zug, danach spielt der Wirt eine zufällige Karte für dich.
- Tastatur: **Enter** = Karten legen, **L** = Lügner!
- Eigene SVG-Grafik (`luegenbaron/static/art.js`): 12 Wildwest-Figuren mit Blinzeln, Angst- und Todesgesicht, illustrierte Karten, Saloon-Rückwand mit Flaschenregalen, flackernde Hängelampe mit Lichtkegel und Staub, 3D-gekippter Tisch.
- Animationen: fliegende Karten, LÜGNER-Stempel, Aufdecken mit 3D-Flip, Revolver-Szene mit Herzschlag, Zoom, drehender Trommel, Mündungsfeuer, Rauch, Glasbruch und Bildschirmwackeln.
- Sound wird direkt im Browser erzeugt, es braucht keine Audiodateien (🔊 oben rechts).
- Jeder Spieler bekommt beim Beitreten ein geheimes Token, damit niemand fremde Karten abfragen kann.
- Wer nach Partiebeginn dazukommt, schaut zu und spielt ab der nächsten Partie mit.


---

# 🧟 Blutnacht

Top-down-Koop-Shooter für 1–8 Spieler im Firmennetz. Eine Stadt bei Nacht, Welle um Welle Untote. Nur Python-Standardbibliothek, Echtzeit über selbst geschriebene WebSockets (30 Ticks/s).

```bash
python3 zombies/blutnacht.py        # Port 8082
```
Dann im Browser `http://<IP-des-Hosts>:8082` öffnen. Der Fortschritt wird in `zombies/profiles.json` gespeichert. Dein Name ist per Token an deinen Browser gebunden.

**Steuerung:** WASD laufen · Maus zielen/schießen · R nachladen · Q/Leertaste Fähigkeit · G Granate · 1/2/Mausrad Waffe · Tab Punkte · Enter Chat

**Klassen:** Sturmsoldat (Adrenalin), Panzer (Bollwerk-Schockwelle), Sanitäter (Heilwelle, belebt wieder), Techniker (Geschützturm)

**Waffen** (kaufen und bis ★★★★★ aufrüsten mit verdientem Geld, freigeschaltet über Level): Pistole, Maschinenpistole, Schrotflinte, Sturmgewehr, Flammenwerfer, Präzisionsgewehr, Granatwerfer, Minigun

**Zombies:** Schlurfer, Renner, Spucker (Säure), Platzer (explodiert), Brocken und alle 5 Wellen der Boss *Der Schlachter*, der auf euch zustürmt.

Wer fällt, hat 25 s zum Verbluten. Ein Teamkollege muss kurz daneben stehen, um ihn wiederzubeleben. Tote kommen zur nächsten Welle zurück. Fallen alle, ist die Nacht vorbei. XP, Geld, Kills und die beste Welle bleiben im Profil.
