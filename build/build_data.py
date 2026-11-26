"""把三个模组研究工程里的正文和游戏数据整理成静态站用的 JSON 分片。

输出到 web/public/data/：
  index.json      地块索引（地图、列表共用）与各类目录
  search.json     全部条目的名称，供搜索
  t/<kind>/<nn>.json  正文分片，按编号哈希分到 64 片，打开条目时才加载
"""
import glob
import json
import os
import shutil
import re
from collections import defaultdict

import yaml

import game_loc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODS = os.path.dirname(ROOT)
LOC_DIR = f"{MODS}/eu5-locations/research/content/entries"
CHAR_DIR = f"{MODS}/eu5-characters/research"
HIST_DIR = f"{MODS}/eu5-history-entries/research"
SETUP = f"{HIST_DIR}/runs/game2/main_menu/setup/1337/10_countries.txt"
OUT = f"{ROOT}/web/public/data"
# 正文分片数：点一个地块要下载它所在的分片，分片越小点击越快；目标每片约 40 KB（压缩后十几 KB）。
# 前端从 index.json 的 tshards 读取，build_pages.py 也读同一份
TSHARDS = {"location": 1024, "character": 256, "country": 128, "culture": 128}
TSHARDS_DEFAULT = 64


def shard(i, kind):
    """FNV-1a 32 位，前端用同一算法找分片。"""
    h = 0x811C9DC5
    for b in i.encode():
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h % TSHARDS.get(kind, TSHARDS_DEFAULT)


def zh(d):
    return d.get("zh") or d.get("zh-CN") or ""


def split_pair(s):
    """游戏字段常写成 "English / 中文"。"""
    if not s:
        return None
    a, _, b = s.partition(" / ")
    return {"en": a.strip(), "zh": (b or a).strip()}


def load_yaml(f):
    with open(f, encoding="utf-8") as fh:
        return yaml.load(fh, Loader=yaml.CSafeLoader)


def parse_owners():
    txt = re.sub(r"#.*", "", open(SETUP, encoding="utf-8-sig").read())
    toks = re.findall(r'[{}=]|"[^"]*"|[^\s{}=]+', txt)
    pos = 0

    def block():
        nonlocal pos
        out = []
        while pos < len(toks):
            t = toks[pos]
            if t == "}":
                pos += 1
                return out
            if pos + 1 < len(toks) and toks[pos + 1] == "=":
                pos += 2
                if toks[pos] == "{":
                    pos += 1
                    out.append((t, block()))
                else:
                    out.append((t, toks[pos]))
                    pos += 1
            elif t == "{":
                pos += 1
                out.append((None, block()))
            else:
                out.append((None, t))
                pos += 1
        return out

    tree = block()
    countries = dict(dict(tree)["countries"])["countries"]
    owner = {}
    for tag, body in countries:
        if not isinstance(body, list):
            continue
        for k, v in body:
            if k == "country_name":
                NAME_OVERRIDE[tag] = v.strip('"')
            if k and k.startswith("own") and isinstance(v, list):
                for _, loc in v:
                    owner[loc] = tag
    return owner


class Table:
    """字符串 → 序号，地图按序号上色。"""

    def __init__(self):
        self.ids, self.idx = [], {}

    def get(self, key):
        if key is None:
            return -1
        if key not in self.idx:
            self.idx[key] = len(self.ids)
            self.ids.append(key)
        return self.idx[key]


LOCALE = f"{HIST_DIR}/runs/game2/main_menu/localization"


def game_names(keys):
    """从游戏本地化文件里取属性值（地形、气候、物产……）的显示名。"""
    out = {k: {} for k in keys}
    pat = re.compile(r'^\s+([\w.]+):\d*\s+"(.*)"')
    for lang, sub in (("en", "english"), ("zh", "simp_chinese")):
        for f in glob.glob(f"{LOCALE}/{sub}/**/*.yml", recursive=True):
            for line in open(f, encoding="utf-8-sig"):
                m = pat.match(line)
                if m and m.group(1) in out and lang not in out[m.group(1)]:
                    out[m.group(1)][lang] = re.sub(r"[#$@\[\]]", "", m.group(2)).strip()
    return out


GAME = game_loc.load()
# 开局文件里用 country_name 改过显示名的国家（如 CHI 显示为“元”，JAP 显示为“足利”）
NAME_OVERRIDE = {}
RENAMED = defaultdict(int)


def game_name(key, fallback, kind):
    """名称以游戏本地化为准；游戏里没有这个键（或引用展不开）才用模组里的写法。"""
    out = dict(fallback)
    for lang in ("en", "zh"):
        v = game_loc.resolve(GAME, key, lang)
        if v and "$" not in v:
            v = v.strip()
            if v != out.get(lang):
                RENAMED[kind] += 1
            out[lang] = v
    return out


