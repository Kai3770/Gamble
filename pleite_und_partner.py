#!/usr/bin/env python3
"""
PLEITE & PARTNER - ein Koop-Casino-Spiel fürs lokale Netzwerk.

Ihr teilt euch EIN Konto und EINEN Schuldenberg. Jeden Tag wird eine Rate fällig
und Zinsen kommen drauf. Schafft ihr es, die Schulden abzubauen, bevor das Inkasso
klingelt?

Start:   python3 pleite_und_partner.py            (Port 8080)
         python3 pleite_und_partner.py 9000       (anderer Port)
Spielen: Im Browser http://<IP-des-Hosts>:8080 öffnen.

Nur Python-Standardbibliothek, kein pip nötig.
"""
import json
import random
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# ---------------------------------------------------------------- Einstellungen
START_BANK = 5_000
START_DEBT = 30_000
MAX_DAYS = 6
INTEREST = 0.10          # Zinsen pro Tag auf die Restschuld
RATE_PER_DAY = 2_000     # fällige Rate = Tag * RATE_PER_DAY
LOAN_CASH = 5_000        # Kredithai: so viel gibt's bar...
LOAN_DEBT = 8_000        # ...und so viel kommt auf die Schulden
ACTIVE_TIMEOUT = 15      # Sekunden ohne Lebenszeichen = Spieler gilt als weg
MAX_LOG = 80

LOCK = threading.Lock()
rng = random.SystemRandom()


def new_state():
    return {
        "bank": START_BANK,
        "debt": START_DEBT,
        "day": 1,
        "status": "running",   # running | won | lost
        "loan_used_today": False,
        "players": {},         # name -> {ready, net, seen}
        "bj": {},              # name -> blackjack-Hand
        "log": [],
        "log_id": 0,
    }


S = new_state()


# ---------------------------------------------------------------- Hilfsfunktionen
def log(text, kind="info"):
    S["log_id"] += 1
    S["log"].append({"id": S["log_id"], "t": time.strftime("%H:%M:%S"), "text": text, "kind": kind})
    del S["log"][:-MAX_LOG]


def due_today():
    return S["day"] * RATE_PER_DAY


def active_players():
    now = time.time()
    return [n for n, p in S["players"].items() if now - p["seen"] < ACTIVE_TIMEOUT]


def fmt(n):
    return f"{int(round(n)):,}".replace(",", ".") + " €"


class GameError(Exception):
    pass


def take_bet(name, bet):
    try:
        bet = int(bet)
    except (TypeError, ValueError):
        raise GameError("Ungültiger Einsatz.")
    if bet <= 0:
        raise GameError("Einsatz muss größer als 0 sein.")
    if bet > S["bank"]:
        raise GameError("So viel ist nicht auf dem Konto. Frag deine Kollegen. Oder den Kredithai.")
    S["bank"] -= bet
    S["players"][name]["net"] -= bet
    return bet


def payout(name, amount):
    amount = int(round(amount))
    S["bank"] += amount
    S["players"][name]["net"] += amount
    return amount


def result(name, game, bet, win, detail):
    if win > 0:
        log(f"{name} – {game}: {detail} → +{fmt(win)} (Einsatz {fmt(bet)})", "win")
    else:
        log(f"{name} – {game}: {detail} → {fmt(bet)} verzockt", "loss")
    check_end()
    return {"detail": detail, "win": win, "bet": bet}


# ---------------------------------------------------------------- Spiele
def play_coin(name, bet, p):
    choice = p.get("choice")
    if choice not in ("kopf", "zahl"):
        raise GameError("Kopf oder Zahl?")
    bet = take_bet(name, bet)
    # die Münze ist ganz leicht gezinkt (49 %) - wie im echten Leben
    hit = rng.random() < 0.49
    side = choice if hit else ("zahl" if choice == "kopf" else "kopf")
    win = payout(name, bet * 2) if hit else 0
    return result(name, "Münzwurf", bet, win, f"Tipp {choice}, gefallen: {side}")


def play_dice(name, bet, p):
    choice = p.get("choice")
    if choice not in ("tief", "sieben", "hoch"):
        raise GameError("Tief, Sieben oder Hoch?")
    bet = take_bet(name, bet)
    a, b = rng.randint(1, 6), rng.randint(1, 6)
    s = a + b
    mult = 0
    if choice == "tief" and s < 7:
        mult = 2
    elif choice == "hoch" and s > 7:
        mult = 2
    elif choice == "sieben" and s == 7:
        mult = 5
    win = payout(name, bet * mult) if mult else 0
    return result(name, "Würfel", bet, win, f"Tipp {choice}, Wurf {a}+{b}={s}")


