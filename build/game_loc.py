"""读游戏本地化（英文、简中），返回 key → {en, zh}。地图和标题上的名称一律以此为准。"""
import glob
import os
import re

MODS = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOCALE = f"{MODS}/eu5-history-entries/research/runs/game2/main_menu/localization"
PAT = re.compile(r'^\s*([\w.\-\']+):\d*\s+"(.*)"\s*(#.*)?$')


def load():
    out = {}
    for lang, sub in (("en", "english"), ("zh", "simp_chinese")):
        for f in sorted(glob.glob(f"{LOCALE}/{sub}/**/*.yml", recursive=True)):
            for line in open(f, encoding="utf-8-sig"):
                m = PAT.match(line)
                if m:
                    out.setdefault(m.group(1), {}).setdefault(lang, m.group(2))
    return out


def resolve(loc, key, lang, depth=0):
    """展开 $other_key$ 引用；拿不到返回 None。"""
    v = (loc.get(key) or {}).get(lang)
    if v is None or depth > 4:
        return v
    return re.sub(r"\$([\w.]+)\$", lambda m: resolve(loc, m.group(1), lang, depth + 1) or m.group(0), v)