def facts(kind, g):
    """列表模式要用的几列关键字段，只放编号和数字，显示名在前端查。"""
    ref = lambda o: (o or {}).get("id")
    first = lambda xs: (xs or [None])[0]
    if kind == "country":
        return {"capital": ref(g.get("capital")), "culture": ref(g.get("culture")), "religion": ref(g.get("religion")),
                "overlord": (g.get("overlord") or "").split(" ")[0] or None, "n": g.get("locations")}
    if kind == "culture":
        return {"language": (g.get("language") or {}).get("en"), "group": first(g.get("culture_groups")), "pop": g.get("population_1337")}
    if kind == "religion":
        return {"group": ref(g.get("group")), "n": g.get("countries_1337")}
    if kind == "dynasty":
        tags = [c.split(" ")[0] for c in g.get("countries") or []]
        return {"home": ref(g.get("home")), "country": first(tags), "countries": tags, "n": g.get("members_in_game")}
    if kind == "holy_site":
        return {"location": ref(g.get("location")), "type": g.get("type"), "religion": ref(first(g.get("religions"))), "n": g.get("importance")}
    if kind in ("god", "religious_aspect", "religious_school"):
        rels = [ref(r) for r in g.get("religions") or []] or ([ref(g.get("religion"))] if g.get("religion") else [])
        return {"religion": first(rels), "religions": rels}
    if kind == "language":
        return {"n": len(g.get("cultures") or [])}
    if kind == "language_family":
        return {"n": len(g.get("languages") or []), "languages": g.get("languages") or []}
    if kind == "chivalric_order":
        return {"countries": [c.split(" ")[0] for c in g.get("countries") or []]}
    if kind == "culture_group":
        return {"n": g.get("cultures")}
    if kind == "religion_group":
        return {"n": g.get("religions")}
    return {}


