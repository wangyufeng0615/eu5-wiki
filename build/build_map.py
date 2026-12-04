"""用地块坐标生成"模拟地块"地图：泰森多边形（每块取离它最近的点），陆地块裁到真实海岸线内，海域块裁到海岸线外。

不用游戏的地图图形，海岸线来自 Natural Earth 10m（world-atlas 包，公有领域）。
输出：
  build/cache/cells-exact.geojson  每个地块未简化的多边形，属性 i = index.json 里 locs 的序号；
                                   再由 build/build_topo.mjs 转成 web/public/data/map.json
  web/public/data/labels.json      国家名标注点，属性 o、a（面积，决定显示层级）
  web/public/data/colors.json      各国底色
"""
import hashlib
import json
import math
import os
import time
from collections import defaultdict

import numpy as np
import shapely
import shapely.ops
from shapely import STRtree
from shapely.geometry import shape, mapping

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = f"{ROOT}/web/public/data"
LAND = f"{ROOT}/build/cache/land-10m.geojson"
# Natural Earth 10m 湖泊（公有领域）：naturalearth.s3.amazonaws.com/10m_physical/ne_10m_lakes.zip 解压到此
LAKES_SHP = f"{ROOT}/build/cache/ne-lakes/ne_10m_lakes.shp"
EXACT = f"{ROOT}/build/cache/cells-exact.geojson"
R = 6378137.0
WX = math.pi * R
LAT_MIN, LAT_MAX = -60.0, 84.0
LAND_CATS = {"ownable_land", "non_ownable_land", "impassable_land", "lake"}
WATER_CATS = {"sea", "lake"}
CAP_LAND_KM, CAP_WATER_KM, LAKE_KM, LAKE_WATER_KM = 350, 900, 30, 60
SIMPLIFY_M = 1200


def merc_y(lat):
    return np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * R


def to_merc(lon, lat):
    return np.radians(lon) * R, merc_y(lat)


def from_merc(coords):
    x, y = coords[:, 0], coords[:, 1]
    lon = np.degrees(x / R)
    lat = np.degrees(2 * np.arctan(np.exp(y / R)) - np.pi / 2)
    return np.c_[lon, lat]


def merc_geom(g):
    return shapely.transform(g, lambda c: np.c_[to_merc(c[:, 0], c[:, 1])])


def voronoi(xy):
    """有序泰森多边形；靠近日期变更线的点在另一侧复制一份，裁剪后合并。"""
    n = len(xy)
    wrap = np.abs(xy[:, 0]) > WX * 0.8
    dup = xy[wrap].copy()
    dup[:, 0] -= np.sign(dup[:, 0]) * 2 * WX
    allp = np.vstack([xy, dup])
    owner = np.r_[np.arange(n), np.nonzero(wrap)[0]]
    ymin, ymax = merc_y(LAT_MIN), merc_y(LAT_MAX)
    env = shapely.box(-3 * WX, ymin - 1e6, 3 * WX, ymax + 1e6)
    cells = shapely.voronoi_polygons(shapely.multipoints(allp), extend_to=env, ordered=True)
    cells = np.array(shapely.get_parts(cells))
    world = shapely.box(-WX, ymin, WX, ymax)
    cells = shapely.intersection(cells, world)
    out = [None] * n
    groups = defaultdict(list)
    for k, o in enumerate(owner):
        groups[o].append(cells[k])
    for o, gs in groups.items():
        out[o] = gs[0] if len(gs) == 1 else shapely.union_all(gs)
    return np.array(out, dtype=object)


def cap(xy, lat, km):
    r = km * 1000 / np.cos(np.radians(lat))
    return shapely.buffer(shapely.points(xy), r, quad_segs=8)


def clip(cells, tiles, tree, inside):
    pairs = tree.query(cells, predicate="intersects")
    pieces = shapely.intersection(cells[pairs[0]], tiles[pairs[1]])
    land_part = defaultdict(list)
    for c, p in zip(pairs[0], pieces):
        if not p.is_empty:
            land_part[c].append(p)
    out = np.empty(len(cells), dtype=object)
    for c in range(len(cells)):
        lp = shapely.union_all(land_part[c]) if land_part.get(c) else None
        if inside:
            out[c] = lp if lp is not None else shapely.Polygon()
        else:
            out[c] = drop_slivers(shapely.difference(cells[c], lp)) if lp is not None else cells[c]
    return out


