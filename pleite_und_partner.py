#!/usr/bin/env python3
"""
PLEITE & PARTNER - ein Koop-Casino-Spiel fürs lokale Netzwerk.

Ihr teilt euch EIN Konto und EINEN Schuldenberg. Jeden Tag wird eine Rate fällig,
Zinsen kommen drauf, und am letzten Tag will die Bank alles. Ohne Glücksbringer
aus dem Schwarzmarkt gewinnt auf Dauer das Casino - also investiert klug.

Start:   python3 pleite_und_partner.py            (Port 8080)
         python3 pleite_und_partner.py 9000       (anderer Port)
Spielen: Im Browser http://<IP-des-Hosts>:8080 öffnen.

Nur Python-Standardbibliothek, kein pip nötig.
"""
import json
import math
import mimetypes
import os
import random
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# =============================================================== Einstellungen
DAYS = 5
DEBT_BASE = 1_500            # Startschulden = DEBT_BASE + DEBT_PER_PLAYER * Spieler
DEBT_PER_PLAYER = 4_000
BANK_BASE = 1_000            # Startkonto  = BANK_BASE + BANK_PER_PLAYER * Spieler
BANK_PER_PLAYER = 700
RATE_SHARE = [0.08, 0.12, 0.16, 0.20]  # Rate Tag 1-4 als Anteil der Startschuld; letzter Tag: ALLES
INTEREST = 0.05              # Zinsen pro Tag auf die Restschuld
ACTIONS_PER_DAY = 10         # Spielzüge pro Spieler und Tag (+5 je fehlendem Spieler bis 3)
JOB_PAY = 500                # Tagesjob pro Spieler und Tag
BET_CAP = 0.25               # Max. Einsatz = 25 % des Kontos ...
BET_MIN_CAP = 300            # ... aber mindestens 300 €
LOAN_SHARE = 0.15            # Kredithai: 15 % der Startschuld bar ...
LOAN_COST = 1.6              # ... und das 1,6-fache landet auf den Schulden
ROCKET_SPEED = 0.2           # Multiplikator wächst mit e^(speed * sekunden)
ACTIVE_TIMEOUT = 15          # Sekunden ohne Lebenszeichen = Spieler gilt als weg
MAX_LOG = 100

# Schwarzmarkt-Perks. Kosten werden mit der Startschuld skaliert (Referenz: 3 Spieler).
PERKS = {
    "kleeblatt": {"icon": "🍀", "name": "Vierblättriges Kleeblatt", "cost": 1500,
                  "desc": "Münzwurf: Gewinnchance 48 % → 58 %"},
    "wuerfel":   {"icon": "🎲", "name": "Gezinkte Würfel", "cost": 1500,
                  "desc": "Würfel zahlen x2,8 (Hoch/Tief) und x7 (Sieben)"},
    "magnet":    {"icon": "🧲", "name": "Magnet unterm Tisch", "cost": 1700,
                  "desc": "Roulette: Farben & Gerade/Ungerade x2,3, Zahlen x42"},
    "oel":       {"icon": "🛢️", "name": "Geölter Hebel", "cost": 1700,
                  "desc": "Slots: alle Gewinne x1,25"},
    "treibstoff": {"icon": "⛽", "name": "Raketentreibstoff", "cost": 2000,
                   "desc": "Rakete fliegt im Schnitt 20 % höher"},
    "zaehler":   {"icon": "🕶️", "name": "Kartenzähler", "cost": 1900,
                  "desc": "Blackjack: du siehst die verdeckte Karte der Bank"},
    "schicht":   {"icon": "⚡", "name": "Energy-Drinks", "cost": 1300,
                  "desc": "+4 Spielzüge pro Spieler und Tag"},
    "job":       {"icon": "💼", "name": "Beförderung", "cost": 1400,
                  "desc": "Tagesjob zahlt das Doppelte"},
    "umschuldung": {"icon": "📉", "name": "Umschuldung", "cost": 2100,
                    "desc": "Zinsen 5 % → 2 % pro Tag"},
    "schirm":    {"icon": "☂️", "name": "Rettungsschirm", "cost": 1300, "single": True,
                  "desc": "Einmalig: Rate nicht bezahlbar? Ihr überlebt (Schulden +25 %)"},
}
PERK_REF_DEBT = DEBT_BASE + 3 * DEBT_PER_PLAYER