RED = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}


def play_roulette(name, bet, p):
    choice = str(p.get("choice", "")).strip().lower()
    valid = {"rot", "schwarz", "gerade", "ungerade"}
    if choice not in valid:
        try:
            num = int(choice)
            if not 0 <= num <= 36:
                raise ValueError
        except ValueError:
            raise GameError("Rot, Schwarz, Gerade, Ungerade oder eine Zahl 0–36.")
    bet = take_bet(name, bet)
    n = rng.randint(0, 36)
    color = "grün" if n == 0 else ("rot" if n in RED else "schwarz")
    mult = 0
    if choice == "rot" and color == "rot":
        mult = 2
    elif choice == "schwarz" and color == "schwarz":
        mult = 2
    elif choice == "gerade" and n != 0 and n % 2 == 0:
        mult = 2
    elif choice == "ungerade" and n % 2 == 1:
        mult = 2
    elif choice.isdigit() and int(choice) == n:
        mult = 36
    win = payout(name, bet * mult) if mult else 0
    return result(name, "Roulette", bet, win, f"Tipp {choice}, Kugel: {n} {color}")


SLOT_SYMBOLS = [("🍒", 6), ("🍋", 5), ("🔔", 3), ("💎", 2), ("7️⃣", 1)]
SLOT_TRIPLE = {"🍒": 6, "🍋": 10, "🔔": 25, "💎": 80, "7️⃣": 600}


def spin_reel():
    return rng.choices([s for s, _ in SLOT_SYMBOLS], weights=[w for _, w in SLOT_SYMBOLS])[0]


def play_slots(name, bet, p):
    bet = take_bet(name, bet)
    reels = [spin_reel() for _ in range(3)]
    if reels[0] == reels[1] == reels[2]:
        mult = SLOT_TRIPLE[reels[0]]
    else:
        mult = 0
    win = payout(name, bet * mult) if mult else 0
    return result(name, "Slots", bet, win, " ".join(reels))


def play_rocket(name, bet, p):
    try:
        target = round(float(p.get("target", 2)), 2)
    except (TypeError, ValueError):
        raise GameError("Ungültiger Ziel-Multiplikator.")
    if not 1.01 <= target <= 1000:
        raise GameError("Ziel muss zwischen 1.01 und 1000 liegen.")
    bet = take_bet(name, bet)
    u = rng.random()
    crash = max(1.0, int(100 * 0.96 / (1 - u)) / 100)
    win = payout(name, bet * target) if crash >= target else 0
    return result(name, "Rakete", bet, win, f"Ziel x{target:.2f}, Rakete explodiert bei x{crash:.2f}")


# --- Blackjack ---
def new_deck():
    deck = [(r, s) for s in "♠♥♦♣" for r in ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "B", "D", "K"]]
    rng.shuffle(deck)
    return deck


def hand_value(hand):
    total, aces = 0, 0
    for r, _ in hand:
        if r == "A":
            total += 11
            aces += 1
        elif r in ("B", "D", "K"):
            total += 10
        else:
            total += int(r)
    while total > 21 and aces:
        total -= 10
        aces -= 1
    return total


def hand_str(hand):
    return " ".join(r + s for r, s in hand)


def bj_finish(name):
    g = S["bj"].pop(name)
    deck, ph, dh, bet = g["deck"], g["player"], g["dealer"], g["bet"]
    pv = hand_value(ph)
    if pv <= 21:
        while hand_value(dh) < 17:
            dh.append(deck.pop())
    dv = hand_value(dh)
    if pv > 21:
        mult, why = 0, "überkauft"
    elif len(ph) == 2 and pv == 21 and not (len(dh) == 2 and dv == 21):
        mult, why = 2.5, "BLACKJACK!"
    elif dv > 21 or pv > dv:
        mult, why = 2, "gewonnen"
    elif pv == dv:
        mult, why = 1, "Unentschieden"
    else:
        mult, why = 0, "Bank gewinnt"
    win = payout(name, bet * mult) if mult else 0
    detail = f"Du: {hand_str(ph)} ({pv}) | Bank: {hand_str(dh)} ({dv}) – {why}"
    if mult == 1:
        log(f"{name} – Blackjack: {detail} → Einsatz zurück", "info")
        check_end()
        return {"detail": detail, "win": win, "bet": bet}
    return result(name, "Blackjack", bet, win, detail)


