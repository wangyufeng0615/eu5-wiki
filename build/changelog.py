"""更新日志：按 changelog/entries.json 列出的每个版本，比较发布库两个版本之间实际打包的正文，生成逐条对比。

数据来源是各模组公开发布库里的 data/（每个版本打包上传的就是它），克隆在 build/cache/release/<repo>，
构建前先 git fetch。每条写明 repo、起止版本（标签或提交，from 为 null 表示首次发布，不做对比）、标题与简介。

输出到 web/public/data/changelog/：
  index.json            全部版本的元信息，按日期倒序（每个模组的版本号在 meta 里）
  <id>.<lang>.html      该版本在这种语言下的逐条对比正文（第 1 页），服务器端直接嵌入页面
  <id>.<lang>.<n>.html  第 n 页（每页 PAGE 条；人物模组 1.0.4 改了六千多条，不分页单页会有几 MB）
对比先按段落对齐，只保留有改动的段落；对上的段落里英文按词、中文按字细比，相似度不到一半的整段显示为删去加新增。
地块模组 1.2.0 起官方地块是“官方原文 + 补充段”，旧版没有这些条目时用官方原文作旧文，只显示补写部分。
描述扩展模组的发布库没有按版本保存数据，改用 Steam 上每次上传的原文件：改动说明页每个版本的“下载”带着清单号，
在 Mac mini 用 `steamcmd +download_depot 3450310 3450310 <清单号>` 取回，中英文本地化文件同步到
build/cache/release/steam-3838927963/<版本>/（repo 写 "steam-3838927963"，from/to 写版本号）。
本地化键还原成条目：lde_ctry_/lde_cult_/lde_dyn_ 前缀是国家、文化、王朝，其余 <编号>_desc 的类目按当前发布库 data/entries.jsonl 判定；
官方已有描述的条目是“官方原文 + 空行 + 正文”，首次出现时同样用官方原文作旧文。
"""
import difflib
import glob
import html
import json
import os
import re
import subprocess

import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODS = os.path.dirname(ROOT)
RELEASE = f"{ROOT}/build/cache/release"
OUT = f"{ROOT}/web/public/data/changelog"
OFFICIAL = f"{MODS}/eu5-locations/research/context/official_texts.yaml"
PAGE = 200

# 每个发布库：条目类目、数据文件、中英字段
REPOS = {
    "eu5-location-descriptions": {"kind": "location", "files": "data/descriptions/", "en": "english", "zh": "simp_chinese"},
    "eu5-character-descriptions": {"kind": "character", "files": "data/bios.jsonl", "en": "en", "zh": "zh"},
}
EXPANDED = f"{RELEASE}/eu5-descriptions-expanded/data/entries.jsonl"
PREFIX = {"lde_ctry_": "country", "lde_cult_": "culture", "lde_dyn_": "dynasty"}
KEY_RENAMES = {"lde_ctry_KIM_b": "lde_ctry_KIM", "lde_ctry_VEN_b": "lde_ctry_VEN"}
YML_LINE = re.compile(r'^ ([^:\s]+):\d* "(.*)"\s*$')


def git(repo, *args):
    return subprocess.run(["git", "-C", f"{RELEASE}/{repo}", *args], capture_output=True, text=True, check=True).stdout


def unescape(v):
    return v.replace('\\n', "\n").replace('\\"', '"')