LOCK = threading.Lock()
rng = random.SystemRandom()
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


def new_state(players=None):
    return {
        "phase": "lobby",       # lobby | running | won | lost
        "bank": 0, "debt": 0, "start_debt": 0, "day": 1,
        "loan_used_today": False,
        "perks": [],
        "players": players or {}, "n": 1,
        "bj": {}, "rocket": {},
        "log": [], "log_id": 0,
        "report": None,
        "started": 0,
    }


S = new_state()


# =============================================================== Hilfsfunktionen
class GameError(Exception):
    pass


def fmt(n):
    return f"{int(round(n)):,}".replace(",", ".") + " €"


def log(text, kind="info"):
    S["log_id"] += 1
    S["log"].append({"id": S["log_id"], "t": time.strftime("%H:%M:%S"), "text": text, "kind": kind})
    del S["log"][:-MAX_LOG]


def has(perk):
    return perk in S["perks"]


def perk_cost(pid):
    scale = max(0.35, S["start_debt"] / PERK_REF_DEBT) if S["start_debt"] else 1
    return int(round(PERKS[pid]["cost"] * scale / 100) * 100)


def due_today():
    if S["day"] >= DAYS:
        return S["debt"]
    return min(S["debt"], int(round(S["start_debt"] * RATE_SHARE[S["day"] - 1] / 100) * 100))


def interest_rate():
    return 0.02 if has("umschuldung") else INTEREST


def actions_per_day():
    return ACTIONS_PER_DAY + 5 * max(0, 3 - S["n"]) + (4 if has("schicht") else 0)


def job_pay():
    return JOB_PAY * (2 if has("job") else 1)


def bet_cap():
    return max(BET_MIN_CAP, int(S["bank"] * BET_CAP))


def loan_cash():
    return int(round(S["start_debt"] * LOAN_SHARE / 100) * 100)


def active_players():
    now = time.time()
    return [n for n, p in S["players"].items() if now - p["seen"] < ACTIVE_TIMEOUT]


def new_player():
    return {"ready": False, "net": 0, "day_net": 0, "seen": time.time(), "actions": 0, "job_done": False}


def require_running():
    if S["phase"] != "running":
        raise GameError("Das Spiel läuft gerade nicht.")


def use_action(name):
    p = S["players"][name]
    if p["ready"]:
        raise GameError("Du hast den Tag schon beendet.")
    if p["actions"] <= 0:
        raise GameError("Keine Spielzüge mehr für heute. Geh schlafen.")
    p["actions"] -= 1


def take_bet(name, bet, check_cap=True):
    try:
        bet = int(bet)
    except (TypeError, ValueError):
        raise GameError("Ungültiger Einsatz.")
    if bet <= 0:
        raise GameError("Einsatz muss größer als 0 sein.")
    if bet > S["bank"]:
        raise GameError("So viel ist nicht auf dem Konto.")
    if check_cap and bet > bet_cap():
        raise GameError(f"Tischlimit: maximal {fmt(bet_cap())} (25 % vom Konto).")
    use_action(name)
    S["bank"] -= bet
    S["players"][name]["net"] -= bet
    S["players"][name]["day_net"] -= bet
    return bet


def payout(name, amount):
    amount = int(round(amount))
    S["bank"] += amount
    S["players"][name]["net"] += amount
    S["players"][name]["day_net"] += amount
    return amount


def result(name, game, bet, win, detail, extra=None):
    if win > bet:
        log(f"{name} · {game}: {detail} → +{fmt(win - bet)}", "win")
    elif win == bet:
        log(f"{name} · {game}: {detail} → Einsatz zurück", "info")
    else:
        log(f"{name} · {game}: {detail} → −{fmt(bet - win)}", "loss")
    check_won()
    r = {"detail": detail, "win": win, "bet": bet}
    if extra:
        r.update(extra)
    return r