def play_blackjack(name, bet, p):
    move = p.get("move", "deal")
    if move == "deal":
        if name in S["bj"]:
            raise GameError("Du hast schon eine Hand offen.")
        bet = take_bet(name, bet)
        deck = new_deck()
        g = {"deck": deck, "player": [deck.pop(), deck.pop()], "dealer": [deck.pop(), deck.pop()], "bet": bet}
        S["bj"][name] = g
        if hand_value(g["player"]) == 21:
            return bj_finish(name)
        return {"detail": "Karten liegen.", "win": 0, "bet": bet, "pending": True}
    g = S["bj"].get(name)
    if not g:
        raise GameError("Keine offene Hand.")
    if move == "hit":
        g["player"].append(g["deck"].pop())
        if hand_value(g["player"]) >= 21:
            return bj_finish(name)
        return {"detail": "Karte gezogen.", "win": 0, "bet": g["bet"], "pending": True}
    if move == "stand":
        return bj_finish(name)
    raise GameError("Unbekannter Zug.")


GAMES = {
    "coin": play_coin,
    "dice": play_dice,
    "roulette": play_roulette,
    "slots": play_slots,
    "rocket": play_rocket,
    "blackjack": play_blackjack,
}


# ---------------------------------------------------------------- Spielablauf
def check_end():
    if S["status"] == "running" and S["debt"] <= 0:
        S["debt"] = 0
        S["status"] = "won"
        log("🎉 SCHULDENFREI! Ihr habt es tatsächlich geschafft. Niemand weiß wie.", "big")


def end_day():
    due = due_today()
    log(f"🌙 Tag {S['day']} ist vorbei. Fällige Rate: {fmt(due)}", "big")
    if S["bank"] < due:
        S["status"] = "lost"
        log(f"💀 Konto: {fmt(S['bank'])}. Rate nicht bezahlbar. Das Inkasso steht vor der Tür. GAME OVER.", "big")
        return
    S["bank"] -= due
    S["debt"] -= due
    if S["debt"] <= 0:
        check_end()
        return
    interest = int(S["debt"] * INTEREST)
    S["debt"] += interest
    log(f"Rate bezahlt. Zinsen: +{fmt(interest)}. Restschuld: {fmt(S['debt'])}", "info")
    if S["day"] >= MAX_DAYS:
        S["status"] = "lost"
        log("💀 Die Frist ist abgelaufen und es sind immer noch Schulden da. GAME OVER.", "big")
        return
    S["day"] += 1
    S["loan_used_today"] = False
    for p in S["players"].values():
        p["ready"] = False
    log(f"☀️ Tag {S['day']} von {MAX_DAYS} beginnt. Heute fällig: {fmt(due_today())}", "big")


def handle_action(name, data):
    action = data.get("action")
    if action == "chat":
        text = str(data.get("text", "")).strip()[:200]
        if text:
            log(f"{name}: {text}", "chat")
        return {}
    if action == "restart":
        if S["status"] == "running":
            raise GameError("Das Spiel läuft noch.")
        players = S["players"]
        S.clear()
        S.update(new_state())
        for n, p in players.items():
            S["players"][n] = {"ready": False, "net": 0, "seen": p["seen"]}
        log(f"🔄 {name} hat ein neues Spiel gestartet. Neue Schulden, neues Glück!", "big")
        return {}
    if S["status"] != "running":
        raise GameError("Das Spiel ist vorbei.")
    if action == "ready":
        p = S["players"][name]
        p["ready"] = not p["ready"]
        log(f"{name} ist {'bereit für den nächsten Tag' if p['ready'] else 'doch noch nicht bereit'}.", "info")
        act = active_players()
        if act and all(S["players"][n]["ready"] for n in act):
            end_day()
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
        check_end()
        return {}
    if action == "loan":
        if S["loan_used_today"]:
            raise GameError("Der Kredithai gibt nur einmal am Tag was her.")
        S["loan_used_today"] = True
        S["bank"] += LOAN_CASH
        S["debt"] += LOAN_DEBT
        log(f"🦈 {name} hat beim Kredithai {fmt(LOAN_CASH)} geholt (+{fmt(LOAN_DEBT)} Schulden). Mutig.", "bad")
        return {}
    raise GameError("Unbekannte Aktion.")


