"""给 Worker 服务器端渲染准备的数据，以及站点地图、robots.txt、llms.txt。

输入：web/public/data/index.json、t/<kind>/*.json（build_data.py 生成）、community.json
输出：
  web/public/data/p/<kind>/<nnn>.json  每个条目渲染页面所需的全部字段（名字、正文、来源、面包屑、信息框、相关链接），
                                       按 FNV 哈希分片，单片控制在 ~150 KB，Worker 一次请求只解析一片
  web/public/sitemap.xml 与 web/public/sitemaps/*.xml   中英两套 URL，带 hreflang 互指
  web/public/robots.txt、web/public/llms.txt
"""
import json
import os
from html import escape as esc
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = f"{ROOT}/web/public"
DATA = f"{PUB}/data"
SITE = "https://eu5.wangyufeng.org"
TARGET_SHARD_KB = 150

KIND_LABEL = {
    "location": ("地块", "Location"), "character": ("人物", "Character"), "country": ("国家", "Country"),
    "dynasty": ("王朝", "Dynasty"), "culture": ("文化", "Culture"), "culture_group": ("文化组", "Culture group"),
    "language": ("语言", "Language"), "language_family": ("语族", "Language family"), "religion": ("宗教", "Religion"),
    "religion_group": ("宗教组", "Religion group"), "religious_school": ("教派学派", "Religious school"),
    "religious_aspect": ("宗教教义", "Religious aspect"), "god": ("神祇", "God"), "holy_site": ("圣地", "Holy site"),
    "chivalric_order": ("骑士团", "Chivalric order"),
}
F = {  # 信息框字段名
    "category": ("类型", "Type"), "owner": ("1337 年归属", "Owner in 1337"), "culture": ("文化", "Culture"),
    "religion": ("宗教", "Religion"), "life": ("生卒", "Life"), "country": ("国家", "Country"),
    "birth": ("出生地", "Birthplace"), "dynasty": ("王朝", "Dynasty"), "capital": ("首都", "Capital"),
    "overlord": ("宗主", "Overlord"), "group": ("所属", "Group"), "language": ("语言", "Language"),
    "location": ("位置", "Location"), "type": ("类型", "Type"), "home": ("发源地", "Home"),
    "count": ("1337 年地块数", "Locations in 1337"), "wikidata": ("Wikidata", "Wikidata"),
}
CATEGORY = {"ownable_land": ("陆地", "Land"), "sea": ("海域", "Sea"), "lake": ("湖泊", "Lake"),
            "impassable_land": ("无法通行", "Impassable"), "non_ownable_land": ("荒地", "Wasteland")}
REL = {"characters": ("人物", "Characters"), "members": ("成员", "Members"), "capital_of": ("以此为首都的国家", "Capital of"),
       "holy_here": ("这里的圣地", "Holy sites here"), "countries": ("国家", "Countries"),
       "owned": ("1337 年领有的地块", "Locations held in 1337")}
MOD = {"location": 3830305546, "character": 3833397845}
MOD_DEFAULT = 3838927963


def fnv(s):
    h = 0x811C9DC5
    for b in s.encode():
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h


def pair(en, zh):
    return {"en": en or zh or "", "zh": zh or en or ""}


def split_pair(s):
    if not s:
        return None
    a, _, b = s.partition(" / ")
    return pair(a.strip(), (b or a).strip())