# =============================================================== Spiele
def play_coin(name, bet, p):
    choice = p.get("choice")
    if choice not in ("kopf", "zahl"):
        raise GameError("Kopf oder Zahl?")
    bet = take_bet(name, bet)
    hit = rng.random() < (0.58 if has("kleeblatt") else 0.48)
    side = choice if hit else ("zahl" if choice == "kopf" else "kopf")
    win = payout(name, bet * 2) if hit else 0
    return result(name, "Münzwurf", bet, win, f"Tipp {choice}, gefallen: {side}", {"side": side})


def play_dice(name, bet, p):
    choice = p.get("choice")
    if choice not in ("tief", "sieben", "hoch"):
        raise GameError("Tief, Sieben oder Hoch?")
    bet = take_bet(name, bet)
    a, b = rng.randint(1, 6), rng.randint(1, 6)
    s = a + b
    even, seven = (2.8, 7.0) if has("wuerfel") else (2.3, 5.75)
    mult = 0
    if (choice == "tief" and s < 7) or (choice == "hoch" and s > 7):
        mult = even
    elif choice == "sieben" and s == 7:
        mult = seven
    win = payout(name, bet * mult) if mult else 0
    return result(name, "Würfel", bet, win, f"Tipp {choice}, Wurf {a}+{b}={s}", {"dice": [a, b]})


RED = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}


def play_roulette(name, bet, p):
    choice = str(p.get("choice", "")).strip().lower()
    if choice not in {"rot", "schwarz", "gerade", "ungerade"}:
        try:
            if not 0 <= int(choice) <= 36:
                raise ValueError
        except ValueError:
            raise GameError("Rot, Schwarz, Gerade, Ungerade oder eine Zahl 0–36.")
    bet = take_bet(name, bet)
    n = rng.randint(0, 36)
    color = "grün" if n == 0 else ("rot" if n in RED else "schwarz")
    even_mult, num_mult = (2.3, 42) if has("magnet") else (2, 36)
    mult = 0
    if (choice == "rot" and color == "rot") or (choice == "schwarz" and color == "schwarz") \
            or (choice == "gerade" and n and n % 2 == 0) or (choice == "ungerade" and n % 2 == 1):
        mult = even_mult
    elif choice.isdigit() and int(choice) == n:
        mult = num_mult
    win = payout(name, bet * mult) if mult else 0
    return result(name, "Roulette", bet, win, f"Tipp {choice}, Kugel: {n} {color}", {"number": n})


SLOT_SYMBOLS = [("🍒", 6), ("🍋", 5), ("🔔", 3), ("💎", 2), ("7️⃣", 1)]
SLOT_TRIPLE = {"🍒": 6, "🍋": 10, "🔔": 25, "💎": 80, "7️⃣": 600}
SLOT_TWO_SEVENS = 5


def play_slots(name, bet, p):
    bet = take_bet(name, bet)
    syms, weights = [s for s, _ in SLOT_SYMBOLS], [w for _, w in SLOT_SYMBOLS]
    reels = [rng.choices(syms, weights=weights)[0] for _ in range(3)]
    if reels[0] == reels[1] == reels[2]:
        mult = SLOT_TRIPLE[reels[0]]
    elif reels.count("7️⃣") == 2:
        mult = SLOT_TWO_SEVENS
    else:
        mult = 0
    if has("oel"):
        mult *= 1.25
    win = payout(name, bet * mult) if mult else 0
    return result(name, "Slots", bet, win, " ".join(reels), {"reels": reels})


# --- Rakete (Echtzeit) ---
def rocket_crash_point():
    edge = 1.15 if has("treibstoff") else 0.96
    u = rng.random()
    return min(1000.0, max(1.0, math.floor(100 * edge / (1 - u)) / 100))


def rocket_mult(elapsed):
    return math.floor(100 * math.exp(ROCKET_SPEED * max(0.0, elapsed))) / 100


def rocket_settle(name, cash_at):
    """cash_at = Multiplikator, bei dem ausgezahlt wird, oder None = explodiert."""
    r = S["rocket"].pop(name)
    bet, crash = r["bet"], r["crash"]
    if cash_at is not None and cash_at <= crash:
        win = payout(name, bet * cash_at)
        res = result(name, "Rakete", bet, win, f"ausgestiegen bei x{cash_at:.2f} (Explosion bei x{crash:.2f})")
    else:
        res = result(name, "Rakete", bet, 0, f"💥 explodiert bei x{crash:.2f}")
    res.update({"crash": crash, "cashed": cash_at if cash_at is not None and cash_at <= crash else None, "done": True})
    return res