def public_state(name):
    act = set(active_players())
    bj = S["bj"].get(name)
    bj_view = None
    if bj:
        bj_view = {
            "player": hand_str(bj["player"]),
            "pv": hand_value(bj["player"]),
            "dealer": hand_str(bj["dealer"][:1]) + " 🂠",
            "bet": bj["bet"],
        }
    return {
        "bank": S["bank"], "debt": S["debt"], "day": S["day"], "max_days": MAX_DAYS,
        "due": due_today(), "interest": INTEREST, "status": S["status"],
        "loan_used_today": S["loan_used_today"], "loan_cash": LOAN_CASH, "loan_debt": LOAN_DEBT,
        "players": sorted(
            [{"name": n, "ready": p["ready"], "net": p["net"], "online": n in act} for n, p in S["players"].items()],
            key=lambda x: x["net"]),
        "log": S["log"], "bj": bj_view,
    }


# ---------------------------------------------------------------- HTTP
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

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/":
            body = HTML.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif url.path == "/api/state":
            name = parse_qs(url.query).get("name", [""])[0]
            with LOCK:
                if name in S["players"]:
                    S["players"][name]["seen"] = time.time()
                self.send_json(public_state(name))
        else:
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
                        S["players"][name] = {"ready": False, "net": 0, "seen": time.time()}
                        log(f"👋 {name} ist dem Team beigetreten. Herzliches Beileid.", "info")
                    S["players"][name]["seen"] = time.time()
                    return self.send_json({"ok": True})
                if name not in S["players"]:
                    raise GameError("Erst beitreten.")
                S["players"][name]["seen"] = time.time()
                if path == "/api/play":
                    if S["status"] != "running":
                        raise GameError("Das Spiel ist vorbei.")
                    if S["players"][name]["ready"]:
                        raise GameError("Du hast den Tag schon beendet.")
                    game = GAMES.get(data.get("game"))
                    if not game:
                        raise GameError("Unbekanntes Spiel.")
                    return self.send_json(game(name, data.get("bet"), data.get("params") or {}))
                if path == "/api/action":
                    return self.send_json(handle_action(name, data))
                self.send_error(404)
            except GameError as e:
                self.send_json({"error": str(e)}, 400)