def snapshot(repo, ref):
    """{(类目, 编号): {"en": 正文, "zh": 正文}}"""
    rows = {}
    if repo.startswith("steam-"):
        desc_kind = {r["id"]: r["kind"] for r in map(json.loads, open(EXPANDED, encoding="utf-8")) if r["kind"] not in PREFIX.values()}
        for lang, game in (("en", "english"), ("zh", "simp_chinese")):
            for f in glob.glob(f"{RELEASE}/{repo}/{ref}/in_game/localization/{game}/**/*_l_{game}.yml", recursive=True):
                for line in open(f, encoding="utf-8-sig"):
                    m = YML_LINE.match(line)
                    if not m:
                        continue
                    key = KEY_RENAMES.get(m.group(1), m.group(1))
                    kind = next((k for p, k in PREFIX.items() if key.startswith(p)), None)
                    if kind:
                        eid = key[len(next(p for p in PREFIX if key.startswith(p))):]
                    elif key.endswith("_desc") and key[:-5] in desc_kind:
                        eid = key[:-5]
                        kind = desc_kind[eid]
                    else:
                        continue
                    rows.setdefault((kind, eid), {"en": "", "zh": ""})[lang] = unescape(m.group(2))
        return rows
    cfg = REPOS[repo]
    paths = [p for p in git(repo, "ls-tree", "-r", "--name-only", ref, cfg["files"]).split() if p.endswith(".jsonl")]
    for p in paths:
        for line in git(repo, "show", f"{ref}:{p}").splitlines():
            if line.strip():
                d = json.loads(line)
                rows[(cfg["kind"], d["id"])] = {"en": d.get(cfg["en"]) or "", "zh": d.get(cfg["zh"]) or ""}
    return rows


def tokens(s, lang):
    return re.findall(r"\S+|\s+", s) if lang == "en" else list(s)


def inline(a, b, lang):
    """段内细比：英文按词、中文按字；两处改动只隔几个字时并成一处（中文少于 6 字，英文少于 6 个片段即不到 3 个词）。"""
    A, B = tokens(a, lang), tokens(b, lang)
    groups = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, A, B, autojunk=False).get_opcodes():
        groups.append(["eq", A[i1:i2]] if op == "equal" else ["ch", A[i1:i2], B[j1:j2]])
    merged = []
    for k, g in enumerate(groups):
        if 0 < k < len(groups) - 1 and g[0] == "eq" and len(g[1]) < 6:
            g = ["ch", g[1], g[1]]
        if merged and merged[-1][0] == "ch" and g[0] == "ch":
            merged[-1] = ["ch", merged[-1][1] + g[1], merged[-1][2] + g[2]]
        else:
            merged.append(g)
    out = []
    for g in merged:
        if g[0] == "eq":
            out.append((0, "".join(g[1])))
        else:
            out += [(-1, "".join(g[1])), (1, "".join(g[2]))]
    return [x for x in out if x[1]]


def paragraphs(a, b, lang):
    """先按段落对齐，再在对上的段落里细比；两段相似度不到一半就整段删去、整段新增，免得重写的段落碎成一地。
    返回有改动的段落，每段是 [(类型, 文字), ...]，类型 0 不变、1 新增、-1 删去。"""
    split = lambda s: [p.strip() for p in re.split(r"\n\s*\n", s) if p.strip()]
    PA, PB = split(a), split(b)
    out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, PA, PB, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        olds, news = PA[i1:i2], PB[j1:j2]
        for k in range(max(len(olds), len(news))):
            pa = olds[k] if k < len(olds) else None
            pb = news[k] if k < len(news) else None
            if pa is None:
                out.append([(1, pb)])
            elif pb is None:
                out.append([(-1, pa)])
            elif difflib.SequenceMatcher(None, tokens(pa, lang), tokens(pb, lang), autojunk=False).ratio() >= 0.5:
                segs = inline(pa, pb, lang)
                if any(t != 0 and x.strip() for t, x in segs):
                    out.append(segs)
            else:
                out.append([(-1, pa), (1, pb)] if pa != pb else [(0, pa)])
    return [p for p in out if any(t != 0 and x.strip() for t, x in p)]


def render(paras):
    tag = {1: "ins", -1: "del"}
    html_paras = []
    for segs in paras:
        body = "".join(html.escape(x, quote=False) if t == 0 else f"<{tag[t]}>{html.escape(x, quote=False)}</{tag[t]}>"
                       for t, x in segs)
        html_paras.append(f"<p>{body}</p>")
    return html_paras


def names():
    idx = json.load(open(f"{ROOT}/web/public/data/index.json", encoding="utf-8"))
    out = {"location": {r[0]: {"en": r[1], "zh": r[2]} for r in idx["locs"]},
           "character": {r[0]: {"en": r[1], "zh": r[2]} for r in idx["chars"]}}
    for kind, items in idx["entries"].items():
        out[kind] = {r[0]: {"en": r[1], "zh": r[2]} for r in items}
    return out