def rocket_check(name, cashout=False):
    r = S["rocket"].get(name)
    if not r:
        raise GameError("Keine Rakete in der Luft.")
    m = rocket_mult(time.time() - r["start"])
    auto = r["auto"]
    if auto and auto <= r["crash"] and m >= auto:
        return rocket_settle(name, auto)
    if m >= r["crash"]:
        return rocket_settle(name, None)
    if cashout:
        return rocket_settle(name, m)
    return {"running": True, "mult": m, "elapsed": time.time() - r["start"], "bet": r["bet"]}


def play_rocket(name, bet, p):
    move = p.get("move", "start")
    if move == "start":
        if name in S["rocket"]:
            raise GameError("Deine Rakete fliegt schon.")
        auto = p.get("auto")
        if auto not in (None, "", 0):
            try:
                auto = round(float(auto), 2)
            except (TypeError, ValueError):
                raise GameError("Ungültiger Auto-Ausstieg.")
            if not 1.01 <= auto <= 1000:
                raise GameError("Auto-Ausstieg muss zwischen 1.01 und 1000 liegen.")
        else:
            auto = None
        bet = take_bet(name, bet)
        S["rocket"][name] = {"bet": bet, "start": time.time(), "crash": rocket_crash_point(), "auto": auto}
        return {"running": True, "mult": 1.0, "elapsed": 0, "bet": bet, "speed": ROCKET_SPEED}
    if move == "status":
        return rocket_check(name)
    if move == "cashout":
        return rocket_check(name, cashout=True)
    raise GameError("Unbekannter Zug.")


# --- Blackjack ---
RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "B", "D", "K"]


def new_deck():
    deck = [(r, s) for s in "♠♥♦♣" for r in RANKS] * 2
    rng.shuffle(deck)
    return deck


def hand_value(hand):
    total, aces = 0, 0
    for r, _ in hand:
        if r == "A":
            total, aces = total + 11, aces + 1
        elif r in ("B", "D", "K"):
            total += 10
        else:
            total += int(r)
    while total > 21 and aces:
        total, aces = total - 10, aces - 1
    return total


def cards(hand):
    return [r + s for r, s in hand]


def bj_finish(name):
    g = S["bj"].pop(name)
    deck, ph, dh, bet = g["deck"], g["player"], g["dealer"], g["bet"]
    pv = hand_value(ph)
    if pv <= 21 and not (len(ph) == 2 and pv == 21):
        while hand_value(dh) < 17:
            dh.append(deck.pop())
    dv = hand_value(dh)
    p_bj, d_bj = len(ph) == 2 and pv == 21, len(dh) == 2 and dv == 21
    if pv > 21:
        mult, why = 0, "überkauft"
    elif p_bj and not d_bj:
        mult, why = 2.5, "BLACKJACK!"
    elif d_bj and not p_bj:
        mult, why = 0, "Bank hat Blackjack"
    elif dv > 21 or pv > dv:
        mult, why = 2, "gewonnen"
    elif pv == dv:
        mult, why = 1, "Unentschieden"
    else:
        mult, why = 0, "Bank gewinnt"
    win = payout(name, bet * mult) if mult else 0
    res = result(name, "Blackjack", bet, win, f"{pv} gegen {dv} – {why}")
    res.update({"player": cards(ph), "dealer": cards(dh), "pv": pv, "dv": dv, "why": why, "done": True})
    return res


def bj_view(name):
    g = S["bj"].get(name)
    if not g:
        return None
    show = has("zaehler")
    return {"player": cards(g["player"]), "pv": hand_value(g["player"]),
            "dealer": cards(g["dealer"]) if show else cards(g["dealer"][:1]) + ["??"],
            "bet": g["bet"], "can_double": len(g["player"]) == 2 and S["bank"] >= g["bet"]}