def main():
    idx = json.load(open(f"{DATA}/index.json", encoding="utf-8"))
    comm = json.load(open(f"{DATA}/community.json", encoding="utf-8"))
    T = idx["tables"]
    names = {k: {r[0]: pair(r[1], r[2]) for r in rows} for k, rows in idx["entries"].items()}
    facts = {k: {r[0]: r[3] or {} for r in rows} for k, rows in idx["entries"].items()}
    names["location"] = {l[0]: pair(l[1], l[2]) for l in idx["locs"]}
    names["character"] = {c[0]: pair(c[1], c[2]) for c in idx["chars"]}
    loc_by_id = {l[0]: l for l in idx["locs"]}
    chars_by_tag = defaultdict(list)
    for c in idx["chars"]:
        if c[3]:
            chars_by_tag[c[3]].append(c)
    count_owner = defaultdict(int)
    for l in idx["locs"]:
        if l[6] >= 0:
            count_owner[T["owner"][l[6]][0]] += 1
    credits = defaultdict(list)
    for who in comm:
        for it in who["items"]:
            for k, i in it["entries"]:
                credits[(k, i)].append({"name": who["name"], "url": who["url"], "platform": who["platform"],
                                        "version": it["version"], "text": pair(it["en"], it["zh"])})

    def ref(kind, i, fallback=None):
        """信息框里的链接值：[显示名, 路径]；目标条目不存在时只给名字。"""
        if not i:
            return None
        n = names.get(kind, {}).get(i)
        if n:
            return [n, f"{kind}/{i}"]
        return [fallback, None] if fallback else None

    tshards = idx.get("tshards", {})

    def text_shard(kind, i):
        return f"{DATA}/t/{kind}/{fnv(i) % tshards.get(kind, 64):02d}.json"

    shard_cache = {}

    def body(kind, i):
        p = text_shard(kind, i)
        if p not in shard_cache:
            shard_cache[p] = json.load(open(p, encoding="utf-8"))
        return shard_cache[p].get(i)

    pages = defaultdict(dict)  # kind -> id -> page

    def add(kind, i, b, name, rows, crumbs=None, rel=None, extra=None):
        rows = [[F[k], v] for k, v in rows if v]
        page = {
            "n": name, "t": b.get("texts") or {}, "s": b.get("sources") or [], "f": rows,
            "c": crumbs, "r": rel or [], "m": MOD.get(kind, MOD_DEFAULT),
        }
        if credits.get((kind, i)):
            page["cr"] = credits[(kind, i)]
        if extra:
            page.update(extra)
        pages[kind][i] = page

    # 同一省份（where 末级）的地块互相链接；国家页列出 1337 年领有的地块。两者让每个地块都能从首页沿链接走到
    by_where = defaultdict(list)
    owned_by = defaultdict(list)
    for l in idx["locs"]:
        by_where[l[13]].append(l[0])
        if l[6] >= 0:
            owned_by[T["owner"][l[6]][0]].append(l[0])

    # 地块
    for l in idx["locs"]:
        b = body("location", l[0])
        if not b:
            continue
        w = T["where"][l[13]]
        crumbs = pair(w[0], w[1])
        crumbs = {"en": crumbs["en"].split(" / "), "zh": crumbs["zh"].split(" / ")}
        owner = T["owner"][l[6]] if l[6] >= 0 else None
        cul = T["culture"][l[7]][0] if l[7] >= 0 else None
        rel_ = T["religion"][l[8]][0] if l[8] >= 0 else None
        cat = T["category"][l[3]]
        rows = [
            ("category", [pair(*CATEGORY[cat][::-1]), None] if cat in CATEGORY else None),
            ("owner", ref("country", owner[0], pair(owner[1], owner[2])) if owner else None),
            ("culture", ref("culture", cul)), ("religion", ref("religion", rel_)),
        ]
        rel = []
        caps = [ref("country", c) for c in idx["capitals"].get(l[0], [])]
        holy = [ref("holy_site", h) for h in idx["holyAt"].get(l[0], [])]
        if any(caps):
            rel.append([REL["capital_of"], [c for c in caps if c]])
        if any(holy):
            rel.append([REL["holy_here"], [h for h in holy if h]])
        sib = [ref("location", s) for s in by_where[l[13]] if s != l[0]]
        if any(sib):
            prov = {"en": crumbs["en"][-1], "zh": crumbs["zh"][-1]}
            rel.append([(f"{prov['zh']}的其他地块", f"Other locations in {prov['en']}"), [s for s in sib if s]])
        add("location", l[0], b, pair(l[1], l[2]), rows, crumbs, rel, {"geo": [l[5], l[4]]})

    # 人物
    for c in idx["chars"]:
        b = body("character", c[0])
        if not b:
            continue
        g = b.get("game") or {}
        tag = (g.get("country") or "").split(" ")[0] or None
        rows = [
            ("life", [pair(b.get("life") or "", b.get("life") or ""), None] if b.get("life") else None),
            ("country", ref("country", tag)),
            ("birth", ref("location", b.get("birth")) or ([split_pair(g["birth_place"]), None] if g.get("birth_place") else None)),
            ("dynasty", [split_pair(g["dynasty"]), None] if g.get("dynasty") else None),
            ("culture", [split_pair(g["culture"]), None] if g.get("culture") else None),
            ("religion", [split_pair(g["religion"]), None] if g.get("religion") else None),
            ("wikidata", [pair(b["wikidata"], b["wikidata"]), f"https://www.wikidata.org/wiki/{b['wikidata']}"] if b.get("wikidata") else None),
        ]
        add("character", c[0], b, b["name"], rows, extra={"life": b.get("life"), "wd": b.get("wikidata")})

    # 描述扩展的各类词条
    by_en = {k: {v["en"]: i for i, v in names.get(k, {}).items()} for k in ("language", "culture_group")}
    rg_members = defaultdict(list)
    for r, gid in idx["religion_group"].items():
        if gid:
            rg_members[gid].append(r)
    cg_members = defaultdict(list)
    for cid, gname in idx["culture_group"].items():
        if gname:
            cg_members[gname].append(cid)
    for kind, rows_ in idx["entries"].items():
        for r in rows_:
            i = r[0]
            b = body(kind, i)
            if not b:
                continue
            g = b.get("game") or {}
            gid = lambda o: (o or {}).get("id")
            rows, rel = [], []
            if kind == "country":
                ov = (g.get("overlord") or "").split(" ")[0] or None
                rows = [("count", [pair(str(count_owner[i]), str(count_owner[i])), None] if count_owner.get(i) else None),
                        ("capital", ref("location", gid(g.get("capital")))), ("culture", ref("culture", gid(g.get("culture")))),
                        ("religion", ref("religion", gid(g.get("religion")))), ("overlord", ref("country", ov))]
                ch = [ref("character", c[0]) for c in chars_by_tag.get(i, [])]
                if ch:
                    rel.append([REL["characters"], ch])
                owned = sorted((x for x in (ref("location", o) for o in owned_by.get(i, [])) if x), key=lambda x: x[0]["en"].casefold())
                if owned:
                    rel.append([REL["owned"], owned])
            elif kind == "culture":
                lang = (g.get("language") or {}).get("en")
                grp = (g.get("culture_groups") or [None])[0]
                rows = [("language", ref("language", by_en["language"].get(lang), pair(lang, (g.get("language") or {}).get("zh"))) if lang else None),
                        ("group", ref("culture_group", by_en["culture_group"].get(grp), pair(grp, grp)) if grp else None)]
            elif kind == "religion":
                rows = [("group", ref("religion_group", gid(g.get("group"))))]
            elif kind == "religion_group":
                rel.append([REL["members"], [x for x in (ref("religion", m) for m in rg_members.get(i, [])) if x]])
            elif kind == "culture_group":
                rel.append([REL["members"], [x for x in (ref("culture", m) for m in cg_members.get(b["name"]["en"], [])) if x]])
            elif kind == "dynasty":
                rows = [("home", ref("location", gid(g.get("home"))))]
                cs = [ref("country", c.split(" ")[0]) for c in g.get("countries") or []]
                if any(cs):
                    rel.append([REL["countries"], [c for c in cs if c]])
            elif kind == "holy_site":
                rows = [("location", ref("location", gid(g.get("location")))), ("type", [pair(g["type"], g["type"]), None] if g.get("type") else None),
                        ("religion", ref("religion", gid((g.get("religions") or [{}])[0])))]
            elif kind in ("god", "religious_aspect", "religious_school"):
                rels = [gid(g.get("religion"))] if g.get("religion") else [gid(x) for x in g.get("religions") or []]
                rows = [("religion", ref("religion", rels[0]) if rels else None)]
            add(kind, i, b, names[kind][i], rows, rel=[x for x in rel if x[1]])

    # 写分片：每类按体积决定片数（2 的幂），Worker 用同样的 FNV 取模定位
    shards_meta = {}
    for kind, items in pages.items():
        total = sum(len(json.dumps(v, ensure_ascii=False)) for v in items.values()) / 1024
        n = 1
        while total / n > TARGET_SHARD_KB:
            n *= 2
        shards_meta[kind] = n
        groups = defaultdict(dict)
        for i, v in items.items():
            groups[fnv(i) % n][i] = v
        os.makedirs(f"{DATA}/p/{kind}", exist_ok=True)
        for f in os.listdir(f"{DATA}/p/{kind}"):
            os.remove(f"{DATA}/p/{kind}/{f}")
        for s, items_ in groups.items():
            with open(f"{DATA}/p/{kind}/{s:03d}.json", "w", encoding="utf-8") as fh:
                json.dump(items_, fh, ensure_ascii=False, separators=(",", ":"))
    with open(f"{DATA}/p/shards.json", "w") as fh:
        json.dump(shards_meta, fh)

    # 条目索引页的服务器端正文（Worker 原样插入页面）：除地块外列出该类全部条目；
    # 地块有两万多个，按省份列出，每省链接一个地块，其余靠地块页的“同省地块”互链
    os.makedirs(f"{DATA}/p/list", exist_ok=True)
    for f in os.listdir(f"{DATA}/p/list"):
        os.remove(f"{DATA}/p/list/{f}")
    for kind, items in pages.items():
        for lang in ("zh", "en"):
            alt = "en" if lang == "zh" else "zh"
            if kind == "location":
                groups = defaultdict(list)
                for w, ids in sorted(by_where.items(), key=lambda kv: T["where"][kv[0]][0]):
                    ids = [i for i in ids if i in items]
                    if not ids:
                        continue
                    path = T["where"][w][0 if lang == "en" else 1].split(" / ")
                    first = sorted(ids, key=lambda i: items[i]["n"]["en"].casefold())[0]
                    more = len(ids) - 1
                    groups[" · ".join(dict.fromkeys(path[:3]))].append(
                        f'<li>{esc(path[-1])}{"：" if lang == "zh" else ": "}<a href="/{lang}/location/{first}">{esc(items[first]["n"][lang])}</a>'
                        + (f' <span class="more">{"及另外" if lang == "zh" else "and"} {more}{" 个" if lang == "zh" else " more"}</span>' if more else "") + "</li>")
                body_ = "".join(f"<h2>{esc(g)}</h2><ul class=\"cols\">{''.join(lis)}</ul>" for g, lis in groups.items())
            else:
                ordered = sorted(items, key=lambda i: items[i]["n"]["en"].casefold())
                body_ = '<ul class="cols">' + "".join(
                    f'<li><a href="/{lang}/{kind}/{i}">{esc(items[i]["n"][lang])}</a>'
                    + (f' <span class="alt">{esc(items[i]["n"][alt])}</span>' if kind != "character" and items[i]["n"][alt] != items[i]["n"][lang] else "") + "</li>"
                    for i in ordered) + "</ul>"
            with open(f"{DATA}/p/list/{kind}.{lang}.html", "w", encoding="utf-8") as fh:
                fh.write(body_)

    def alternates(path):
        return (f'<xhtml:link rel="alternate" hreflang="zh-Hans" href="{SITE}/zh/{path}"/>'
                f'<xhtml:link rel="alternate" hreflang="en" href="{SITE}/en/{path}"/>'
                f'<xhtml:link rel="alternate" hreflang="x-default" href="{SITE}/en/{path}"/>')

    # 站点地图：每类每语言一个文件，带 hreflang 互指（自身、对方语言、x-default，与页面头部一致）
    os.makedirs(f"{PUB}/sitemaps", exist_ok=True)
    index_entries = []
    for kind, items in pages.items():
        for lang in ("zh", "en"):
            other = "en" if lang == "zh" else "zh"
            lines = ['<?xml version="1.0" encoding="UTF-8"?>',
                     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
            for i in sorted(items):
                lines.append(f"<url><loc>{SITE}/{lang}/{kind}/{i}</loc>{alternates(f'{kind}/{i}')}</url>")
            lines.append("</urlset>")
            name = f"{lang}-{kind}.xml"
            with open(f"{PUB}/sitemaps/{name}", "w", encoding="utf-8") as fh:
                fh.write("\n".join(lines))
            index_entries.append(name)
    with open(f"{PUB}/sitemap.xml", "w", encoding="utf-8") as fh:
        fh.write('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                 + f"<sitemap><loc>{SITE}/sitemaps/home.xml</loc></sitemap>\n"
                 + "\n".join(f"<sitemap><loc>{SITE}/sitemaps/{n}</loc></sitemap>" for n in sorted(index_entries))
                 + "\n</sitemapindex>\n")
    hub_paths = [""] + [f"list/{k}" for k in pages]
    # 更新日志：列表页与每次更新的对比页
    cl_index = f"{DATA}/changelog/index.json"
    if os.path.exists(cl_index):
        hub_paths += ["changelog"] + [f"changelog/{c['id']}" for c in json.load(open(cl_index, encoding="utf-8"))]
    with open(f"{PUB}/sitemaps/home.xml", "w", encoding="utf-8") as fh:
        fh.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
                 + "\n".join(f"<url><loc>{SITE}/{lang}/{p}</loc>{alternates(p)}</url>" for p in hub_paths for lang in ("zh", "en"))
                 + "\n</urlset>\n")

    # 免费版 Worker 每天 10 万次调用：训练类爬虫全站抓取（约 17.6 万个网址）会耗尽额度，
    # 只放行搜索类爬虫；条目的 .md 副本不进索引，也不让爬虫抓（用户触发的 AI 助手仍可按 llms.txt 取用）
    with open(f"{PUB}/robots.txt", "w") as fh:
        fh.write("User-agent: GPTBot\nUser-agent: meta-externalagent\nUser-agent: SemrushBot\nDisallow: /\n\n"
                 "User-agent: *\nAllow: /\nDisallow: /zh/map/\nDisallow: /en/map/\nDisallow: /*.md$\n\n"
                 f"Sitemap: {SITE}/sitemap.xml\n")

    k = idx["kinds"]
    total = sum(k.values())
    with open(f"{PUB}/llms.txt", "w", encoding="utf-8") as fh:
        fh.write(f"""# H2O's EU5 Mod Workshop / H2O 的 EU5 mod 工坊

> Bilingual (Simplified Chinese / English) wiki of {total:,} entries written for three Europa Universalis V mods by H2O (Wang Yufeng): descriptions for {k['location']:,} map locations, {k['character']:,} historical characters, and {total - k['location'] - k['character']:,} countries, cultures, dynasties, religions, languages, gods, holy sites and more. Every entry lists the sources it was written from. Unofficial fan project; not affiliated with Paradox Interactive.

Entry text is CC BY-SA 4.0. Names follow the game's official English and Simplified Chinese localization (1337 start date).

## Reading entries

- Article URL pattern: {SITE}/{{lang}}/{{kind}}/{{id}} where lang is `zh` or `en`; kinds: {", ".join(KIND_LABEL)}.
- Example: {SITE}/en/location/figeac , {SITE}/zh/country/CHI
- Articles are server-rendered HTML with schema.org JSON-LD, the full text and the source list.
- Plain Markdown of any article: append `.md` to its URL, e.g. {SITE}/en/location/figeac.md
- Index of every entry of one kind: {SITE}/{{lang}}/list/{{kind}} (locations are listed by province).

## Machine-readable data

- [Sitemap]({SITE}/sitemap.xml): every article URL in both languages.
- Entry index (names, ids, links between entries): {SITE}/data/{{build}}/index.json — the current build path is in the `data-data` attribute of any page's <html> element.
- Per-entry page data: {SITE}/data/{{build}}/p/{{kind}}/{{shard}}.json (shard = FNV-1a 32-bit hash of the id, modulo the count in p/shards.json).

## Mods

- Descriptions for Every Tile: https://steamcommunity.com/sharedfiles/filedetails/?id=3830305546
- Descriptions for Every Historical Character: https://steamcommunity.com/sharedfiles/filedetails/?id=3833397845
- Descriptions Expanded: Countries, Cultures, Dynasties & More: https://steamcommunity.com/sharedfiles/filedetails/?id=3838927963
- Author's site: https://wangyufeng.org/
""")
    print({k: v for k, v in shards_meta.items()}, "pages", sum(len(v) for v in pages.values()))


if __name__ == "__main__":
    main()
