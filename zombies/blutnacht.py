#!/usr/bin/env python3
"""
BLUTNACHT - Koop-Zombie-Shooter fürs lokale Netzwerk (1-8 Spieler).

Überlebt Welle um Welle. Vier Klassen, acht Waffen, Upgrades und Level,
die zwischen den Partien gespeichert werden (profiles.json).

Start:   python3 blutnacht.py            (Port 8082)
         python3 blutnacht.py 9002       (anderer Port)
Spielen: Im Browser http://<IP-des-Hosts>:8082 öffnen. Steuerung: WASD + Maus.

Nur Python-Standardbibliothek. Echtzeit über selbst implementierte WebSockets.
"""
import asyncio
import base64
import hashlib
import json
import math
import mimetypes
import os
import random
import secrets
import socket
import struct
import sys
import time
from collections import deque

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(HERE, "static")
PROFILE_FILE = os.path.join(HERE, "profiles.json")

TICK = 30
DT = 1 / TICK
TS = 48                       # Kachelgröße in Pixeln
MAX_PLAYERS = 8
MAX_ALIVE_ZOMBIES = 110
rng = random.Random()

# =============================================================== Daten
CLASSES = {
    "sturm": {"name": "Sturmsoldat", "hp": 100, "speed": 220, "dmg": 1.15, "cd": 30, "regen": 0,
              "ability": "Adrenalin", "adesc": "8 s lang 60 % schneller schießen und laufen",
              "passive": "+15 % Schaden", "color": "#c0392b"},
    "panzer": {"name": "Panzer", "hp": 170, "speed": 190, "dmg": 1.0, "cd": 30, "regen": 0,
               "ability": "Bollwerk", "adesc": "Schockwelle schleudert Zombies weg, 6 s nur 30 % Schaden",
               "passive": "+70 % Leben, etwas langsamer", "color": "#7f8c8d"},
    "sani": {"name": "Sanitäter", "hp": 110, "speed": 220, "dmg": 1.0, "cd": 35, "regen": 2.5,
             "ability": "Heilwelle", "adesc": "Heilt alle in der Nähe um 60 und belebt Gefallene wieder",
             "passive": "Regeneriert sich und Teamkollegen in der Nähe", "color": "#27ae60"},
    "technik": {"name": "Techniker", "hp": 100, "speed": 215, "dmg": 1.0, "cd": 35, "regen": 0,
                "ability": "Geschützturm", "adesc": "Stellt 25 s lang einen automatischen Turm auf",
                "passive": "20 % schneller nachladen, +50 % Munition aus Kisten", "color": "#e67e22"},
}

# kind: hit = Sofortschuss, flame = Kegel, launch = Granate
WEAPONS = {
    "pistole": {"name": "Pistole", "kind": "hit", "dmg": 26, "rate": 4.5, "mag": 12, "reload": 1.0, "spread": .03,
                "pellets": 1, "range": 750, "pierce": 0, "push": 14, "price": 0, "lvl": 1, "infinite": True, "upg": 300},
    "mp": {"name": "Maschinenpistole", "kind": "hit", "dmg": 15, "rate": 12, "mag": 36, "reload": 1.6, "spread": .085,
           "pellets": 1, "range": 650, "pierce": 0, "push": 8, "price": 700, "lvl": 1},
    "schrot": {"name": "Schrotflinte", "kind": "hit", "dmg": 14, "rate": 1.5, "mag": 7, "reload": 2.1, "spread": .26,
               "pellets": 9, "range": 430, "pierce": 0, "push": 10, "price": 1200, "lvl": 2},
    "sturm": {"name": "Sturmgewehr", "kind": "hit", "dmg": 28, "rate": 9, "mag": 30, "reload": 1.9, "spread": .045,
              "pellets": 1, "range": 900, "pierce": 1, "push": 12, "price": 2200, "lvl": 3},
    "flammen": {"name": "Flammenwerfer", "kind": "flame", "dmg": 9, "rate": 15, "mag": 120, "reload": 2.6, "spread": .4,
                "pellets": 1, "range": 290, "pierce": 99, "push": 0, "price": 3200, "lvl": 5},
    "praezision": {"name": "Präzisionsgewehr", "kind": "hit", "dmg": 190, "rate": 1.2, "mag": 6, "reload": 2.4,
                   "spread": .004, "pellets": 1, "range": 1500, "pierce": 7, "push": 40, "price": 3800, "lvl": 6},
    "werfer": {"name": "Granatwerfer", "kind": "launch", "dmg": 130, "rate": 1.25, "mag": 6, "reload": 2.8,
               "spread": .02, "pellets": 1, "range": 950, "pierce": 0, "push": 0, "price": 4800, "lvl": 8, "radius": 125},
    "minigun": {"name": "Minigun", "kind": "hit", "dmg": 19, "rate": 22, "mag": 220, "reload": 4.0, "spread": .11,
                "pellets": 1, "range": 800, "pierce": 0, "push": 7, "price": 6500, "lvl": 10, "spin": True},
}
MAX_UPGRADE = 5

ZOMBIES = {
    "schlurfer": {"name": "Schlurfer", "hp": 55, "speed": 72, "r": 16, "dmg": 11, "cd": .8, "xp": 10},
    "renner": {"name": "Renner", "hp": 32, "speed": 165, "r": 13, "dmg": 7, "cd": .6, "xp": 12},
    "spucker": {"name": "Spucker", "hp": 70, "speed": 68, "r": 15, "dmg": 8, "cd": 1.0, "xp": 18},
    "platzer": {"name": "Platzer", "hp": 120, "speed": 55, "r": 22, "dmg": 10, "cd": 1.0, "xp": 20},
    "brocken": {"name": "Brocken", "hp": 480, "speed": 58, "r": 28, "dmg": 28, "cd": 1.2, "xp": 55},
    "schlachter": {"name": "Der Schlachter", "hp": 3200, "speed": 78, "r": 40, "dmg": 45, "cd": 1.1, "xp": 600},
}
ZTYPES = list(ZOMBIES)


def level_threshold(level):
    """Gesamt-XP, die man für dieses Level braucht."""
    return 150 * (level - 1) * (level + 2)


def level_of(xp):
    lvl = 1
    while xp >= level_threshold(lvl + 1):
        lvl += 1
    return lvl


