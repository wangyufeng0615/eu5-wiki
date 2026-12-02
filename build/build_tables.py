"""将四作所有类目的表格索引按 (game, kind) 拆成独立轻量分片 data/tbl/<game>/<kind>.json。

这样访问任何单个列表页（如 /zh/list/country 或 /zh/ck3/list/kingdom）只需下载该类目的几十 KB，
不再拉取 623 KB 的 idx-map.json 或 343 KB 的 idx-rest.json！
"""
import json
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "public", "data")
OUT = os.path.join(DATA, "tbl")


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT, exist_ok=True)
    count = 0

    # 1. EU5
    eu5 = json.load(open(os.path.join(DATA, "index.json"), encoding="utf-8"))
    T = eu5["tables"]
    # location: 仅保留表渲染所需列 + 精简词表（去掉经纬度/植被/气候等）
    import re as _re
    key_name = lambda k: _re.sub(r"\b[a-z]", lambda m: m.group(0).upper(), k.replace("_", " "))
    write_json(os.path.join(OUT, "eu5", "location.json"), {
        "owner": [[r[1], r[2]] for r in T["owner"]],
        "culture": [[r[1], r[2]] for r in T["culture"]],
        "religion": [[r[1], r[2]] for r in T["religion"]],
        "where": T["where"],
        "rows": [[l[0], 0 if l[1] == key_name(l[0]) else l[1], l[2], l[6], l[7], l[8], l[13]] for l in eu5["locs"]],
    })
    count += 1

    # character: 独立分片（带去重 country / pair 表）
    c_names = {r[0]: [r[1], r[2]] for r in eu5["entries"].get("country", [])}
    pairs, pair_idx = [], {}
    def pid(o):
        if not o:
            return -1
        k = (o.get("en") or "", o.get("zh") or "")
        if k not in pair_idx:
            pair_idx[k] = len(pairs)
            pairs.append([k[0], k[1]])
        return pair_idx[k]
    tags, tag_idx = [], {}
    def tid(t):
        if not t:
            return -1
        if t not in tag_idx:
            tag_idx[t] = len(tags)
            tags.append(c_names.get(t, [t, t]))
        return tag_idx[t]
    write_json(os.path.join(OUT, "eu5", "character.json"), {
        "tags": tags,
        "pairs": pairs,
        "rows": [[c[0], c[1], c[2], tid(c[3]), c[4] or "", pid(c[6]), pid(c[7])] for c in eu5["chars"]],
    })
    count += 1

    for kind, rows in eu5["entries"].items():
        write_json(os.path.join(OUT, "eu5", f"{kind}.json"), [[r[0], r[1], r[2]] for r in rows])
        count += 1

    # 2. EU4
    eu4 = json.load(open(os.path.join(DATA, "idx-eu4.json"), encoding="utf-8"))
    for kind, rows in eu4.items():
        write_json(os.path.join(OUT, "eu4", f"{kind}.json"), rows)
        count += 1

    # 3. CK3 & V3
    for g in ("ck3", "v3"):
        obj = json.load(open(os.path.join(DATA, f"idx-{g}.json"), encoding="utf-8"))
        for kind, rows in obj.items():
            write_json(os.path.join(OUT, g, f"{kind}.json"), rows)
            count += 1

    print(f"[Tables] Done: {count} per-kind table shards in data/tbl/")


if __name__ == "__main__":
    main()
