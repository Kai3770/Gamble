#!/usr/bin/env python3
"""
LÜGENBARON - ein Bluff-Kartenspiel im Saloon, fürs lokale Netzwerk.

Jede Runde gibt es eine Tischkarte (Stern, Mond oder Sonne). Reihum legt jeder
1-3 Karten verdeckt ab und behauptet, es seien Tischkarten. Joker passen immer.
Der Nächste glaubt es - oder ruft "LÜGNER!". Wer beim Aufdecken falsch lag,
muss den Revolver ziehen: 6 Kammern, 1 Kugel. Der Letzte am Tisch gewinnt.

Start:   python3 luegenbaron.py            (Port 8081)
         python3 luegenbaron.py 9001       (anderer Port)
Spielen: Im Browser http://<IP-des-Hosts>:8081 öffnen.

Nur Python-Standardbibliothek, kein pip nötig.
"""
import json
import mimetypes
import os
import random
import secrets
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# =============================================================== Einstellungen
MAX_SEATS = 6
HAND_SIZE = 5
TURN_SECONDS = 30            # danach spielt der Saloon-Wirt für dich
REVEAL_SECONDS = 4.5         # Karten aufdecken
SHOT_SECONDS = 5.5           # Revolver-Szene
ACTIVE_TIMEOUT = 20
MAX_LOG = 80

SUITS = ["stern", "mond", "sonne"]
JOKER = "joker"
AVATARS = ["🤠", "🦹", "🧔", "👩‍🦰", "🕵️", "🧙", "👨‍🌾", "🧛", "🥷", "👳", "🤡", "🧝"]

LOCK = threading.Lock()
rng = random.SystemRandom()
STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


def new_table(players=None):
    return {
        "phase": "lobby",       # lobby | playing | reveal | shot | over
        "players": players or {},   # name -> Spieler
        "seats": [],            # Sitzreihenfolge (Namen) der laufenden Partie
        "table": None,          # Tischkarte dieser Runde
        "turn": None,           # Name des Spielers am Zug
        "turn_deadline": 0,
        "last_play": None,      # {"name", "cards", "id"}
        "pile": 0,              # Anzahl Karten in der Mitte
        "round": 0,
        "play_id": 0,
        "reveal": None,         # {"id", "caller", "target", "cards", "liar", "loser"}
        "shot": None,           # {"id", "name", "dead", "pull"}
        "phase_until": 0,
        "winner": None,
        "log": [], "log_id": 0,
        "match": 0,
    }


T = new_table()


class GameError(Exception):
    pass


# =============================================================== Hilfsfunktionen
def log(text, kind="info"):
    T["log_id"] += 1
    T["log"].append({"id": T["log_id"], "t": time.strftime("%H:%M:%S"), "text": text, "kind": kind})
    del T["log"][:-MAX_LOG]


def P(name):
    return T["players"][name]


def online(name):
    return time.time() - P(name)["seen"] < ACTIVE_TIMEOUT


def alive_seats():
    return [n for n in T["seats"] if P(n)["alive"]]


def next_alive(name):
    seats = T["seats"]
    i = seats.index(name)
    for k in range(1, len(seats) + 1):
        n = seats[(i + k) % len(seats)]
        if P(n)["alive"]:
            return n
    return name


def suit_name(s, plural=False):
    names = {"stern": ("Stern", "Sterne"), "mond": ("Mond", "Monde"),
             "sonne": ("Sonne", "Sonnen"), "joker": ("Joker", "Joker")}
    return names[s][1 if plural else 0]


def suit_icon(s):
    return {"stern": "⭐", "mond": "🌙", "sonne": "☀️", "joker": "🃏"}[s]


# =============================================================== Spielablauf
def make_deck(n):
    jokers = 2 if n <= 4 else 3
    rest = HAND_SIZE * n - jokers
    deck = [JOKER] * jokers
    per, extra = divmod(rest, 3)
    bonus = rng.sample(SUITS, extra)
    for s in SUITS:
        deck += [s] * (per + (1 if s in bonus else 0))
    rng.shuffle(deck)
    return deck


def start_match():
    candidates = [n for n, p in T["players"].items() if online(n)][:MAX_SEATS]
    if len(candidates) < 2:
        raise GameError("Mindestens 2 Spieler nötig.")
    rng.shuffle(candidates)
    T["seats"] = candidates
    T["match"] += 1
    T["winner"] = None
    for n, p in T["players"].items():
        seated = n in candidates
        p.update(alive=seated, seated=seated, hand=[], pulls=0, bullet=rng.randint(1, 6))
    log(f"🥃 Neue Partie mit {len(candidates)} Spielern. Jeder hat einen Revolver mit einer Kugel. Viel Glück.", "big")
    start_round(rng.choice(candidates))


