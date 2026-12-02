"""社交分享预览图 web/public/og.jpg（1200×630）：1337 年政治地图 + 站名。只在地图或站名变化时重跑。"""
import json
import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib import font_manager
from matplotlib.collections import PolyCollection

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = f"{ROOT}/web/public/data"
R = 6378137


def merc(c):
    c = np.asarray(c)
    return np.c_[np.radians(c[:, 0]) * R, np.log(np.tan(np.pi / 4 + np.radians(c[:, 1]) / 2)) * R]


def lighten(h, f=0.22):
    c = [int(h[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(v + (255 - v) * f):02x}" for v in c)


def main():
    cells = json.load(open(f"{ROOT}/build/cache/cells-exact.geojson"))
    idx = json.load(open(f"{DATA}/index.json"))
    colors = [lighten(c) for c in json.load(open(f"{DATA}/colors.json"))]
    cats = idx["tables"]["category"]
    polys, fc = [], []
    for f in cells["features"]:
        l = idx["locs"][f["properties"]["i"]]
        cat = cats[l[3]]
        col = "#c6d9e6" if cat in ("sea", "lake") else "#c4c0b8" if cat in ("impassable_land", "non_ownable_land") else (colors[l[6]] if l[6] >= 0 else "#e2e2dc")
        g = f["geometry"]
        for p in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]):
            polys.append(merc(p[0]))
            fc.append(col)
    fig = plt.figure(figsize=(12, 6.3), dpi=100, facecolor="#c9dce8")
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_facecolor("#c9dce8")
    ax.add_collection(PolyCollection(polys, facecolors=fc, edgecolors="#ffffff", linewidths=0.08))
    x0, y0 = merc([[-12, 22]])[0]
    x1, y1 = merc([[95, 62]])[0]
    ax.set_xlim(x0, x1)
    ax.set_ylim(y0, y1)
    ax.axis("off")
    fp = font_manager.FontProperties(fname="/System/Library/Fonts/Supplemental/Songti.ttc", weight="bold")
    ax.add_patch(plt.Rectangle((0, 0), 1, 0.2, transform=ax.transAxes, color="white", alpha=0.92, zorder=5))
    ax.text(0.04, 0.1, "H2O 的 P 社 Mod 百科", transform=ax.transAxes, fontproperties=fp, fontsize=40,
            color="#202122", va="center", zorder=6)
    ax.text(0.96, 0.1, "lore.wangyufeng.org", transform=ax.transAxes, fontproperties=fp, fontsize=20,
            color="#54595d", va="center", ha="right", zorder=6)
    fig.savefig(f"{ROOT}/web/public/og.jpg", dpi=100, facecolor=fig.get_facecolor(), pil_kwargs={"quality": 85, "optimize": True})


if __name__ == "__main__":
    main()
