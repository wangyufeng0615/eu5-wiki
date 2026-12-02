"""从 _gamefiles 读取 EU5 / CK3 / V3 官方全语种本地化字符串，用于官方词条名和超链接显示名。"""
import glob
import os
import re

from i18n import CODE_TO_PDX, GAME_LANGS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODS = os.path.dirname(ROOT)
GAMEFILES = os.path.join(MODS, "_gamefiles")

LOC_ROOTS = {
    "eu5": os.path.join(GAMEFILES, "eu5", "main_menu", "localization"),
    "ck3": os.path.join(GAMEFILES, "ck3", "game", "localization"),
    "v3":  os.path.join(GAMEFILES, "v3", "game", "localization"),
}

LINE_RE = re.compile(r'^\s+([^\s:#][^:\s]*):\d*\s+"(.*)"\s*$')
REF_RE = re.compile(r"\$([^$\s|]+)(?:\|[^$]*)?\$")
ICON_RE = re.compile(r"@[\w-]+!")
FMT_OPEN_RE = re.compile(r"#[A-Za-z0-9_;:+,.-]+(?:\s+)")
FMT_CLOSE_RE = re.compile(r"#!")
BRACKET_CONCEPT_RE = re.compile(r"\[Concept\(\s*'[^']+'\s*,\s*'([^']+)'\s*\)\|?[A-Za-z]*\]")


def _clean(val):
    val = val.replace('\\"', '"').replace("\\n", "\n")
    val = ICON_RE.sub("", val)
    val = BRACKET_CONCEPT_RE.sub(r"\1", val)
    val = FMT_OPEN_RE.sub("", val)
    val = FMT_CLOSE_RE.sub("", val)
    val = re.sub(r"§[A-Za-z!]", "", val)
    return val.strip()


def load_game(game, langs=None):
    """返回 {lang_code: {key: raw_value}}。"""
    base = LOC_ROOTS.get(game)
    if not base or not os.path.isdir(base):
        return {}
    wanted = langs or GAME_LANGS.get(game, ["en", "zh"])
    out = {}
    for code in wanted:
        pdx = CODE_TO_PDX[code]
        lang_dir = os.path.join(base, pdx)
        if not os.path.isdir(lang_dir):
            out[code] = {}
            continue
        table = {}
        normal, replace = [], []
        for f in sorted(glob.glob(os.path.join(lang_dir, "**", "*.yml"), recursive=True)):
            if "/replace/" in f.replace("\\", "/"):
                replace.append(f)
            else:
                normal.append(f)
        for f in normal + replace:
            try:
                with open(f, encoding="utf-8-sig", errors="replace") as fh:
                    for line in fh:
                        m = LINE_RE.match(line)
                        if m:
                            table[m.group(1)] = m.group(2)
            except OSError:
                continue
        out[code] = table
    return out


def resolve(loc_map, key, lang, depth=5):
    """解析键及其 $ref$ 嵌套引用；不含未展开动态脚本时返回干净字符串。"""
    tbl = loc_map.get(lang)
    if not tbl or key not in tbl:
        return None
    v = tbl[key]
    if depth > 0 and "$" in v:
        def sub(m):
            r = resolve(loc_map, m.group(1), lang, depth - 1)
            return r if r is not None else m.group(0)
        v = REF_RE.sub(sub, v)
    v = _clean(v)
    if not v or "$" in v or "[" in v:
        return None
    return v


def resolve_name(loc_map, keys, lang, fallback=None):
    """按候选键顺序查官方译名，找不到返回 fallback。"""
    for k in keys:
        if not k:
            continue
        v = resolve(loc_map, k, lang)
        if v:
            return v
    return fallback