def start_round(starter):
    living = alive_seats()
    deck = make_deck(len(living))
    for i, n in enumerate(living):
        P(n)["hand"] = [{"id": secrets.token_hex(4), "s": s} for s in deck[i * HAND_SIZE:(i + 1) * HAND_SIZE]]
    for n in T["seats"]:
        if not P(n)["alive"]:
            P(n)["hand"] = []
    T["round"] += 1
    T["table"] = rng.choice(SUITS)
    T["last_play"] = None
    T["pile"] = 0
    T["reveal"] = None
    T["phase"] = "playing"
    set_turn(starter)
    log(f"🂠 Runde {T['round']}: Tischkarte ist {suit_icon(T['table'])} {suit_name(T['table']).upper()}. {starter} fängt an.", "big")


def set_turn(name):
    T["turn"] = name
    T["turn_deadline"] = time.time() + TURN_SECONDS


def do_play(name, card_ids):
    p = P(name)
    if not isinstance(card_ids, list) or not 1 <= len(card_ids) <= 3 or len(set(card_ids)) != len(card_ids):
        raise GameError("Lege 1 bis 3 Karten.")
    hand = {c["id"]: c for c in p["hand"]}
    if any(cid not in hand for cid in card_ids):
        raise GameError("Diese Karten hast du nicht.")
    cards = [hand[cid]["s"] for cid in card_ids]
    p["hand"] = [c for c in p["hand"] if c["id"] not in card_ids]
    T["play_id"] += 1
    T["last_play"] = {"name": name, "cards": cards, "id": T["play_id"]}
    T["pile"] += len(cards)
    n = len(cards)
    log(f"{name} legt {n} Karte{'n' if n > 1 else ''}: „{n}× {suit_name(T['table'], n > 1)}“", "play")
    if not p["hand"]:
        log(f"{name} hat keine Karten mehr.", "info")
    set_turn(next_alive(name))


def do_call(name):
    lp = T["last_play"]
    if not lp or lp["name"] == name:
        raise GameError("Es gibt nichts anzuzweifeln.")
    liar = any(c not in (T["table"], JOKER) for c in lp["cards"])
    loser = lp["name"] if liar else name
    T["reveal"] = {"id": lp["id"], "caller": name, "target": lp["name"], "cards": lp["cards"],
                   "liar": liar, "loser": loser}
    T["phase"] = "reveal"
    T["turn"] = None
    T["phase_until"] = time.time() + REVEAL_SECONDS
    log(f"🗯️ {name} ruft LÜGNER! gegen {lp['name']}…", "call")
    shown = " ".join(suit_icon(c) for c in lp["cards"])
    if liar:
        log(f"Aufgedeckt: {shown} → {lp['name']} hat gelogen!", "bad")
    else:
        log(f"Aufgedeckt: {shown} → {lp['name']} hat die Wahrheit gesagt!", "good")


def do_shot():
    loser = T["reveal"]["loser"]
    p = P(loser)
    p["pulls"] += 1
    dead = p["pulls"] >= p["bullet"]
    T["shot"] = {"id": T["reveal"]["id"], "name": loser, "dead": dead, "pull": p["pulls"]}
    T["phase"] = "shot"
    T["phase_until"] = time.time() + SHOT_SECONDS
    if dead:
        p["alive"] = False
        p["hand"] = []
        log(f"💥 PENG. {loser} ist raus. ({p['pulls']}. Schuss)", "dead")
    else:
        log(f"*klick* – {loser} lebt noch. ({p['pulls']}/6 Kammern verbraucht)", "click")


def after_shot():
    living = alive_seats()
    shot = T["shot"]
    if len(living) <= 1:
        winner = living[0] if living else None
        T["phase"] = "over"
        T["winner"] = winner
        T["turn"] = None
        if winner:
            P(winner)["wins"] += 1
            log(f"🏆 {winner} ist der letzte Mann am Tisch und damit der LÜGENBARON!", "big")
        return
    loser = shot["name"]
    starter = loser if P(loser)["alive"] else next_alive(loser)
    start_round(starter)


def auto_move(name):
    """Zeit abgelaufen: der Wirt spielt für dich (1 zufällige Karte oder anzweifeln)."""
    p = P(name)
    log(f"⏰ {name} hat zu lange gezögert – der Wirt übernimmt.", "info")
    if p["hand"]:
        do_play(name, [rng.choice(p["hand"])["id"]])
    else:
        do_call(name)


def tick():
    now = time.time()
    if T["phase"] == "playing" and T["turn"]:
        # Offline-Spieler nicht ewig warten lassen
        limit = T["turn_deadline"] if online(T["turn"]) else min(T["turn_deadline"], now)
        if now >= limit:
            auto_move(T["turn"])
    elif T["phase"] == "reveal" and now >= T["phase_until"]:
        do_shot()
    elif T["phase"] == "shot" and now >= T["phase_until"]:
        after_shot()