def play_blackjack(name, bet, p):
    move = p.get("move", "deal")
    if move == "deal":
        if name in S["bj"]:
            raise GameError("Du hast schon eine Hand offen.")
        bet = take_bet(name, bet)
        deck = new_deck()
        S["bj"][name] = {"deck": deck, "player": [deck.pop(), deck.pop()],
                         "dealer": [deck.pop(), deck.pop()], "bet": bet}
        if hand_value(S["bj"][name]["player"]) == 21:
            return bj_finish(name)
        return {"hand": bj_view(name)}
    g = S["bj"].get(name)
    if not g:
        raise GameError("Keine offene Hand.")
    if move == "hit":
        g["player"].append(g["deck"].pop())
        if hand_value(g["player"]) >= 21:
            return bj_finish(name)
        return {"hand": bj_view(name)}
    if move == "double":
        if len(g["player"]) != 2:
            raise GameError("Verdoppeln nur mit den ersten zwei Karten.")
        if S["bank"] < g["bet"]:
            raise GameError("Nicht genug Geld zum Verdoppeln.")
        S["bank"] -= g["bet"]
        S["players"][name]["net"] -= g["bet"]
        S["players"][name]["day_net"] -= g["bet"]
        g["bet"] *= 2
        g["player"].append(g["deck"].pop())
        return bj_finish(name)
    if move == "stand":
        return bj_finish(name)
    raise GameError("Unbekannter Zug.")


GAMES = {"coin": play_coin, "dice": play_dice, "roulette": play_roulette,
         "slots": play_slots, "rocket": play_rocket, "blackjack": play_blackjack}


# =============================================================== Spielablauf
def check_won():
    if S["phase"] == "running" and S["debt"] <= 0:
        S["debt"] = 0
        S["phase"] = "won"
        mins = int((time.time() - S["started"]) / 60)
        log(f"🎉 SCHULDENFREI an Tag {S['day']} nach {mins} Minuten! Ihr Legenden.", "big")


def start_game():
    names = active_players() or list(S["players"])
    n = max(1, len(names))
    S["n"] = n
    S["start_debt"] = S["debt"] = DEBT_BASE + DEBT_PER_PLAYER * n
    S["bank"] = BANK_BASE + BANK_PER_PLAYER * n
    S["phase"], S["day"], S["started"] = "running", 1, time.time()
    for p in S["players"].values():
        p.update(ready=False, net=0, day_net=0, actions=actions_per_day(), job_done=False)
    log(f"🎬 Los geht's mit {n} Spieler{'n' if n != 1 else ''}: {fmt(S['debt'])} Schulden, "
        f"{fmt(S['bank'])} auf dem Konto, {DAYS} Tage Zeit.", "big")
    log(f"☀️ Tag 1 – heute fällig: {fmt(due_today())}", "big")


def close_open_games():
    for name in list(S["bj"]):
        bj_finish(name)
    for name in list(S["rocket"]):
        rocket_check(name, cashout=True)


def end_day():
    close_open_games()
    if S["phase"] != "running":
        return
    due = due_today()
    day_nets = sorted(((p["day_net"], n) for n, p in S["players"].items()), reverse=True)
    report = {"day": S["day"], "due": due, "paid": False, "interest": 0, "saved": False,
              "best": day_nets[0] if day_nets else None, "worst": day_nets[-1] if day_nets else None}
    log(f"🌙 Tag {S['day']} vorbei. Die Bank will {fmt(due)}.", "big")
    if S["bank"] < due:
        if has("schirm"):
            S["perks"].remove("schirm")
            penalty = int(S["debt"] * 0.25)
            S["debt"] += penalty
            report["saved"] = True
            log(f"☂️ Rettungsschirm! Rate ausgesetzt, aber +{fmt(penalty)} Strafschulden.", "bad")
            if S["day"] >= DAYS:
                S["phase"] = "lost"
                log("💀 Letzter Tag – da hilft auch kein Schirm mehr. GAME OVER.", "big")
                S["report"] = report
                return
        else:
            S["phase"] = "lost"
            log(f"💀 Nur {fmt(S['bank'])} auf dem Konto. Das Inkasso übernimmt. GAME OVER.", "big")
            S["report"] = report
            return
    else:
        S["bank"] -= due
        S["debt"] -= due
        report["paid"] = True
        if S["debt"] <= 0:
            S["report"] = report
            check_won()
            return
    interest = int(S["debt"] * interest_rate())
    S["debt"] += interest
    report["interest"] = interest
    log(f"Rate {'bezahlt' if report['paid'] else 'ausgesetzt'}. Zinsen +{fmt(interest)} → Restschuld {fmt(S['debt'])}", "info")
    S["day"] += 1
    S["loan_used_today"] = False
    for p in S["players"].values():
        p.update(ready=False, day_net=0, actions=actions_per_day(), job_done=False)
    S["report"] = report
    if S["day"] == DAYS:
        log(f"☀️ LETZTER TAG! Heute ist die komplette Restschuld fällig: {fmt(due_today())}", "big")
    else:
        log(f"☀️ Tag {S['day']} von {DAYS} – heute fällig: {fmt(due_today())}", "big")