# ---------------------------------------------------------------- Frontend
HTML = r"""<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pleite & Partner</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#0f1a14;color:#e8efe9}
header{display:flex;flex-wrap:wrap;gap:12px;padding:12px 16px;background:#13261b;border-bottom:2px solid #c9a23a;align-items:center}
h1{margin:0 16px 0 0;font-size:22px;color:#e9c45a}.stat{background:#0b140f;padding:6px 12px;border-radius:8px}
.stat b{display:block;font-size:18px}.stat small{color:#9fb5a6}.debt b{color:#ff7a6b}.bank b{color:#7be38f}
main{display:grid;grid-template-columns:1fr 360px;gap:16px;padding:16px}@media(max-width:900px){main{grid-template-columns:1fr}}
.games{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.card{background:#16291e;border:1px solid #2c4a37;border-radius:12px;padding:12px}.card h3{margin:0 0 8px;color:#e9c45a}
.card p{margin:4px 0 8px;color:#9fb5a6;font-size:13px}
input,select,button{font:inherit;border-radius:6px;border:1px solid #3d634a;background:#0b140f;color:#e8efe9;padding:6px 8px}
input{width:100px}button{cursor:pointer;background:#2b5a3a}button:hover{background:#3a7a4f}button:disabled{opacity:.4;cursor:default}
.row{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}.out{min-height:22px;font-size:14px;margin-top:6px}
.side .card{margin-bottom:12px}#log{height:340px;overflow:auto;font-size:13px}#log div{padding:2px 0;border-bottom:1px solid #1e3628}
.win{color:#7be38f}.loss{color:#ff9d92}.big{color:#e9c45a;font-weight:bold}.chat{color:#9cc7ff}.good{color:#b5f0c0}.bad{color:#ffb35c}
table{width:100%;font-size:14px;border-collapse:collapse}td{padding:3px}.off{opacity:.45}
#over{display:none;position:fixed;inset:0;background:#000c;align-items:center;justify-content:center;flex-direction:column;font-size:28px;text-align:center}
#join{position:fixed;inset:0;background:#0f1a14;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px}
#err{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#7a2420;padding:8px 16px;border-radius:8px;display:none}
.slots{font-size:30px}
</style></head><body>
<div id="join"><h1>🎰 Pleite & Partner</h1><p>Ein Konto. Ein Schuldenberg. Null Plan.</p>
<input id="nameIn" placeholder="Dein Name" maxlength="20" style="width:220px"><button onclick="join()">Mitspielen</button></div>
<header><h1>🎰 Pleite & Partner</h1>
<div class="stat bank"><small>Gemeinsames Konto</small><b id="bank">–</b></div>
<div class="stat debt"><small>Schulden</small><b id="debt">–</b></div>
<div class="stat"><small>Tag</small><b id="day">–</b></div>
<div class="stat"><small>Heute fällig</small><b id="due">–</b></div>
<div class="stat"><small>Zinsen/Tag</small><b id="int">–</b></div>
<div class="row"><input id="repayAmt" type="number" placeholder="Betrag"><button onclick="act('repay',{amount:val('repayAmt')})">💸 Tilgen</button>
<button id="loanBtn" onclick="if(confirm('Wirklich zum Kredithai?'))act('loan')">🦈 Kredithai</button>
<button id="readyBtn" onclick="act('ready')">🌙 Tag beenden</button></div></header>
<main><section class="games">
<div class="card"><h3>🪙 Münzwurf</h3><p>Verdopple oder verliere. Die Münze ist "fair".</p>
<div class="row"><input id="coinBet" type="number" value="100"><button onclick="play('coin','coinBet',{choice:'kopf'})">Kopf</button><button onclick="play('coin','coinBet',{choice:'zahl'})">Zahl</button></div><div class="out" id="out-coin"></div></div>
<div class="card"><h3>🎲 Würfel</h3><p>2 Würfel. Tief (2–6) / Hoch (8–12) zahlt x2, genau 7 zahlt x5.</p>
<div class="row"><input id="diceBet" type="number" value="100"><button onclick="play('dice','diceBet',{choice:'tief'})">Tief</button><button onclick="play('dice','diceBet',{choice:'sieben'})">7</button><button onclick="play('dice','diceBet',{choice:'hoch'})">Hoch</button></div><div class="out" id="out-dice"></div></div>
<div class="card"><h3>🎡 Roulette</h3><p>Farbe/Gerade/Ungerade x2, Zahl x36.</p>
<div class="row"><input id="rouBet" type="number" value="100"><select id="rouChoice"><option>rot</option><option>schwarz</option><option>gerade</option><option>ungerade</option></select><button onclick="play('roulette','rouBet',{choice:val('rouChoice')})">Drehen</button></div>
<div class="row"><input id="rouNum" type="number" min="0" max="36" placeholder="Zahl"><button onclick="play('roulette','rouBet',{choice:String(val('rouNum'))})">Auf Zahl</button></div><div class="out" id="out-roulette"></div></div>
<div class="card"><h3>🍒 Slots</h3><p>3 gleiche: 🍒x6 🍋x10 🔔x25 💎x80 7️⃣x600.</p>
<div class="row"><input id="slotBet" type="number" value="50"><button onclick="play('slots','slotBet',{})">Hebel ziehen</button></div><div class="out slots" id="out-slots"></div></div>
<div class="card"><h3>🚀 Rakete</h3><p>Wähle einen Multiplikator. Fliegt die Rakete so hoch, gewinnst du Einsatz × Ziel.</p>
<div class="row"><input id="rocketBet" type="number" value="100"><input id="rocketTarget" type="number" step="0.1" value="2"><button onclick="play('rocket','rocketBet',{target:val('rocketTarget')})">Start</button></div><div class="out" id="out-rocket"></div></div>
<div class="card"><h3>🃏 Blackjack</h3><p>Bank zieht bis 17. Blackjack zahlt 3:2.</p>
<div class="row"><input id="bjBet" type="number" value="200"><button id="bjDeal" onclick="play('blackjack','bjBet',{move:'deal'})">Geben</button>
<button id="bjHit" onclick="play('blackjack','bjBet',{move:'hit'})">Karte</button><button id="bjStand" onclick="play('blackjack','bjBet',{move:'stand'})">Halten</button></div>
<div class="out" id="bjHand"></div><div class="out" id="out-blackjack"></div></div>
</section>
<section class="side">
<div class="card"><h3>👥 Team (schlechteste zuerst)</h3><table id="players"></table></div>
<div class="card"><h3>📜 Was passiert</h3><div id="log"></div>
<div class="row"><input id="chatIn" style="flex:1" placeholder="Nachricht…" onkeydown="if(event.key==='Enter')chat()"><button onclick="chat()">Senden</button></div></div>
</section></main>
<div id="over"><div id="overText"></div><br><button onclick="act('restart')">🔄 Neues Spiel</button></div>
<div id="err"></div>
<script>
let me=localStorage.getItem('pp_name')||'', lastLog=0, errT;
const $=id=>document.getElementById(id), val=id=>$(id).value;
const fmt=n=>Math.round(n).toLocaleString('de-DE')+' €';
function err(m){$('err').textContent=m;$('err').style.display='block';clearTimeout(errT);errT=setTimeout(()=>$('err').style.display='none',3500)}
async function post(path,body){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({name:me},body))});
 const j=await r.json();if(!r.ok){err(j.error||'Fehler');return null}return j}
async function join(){const n=$('nameIn').value.trim();if(!n)return;me=n;if(await post('/api/join',{})){localStorage.setItem('pp_name',me);$('join').style.display='none';poll()}}
async function play(game,betId,params){const j=await post('/api/play',{game,bet:val(betId),params});
 if(j){const o=$('out-'+game);o.textContent=j.pending?'':(j.win>0?'✅ ':'❌ ')+j.detail+(j.win>0?' (+'+fmt(j.win)+')':'');o.className='out '+(game==='slots'?'slots ':'')+(j.win>0?'win':'loss');if(j.pending)o.className='out'}refresh()}
async function act(action,extra){if(await post('/api/action',Object.assign({action},extra||{})))refresh()}
function chat(){const t=val('chatIn').trim();if(t){act('chat',{text:t});$('chatIn').value=''}}
async function refresh(){try{const s=await (await fetch('/api/state?name='+encodeURIComponent(me))).json();render(s)}catch(e){}}
function render(s){
 $('bank').textContent=fmt(s.bank);$('debt').textContent=fmt(s.debt);$('day').textContent=s.day+' / '+s.max_days;
 $('due').textContent=fmt(s.due);$('int').textContent=Math.round(s.interest*100)+' %';
 $('loanBtn').disabled=s.loan_used_today;$('loanBtn').title='+'+fmt(s.loan_cash)+' Konto, +'+fmt(s.loan_debt)+' Schulden';
 const meP=s.players.find(p=>p.name===me);$('readyBtn').textContent=meP&&meP.ready?'⏳ Warte auf andere (abbrechen)':'🌙 Tag beenden';
 const tb=$('players');tb.innerHTML='';
 s.players.forEach(p=>{const tr=document.createElement('tr');if(!p.online)tr.className='off';
  const a=document.createElement('td');a.textContent=(p.ready?'✅ ':'🎲 ')+p.name+(p.name===me?' (du)':'');
  const b=document.createElement('td');b.textContent=(p.net>=0?'+':'')+fmt(p.net);b.className=p.net>=0?'win':'loss';b.style.textAlign='right';
  tr.append(a,b);tb.append(tr)});
 const lg=$('log');const atBottom=lg.scrollTop+lg.clientHeight>=lg.scrollHeight-20;
 s.log.filter(e=>e.id>lastLog).forEach(e=>{const d=document.createElement('div');d.className=e.kind;d.textContent=e.t+'  '+e.text;lg.append(d);lastLog=e.id});
 while(lg.children.length>150)lg.firstChild.remove();if(atBottom)lg.scrollTop=lg.scrollHeight;
 const bj=s.bj;$('bjDeal').disabled=!!bj;$('bjHit').disabled=!bj;$('bjStand').disabled=!bj;
 $('bjHand').textContent=bj?('Du: '+bj.player+' ('+bj.pv+')  |  Bank: '+bj.dealer+'  |  Einsatz '+fmt(bj.bet)):'';
 if(s.status!=='running'){$('over').style.display='flex';$('overText').textContent=s.status==='won'?'🎉 SCHULDENFREI! Ihr Legenden.':'💀 PLEITE. Das Inkasso dankt für eure Mitarbeit.'}
 else $('over').style.display='none';
}
function poll(){refresh();setInterval(refresh,1000)}
if(me){$('nameIn').value=me;join()}
</script></body></html>"""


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
        log(f"Willkommen bei Pleite & Partner! Schulden: {fmt(START_DEBT)}, Zeit: {MAX_DAYS} Tage. Viel Glück, ihr braucht es.", "big")
    srv = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"🎰 Pleite & Partner läuft!\n   Lokal:     http://localhost:{port}\n   Im Netz:   http://{local_ip()}:{port}\n   Beenden mit Strg+C")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nTschüss. Die Schulden bleiben.")