# =============================================================== Aktionen
def handle(name, data):
    action = data.get("action")
    p = P(name)
    if action == "chat":
        text = str(data.get("text", "")).strip()[:200]
        if text:
            log(f"{p['avatar']} {name}: {text}", "chat")
        return {}
    if action == "avatar":
        av = data.get("avatar")
        if av not in AVATARS:
            raise GameError("Unbekannter Avatar.")
        p["avatar"] = av
        return {}
    if action == "start":
        if T["phase"] not in ("lobby", "over"):
            raise GameError("Die Partie läuft schon.")
        start_match()
        return {}
    if action == "play":
        if T["phase"] != "playing" or T["turn"] != name:
            raise GameError("Du bist nicht dran.")
        if not p["hand"]:
            raise GameError("Du hast keine Karten mehr – du kannst nur noch anzweifeln.")
        do_play(name, data.get("cards"))
        return {}
    if action == "call":
        if T["phase"] != "playing" or T["turn"] != name:
            raise GameError("Du bist nicht dran.")
        do_call(name)
        return {}
    raise GameError("Unbekannte Aktion.")


def public_state(name):
    me = T["players"].get(name)
    now = time.time()
    players = []
    for n in (T["seats"] if T["phase"] != "lobby" else []):
        q = P(n)
        players.append({"name": n, "avatar": q["avatar"], "alive": q["alive"], "cards": len(q["hand"]),
                        "pulls": q["pulls"], "online": online(n), "wins": q["wins"]})
    reveal = T["reveal"] if T["phase"] in ("reveal", "shot") else None
    return {
        "phase": T["phase"], "table": T["table"], "turn": T["turn"],
        "turn_left": max(0, T["turn_deadline"] - now) if T["turn"] else 0, "turn_total": TURN_SECONDS,
        "last_play": {"name": T["last_play"]["name"], "count": len(T["last_play"]["cards"]), "id": T["last_play"]["id"]}
        if T["last_play"] else None,
        "pile": T["pile"], "round": T["round"], "match": T["match"],
        "reveal": reveal, "shot": T["shot"] if T["phase"] == "shot" else None,
        "phase_left": max(0, T["phase_until"] - now),
        "winner": T["winner"],
        "players": players,
        "lobby": [{"name": n, "avatar": q["avatar"], "online": online(n), "wins": q["wins"]}
                  for n, q in T["players"].items() if online(n)],
        "me": {"name": name, "avatar": me["avatar"], "hand": me["hand"], "alive": me["alive"],
               "seated": me["seated"], "pulls": me["pulls"]} if me else None,
        "avatars": AVATARS, "max_seats": MAX_SEATS,
        "log": T["log"],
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

    def who(self, name, token):
        """Prüft das Geheimnis des Spielers - sonst könnte jeder fremde Karten sehen."""
        p = T["players"].get(name)
        if not p or not secrets.compare_digest(p["token"], str(token or "")):
            return None
        p["seen"] = time.time()
        return name

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/":
            return self.send_static("index.html")
        if url.path.startswith("/static/"):
            return self.send_static(url.path[len("/static/"):])
        if url.path == "/api/state":
            q = parse_qs(url.query)
            with LOCK:
                name = self.who(q.get("name", [""])[0], q.get("token", [""])[0])
                tick()
                return self.send_json(public_state(name))
        self.send_error(404)

    def do_POST(self):
        try:
            length = min(int(self.headers.get("Content-Length", 0)), 10_000)
            data = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self.send_json({"error": "Kaputte Anfrage."}, 400)
        name = str(data.get("name", "")).strip()[:16]
        path = urlparse(self.path).path
        with LOCK:
            try:
                if path == "/api/join":
                    if not name:
                        raise GameError("Name fehlt.")
                    p = T["players"].get(name)
                    if p and not secrets.compare_digest(p["token"], str(data.get("token") or "")):
                        if online(name):
                            raise GameError("Der Name ist schon vergeben.")
                        p = None  # verwaister Spieler - Platz übernehmen
                    if not p:
                        old = T["players"].get(name)
                        av = data.get("avatar") if data.get("avatar") in AVATARS else rng.choice(AVATARS)
                        p = {"token": secrets.token_hex(16), "avatar": av, "alive": False, "seated": False,
                             "hand": old["hand"] if old else [], "pulls": old["pulls"] if old else 0,
                             "bullet": old["bullet"] if old else 6, "wins": old["wins"] if old else 0,
                             "seen": time.time()}
                        if old:
                            p.update(alive=old["alive"], seated=old["seated"])
                        else:
                            log(f"🚪 {av} {name} betritt den Saloon.", "info")
                        T["players"][name] = p
                    p["seen"] = time.time()
                    return self.send_json({"token": p["token"]})
                if not self.who(name, data.get("token")):
                    raise GameError("Bitte neu beitreten.")
                tick()
                return self.send_json(handle(name, data))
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
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
    with LOCK:
        log("Willkommen im Saloon! Setzt euch, und wenn alle da sind: Partie starten.", "big")
    srv = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"🤠 Lügenbaron läuft!\n   Lokal:     http://localhost:{port}\n"
          f"   Im Netz:   http://{local_ip()}:{port}\n   Beenden mit Strg+C")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nDer Saloon schließt.")