def officials():
    """首次出现时当作旧文的官方原文：{(类目, 编号): {"en", "zh"}}"""
    out = {("location", k): {"en": v.get("en", ""), "zh": v.get("zh-CN", "")}
           for k, v in (yaml.safe_load(open(OFFICIAL, encoding="utf-8"))["entries"] or {}).items()}
    if os.path.exists(EXPANDED):
        for r in map(json.loads, open(EXPANDED, encoding="utf-8")):
            if r.get("official_raw"):
                out[(r["kind"], r["id"])] = {"en": unescape(r["official_raw"].get("en", "")), "zh": unescape(r["official_raw"].get("zh", ""))}
    return out


KIND_ORDER = ["location", "character", "country", "culture", "dynasty", "culture_group", "language", "language_family",
              "religion", "religion_group", "religious_school", "religious_aspect", "god", "holy_site", "chivalric_order"]


def main():
    entries = json.load(open(f"{ROOT}/changelog/entries.json", encoding="utf-8"))
    for repo in {e["repo"] for e in entries} | {"eu5-descriptions-expanded"}:
        if not repo.startswith("steam-") and os.path.isdir(f"{RELEASE}/{repo}"):
            git(repo, "fetch", "-q", "--force", "--tags", "origin")  # --force：发布库改写过历史时标签会被强制更新
    NAMES = names()
    official = officials()
    os.makedirs(OUT, exist_ok=True)
    for f in glob.glob(f"{OUT}/*"):
        os.remove(f)
    cache = {}
    index = []
    for e in entries:
        counts = {"zh": 0, "en": 0}
        bodies = {"zh": [], "en": []}
        if e["from"]:
            for ref in (e["from"], e["to"]):
                if (e["repo"], ref) not in cache:
                    cache[(e["repo"], ref)] = snapshot(e["repo"], ref)
            old, new = cache[(e["repo"], e["from"])], cache[(e["repo"], e["to"])]
            rows = []
            for (kind, i), n in new.items():
                o = old.get((kind, i)) or official.get((kind, i)) or {"en": "", "zh": ""}
                nm = NAMES.get(kind, {}).get(i)
                rows.append((KIND_ORDER.index(kind), (nm["en"] if nm else i).lower(), kind, i, nm, o, n))
            rows.sort()
            for _, _, kind, i, nm, o, n in rows:
                anchor = i if kind in ("location", "character") else f"{kind}-{i}"
                for lang in ("zh", "en"):
                    if o[lang] == n[lang]:
                        continue
                    paras = render(paragraphs(o[lang], n[lang], lang))
                    if not paras:
                        continue
                    label = html.escape((nm or {}).get(lang) or (nm or {}).get("en") or i, quote=False)
                    title = f'<a href="/{lang}/{kind}/{html.escape(i)}">{label}</a>' if nm else label
                    bodies[lang].append(f'<section class="cl-item" id="{html.escape(anchor)}"><h2>{title}'
                                        f'<a class="cl-anchor" href="#{html.escape(anchor)}" aria-label="#">#</a></h2>{"".join(paras)}</section>')
                    counts[lang] += 1
        pages = {}
        for lang in ("zh", "en"):
            chunks = [bodies[lang][k:k + PAGE] for k in range(0, len(bodies[lang]), PAGE)] or [[]]
            pages[lang] = len(chunks)
            for n, chunk in enumerate(chunks, 1):
                name = f"{e['id']}.{lang}.html" if n == 1 else f"{e['id']}.{lang}.{n}.html"
                with open(f"{OUT}/{name}", "w", encoding="utf-8") as fh:
                    fh.write("".join(chunk))
        meta = {k: e[k] for k in ("id", "version", "date", "mod", "title", "summary")}
        meta["count"] = counts
        meta["pages"] = pages
        index.append(meta)
    index.sort(key=lambda m: (m["date"], tuple(int(x) for x in m["version"].split("."))), reverse=True)
    with open(f"{OUT}/index.json", "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(",", ":"))
    print({m["id"]: m["count"] for m in index})


if __name__ == "__main__":
    main()