def drop_slivers(g, d=100):
    """海域块减去陆地后，会沿着自己深入内陆的泰森多边形边留下零宽碎条和尖刺；它们压在陆地块上，
    对齐公共边时被挖进陆地，低缩放简化后变成横穿内陆的长直线。先内缩再外扩 d 米（开运算），
    去掉宽度不足 2d 的部分；尖角用斜接保持原样，海岸线偏差不超过 d。"""
    g = shapely.make_valid(g)
    opened = shapely.buffer(shapely.buffer(g, -d, join_style="mitre"), d, join_style="mitre")
    kept = polys_only(opened)
    return kept if kept is not None else shapely.Polygon()



def read_lakes(path):
    """读 shapefile 多边形（外环顺时针、湖中岛逆时针），返回每个湖的湖面（外环并集减去岛）。"""
    import struct
    data = open(path, "rb").read()
    pos, out = 100, []
    while pos < len(data):
        _, words = struct.unpack(">ii", data[pos:pos + 8])
        rec = data[pos + 8:pos + 8 + words * 2]
        pos += 8 + words * 2
        if struct.unpack("<i", rec[:4])[0] != 5:
            continue
        nparts, npts = struct.unpack("<ii", rec[36:44])
        parts = list(struct.unpack(f"<{nparts}i", rec[44:44 + 4 * nparts])) + [npts]
        pts = np.frombuffer(rec[44 + 4 * nparts:44 + 4 * nparts + 16 * npts], dtype="<f8").reshape(-1, 2)
        outer, holes = [], []
        for a, b in zip(parts, parts[1:]):
            ring = shapely.LinearRing(pts[a:b])
            (holes if ring.is_ccw else outer).append(shapely.Polygon(ring))
        g = shapely.make_valid(shapely.union_all(outer))
        if holes:
            g = shapely.difference(g, shapely.make_valid(shapely.union_all(holes)))
        out.append(g)
    return np.array(out, dtype=object)


def polys_only(g):
    parts = [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 0]
    return shapely.multipolygons(parts) if parts else None


def write(path, feats):
    with open(path, "w") as fh:
        json.dump({"type": "FeatureCollection", "features": feats}, fh, separators=(",", ":"))
    print(path, f"{os.path.getsize(path) / 1e6:.1f} MB", len(feats))


def feature(g, props, tol=SIMPLIFY_M):
    g = shapely.simplify(g, tol)
    g = polys_only(g) if g is not None else None
    if g is None or g.is_empty:
        return None
    g = shapely.transform(g, from_merc)
    # 坐标精度 0.001 度（约 100 米），地图最大缩放下看不出差别；set_precision 降精度时保持几何有效
    g = polys_only(shapely.make_valid(g))
    if g is None:
        return None
    try:
        g = shapely.set_precision(g, 0.001)
    except shapely.errors.GEOSException:
        g = shapely.set_precision(g, 0.0001)
    g = polys_only(g)
    if g is None:
        return None
    g = shapely.orient_polygons(g, exterior_cw=False)  # GeoJSON 右手规则：外环逆时针，否则地图库会把部分外环当成洞
    return {"type": "Feature", "properties": props, "geometry": mapping(g)}


PALETTE = ["#c9a46b", "#8fb07a", "#c77d6a", "#7ea6c4", "#b48cc0", "#d6c36a",
           "#6fb3a3", "#c98ea4", "#a3a86a", "#9a8fd0", "#d49a5c", "#79b98a"]


def shade(hex_, f):
    """f>0 往白色混，f<0 往黑色混。"""
    c = [int(hex_[i:i + 2], 16) for i in (1, 3, 5)]
    t = 255 if f > 0 else 0
    c = [round(v + (t - v) * abs(f)) for v in c]
    return "#" + "".join(f"{v:02x}" for v in c)


def color_countries(unions, idx):
    """宗主国和附庸算一个"势力"，相邻势力用不同底色；附庸在宗主底色上调浅。"""
    owners = [o[0] for o in idx["tables"]["owner"]]
    pos = {t: i for i, t in enumerate(owners)}
    over = idx["overlord"]

    def top(t, depth=0):
        o = over.get(t)
        return top(o, depth + 1) if o and o in pos and o != t and depth < 5 else t

    realm = {k: pos[top(owners[k])] for k in range(len(owners))}
    keys = list(unions)
    geoms = np.array([shapely.buffer(unions[k], 3000) for k in keys], dtype=object)
    tree = STRtree(geoms)
    a, b = tree.query(geoms, predicate="intersects")
    nb = defaultdict(set)
    for i, j in zip(a, b):
        ri, rj = realm[keys[i]], realm[keys[j]]
        if ri != rj:
            nb[ri].add(rj)
            nb[rj].add(ri)
    realms = sorted(set(realm.values()), key=lambda r: -len(nb[r]))
    base = {}
    for r in realms:
        used = {base[x] for x in nb[r] if x in base}
        free = [c for c in range(len(PALETTE)) if c not in used] or list(range(len(PALETTE)))
        h = int(hashlib.md5(owners[r].encode()).hexdigest(), 16)
        base[r] = free[h % len(free)]
    colors = []
    for k, t in enumerate(owners):
        h = int(hashlib.md5(t.encode()).hexdigest(), 16)
        c = shade(PALETTE[base[realm[k]]], ((h % 13) - 6) / 100)
        if realm[k] != k:
            c = shade(c, 0.28)
        colors.append(c)
    with open(f"{DATA}/colors.json", "w") as fh:
        json.dump(colors, fh)
    print("realms", len(realms))


