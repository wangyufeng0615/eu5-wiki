"""按各 Mod 仓库的最新发布标签（vX.Y.Z）取数据，网站永远只展示已发布的版本。

- 版本号取自 `git describe --tags --match 'v*'`，不再在代码里手写。
- 仓库在标签之后有未发布改动（或工作区有别的会话在改）时，用 `git archive` 把标签时的
  受控文件导出到 build/cache/src/<repo>-<版本>/ 再读，不碰仓库工作区。
- dist/ 不进 Git，只能读本地构建：EU5 读 dist/release-<版本>/，CK3、V3 读 dist/descriptions_expanded/，
  并核对其中的版本号与标签一致，对不上就报错而不是发布错的数据。
"""
import json
import os
import re
import shutil
import subprocess
import tarfile
import io

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOD_ROOT = os.path.dirname(ROOT)
SRC_CACHE = os.path.join(ROOT, "build", "cache", "src")

# 各仓库被网站读取的受控路径（决定是否需要从标签导出）
READ_PATHS = {
    "eu5-location-descriptions": ["content", "data", "context"],
    "eu5-character-descriptions": ["data", "out", "translations"],
    "eu5-descriptions-expanded": ["data", "translations"],
    "eu4-province-descriptions": ["content", "data"],
    "ck3-descriptions-expanded": ["data", "translations"],
    "v3-descriptions-expanded": ["data", "translations"],
}
FLAT_DIST = {"ck3-descriptions-expanded", "v3-descriptions-expanded"}


def _git(repo_dir, *args, text=True):
    return subprocess.run(["git", "-C", repo_dir, *args], check=True, capture_output=True, text=text).stdout


def repo_dir(repo):
    return os.path.join(MOD_ROOT, repo)


def latest_tag(repo):
    tag = _git(repo_dir(repo), "describe", "--tags", "--abbrev=0", "--match", "v[0-9]*").strip()
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise SystemExit(f"{repo}: 最新标签不是 vX.Y.Z：{tag!r}")
    return tag


def version(repo):
    return latest_tag(repo)[1:]


def source_dir(repo):
    """返回与最新标签内容一致的目录：仓库本身（干净且无未发布改动）或标签导出的缓存。"""
    d, tag, paths = repo_dir(repo), latest_tag(repo), READ_PATHS[repo]
    dirty = _git(d, "status", "--porcelain", "--", *paths).strip()
    ahead = subprocess.run(["git", "-C", d, "diff", "--quiet", tag, "--", *paths]).returncode != 0
    if not dirty and not ahead:
        return d
    out = os.path.join(SRC_CACHE, f"{repo}-{tag[1:]}")
    stamp = os.path.join(out, ".tag")
    commit = _git(d, "rev-list", "-n", "1", tag).strip()
    if os.path.exists(stamp) and open(stamp).read().strip() == commit:
        return out
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    blob = _git(d, "archive", "--format=tar", tag, "--", *paths, text=False)
    with tarfile.open(fileobj=io.BytesIO(blob)) as tf:
        tf.extractall(out, filter="data")
    with open(stamp, "w") as fh:
        fh.write(commit)
    why = "工作区有未提交改动" if dirty else "标签后有未发布改动"
    print(f"[Source] {repo}: {why}，改读 {tag} 导出副本")
    return out


def dist_dir(repo):
    """本地构建的 dist 目录，并核对版本号与最新标签一致。"""
    d, ver = repo_dir(repo), version(repo)
    if repo in FLAT_DIST:
        out = os.path.join(d, "dist", "descriptions_expanded")
        meta = os.path.join(out, ".metadata", "metadata.json")
        if os.path.exists(meta):
            built = json.load(open(meta, encoding="utf-8")).get("version")
        else:
            m = re.search(r'^version="([^"]+)"', open(os.path.join(out, "descriptor.mod"), encoding="utf-8").read(), re.M)
            built = m and m.group(1)
    else:
        out = os.path.join(d, "dist", f"release-{ver}")
        built = ver if os.path.isdir(out) else None
    if built != ver:
        raise SystemExit(f"{repo}: 本地 dist 是 {built or '缺失'}，最新标签是 v{ver}；先在该仓库构建发布版")
    return out


def versions(mods):
    """{steam_id: 版本}，按 i18n.MODS 里的 repo 字段解析。"""
    return {mid: version(m["repo"]) for mid, m in mods.items()}
