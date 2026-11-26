"""把网页字体和地图字形下载到本站自托管（大陆访问 Google Fonts、github.io 不稳定）。

- 网页字体：从 Google Fonts 取按 unicode-range 切好的 woff2 分片和对应 CSS，改写成本站路径，
  输出 web/public/fonts/*.woff2 和 web/src/fonts.css。字体均为 SIL OFL。
- 地图字形：MapLibre 需要的 SDF 字形 PBF（Noto Sans Regular / Medium），只取地名实际用到的 Unicode 区段，
  输出 web/public/glyphs/<字体>/<区段>.pbf。中文由浏览器本地字体绘制，不需要 PBF。
只在字体或地名变化时重跑。
"""
import hashlib
import json
import os
import re
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = f"{ROOT}/web/public"
CSS_URL = ("https://fonts.googleapis.com/css2?family=EB+Garamond:wght@500;600"
           "&family=Noto+Serif+SC:wght@500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&display=swap")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
GLYPH_URL = "https://protomaps.github.io/basemaps-assets/fonts/{font}/{range}.pbf"
GLYPH_FONTS = ["Noto Sans Regular", "Noto Sans Medium"]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def fonts():
    css = get(CSS_URL).decode()
    os.makedirs(f"{PUB}/fonts", exist_ok=True)
    urls = sorted(set(re.findall(r"url\((https://fonts\.gstatic\.com/[^)]+)\)", css)))
    for u in urls:
        name = hashlib.sha1(u.encode()).hexdigest()[:16] + ".woff2"
        path = f"{PUB}/fonts/{name}"
        if not os.path.exists(path):
            with open(path, "wb") as fh:
                fh.write(get(u))
        css = css.replace(u, f"/fonts/{name}")
    with open(f"{ROOT}/web/src/fonts.css", "w") as fh:
        fh.write("/* 由 build/fetch_fonts.py 从 Google Fonts 生成，字体文件自托管；SIL Open Font License */\n" + css)
    print("fonts", len(urls))


def glyphs():
    idx = json.load(open(f"{PUB}/data/index.json", encoding="utf-8"))
    names = [l[1] for l in idx["locs"]] + [r[1] for r in idx["tables"]["owner"]] + [l[2] for l in idx["locs"]]
    ranges = set()
    for s in names:
        for ch in s:
            cp = ord(ch)
            # 中日韩字符由浏览器本地绘制（localIdeographFontFamily），不取 PBF
            if 0x2E80 <= cp <= 0x9FFF or 0xAC00 <= cp <= 0xD7AF or 0xF900 <= cp <= 0xFAFF or 0xFF00 <= cp <= 0xFFEF:
                continue
            ranges.add(cp // 256)
    ranges |= {0, 32}  # 基本拉丁、常用标点
    n = 0
    for font in GLYPH_FONTS:
        os.makedirs(f"{PUB}/glyphs/{font}", exist_ok=True)
        for r in sorted(ranges):
            rng = f"{r * 256}-{r * 256 + 255}"
            path = f"{PUB}/glyphs/{font}/{rng}.pbf"
            if os.path.exists(path):
                continue
            try:
                data = get(GLYPH_URL.format(font=urllib.parse.quote(font), range=rng))
            except Exception as e:  # 有的区段字体里本来就没有
                print("skip", font, rng, e)
                continue
            with open(path, "wb") as fh:
                fh.write(data)
            n += 1
    print("glyph ranges", sorted(ranges), "downloaded", n)


if __name__ == "__main__":
    fonts()
    glyphs()