def maybe_end_day():
    act = active_players()
    if S["phase"] == "running" and act and all(S["players"][n]["ready"] for n in act):
        end_day()


def handle_action(name, data):
    action = data.get("action")
    p = S["players"][name]
    if action == "chat":
        text = str(data.get("text", "")).strip()[:200]
        if text:
            log(f"{name}: {text}", "chat")
        return {}
    if action == "start":
        if S["phase"] != "lobby":
            raise GameError("Das Spiel läuft schon.")
        start_game()
        return {}
    if action == "restart":
        if S["phase"] in ("running", "lobby"):
            raise GameError("Das geht nur nach Spielende.")
        players = {n: new_player() | {"seen": q["seen"]} for n, q in S["players"].items()}
        S.clear()
        S.update(new_state(players))
        log(f"🔄 {name} will Revanche. Neue Runde – wartet auf Start.", "big")
        return {}
    require_running()
    if action == "ready":
        if not p["ready"] and (name in S["bj"] or name in S["rocket"]):
            raise GameError("Erst dein laufendes Spiel beenden.")
        p["ready"] = not p["ready"]
        log(f"{name} {'ist bereit für den nächsten Tag 😴' if p['ready'] else 'will doch weiterzocken'}.", "info")
        maybe_end_day()
        return {}
    if action == "job":
        if p["job_done"]:
            raise GameError("Du warst heute schon arbeiten.")
        if p["ready"]:
            raise GameError("Du hast den Tag schon beendet.")
        p["job_done"] = True
        pay = job_pay()
        S["bank"] += pay
        p["net"] += pay
        p["day_net"] += pay
        log(f"💼 {name} war arbeiten: +{fmt(pay)}. Ehrliches Geld, wie langweilig.", "good")
        return {}
    if action == "repay":
        try:
            amount = int(data.get("amount", 0))
        except (TypeError, ValueError):
            raise GameError("Ungültiger Betrag.")
        amount = min(amount, S["bank"], S["debt"])
        if amount <= 0:
            raise GameError("Nichts zu tilgen.")
        S["bank"] -= amount
        S["debt"] -= amount
        log(f"💸 {name} tilgt {fmt(amount)}. Restschuld: {fmt(S['debt'])}", "good")
        check_won()
        return {}
    if action == "loan":
        if S["loan_used_today"]:
            raise GameError("Der Kredithai gibt nur einmal am Tag was her.")
        cash = loan_cash()
        S["loan_used_today"] = True
        S["bank"] += cash
        S["debt"] += int(cash * LOAN_COST)
        log(f"🦈 {name} holt {fmt(cash)} beim Kredithai (+{fmt(cash * LOAN_COST)} Schulden).", "bad")
        return {}
    if action == "buy":
        pid = data.get("perk")
        if pid not in PERKS:
            raise GameError("Gibt's nicht.")
        if has(pid):
            raise GameError("Habt ihr schon.")
        cost = perk_cost(pid)
        if S["bank"] < cost:
            raise GameError("Zu teuer.")
        S["bank"] -= cost
        S["perks"].append(pid)
        if pid == "schicht":
            for q in S["players"].values():
                q["actions"] += 4
        log(f"🛒 {name} kauft {PERKS[pid]['icon']} {PERKS[pid]['name']} für {fmt(cost)}.", "shop")
        return {}
    raise GameError("Unbekannte Aktion.")