# =============================================================== Profile
def load_profiles():
    try:
        with open(PROFILE_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


PROFILES = load_profiles()


def save_profiles():
    tmp = PROFILE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(PROFILES, f, ensure_ascii=False, indent=1)
    os.replace(tmp, PROFILE_FILE)


def hash_token(t):
    return hashlib.sha256(t.encode()).hexdigest()


def public_profile(name):
    pr = PROFILES[name]
    lvl = level_of(pr["xp"])
    return {"name": name, "xp": pr["xp"], "level": lvl, "cash": pr["cash"], "owned": pr["owned"], "upg": pr["upg"],
            "next": level_threshold(lvl + 1), "cur": level_threshold(lvl), "best_wave": pr["best_wave"],
            "kills": pr["kills"], "games": pr["games"], "cls": pr.get("cls", "sturm"), "primary": pr.get("primary", "mp")}


# =============================================================== Karte
def build_map():
    W, H = 56, 40
    g = [["." for _ in range(W)] for _ in range(H)]
    mr = random.Random(1337)
    # Straßen
    for y in (13, 14, 25, 26):
        for x in range(W):
            g[y][x] = ","
    for x in (19, 20, 35, 36):
        for y in range(H):
            g[y][x] = ","
    # Platz in der Mitte
    for y in range(16, 24):
        for x in range(22, 34):
            g[y][x] = ":"
    # Rand
    for x in range(W):
        g[0][x] = g[H - 1][x] = "#"
    for y in range(H):
        g[y][0] = g[y][W - 1] = "#"
    gates = [(0, 13), (0, 14), (0, 25), (0, 26), (W - 1, 13), (W - 1, 14), (W - 1, 25), (W - 1, 26),
             (19, 0), (20, 0), (35, 0), (36, 0), (19, H - 1), (20, H - 1), (35, H - 1), (36, H - 1)]
    for x, y in gates:
        g[y][x] = ","
    # Häuser
    houses = [(3, 3, 13, 8), (40, 3, 13, 8), (3, 29, 13, 8), (40, 29, 13, 8), (23, 3, 10, 7), (23, 31, 10, 6)]
    for hx, hy, hw, hh in houses:
        for y in range(hy, hy + hh):
            for x in range(hx, hx + hw):
                g[y][x] = "#"
    # Denkmal in der Mitte
    for y in range(19, 21):
        for x in range(27, 29):
            g[y][x] = "m"
    # Zäune
    for x in range(4, 16):
        if x not in (9, 10):
            g[17][x] = "w"
            g[22][x] = "w"
    for x in range(40, 52):
        if x not in (45, 46):
            g[17][x] = "w"
            g[22][x] = "w"
    # Autos (2 Kacheln, auf Straßen)
    cars = []
    car_spots = [(6, 13, 1), (28, 14, 1), (46, 25, 1), (12, 26, 1), (19, 6, 0), (36, 32, 0), (20, 33, 0), (35, 8, 0),
                 (50, 13, 1)]
    colors = ["#8e2c2c", "#2c5e8e", "#d4a017", "#3c3c3c", "#4f7a3a", "#7a3a7a"]
    for x, y, horiz in car_spots:
        tiles = [(x, y), (x + 1, y)] if horiz else [(x, y), (x, y + 1)]
        if all(g[ty][tx] in ".,:" for tx, ty in tiles):
            for tx, ty in tiles:
                g[ty][tx] = "v"
            cars.append([x, y, horiz, mr.choice(colors), mr.random() < .5])
    # Kisten
    for _ in range(46):
        x, y = mr.randrange(2, W - 2), mr.randrange(2, H - 2)
        if g[y][x] in ".:" and not (21 <= x <= 34 and 15 <= y <= 24):
            g[y][x] = "c"
    return W, H, ["".join(r) for r in g], gates, cars


MAP_W, MAP_H, MAP_ROWS, GATES, CARS = build_map()
SOLID = set("#cvwm")
GRID = [[ch in SOLID for ch in row] for row in MAP_ROWS]


def solid_tile(tx, ty):
    if tx < 0 or ty < 0 or tx >= MAP_W or ty >= MAP_H:
        return True
    return GRID[ty][tx]


def solid_at(x, y):
    return solid_tile(int(x // TS), int(y // TS))


def collide(x, y, r):
    for _ in range(2):
        for ty in range(int((y - r) // TS), int((y + r) // TS) + 1):
            for tx in range(int((x - r) // TS), int((x + r) // TS) + 1):
                if not solid_tile(tx, ty):
                    continue
                cx = min(max(x, tx * TS), tx * TS + TS)
                cy = min(max(y, ty * TS), ty * TS + TS)
                dx, dy = x - cx, y - cy
                d2 = dx * dx + dy * dy
                if d2 < r * r:
                    if d2 < 1e-6:
                        # Mittelpunkt steckt in der Kachel: nach oben schieben
                        y = ty * TS - r
                        continue
                    d = math.sqrt(d2)
                    push = r - d
                    x += dx / d * push
                    y += dy / d * push
    return x, y


def los(x1, y1, x2, y2):
    d = math.hypot(x2 - x1, y2 - y1)
    steps = int(d / 16) + 1
    for i in range(1, steps):
        t = i / steps
        if solid_at(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t):
            return False
    return True


def wall_distance(x, y, ca, sa, maxd):
    d = 0.0
    while d < maxd:
        d += 8
        if solid_at(x + ca * d, y + sa * d):
            return d - 4
    return maxd


PLAYER_SPAWNS = [(24.5 * TS, 17.5 * TS), (31.5 * TS, 17.5 * TS), (24.5 * TS, 22.5 * TS), (31.5 * TS, 22.5 * TS),
                 (26 * TS, 17.5 * TS), (30 * TS, 22.5 * TS), (23.5 * TS, 20 * TS), (32.5 * TS, 20 * TS)]


# =============================================================== Spiel
class Game:
    def __init__(self):
        self.phase = "lobby"          # lobby | running | over
        self.players = {}             # name -> Spieler
        self.zombies = {}
        self.projs = {}
        self.pickups = {}
        self.turrets = {}
        self.events = []
        self.nid = 1
        self.wave = 0
        self.wave_state = "break"
        self.break_until = 0
        self.spawn_queue = []
        self.next_spawn = 0
        self.flow = None
        self.flow_tick = 0
        self.tick_no = 0
        self.now = 0.0
        self.over_until = 0
        self.results = None
        self.match_players = 1
        self.kills_total = 0
        self.lobby_dirty = True

    def new_id(self):
        self.nid += 1
        return self.nid

    def ev(self, **kw):
        self.events.append(kw)

    # ---------------------------------------------------------------- Spieler
    def make_player(self, name):
        pr = PROFILES[name]
        return {"name": name, "id": self.new_id(), "cls": pr.get("cls", "sturm"),
                "primary": pr.get("primary", "mp") if pr.get("primary", "mp") in pr["owned"] else pr["owned"][-1],
                "ready": False, "connected": True, "x": PLAYER_SPAWNS[0][0], "y": PLAYER_SPAWNS[0][1], "a": 0.0,
                "hp": 100, "maxhp": 100, "state": "alive", "bleed": 0, "revive": 0, "cur": 0, "ammo": {},
                "reload_until": 0, "next_shot": 0, "gren": 2, "ab_ready": 0, "buff_until": 0, "kills": 0,
                "xp": 0, "cash": 0, "fire": False, "spin": 0.0, "tp": 0, "last_t": 0, "downs": 0, "revives": 0,
                "dmg": 0, "hurt_t": 0, "firing": False, "inp_seq": 0}

    def loadout(self, p):
        return [p["primary"], "pistole"] if p["primary"] != "pistole" else ["pistole"]

    def mag_cap(self, p, wid):
        return int(WEAPONS[wid]["mag"] * (1 + .08 * PROFILES[p["name"]]["upg"].get(wid, 0)))

    def reset_player_for_match(self, p, idx):
        c = CLASSES[p["cls"]]
        sx, sy = PLAYER_SPAWNS[idx % len(PLAYER_SPAWNS)]
        p.update(x=sx, y=sy, hp=c["hp"], maxhp=c["hp"], state="alive", bleed=0, revive=0, cur=0, reload_until=0,
                 next_shot=0, gren=2, ab_ready=self.now + 5, buff_until=0, kills=0, xp=0, cash=0, spin=0,
                 downs=0, revives=0, dmg=0, firing=False)
        p["tp"] += 1
        p["ammo"] = {w: [self.mag_cap(p, w), self.mag_cap(p, w) * 4] for w in self.loadout(p)}

    def cur_weapon(self, p):
        lo = self.loadout(p)
        return lo[min(p["cur"], len(lo) - 1)]

    # ---------------------------------------------------------------- Partie
    def start_match(self):
        names = [n for n, p in self.players.items() if p["connected"]]
        if not names:
            return
        self.phase = "running"
        self.zombies.clear(); self.projs.clear(); self.pickups.clear(); self.turrets.clear()
        self.wave = 0
        self.kills_total = 0
        self.match_players = len(names)
        self.started_at = self.now
        for i, n in enumerate(names):
            self.reset_player_for_match(self.players[n], i)
        self.wave_state = "break"
        self.break_until = self.now + 6
        self.ev(e="msg", text=f"Die Nacht beginnt. {len(names)} Überlebende.")

    def begin_wave(self):
        self.wave += 1
        n = self.wave
        np_ = max(1, sum(1 for p in self.players.values() if p["connected"]))
        self.match_players = np_
        total = int((5 + 3.2 * n) * (0.7 + 0.45 * np_))
        weights = {"schlurfer": 1.0}
        if n >= 2: weights["renner"] = .35 + .02 * n
        if n >= 3: weights["spucker"] = .15
        if n >= 4: weights["platzer"] = .12
        if n >= 5: weights["brocken"] = .06 + .005 * n
        types = list(weights)
        q = rng.choices(types, weights=[weights[t] for t in types], k=total)
        if n % 5 == 0:
            for _ in range(n // 5):
                q.insert(len(q) // 2, "schlachter")
        self.spawn_queue = q
        self.next_spawn = self.now + .5
        self.wave_state = "wave"
        i = 0
        for p in self.players.values():
            if not p["connected"]:
                continue
            if p["state"] == "dead":
                sx, sy = PLAYER_SPAWNS[i % len(PLAYER_SPAWNS)]
                p.update(x=sx, y=sy, state="alive", hp=int(p["maxhp"] * .6), bleed=0, revive=0)
                p["tp"] += 1
                self.ev(e="msg", text=f"{p['name']} ist wieder da.")
            p["gren"] = max(p["gren"], 2)
            i += 1
        self.ev(e="wave", n=n, boss=n % 5 == 0)

    def end_wave(self):
        self.wave_state = "break"
        self.break_until = self.now + 12
        bonus = 40 * self.wave
        for p in self.players.values():
            if p["connected"] and p["state"] == "alive":
                p["xp"] += bonus
                p["cash"] += bonus // 2
        self.ev(e="cleared", n=self.wave, bonus=bonus)

    def finish_match(self, reason):
        self.phase = "over"
        self.over_until = self.now + 14
        res = []
        for p in self.players.values():
            if not p["ammo"]:
                continue  # war nicht dabei
            pr = PROFILES[p["name"]]
            before = level_of(pr["xp"])
            pr["xp"] += p["xp"]
            pr["cash"] += p["cash"]
            pr["kills"] += p["kills"]
            pr["games"] += 1
            pr["best_wave"] = max(pr["best_wave"], self.wave)
            after = level_of(pr["xp"])
            res.append({"name": p["name"], "cls": p["cls"], "kills": p["kills"], "xp": p["xp"], "cash": p["cash"],
                        "dmg": int(p["dmg"]), "downs": p["downs"], "revives": p["revives"],
                        "level": after, "levelup": after > before})
            p["ammo"] = {}
        save_profiles()
        res.sort(key=lambda r: -r["kills"])
        self.results = {"wave": self.wave, "reason": reason, "players": res,
                        "time": int(self.now - getattr(self, "started_at", self.now))}
        self.zombies.clear(); self.projs.clear(); self.turrets.clear()
        self.lobby_dirty = True
        for w, n in list(CLIENTS.items()):
            if n in PROFILES:
                send(w, {"t": "profile", "profile": public_profile(n)})

    # ---------------------------------------------------------------- Flussfeld
    def compute_flow(self):
        INF = 1 << 30
        dist = [INF] * (MAP_W * MAP_H)
        q = deque()
        targets = [(p["x"], p["y"]) for p in self.players.values() if p["connected"] and p["state"] == "alive"]
        targets += [(t["x"], t["y"]) for t in self.turrets.values()]
        for x, y in targets:
            tx, ty = int(x // TS), int(y // TS)
            if 0 <= tx < MAP_W and 0 <= ty < MAP_H:
                dist[ty * MAP_W + tx] = 0
                q.append((tx, ty))
        while q:
            x, y = q.popleft()
            d = dist[y * MAP_W + x]
            for dx, dy, cost in ((1, 0, 10), (-1, 0, 10), (0, 1, 10), (0, -1, 10),
                                 (1, 1, 14), (1, -1, 14), (-1, 1, 14), (-1, -1, 14)):
                nx, ny = x + dx, y + dy
                if solid_tile(nx, ny):
                    continue
                if dx and dy and (solid_tile(x + dx, y) or solid_tile(x, y + dy)):
                    continue
                nd = d + cost
                if nd < dist[ny * MAP_W + nx]:
                    dist[ny * MAP_W + nx] = nd
                    q.append((nx, ny))
        self.flow = dist

    def flow_dir(self, x, y):
        tx, ty = int(x // TS), int(y // TS)
        if not self.flow or not (0 <= tx < MAP_W and 0 <= ty < MAP_H):
            return None
        best, bx, by = self.flow[ty * MAP_W + tx], None, None
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nx, ny = tx + dx, ty + dy
            if solid_tile(nx, ny):
                continue
            if dx and dy and (solid_tile(tx + dx, ty) or solid_tile(tx, ty + dy)):
                continue
            v = self.flow[ny * MAP_W + nx]
            if v < best:
                best, bx, by = v, nx, ny
        if bx is None:
            return None
        gx, gy = (bx + .5) * TS - x, (by + .5) * TS - y
        d = math.hypot(gx, gy) or 1
        return gx / d, gy / d

    # ---------------------------------------------------------------- Ziele
    def targets(self):
        t = [("p", p) for p in self.players.values() if p["connected"] and p["state"] == "alive"]
        t += [("t", tu) for tu in self.turrets.values()]
        return t

    def nearest_target(self, x, y):
        best, bd = None, 1e18
        for kind, o in self.targets():
            d = (o["x"] - x) ** 2 + (o["y"] - y) ** 2
            if d < bd:
                best, bd = (kind, o), d
        return best, math.sqrt(bd)

    # ---------------------------------------------------------------- Schaden
    def hurt_player(self, p, dmg, src=None):
        if p["state"] != "alive":
            return
        if p["cls"] == "panzer" and self.now < p["buff_until"]:
            dmg *= .3
        p["hp"] -= dmg
        p["hurt_t"] = self.now
        self.ev(e="hurt", p=p["id"], x=int(p["x"]), y=int(p["y"]))
        if p["hp"] <= 0:
            p["hp"] = 0
            p["state"] = "down"
            p["bleed"] = 25.0
            p["revive"] = 0
            p["downs"] += 1
            p["firing"] = False
            self.ev(e="down", p=p["id"], name=p["name"], x=int(p["x"]), y=int(p["y"]))

    def damage_zombie(self, z, dmg, pid, ang=None, push=0, blood=True):
        if z["hp"] <= 0:
            return
        z["hp"] -= dmg
        if blood:
            z["flash"] = self.now
        owner = self.by_id(pid)
        if owner:
            owner["dmg"] += min(dmg, z["hp"] + dmg)
        if push and ang is not None and z["type"] not in ("brocken", "schlachter"):
            z["x"] += math.cos(ang) * push
            z["y"] += math.sin(ang) * push
            z["x"], z["y"] = collide(z["x"], z["y"], z["r"])
        if blood and z.get("blood_tick") != self.tick_no:
            z["blood_tick"] = self.tick_no
            self.ev(e="blood", x=int(z["x"]), y=int(z["y"]), a=round(ang if ang is not None else rng.random() * 6.28, 2),
                    n=3 if dmg < 40 else 7, g=1 if z["type"] == "platzer" else 0)
        if z["hp"] <= 0:
            self.kill_zombie(z, pid, ang)

    def kill_zombie(self, z, pid, ang):
        self.zombies.pop(z["id"], None)
        self.kills_total += 1
        info = ZOMBIES[z["type"]]
        p = self.by_id(pid)
        if p:
            p["kills"] += 1
            p["xp"] += info["xp"]
            p["cash"] += info["xp"] // 2 + 1
        self.ev(e="gib", x=int(z["x"]), y=int(z["y"]), t=z["type"], a=round(ang if ang is not None else rng.random() * 6.28, 2))
        if z["type"] in ("brocken", "schlachter"):
            self.ev(e="kill", p=pid, t=z["type"])
        if z["type"] == "platzer":
            self.explode(z["x"], z["y"], 115, 32, None, "acid")
        # Beute
        r = rng.random()
        kind = None
        if z["type"] in ("brocken", "schlachter"):
            kind = "ammo"
            self.drop("med", z["x"] + 20, z["y"])
        elif r < .075:
            kind = "ammo"
        elif r < .105:
            kind = "med"
        elif r < .13:
            kind = "cash"
        if kind:
            self.drop(kind, z["x"], z["y"])

    def drop(self, kind, x, y):
        pid = self.new_id()
        self.pickups[pid] = {"id": pid, "kind": kind, "x": x, "y": y, "until": self.now + 25}

    def explode(self, x, y, r, dmg, pid, kind):
        self.ev(e="boom", x=int(x), y=int(y), r=r, k=kind)
        if kind == "acid":
            for p in self.players.values():
                if p["connected"] and p["state"] == "alive":
                    d = math.hypot(p["x"] - x, p["y"] - y)
                    if d < r:
                        self.hurt_player(p, dmg * (1 - d / r * .5))
            return
        for z in list(self.zombies.values()):
            d = math.hypot(z["x"] - x, z["y"] - y)
            if d < r + z["r"]:
                a = math.atan2(z["y"] - y, z["x"] - x)
                self.damage_zombie(z, dmg * (1 - min(1, d / (r + z["r"])) * .5), pid, a, 26)

    def by_id(self, pid):
        if pid is None:
            return None
        for p in self.players.values():
            if p["id"] == pid:
                return p
        return None

    # ---------------------------------------------------------------- Schießen
    def trace(self, ox, oy, ang, w, dmg, pid, pierce):
        ca, sa = math.cos(ang), math.sin(ang)
        wd = wall_distance(ox, oy, ca, sa, w["range"])
        hits = []
        for z in self.zombies.values():
            fx, fy = z["x"] - ox, z["y"] - oy
            t = fx * ca + fy * sa
            if t < 0 or t > wd + z["r"]:
                continue
            perp2 = fx * fx + fy * fy - t * t
            rr = z["r"] * z["r"]
            if perp2 > rr:
                continue
            th = t - math.sqrt(rr - perp2)
            if th <= wd:
                hits.append((th, z))
        hits.sort(key=lambda h: h[0])
        end = wd
        for i, (th, z) in enumerate(hits[:pierce + 1]):
            self.damage_zombie(z, dmg * (.85 ** i), pid, ang, w["push"])
            end = th
        if len(hits) > pierce:
            pass
        else:
            end = wd
        return ox + ca * end, oy + sa * end

    def fire(self, p):
        wid = self.cur_weapon(p)
        w = WEAPONS[wid]
        c = CLASSES[p["cls"]]
        now = self.now
        p["firing"] = False
        if w.get("spin"):
            p["spin"] = min(1.0, p["spin"] + DT / .6) if p["fire"] else max(0.0, p["spin"] - DT / .4)
        if not p["fire"] or p["state"] != "alive" or now < p["reload_until"]:
            return
        if w.get("spin") and p["spin"] < 1:
            return
        ammo = p["ammo"].get(wid)
        if ammo is None:
            return
        if ammo[0] <= 0:
            self.start_reload(p)
            return
        rate = w["rate"] * (1.6 if p["cls"] == "sturm" and now < p["buff_until"] else 1)
        if now < p["next_shot"]:
            if w["kind"] == "flame":
                p["firing"] = True
            return
        p["next_shot"] = max(p["next_shot"] + 1 / rate, now) if now - p["next_shot"] < .1 else now + 1 / rate
        ammo[0] -= 1
        upg = PROFILES[p["name"]]["upg"].get(wid, 0)
        dmg = w["dmg"] * (1 + .12 * upg) * c["dmg"]
        ox, oy = p["x"] + math.cos(p["a"]) * 24, p["y"] + math.sin(p["a"]) * 24
        if solid_at(ox, oy):
            ox, oy = p["x"], p["y"]
        if w["kind"] == "hit":
            ends = []
            for _ in range(w["pellets"]):
                ang = p["a"] + rng.uniform(-w["spread"], w["spread"])
                ex, ey = self.trace(ox, oy, ang, w, dmg, p["id"], w["pierce"])
                ends.append([int(ex), int(ey)])
            self.ev(e="shot", p=p["id"], w=wid, x=int(ox), y=int(oy), to=ends)
        elif w["kind"] == "flame":
            p["firing"] = True
            for z in list(self.zombies.values()):
                dx, dy = z["x"] - p["x"], z["y"] - p["y"]
                d = math.hypot(dx, dy)
                if d > w["range"] + z["r"]:
                    continue
                da = (math.atan2(dy, dx) - p["a"] + math.pi) % (2 * math.pi) - math.pi
                if abs(da) < w["spread"] + z["r"] / max(d, 1) and los(p["x"], p["y"], z["x"], z["y"]):
                    z["burn_until"] = now + 3
                    z["burn_by"] = p["id"]
                    z["burn_dps"] = 16 * (1 + .12 * upg)
                    self.damage_zombie(z, dmg, p["id"], None, 0, blood=False)
        elif w["kind"] == "launch":
            pid = self.new_id()
            sp = 720
            self.projs[pid] = {"id": pid, "kind": "launch", "x": ox, "y": oy, "vx": math.cos(p["a"]) * sp,
                               "vy": math.sin(p["a"]) * sp, "owner": p["id"], "until": now + w["range"] / sp,
                               "dmg": dmg, "r": w["radius"]}
            self.ev(e="shot", p=p["id"], w=wid, x=int(ox), y=int(oy), to=[])
        if ammo[0] <= 0:
            self.start_reload(p)

    def start_reload(self, p):
        wid = self.cur_weapon(p)
        w = WEAPONS[wid]
        ammo = p["ammo"][wid]
        cap = self.mag_cap(p, wid)
        if self.now < p["reload_until"] or ammo[0] >= cap or (ammo[1] <= 0 and not w.get("infinite")):
            return
        mult = .8 if p["cls"] == "technik" else 1
        p["reload_until"] = self.now + w["reload"] * mult
        p["reload_total"] = w["reload"] * mult
        p["reload_w"] = wid
        self.ev(e="reload", p=p["id"])

    def finish_reload(self, p):
        wid = p.get("reload_w")
        if not wid or wid not in p["ammo"]:
            return
        ammo = p["ammo"][wid]
        cap = self.mag_cap(p, wid)
        need = cap - ammo[0]
        if WEAPONS[wid].get("infinite"):
            ammo[0] = cap
        else:
            take = min(need, ammo[1])
            ammo[0] += take
            ammo[1] -= take
        p["reload_w"] = None

    # ---------------------------------------------------------------- Fähigkeiten
    def ability(self, p):
        if p["state"] != "alive" or self.now < p["ab_ready"]:
            return
        c = CLASSES[p["cls"]]
        p["ab_ready"] = self.now + c["cd"]
        if p["cls"] == "sturm":
            p["buff_until"] = self.now + 8
        elif p["cls"] == "panzer":
            p["buff_until"] = self.now + 6
            for z in list(self.zombies.values()):
                d = math.hypot(z["x"] - p["x"], z["y"] - p["y"])
                if d < 175:
                    a = math.atan2(z["y"] - p["y"], z["x"] - p["x"])
                    z["x"] += math.cos(a) * 110 * (.3 if z["type"] in ("brocken", "schlachter") else 1)
                    z["y"] += math.sin(a) * 110 * (.3 if z["type"] in ("brocken", "schlachter") else 1)
                    z["x"], z["y"] = collide(z["x"], z["y"], z["r"])
                    z["stun_until"] = self.now + .8
                    self.damage_zombie(z, 70, p["id"], a, 0)
        elif p["cls"] == "sani":
            for q in self.players.values():
                if not q["connected"] or math.hypot(q["x"] - p["x"], q["y"] - p["y"]) > 330:
                    continue
                if q["state"] == "alive":
                    q["hp"] = min(q["maxhp"], q["hp"] + 60)
                elif q["state"] == "down":
                    self.revive(q, p)
        elif p["cls"] == "technik":
            for tid in [t["id"] for t in self.turrets.values() if t["owner"] == p["id"]]:
                self.turrets.pop(tid, None)
            tx, ty = collide(p["x"] + math.cos(p["a"]) * 44, p["y"] + math.sin(p["a"]) * 44, 18)
            tid = self.new_id()
            self.turrets[tid] = {"id": tid, "owner": p["id"], "x": tx, "y": ty, "a": p["a"], "hp": 320, "maxhp": 320,
                                 "until": self.now + 25, "next": 0}
        self.ev(e="ability", p=p["id"], c=p["cls"], x=int(p["x"]), y=int(p["y"]))

    def revive(self, q, by):
        q["state"] = "alive"
        q["hp"] = int(q["maxhp"] * .45)
        q["revive"] = 0
        by["revives"] += 1
        by["xp"] += 50
        self.ev(e="revive", p=q["id"], by=by["name"], name=q["name"])

    def grenade(self, p, tx, ty):
        if p["state"] != "alive" or p["gren"] <= 0:
            return
        p["gren"] -= 1
        d = min(460, math.hypot(tx - p["x"], ty - p["y"]))
        a = math.atan2(ty - p["y"], tx - p["x"])
        pid = self.new_id()
        self.projs[pid] = {"id": pid, "kind": "gren", "x": p["x"], "y": p["y"], "vx": math.cos(a) * d / .7,
                           "vy": math.sin(a) * d / .7, "owner": p["id"], "until": self.now + 1.1,
                           "stop": self.now + .7, "dmg": 170, "r": 150}
        self.ev(e="throw", p=p["id"])

    # ---------------------------------------------------------------- Takt
    def tick(self):
        self.tick_no += 1
        self.now += DT
        if self.phase == "over" and self.now >= self.over_until:
            self.phase = "lobby"
            for n in [n for n, p in self.players.items() if not p["connected"]]:
                self.players.pop(n)
            for p in self.players.values():
                p["ready"] = False
            self.lobby_dirty = True
        if self.phase == "lobby":
            conn = [p for p in self.players.values() if p["connected"]]
            if conn and all(p["ready"] for p in conn):
                self.start_match()
                self.lobby_dirty = True
        if self.phase != "running":
            return
        now = self.now
        connected = [p for p in self.players.values() if p["connected"]]
        if not connected:
            self.finish_match("Alle haben den Server verlassen.")
            return

        # Spieler
        for p in connected:
            c = CLASSES[p["cls"]]
            if p.get("reload_w") and now >= p["reload_until"]:
                self.finish_reload(p)
            if p["state"] == "alive":
                self.fire(p)
                if c["regen"]:
                    p["hp"] = min(p["maxhp"], p["hp"] + c["regen"] * DT)
                for q in connected:
                    if q is not p and q["cls"] == "sani" and q["state"] == "alive" and \
                            (q["x"] - p["x"]) ** 2 + (q["y"] - p["y"]) ** 2 < 220 ** 2:
                        p["hp"] = min(p["maxhp"], p["hp"] + 1.2 * DT)
                # Beute einsammeln
                for k in list(self.pickups.values()):
                    if (k["x"] - p["x"]) ** 2 + (k["y"] - p["y"]) ** 2 < 34 ** 2:
                        if self.collect(p, k):
                            self.pickups.pop(k["id"], None)
            elif p["state"] == "down":
                p["bleed"] -= DT
                helper = None
                for q in connected:
                    if q is not p and q["state"] == "alive" and (q["x"] - p["x"]) ** 2 + (q["y"] - p["y"]) ** 2 < 75 ** 2:
                        helper = q
                        break
                p["revive"] = p["revive"] + DT if helper else max(0, p["revive"] - DT * .5)
                if helper and p["revive"] >= 2.5:
                    self.revive(p, helper)
                elif p["bleed"] <= 0:
                    p["state"] = "dead"
                    self.ev(e="dead", p=p["id"], name=p["name"])
        if not any(p["state"] == "alive" for p in connected):
            self.finish_match("Alle Überlebenden sind gefallen.")
            return

        # Wellen
        if self.wave_state == "break":
            if now >= self.break_until:
                self.begin_wave()
        else:
            if self.spawn_queue and now >= self.next_spawn and len(self.zombies) < MAX_ALIVE_ZOMBIES:
                self.spawn(self.spawn_queue.pop())
                self.next_spawn = now + .42 / (1 + self.match_players * .18)
            if not self.spawn_queue and not self.zombies:
                self.end_wave()

        if self.tick_no % 5 == 0 or self.flow is None:
            self.compute_flow()

        self.update_zombies()
        self.update_projs()
        self.update_turrets()
        for k in list(self.pickups.values()):
            if now > k["until"]:
                self.pickups.pop(k["id"], None)

    def collect(self, p, k):
        if k["kind"] == "med":
            if p["hp"] >= p["maxhp"]:
                return False
            p["hp"] = min(p["maxhp"], p["hp"] + 40)
        elif k["kind"] == "ammo":
            mult = 1.5 if p["cls"] == "technik" else 1
            took = False
            for wid, ammo in p["ammo"].items():
                if WEAPONS[wid].get("infinite"):
                    continue
                cap = self.mag_cap(p, wid)
                maxr = cap * 6
                if ammo[1] < maxr:
                    ammo[1] = min(maxr, ammo[1] + int(cap * 1.4 * mult))
                    took = True
            if not took:
                return False
        elif k["kind"] == "cash":
            p["cash"] += 80
        self.ev(e="pick", p=p["id"], k=k["kind"], x=int(k["x"]), y=int(k["y"]))
        return True

    def spawn(self, ztype):
        info = ZOMBIES[ztype]
        alive = [p for p in self.players.values() if p["connected"] and p["state"] == "alive"]
        gates = [g for g in GATES if all(math.hypot((g[0] + .5) * TS - p["x"], (g[1] + .5) * TS - p["y"]) > 380 for p in alive)]
        gx, gy = rng.choice(gates or GATES)
        x, y = (gx + .5) * TS, (gy + .5) * TS
        # vom Rand ein Stück nach innen
        if gx == 0: x += TS
        if gx == MAP_W - 1: x -= TS
        if gy == 0: y += TS
        if gy == MAP_H - 1: y -= TS
        x += rng.uniform(-10, 10)
        y += rng.uniform(-10, 10)
        n = self.wave
        hp = info["hp"] * (1 + .07 * (n - 1))
        if ztype == "schlachter":
            hp *= .6 + .4 * self.match_players
        zid = self.new_id()
        self.zombies[zid] = {"id": zid, "type": ztype, "x": x, "y": y, "a": 0.0, "hp": hp, "maxhp": hp,
                             "r": info["r"], "speed": info["speed"] * min(1.3, 1 + .015 * (n - 1)) * rng.uniform(.9, 1.1),
                             "dmg": info["dmg"] * (1 + .04 * (n - 1)), "next_attack": 0, "flash": 0,
                             "burn_until": 0, "spit_next": self.now + rng.uniform(1, 3), "charge_until": 0,
                             "charge_next": self.now + 5, "stun_until": 0, "wob": rng.random() * 6}
        if rng.random() < .3:
            self.ev(e="groan", x=int(x), y=int(y), t=ztype)

    def update_zombies(self):
        now = self.now
        zs = list(self.zombies.values())
        # Raster für Abstoßung
        grid = {}
        for z in zs:
            grid.setdefault((int(z["x"] // 64), int(z["y"] // 64)), []).append(z)
        for z in zs:
            if z["id"] not in self.zombies:
                continue
            if z["burn_until"] > now:
                self.damage_zombie(z, z["burn_dps"] * DT, z.get("burn_by"), None, 0, blood=False)
                if z["id"] not in self.zombies:
                    continue
            if now < z["stun_until"]:
                continue
            tgt, dist = self.nearest_target(z["x"], z["y"])
            if not tgt:
                continue
            kind, o = tgt
            orad = 16 if kind == "p" else 18
            speed = z["speed"]
            vx = vy = 0.0
            direct = dist < 260 and los(z["x"], z["y"], o["x"], o["y"])
            if direct:
                vx, vy = (o["x"] - z["x"]) / (dist or 1), (o["y"] - z["y"]) / (dist or 1)
            else:
                fd = self.flow_dir(z["x"], z["y"])
                if fd:
                    vx, vy = fd
                else:
                    vx, vy = (o["x"] - z["x"]) / (dist or 1), (o["y"] - z["y"]) / (dist or 1)
            t = z["type"]
            if t == "spucker" and dist < 330 and direct:
                if dist > 220:
                    pass
                elif dist < 180:
                    vx, vy = -vx, -vy
                else:
                    vx = vy = 0
                if now >= z["spit_next"]:
                    z["spit_next"] = now + 2.4
                    a = math.atan2(o["y"] - z["y"], o["x"] - z["x"])
                    pid = self.new_id()
                    self.projs[pid] = {"id": pid, "kind": "acid", "x": z["x"], "y": z["y"], "vx": math.cos(a) * 330,
                                       "vy": math.sin(a) * 330, "owner": None, "until": now + 1.6, "dmg": z["dmg"] + 6}
                    self.ev(e="spit", x=int(z["x"]), y=int(z["y"]))
            if t == "schlachter":
                if now < z["charge_until"]:
                    speed *= 4.2
                    vx, vy = z["cvx"], z["cvy"]
                elif now >= z["charge_next"] and direct and 120 < dist < 520:
                    z["charge_until"] = now + .9
                    z["charge_next"] = now + 6.5
                    z["cvx"], z["cvy"] = vx, vy
                    self.ev(e="roar", x=int(z["x"]), y=int(z["y"]))
            if t == "platzer" and dist < z["r"] + orad + 14 and kind == "p":
                self.damage_zombie(z, 9999, None, None, 0)
                continue
            # Abstoßung
            sx = sy = 0.0
            cx, cy = int(z["x"] // 64), int(z["y"] // 64)
            for gx in (cx - 1, cx, cx + 1):
                for gy in (cy - 1, cy, cy + 1):
                    for o2 in grid.get((gx, gy), ()):
                        if o2 is z:
                            continue
                        dx, dy = z["x"] - o2["x"], z["y"] - o2["y"]
                        md = z["r"] + o2["r"]
                        d2 = dx * dx + dy * dy
                        if d2 < md * md and d2 > 1e-4:
                            d = math.sqrt(d2)
                            f = (md - d) / md
                            sx += dx / d * f
                            sy += dy / d * f
            vx += sx * 1.6
            vy += sy * 1.6
            # Angriff
            reach = z["r"] + orad + 5
            if dist < reach:
                vx *= .15
                vy *= .15
                if now >= z["next_attack"]:
                    z["next_attack"] = now + ZOMBIES[t]["cd"]
                    z["atk"] = now
                    if kind == "p":
                        self.hurt_player(o, z["dmg"])
                        self.ev(e="bite", x=int(o["x"]), y=int(o["y"]), a=round(math.atan2(o["y"] - z["y"], o["x"] - z["x"]), 2))
                    else:
                        o["hp"] -= z["dmg"]
            z["x"], z["y"] = collide(z["x"] + vx * speed * DT, z["y"] + vy * speed * DT, z["r"])
            if dist > 1:
                z["a"] = math.atan2(o["y"] - z["y"], o["x"] - z["x"]) if direct else math.atan2(vy, vx)

    def update_projs(self):
        now = self.now
        for pr in list(self.projs.values()):
            k = pr["kind"]
            if k == "gren" and now >= pr["stop"]:
                pr["vx"] = pr["vy"] = 0
            nx, ny = pr["x"] + pr["vx"] * DT, pr["y"] + pr["vy"] * DT
            hit_wall = solid_at(nx, ny)
            if hit_wall:
                if k == "gren":
                    pr["vx"] *= -.4
                    pr["vy"] *= -.4
                    nx, ny = pr["x"], pr["y"]
            pr["x"], pr["y"] = nx, ny
            if k == "acid":
                done = hit_wall or now >= pr["until"]
                for p in self.players.values():
                    if p["connected"] and p["state"] == "alive" and (p["x"] - nx) ** 2 + (p["y"] - ny) ** 2 < 20 ** 2:
                        self.hurt_player(p, pr["dmg"])
                        done = True
                        break
                if done:
                    self.ev(e="splash", x=int(nx), y=int(ny))
                    self.projs.pop(pr["id"], None)
            elif k == "launch":
                hit = hit_wall or now >= pr["until"] or any(
                    (z["x"] - nx) ** 2 + (z["y"] - ny) ** 2 < (z["r"] + 6) ** 2 for z in self.zombies.values())
                if hit:
                    self.projs.pop(pr["id"], None)
                    self.explode(nx, ny, pr["r"], pr["dmg"], pr["owner"], "frag")
            elif k == "gren" and now >= pr["until"]:
                self.projs.pop(pr["id"], None)
                self.explode(nx, ny, pr["r"], pr["dmg"], pr["owner"], "frag")

    def update_turrets(self):
        now = self.now
        for t in list(self.turrets.values()):
            if now >= t["until"] or t["hp"] <= 0:
                self.turrets.pop(t["id"], None)
                self.ev(e="boom", x=int(t["x"]), y=int(t["y"]), r=60, k="small")
                continue
            best, bd = None, 540
            for z in self.zombies.values():
                d = math.hypot(z["x"] - t["x"], z["y"] - t["y"])
                if d < bd and los(t["x"], t["y"], z["x"], z["y"]):
                    best, bd = z, d
            if not best:
                continue
            t["a"] = math.atan2(best["y"] - t["y"], best["x"] - t["x"])
            if now >= t["next"]:
                t["next"] = now + 1 / 7
                w = {"range": 560, "push": 6}
                ox, oy = t["x"] + math.cos(t["a"]) * 20, t["y"] + math.sin(t["a"]) * 20
                ex, ey = self.trace(ox, oy, t["a"] + rng.uniform(-.04, .04), w, 17, t["owner"], 0)
                self.ev(e="shot", p=t["owner"], w="turm", x=int(ox), y=int(oy), to=[[int(ex), int(ey)]])

    # ---------------------------------------------------------------- Ausgabe
    def snapshot(self):
        now = self.now
        ps = []
        for p in self.players.values():
            if not p["ammo"]:
                continue
            wid = self.cur_weapon(p)
            am = p["ammo"].get(wid, [0, 0])
            ps.append({
                "id": p["id"], "n": p["name"], "c": p["cls"], "x": round(p["x"], 1), "y": round(p["y"], 1),
                "a": round(p["a"], 3), "hp": int(p["hp"]), "mhp": p["maxhp"], "s": p["state"], "w": wid,
                "lo": self.loadout(p), "f": 1 if (p["firing"] or (p["fire"] and WEAPONS[wid].get("spin") and p["state"] == "alive")) else 0,
                "am": am[0], "res": -1 if WEAPONS[wid].get("infinite") else am[1], "cap": self.mag_cap(p, wid),
                "rl": round(max(0, p["reload_until"] - now), 2) if p.get("reload_w") else 0,
                "rlt": round(p.get("reload_total", 1), 2), "ab": round(max(0, p["ab_ready"] - now), 1),
                "bf": round(max(0, p["buff_until"] - now), 1), "rv": round(p["revive"], 2), "bl": round(p["bleed"], 1),
                "g": p["gren"], "k": p["kills"], "xp": p["xp"], "$": p["cash"], "tp": p["tp"], "on": p["connected"],
                "sp": round(p["spin"], 2), "dmg": int(p["dmg"]),
            })
        zs = [[z["id"], ZTYPES.index(z["type"]), int(z["x"]), int(z["y"]), round(z["a"], 2),
               round(max(0, z["hp"]) / z["maxhp"], 2),
               (1 if z["burn_until"] > now else 0) | (2 if now - z["flash"] < .08 else 0) | (4 if now - z.get("atk", -9) < .25 else 0)
               | (8 if now < z["charge_until"] else 0)]
              for z in self.zombies.values()]
        prs = [[pr["id"], pr["kind"], int(pr["x"]), int(pr["y"])] for pr in self.projs.values()]
        pk = [[k["id"], k["kind"], int(k["x"]), int(k["y"]), round(k["until"] - now, 1)] for k in self.pickups.values()]
        tu = [[t["id"], int(t["x"]), int(t["y"]), round(t["a"], 2), round(t["hp"] / t["maxhp"], 2),
               round(t["until"] - now, 1), t["owner"]] for t in self.turrets.values()]
        ev, self.events = self.events, []
        return {"t": "snap", "tick": self.tick_no, "ph": self.phase, "wave": self.wave, "ws": self.wave_state,
                "brk": round(max(0, self.break_until - now), 1) if self.wave_state == "break" else 0,
                "left": len(self.spawn_queue) + len(self.zombies), "p": ps, "z": zs, "pr": prs, "pk": pk, "tu": tu,
                "ev": ev}

    def lobby_state(self):
        return {"t": "lobby", "ph": self.phase,
                "players": [{"name": n, "cls": p["cls"], "primary": p["primary"], "ready": p["ready"],
                             "level": level_of(PROFILES[n]["xp"]), "on": p["connected"]}
                            for n, p in self.players.items() if p["connected"]],
                "results": self.results if self.phase in ("over", "lobby") else None,
                "over_left": round(max(0, self.over_until - self.now), 1) if self.phase == "over" else 0,
                "wave": self.wave}


G = Game()
CLIENTS = {}   # writer -> name


# =============================================================== WebSocket
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def ws_frame(payload: bytes, opcode=1):
    n = len(payload)
    head = bytes([0x80 | opcode])
    if n < 126:
        head += bytes([n])
    elif n < 65536:
        head += bytes([126]) + struct.pack("!H", n)
    else:
        head += bytes([127]) + struct.pack("!Q", n)
    return head + payload


async def ws_recv(reader):
    h = await reader.readexactly(2)
    op = h[0] & 0x0F
    masked = h[1] & 0x80
    n = h[1] & 0x7F
    if n == 126:
        n = struct.unpack("!H", await reader.readexactly(2))[0]
    elif n == 127:
        n = struct.unpack("!Q", await reader.readexactly(8))[0]
    if n > 65536:
        raise ConnectionError("Nachricht zu groß")
    mask = await reader.readexactly(4) if masked else None
    data = await reader.readexactly(n)
    if mask:
        data = bytes(b ^ mask[i & 3] for i, b in enumerate(data))
    return op, data


def send(writer, obj):
    try:
        if writer.transport.get_write_buffer_size() > 2_000_000:
            return  # Client hängt hinterher - Bild auslassen
        writer.write(ws_frame(json.dumps(obj, separators=(",", ":")).encode()))
    except Exception:
        pass


def send_raw(writer, frame):
    try:
        if writer.transport.get_write_buffer_size() > 2_000_000:
            return
        writer.write(frame)
    except Exception:
        pass


def handle_msg(writer, msg):
    t = msg.get("t")
    name = CLIENTS.get(writer)
    if t == "hello":
        nm = str(msg.get("name", "")).strip()[:16]
        tok = str(msg.get("token", ""))
        if not nm:
            return send(writer, {"t": "error", "msg": "Name fehlt."})
        if nm in PROFILES:
            if PROFILES[nm]["token"] != hash_token(tok):
                return send(writer, {"t": "error", "msg": "Dieser Name gehört schon jemandem."})
        else:
            tok = secrets.token_hex(16)
            PROFILES[nm] = {"token": hash_token(tok), "xp": 0, "cash": 0, "owned": ["pistole", "mp"], "upg": {},
                            "best_wave": 0, "kills": 0, "games": 0, "cls": "sturm", "primary": "mp"}
            save_profiles()
        for w, n2 in list(CLIENTS.items()):
            if n2 == nm and w is not writer:
                send(w, {"t": "error", "msg": "Du hast dich woanders angemeldet."})
                CLIENTS.pop(w, None)
                try:
                    w.close()
                except Exception:
                    pass
        if nm not in G.players and len([p for p in G.players.values() if p["connected"]]) >= MAX_PLAYERS:
            return send(writer, {"t": "error", "msg": "Server voll (8 Spieler)."})
        CLIENTS[writer] = nm
        if nm in G.players:
            G.players[nm]["connected"] = True
            G.players[nm]["tp"] += 1
        else:
            p = G.make_player(nm)
            G.players[nm] = p
            if G.phase == "running":
                # Mitten in der Partie: ab der nächsten Welle dabei
                G.reset_player_for_match(p, len(G.players))
                p["state"] = "dead"
        G.ev(e="msg", text=f"{nm} ist da.")
        G.lobby_dirty = True
        send(writer, {"t": "welcome", "id": G.players[nm]["id"], "token": tok, "profile": public_profile(nm),
                      "map": {"w": MAP_W, "h": MAP_H, "ts": TS, "rows": MAP_ROWS, "cars": CARS},
                      "classes": CLASSES, "weapons": WEAPONS, "zombies": {k: {"name": v["name"], "r": v["r"]} for k, v in ZOMBIES.items()},
                      "ztypes": ZTYPES, "max_upg": MAX_UPGRADE, "tick": TICK})
        return
    if not name or name not in G.players:
        return
    p = G.players[name]
    pr = PROFILES[name]
    if t == "in":
        # Eingaben: Position kommt vom Client (Bewegung fühlt sich so sofort an), der Server prüft sie.
        try:
            x, y, a = float(msg["x"]), float(msg["y"]), float(msg["a"])
        except (KeyError, TypeError, ValueError):
            return
        p["a"] = a
        p["fire"] = bool(msg.get("f"))
        if G.phase != "running" or int(msg.get("tp", -1)) != p["tp"]:
            return
        if p["state"] == "alive":
            c = CLASSES[p["cls"]]
            el = max(DT, G.now - p["last_t"]) if p["last_t"] else DT
            maxd = c["speed"] * 1.35 * el * 1.4 + 24
            d = math.hypot(x - p["x"], y - p["y"])
            nx, ny = collide(x, y, 16)
            if d <= maxd and abs(nx - x) < 3 and abs(ny - y) < 3:
                p["x"], p["y"] = x, y
            elif d > maxd * 3:
                p["tp"] += 1   # Client korrigieren
            else:
                f = maxd / d if d > maxd else 1
                p["x"], p["y"] = collide(p["x"] + (x - p["x"]) * f, p["y"] + (y - p["y"]) * f, 16)
        elif p["state"] == "down":
            # Gefallene können langsam kriechen
            d = math.hypot(x - p["x"], y - p["y"])
            lim = 45 * max(DT, G.now - p["last_t"]) + 4
            if d > 0:
                f = min(1, lim / d)
                p["x"], p["y"] = collide(p["x"] + (x - p["x"]) * f, p["y"] + (y - p["y"]) * f, 16)
        p["last_t"] = G.now
        return
    if t == "act":
        k = msg.get("k")
        if G.phase != "running":
            return
        if k == "reload" and p["state"] == "alive":
            G.start_reload(p)
        elif k == "switch" and p["state"] == "alive":
            lo = G.loadout(p)
            p["cur"] = int(msg.get("i", (p["cur"] + 1))) % len(lo)
            p["reload_until"] = 0
            p["reload_w"] = None
            p["next_shot"] = G.now + .25
            p["spin"] = 0
        elif k == "ability":
            G.ability(p)
        elif k == "gren":
            try:
                G.grenade(p, float(msg["x"]), float(msg["y"]))
            except (KeyError, TypeError, ValueError):
                pass
        return
    if t == "chat":
        text = str(msg.get("text", "")).strip()[:160]
        if text:
            G.ev(e="chat", name=name, text=text)
            if G.phase != "running":
                for w in CLIENTS:
                    send(w, {"t": "chat", "name": name, "text": text})
        return
    if G.phase == "running" and t in ("setup", "buy", "upgrade"):
        return send(writer, {"t": "error", "msg": "Nicht während der Partie."})
    if t == "setup":
        c = msg.get("cls")
        w = msg.get("primary")
        if c in CLASSES:
            p["cls"] = pr["cls"] = c
        if w in pr["owned"]:
            p["primary"] = pr["primary"] = w
        if "ready" in msg:
            p["ready"] = bool(msg["ready"])
        save_profiles()
        G.lobby_dirty = True
        send(writer, {"t": "profile", "profile": public_profile(name)})
        return
    if t == "buy":
        w = msg.get("w")
        if w not in WEAPONS or w in pr["owned"]:
            return
        wd = WEAPONS[w]
        if level_of(pr["xp"]) < wd["lvl"]:
            return send(writer, {"t": "error", "msg": f"Erst ab Level {wd['lvl']}."})
        if pr["cash"] < wd["price"]:
            return send(writer, {"t": "error", "msg": "Zu wenig Geld."})
        pr["cash"] -= wd["price"]
        pr["owned"].append(w)
        p["primary"] = pr["primary"] = w
        save_profiles()
        G.lobby_dirty = True
        send(writer, {"t": "profile", "profile": public_profile(name), "sfx": "buy"})
        return
    if t == "upgrade":
        w = msg.get("w")
        if w not in pr["owned"]:
            return
        lvl = pr["upg"].get(w, 0)
        if lvl >= MAX_UPGRADE:
            return
        cost = upgrade_cost(w, lvl)
        if pr["cash"] < cost:
            return send(writer, {"t": "error", "msg": "Zu wenig Geld."})
        pr["cash"] -= cost
        pr["upg"][w] = lvl + 1
        save_profiles()
        send(writer, {"t": "profile", "profile": public_profile(name), "sfx": "buy"})
        return
    if t == "start":
        if G.phase == "lobby":
            G.start_match()
            G.lobby_dirty = True
        return


def upgrade_cost(w, lvl):
    base = WEAPONS[w].get("upg") or WEAPONS[w]["price"] * .45
    return int(round(base * (lvl + 1) / 50) * 50)


for _w in WEAPONS:
    WEAPONS[_w]["upg_costs"] = [upgrade_cost(_w, i) for i in range(MAX_UPGRADE)]


def disconnect(writer):
    name = CLIENTS.pop(writer, None)
    if name and name in G.players:
        p = G.players[name]
        p["connected"] = False
        p["fire"] = False
        p["ready"] = False
        if G.phase != "running":
            G.players.pop(name, None)
        G.ev(e="msg", text=f"{name} ist weg.")
        G.lobby_dirty = True


# =============================================================== HTTP + Server
async def serve_static(writer, path):
    rel = "index.html" if path in ("/", "") else path[len("/static/"):] if path.startswith("/static/") else None
    full = os.path.realpath(os.path.join(STATIC, rel)) if rel else None
    if not full or not full.startswith(os.path.realpath(STATIC) + os.sep) or not os.path.isfile(full):
        writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot found")
        return
    with open(full, "rb") as f:
        body = f.read()
    ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
    if ctype.startswith("text/") or ctype.endswith("javascript"):
        ctype += "; charset=utf-8"
    writer.write(f"HTTP/1.1 200 OK\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n"
                 f"Cache-Control: no-cache\r\nConnection: close\r\n\r\n".encode() + body)


async def handle_conn(reader, writer):
    try:
        req = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)
    except Exception:
        writer.close()
        return
    lines = req.decode("latin1").split("\r\n")
    try:
        method, path, _ = lines[0].split(" ", 2)
    except ValueError:
        writer.close()
        return
    headers = {}
    for l in lines[1:]:
        if ":" in l:
            k, v = l.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    path = path.split("?")[0]
    if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
        key = headers.get("sec-websocket-key", "")
        acc = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
        writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      f"Sec-WebSocket-Accept: {acc}\r\n\r\n").encode())
        sock = writer.get_extra_info("socket")
        if sock:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        try:
            while True:
                op, data = await ws_recv(reader)
                if op == 8:
                    break
                if op == 9:
                    writer.write(ws_frame(data, 10))
                    continue
                if op != 1:
                    continue
                try:
                    msg = json.loads(data)
                except ValueError:
                    continue
                if isinstance(msg, dict):
                    handle_msg(writer, msg)
        except (asyncio.IncompleteReadError, ConnectionError, OSError):
            pass
        finally:
            disconnect(writer)
            try:
                writer.close()
            except Exception:
                pass
        return
    await serve_static(writer, path)
    try:
        await writer.drain()
    finally:
        writer.close()


async def game_loop():
    nxt = time.perf_counter()
    lobby_t = 0
    while True:
        try:
            G.tick()
            if G.phase == "running":
                frame = ws_frame(json.dumps(G.snapshot(), separators=(",", ":")).encode())
                for w in list(CLIENTS):
                    send_raw(w, frame)
            else:
                G.events = []   # Lobby-Chat geht direkt raus
            lobby_t += 1
            if G.lobby_dirty or lobby_t % (TICK // 2) == 0:
                G.lobby_dirty = False
                ls = G.lobby_state()
                for w in list(CLIENTS):
                    send(w, ls)
        except Exception as e:  # ein Fehler darf nicht den ganzen Server stoppen
            import traceback
            traceback.print_exc()
        nxt += DT
        delay = nxt - time.perf_counter()
        if delay < -0.5:
            nxt = time.perf_counter()
        await asyncio.sleep(max(0, delay))


def local_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


async def main(port):
    server = await asyncio.start_server(handle_conn, "0.0.0.0", port)
    asyncio.create_task(game_loop())
    print(f"🧟 Blutnacht läuft!\n   Lokal:     http://localhost:{port}\n   Im Netz:   http://{local_ip()}:{port}\n"
          f"   Fortschritt: {PROFILE_FILE}\n   Beenden mit Strg+C")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8082
    try:
        asyncio.run(main(port))
    except KeyboardInterrupt:
        print("\nDie Sonne geht auf. Server beendet.")