def main():
    os.makedirs(OUT, exist_ok=True)
    shards = defaultdict(lambda: defaultdict(dict))  # kind -> shard -> id -> body
    search = []

    owners = parse_owners()

    # ---------- 历史词条 ----------
    game = {}
    for line in open(f"{HIST_DIR}/data/entities.jsonl", encoding="utf-8"):
        d = json.loads(line)
        game[(d["kind"], d["id"])] = d
    entries = defaultdict(list)
    names = {}  # (kind,id) -> {en,zh}
    for f in sorted(glob.glob(f"{HIST_DIR}/out/*/*.yaml")):
        d = load_yaml(f)
        kind, eid = d["kind"], d["id"]
        g = game.get((kind, eid), {})
        if not d.get("texts"):
            continue
        key = NAME_OVERRIDE.get(eid, eid) if kind == "country" else eid
        name = game_name(key, {"en": d["name"]["en"], "zh": zh(d["name"])}, kind)
        names[(kind, eid)] = name
        entries[kind].append([eid, name["en"], name["zh"], facts(kind, g.get("game") or {})])
        shards[kind][shard(eid, kind)][eid] = {
            "name": name,
            "texts": {"en": d["texts"].get("en", ""), "zh": zh(d["texts"])},
            "sources": d.get("sources") or [],
            "game": g.get("game") or {},
        }
        search.append([kind, eid, name["en"], name["zh"]])

    # ---------- 地块 ----------
    files = sorted(glob.glob(f"{LOC_DIR}/*/*.yaml"), key=lambda p: os.path.basename(p))
    t_owner, t_cult, t_rel = Table(), Table(), Table()
    t_topo, t_veg, t_clim, t_raw, t_cat = Table(), Table(), Table(), Table(), Table()
    t_where = Table()
    locs = []
    loc_by_name = {}
    for f in files:
        d = load_yaml(f)
        lid = d["id"]
        a = d.get("attributes") or {}
        lat, lon = d["coords"]
        where = (d["where"]["en"], zh(d["where"]))
        o = owners.get(lid)
        nm = game_name(lid, {"en": d["names"]["en"], "zh": zh(d["names"])}, "location")
        locs.append([
            lid, nm["en"], nm["zh"], t_cat.get(d["category"]),
            round(lon, 3), round(lat, 3), t_owner.get(o), t_cult.get(a.get("culture")),
            t_rel.get(a.get("religion")), t_topo.get(a.get("topography")),
            t_veg.get(a.get("vegetation")), t_clim.get(a.get("climate")),
            t_raw.get(a.get("raw_material")), t_where.get(where),
            1 if a.get("natural_harbor_suitability") else 0,
        ])
        loc_by_name.setdefault(d["names"]["en"], lid)
        loc_by_name.setdefault(nm["en"], lid)
        shards["location"][shard(lid, "location")][lid] = {
            "texts": {"en": d["texts"].get("en", ""), "zh": zh(d["texts"])},
            "sources": d.get("sources") or [],
        }
        search.append(["location", lid, nm["en"], nm["zh"]])

    def named(kind, ids):
        out = []
        for i in ids:
            n = names.get((kind, i)) or {"en": i, "zh": i}
            out.append([i, n["en"], n["zh"]])
        return out

    # ---------- 人物 ----------
    cgame = {}
    for line in open(f"{CHAR_DIR}/data/characters.jsonl", encoding="utf-8"):
        d = json.loads(line)
        cgame[d["id"]] = d
    chars = []
    for f in sorted(glob.glob(f"{CHAR_DIR}/out/*.yaml")):
        d = load_yaml(f)
        if not d.get("texts") or not d.get("name"):
            continue
        cid = d["id"]
        g = (cgame.get(cid) or {}).get("game") or {}
        tag = (g.get("country") or "").split(" ")[0] or None
        bp = split_pair(g.get("birth_place"))
        birth = loc_by_name.get(bp["en"]) if bp else None
        name = {"en": d["name"]["en"], "zh": zh(d["name"])}
        chars.append([cid, name["en"], name["zh"], tag, str(d.get("life") or ""), birth,
                      split_pair(g.get("dynasty")), split_pair(g.get("culture")), split_pair(g.get("religion"))])
        shards["character"][shard(cid, "character")][cid] = {
            "name": name,
            "life": str(d["life"]) if d.get("life") is not None else None,
            "texts": {"en": d["texts"].get("en", ""), "zh": zh(d["texts"])},
            "sources": d.get("sources") or [],
            "wikidata": d.get("wikidata"),
            "game": {k: g.get(k) for k in ("dynasty", "culture", "religion", "born", "died", "birth_place", "country", "nickname") if g.get(k)},
            "birth": birth,
        }
        search.append(["character", cid, name["en"], name["zh"]])

    capitals, holy_at = defaultdict(list), defaultdict(list)
    for (kind, eid), g in game.items():
        gg = g.get("game") or {}
        if kind == "country" and (gg.get("capital") or {}).get("id") and (kind, eid) in names:
            capitals[gg["capital"]["id"]].append(eid)
        if kind == "holy_site" and (gg.get("location") or {}).get("id") and (kind, eid) in names:
            holy_at[gg["location"]["id"]].append(eid)

    # 人物图层按国家展示，把同一国家的人物正文打成一个文件，点开国家时一次取完
    by_tag = defaultdict(dict)
    for ss in shards["character"].values():
        for cid, b in ss.items():
            tag = (b["game"].get("country") or "").split(" ")[0]
            if tag:
                by_tag[tag][cid] = b
    os.makedirs(f"{OUT}/t/chars_by_country", exist_ok=True)
    for tag, bs in by_tag.items():
        with open(f"{OUT}/t/chars_by_country/{tag}.json", "w", encoding="utf-8") as fh:
            json.dump(bs, fh, ensure_ascii=False, separators=(",", ":"))

    index = {
        "kinds": {k: len(v) for k, v in entries.items()} | {"location": len(locs), "character": len(chars)},
        "locs": locs,
        "tables": {
            "category": t_cat.ids,
            "owner": named("country", t_owner.ids),
            "culture": named("culture", t_cult.ids),
            "religion": named("religion", t_rel.ids),
            "topography": t_topo.ids,
            "vegetation": t_veg.ids,
            "climate": t_clim.ids,
            "raw_material": t_raw.ids,
            "where": t_where.ids,
        },
        "religion_group": {r: (game.get(("religion", r), {}).get("game") or {}).get("group", {}).get("id") for r in t_rel.ids},
        "culture_group": {c: ((game.get(("culture", c), {}).get("game") or {}).get("culture_groups") or [None])[0] for c in t_cult.ids},
        "overlord": {t: ((game.get(("country", t), {}).get("game") or {}).get("overlord") or "").split(" ")[0] or None for t in t_owner.ids},
        "attr_names": game_names(set(t_topo.ids + t_veg.ids + t_clim.ids + t_raw.ids + t_cat.ids)),
        "capitals": capitals,
        "holyAt": holy_at,
        "entries": entries,
        "chars": chars,
        "tshards": {k: TSHARDS.get(k, TSHARDS_DEFAULT) for k in shards},
    }
    with open(f"{OUT}/index.json", "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(",", ":"))
    with open(f"{OUT}/search.json", "w", encoding="utf-8") as fh:
        json.dump(search, fh, ensure_ascii=False, separators=(",", ":"))
    for kind, ss in shards.items():
        shutil.rmtree(f"{OUT}/t/{kind}", ignore_errors=True)
        os.makedirs(f"{OUT}/t/{kind}", exist_ok=True)
        for n, body in ss.items():
            with open(f"{OUT}/t/{kind}/{n:02d}.json", "w", encoding="utf-8") as fh:
                json.dump(body, fh, ensure_ascii=False, separators=(",", ":"))
    print({k: v for k, v in index["kinds"].items()}, "owned", sum(1 for l in locs if l[6] >= 0))
    print("改用游戏原名（按语言计）:", dict(RENAMED))


if __name__ == "__main__":
    main()