def public_state(name):
    act = set(active_players())
    me = S["players"].get(name)
    rocket = None
    if name in S["rocket"]:
        r = S["rocket"][name]
        rocket = {"elapsed": time.time() - r["start"], "bet": r["bet"], "auto": r["auto"]}
    return {
        "phase": S["phase"], "bank": S["bank"], "debt": S["debt"], "start_debt": S["start_debt"],
        "day": S["day"], "days": DAYS, "due": due_today() if S["phase"] == "running" else 0,
        "interest": interest_rate(), "bet_cap": bet_cap(),
        "loan_used_today": S["loan_used_today"], "loan_cash": loan_cash(),
        "loan_debt": int(loan_cash() * LOAN_COST), "job_pay": job_pay(),
        "actions_per_day": actions_per_day(), "speed": ROCKET_SPEED,
        "me": {"actions": me["actions"], "job_done": me["job_done"], "ready": me["ready"]} if me else None,
        "players": sorted(
            [{"name": n, "ready": p["ready"], "net": p["net"], "online": n in act, "actions": p["actions"]}
             for n, p in S["players"].items()], key=lambda x: -x["net"]),
        "perks": [{"id": k, "icon": v["icon"], "name": v["name"], "desc": v["desc"],
                   "cost": perk_cost(k), "owned": has(k)} for k, v in PERKS.items()],
        "log": S["log"], "bj": bj_view(name), "rocket": rocket, "report": S["report"],
        "preview": {"debt": DEBT_BASE + DEBT_PER_PLAYER * max(1, len(act)),
                    "bank": BANK_BASE + BANK_PER_PLAYER * max(1, len(act))},
    }


# =============================================================== HTTP
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_static(self, rel):
        path = os.path.realpath(os.path.join(STATIC, rel))
        if not path.startswith(os.path.realpath(STATIC) + os.sep) or not os.path.isfile(path):
            return self.send_error(404)
        with open(path, "rb") as f:
            body = f.read()
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype.endswith("javascript"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/":
            return self.send_static("index.html")
        if url.path.startswith("/static/"):
            return self.send_static(url.path[len("/static/"):])
        if url.path == "/api/state":
            name = parse_qs(url.query).get("name", [""])[0]
            with LOCK:
                if name in S["players"]:
                    S["players"][name]["seen"] = time.time()
                    # offene Raketen von Spielern, die nicht mehr nachfragen, abräumen
                for n in list(S["rocket"]):
                    if time.time() - S["players"][n]["seen"] > ACTIVE_TIMEOUT:
                        rocket_check(n, cashout=True)
                maybe_end_day()
                return self.send_json(public_state(name))
        self.send_error(404)

    def do_POST(self):
        try:
            length = min(int(self.headers.get("Content-Length", 0)), 10_000)
            data = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self.send_json({"error": "Kaputte Anfrage."}, 400)
        name = str(data.get("name", "")).strip()[:20]
        path = urlparse(self.path).path
        with LOCK:
            try:
                if not name:
                    raise GameError("Name fehlt.")
                if path == "/api/join":
                    if name not in S["players"]:
                        S["players"][name] = new_player()
                        if S["phase"] == "running":
                            S["players"][name]["actions"] = actions_per_day()
                        log(f"👋 {name} ist dem Team beigetreten. Herzliches Beileid.", "info")
                    S["players"][name]["seen"] = time.time()
                    return self.send_json({"ok": True})
                if name not in S["players"]:
                    raise GameError("Erst beitreten.")
                S["players"][name]["seen"] = time.time()
                if path == "/api/play":
                    require_running()
                    game = GAMES.get(data.get("game"))
                    if not game:
                        raise GameError("Unbekanntes Spiel.")
                    return self.send_json(game(name, data.get("bet"), data.get("params") or {}))
                if path == "/api/action":
                    return self.send_json(handle_action(name, data))
                self.send_error(404)
            except GameError as e:
                self.send_json({"error": str(e)}, 400)


def local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    with LOCK:
        log("Willkommen bei Pleite & Partner! Wartet auf alle Mitspieler und drückt dann auf Start.", "big")
    srv = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"🎰 Pleite & Partner läuft!\n   Lokal:     http://localhost:{port}\n"
          f"   Im Netz:   http://{local_ip()}:{port}\n   Beenden mit Strg+C")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nTschüss. Die Schulden bleiben.")