def fix_antimeridian(p):
    """跨 180° 经线的碎块（楚科奇、弗兰格尔岛、斐济）在 TopoJSON 里是一条横跨全球的边。
    先把西经 90° 以西的点平移 +360° 拼成完整形状（非洲、西欧不动），修复后在 180° 处切开，东侧部分移回西经。"""
    minx, _, maxx, _ = p.bounds
    if maxx - minx <= 180:
        return p.buffer(0)
    shifted = shapely.transform(p, lambda c: np.c_[np.where(c[:, 0] < -90, c[:, 0] + 360, c[:, 0]), c[:, 1]]).buffer(0)
    west = shapely.intersection(shifted, shapely.box(-180, -90, 180, 90))
    east = shapely.transform(shapely.intersection(shifted, shapely.box(180, -90, 540, 90)), lambda c: np.c_[c[:, 0] - 360, c[:, 1]])
    return shapely.union(west, east)


def main():
    t0 = time.time()
    idx = json.load(open(f"{DATA}/index.json"))
    cats = idx["tables"]["category"]
    locs = idx["locs"]
    n = len(locs)
    lon = np.array([l[4] for l in locs])
    lat = np.clip(np.array([l[5] for l in locs]), LAT_MIN + 0.5, LAT_MAX - 0.5)
    xy = np.c_[to_merc(lon, lat)]
    # 坐标重合的点稍微错开，否则泰森多边形会丢块
    _, inv, cnt = np.unique(np.round(xy, -1), axis=0, return_inverse=True, return_counts=True)
    for k in np.nonzero(cnt[inv] > 1)[0]:
        xy[k] += np.random.default_rng(k).normal(0, 300, 2)
    cat = np.array([cats[l[3]] for l in locs])

    # world-atlas 的 TopoJSON 量化后有 125 块自相交；整块 make_valid 会生出跨海的假陆地，逐块 buffer(0) 修
    raw = [p for f in json.load(open(LAND))["features"] for p in shapely.get_parts(shape(f["geometry"]))]
    land = shapely.union_all([q for p in raw for q in shapely.get_parts(fix_antimeridian(p)) if q.geom_type == "Polygon"])
    land = shapely.intersection(land, shapely.box(-180, LAT_MIN, 180, LAT_MAX))
    land = merc_geom(land)
    # Natural Earth 陆地把五大湖、须德海算作陆地，游戏里它们是海域地块，被陆地压得只剩碎条；
    # 把含海域地块中心点的湖面从陆地里挖掉，让湖里的海域块铺满真实湖面（湖泊类地块另有画法，不动）
    lakes = merc_geom(read_lakes(LAKES_SHP))
    sea_pts = shapely.points(xy[cat == "sea"])
    hit = np.unique(STRtree(lakes).query(sea_pts, predicate="within")[1])
    land = shapely.difference(land, shapely.union_all(lakes[hit]))
    print(f"carved lakes {len(hit)}  {time.time() - t0:.0f}s")
    step = 400_000
    tiles = []
    ymin, ymax = merc_y(LAT_MIN), merc_y(LAT_MAX)
    # clip_by_rect 在部分高纬瓦片会返回整块矩形，这里用精确求交；先按陆地碎块建索引提速
    parts = np.array(shapely.get_parts(land), dtype=object)
    ptree = STRtree(parts)
    for x0 in np.arange(-WX, WX, step):
        for y0 in np.arange(ymin, ymax, step):
            box = shapely.box(x0, y0, x0 + step, y0 + step)
            hit = ptree.query(box, predicate="intersects")
            if len(hit):
                t = shapely.union_all(shapely.intersection(parts[hit], box))
                if not t.is_empty:
                    tiles.append(t)
    tiles = np.array(tiles, dtype=object)
    tree = STRtree(tiles)
    print(f"land tiles {len(tiles)}  {time.time() - t0:.0f}s")

    # 湖泊：点落在陆地上的，只画点周围一小圈（否则草原上的湖会被泰森多边形撑得很大），再从陆地块里挖掉；
    # 点落在海岸线外的（里海、咸海这类 Natural Earth 当水面的）按海域处理。
    pts = shapely.points(xy)
    on_land = np.zeros(n, dtype=bool)
    hit_p, hit_t = tree.query(pts, predicate="intersects")
    on_land[hit_p] = True
    inland_lake = (cat == "lake") & on_land
    land_sel = np.nonzero(np.isin(cat, list(LAND_CATS - {"lake"})))[0]
    water_sel = np.nonzero((cat == "sea") | ((cat == "lake") & ~on_land))[0]

    geoms = [[] for _ in range(n)]
    water_km = np.where(cat[water_sel] == "lake", LAKE_WATER_KM, CAP_WATER_KM)
    for sel, inside, km in ((land_sel, True, CAP_LAND_KM), (water_sel, False, water_km)):
        cells = voronoi(xy[sel])
        cells = shapely.intersection(cells, cap(xy[sel], lat[sel], km))
        cells = clip(cells, tiles, tree, inside)
        for k, g in zip(sel, cells):
            if g is not None and not g.is_empty:
                geoms[k].append(g)
        print(f"{'land' if inside else 'water'} cells {len(sel)}  {time.time() - t0:.0f}s")

    lake_sel = np.nonzero(inland_lake)[0]
    both = np.r_[land_sel, lake_sel]
    vor = voronoi(xy[both])[len(land_sel):]
    lakes = shapely.intersection(vor, cap(xy[lake_sel], lat[lake_sel], LAKE_KM))
    lakes = clip(lakes, tiles, tree, True)
    lake_tree = STRtree(lakes)
    exact = [shapely.union_all(g) if g else None for g in geoms]
    for a, b in zip(*lake_tree.query(np.array([g if g is not None else shapely.Polygon() for g in exact], dtype=object), predicate="intersects")):
        exact[a] = shapely.difference(exact[a], lakes[b])
    for k, g in zip(lake_sel, lakes):
        if not g.is_empty:
            exact[k] = g
    print(f"inland lakes {len(lake_sel)}  {time.time() - t0:.0f}s")

    # 未简化的地块形状交给 build/build_topo.mjs：建共享边界的拓扑、整体简化，国界省界由地块拼出
    keep, shapes = [], []
    for i, g in enumerate(exact):
        if g is None:
            continue
        ll = shapely.transform(g, from_merc)
        v = polys_only(shapely.make_valid(ll))
        snapped = polys_only(shapely.set_precision(v, 1e-5)) if v is not None else None
        g = snapped or v or polys_only(ll)
        if g is None:
            print("drop", i, locs[i][0], ll.geom_type, ll.area)
            continue
        keep.append(i)
        shapes.append(g)
    # 陆地、海域、湖泊分开生成，再加上按网格切陆地留下的接缝，约 8000 块和邻居的公共边顶点对不上；
    # 拓扑认不出共享边，简化时两边各自走样，地图上露出碎缝。这里统一对齐所有公共边，
    # 重叠部分归面积小的一块（湖泊和小块不被吞掉）。
    shapes = shapely.coverage_clean(np.array(shapes, dtype=object), snapping_distance=1e-5, gap_width=1e-4, merge_strategy="min_area")
    bad = sum(1 for b in shapely.coverage_invalid_edges(shapes) if b is not None and not b.is_empty)
    print(f"coverage cleaned, unmatched {bad}")
    feats = []
    for i, g in zip(keep, shapes):
        g = polys_only(g)
        if g is None:
            print("drop after clean", i, locs[i][0])
            continue
        feats.append({"type": "Feature", "properties": {"i": i}, "geometry": mapping(g)})
    write(EXACT, feats)

    def dissolve(col, key, name):
        groups = defaultdict(list)
        for i, g in enumerate(exact):
            if g is not None and locs[i][col] >= 0 and cat[i] != "sea":
                groups[locs[i][col]].append(g)
        labels, unions = [], {}
        for k, gs in groups.items():
            u = shapely.union_all(gs)
            unions[k] = u
            if name == "countries":
                big = max(shapely.get_parts(u), key=lambda p: p.area)
                pt = shapely.ops.polylabel(big, tolerance=2000)
                lonlat = from_merc(np.array([[pt.x, pt.y]]))[0]
                # 面积按真实平方千米估算（墨卡托要乘 cos²）
                a = big.area * math.cos(math.radians(lonlat[1])) ** 2 / 1e6
                labels.append({"type": "Feature", "properties": {key: k, "a": round(a)},
                               "geometry": {"type": "Point", "coordinates": lonlat.tolist()}})
        if labels:
            write(f"{DATA}/labels.json", labels)
        return unions

    countries = dissolve(6, "o", "countries")
    color_countries(countries, idx)
    print(f"done {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
