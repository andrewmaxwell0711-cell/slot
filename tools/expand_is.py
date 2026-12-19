"""Expand CSS :is(...) into plain selector lists (Android System WebView < 88 drops any rule using :is()).
Usage: python3 tools/expand_is.py file.css [...]   (rewrites in place; comments are preserved)"""
import re
import sys

COMMENT = re.compile(r"/\*.*?\*/", re.S)


def split_top(s):
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur); cur = ""
        else:
            cur += ch
    out.append(cur)
    return out


def expand_selector(sel):
    i = sel.find(":is(")
    if i < 0:
        return [sel]
    depth, j = 0, i + 3
    while True:
        if sel[j] == "(":
            depth += 1
        elif sel[j] == ")":
            depth -= 1
            if depth == 0:
                break
        j += 1
    inner = split_top(sel[i + 4:j])
    res = []
    for alt in inner:
        res += expand_selector(sel[:i] + alt.strip() + sel[j + 1:])
    return res


def fix(css):
    # Protect comments, rewrite preludes, restore comments.
    keep = []
    css2 = COMMENT.sub(lambda m: (keep.append(m.group(0)), f"\x00{len(keep) - 1}\x00")[1], css)

    def rep(m):
        lead, prelude = "", m.group(1)
        if ":is(" not in prelude or prelude.lstrip().startswith("@"):
            return m.group(0)
        ws = re.match(r"\s*", prelude).group(0)
        sels = []
        for s in split_top(prelude.strip()):
            sels += [x.strip() for x in expand_selector(s.strip())]
        return lead + ws + ",".join(sels) + "{"

    # The prelude runs from the previous {, }, ; or comment to the next {; lookbehinds keep "@media(...){"
    # from swallowing the brace that starts the first rule inside it.
    css2 = re.sub(r"(?:(?<=^)|(?<=[{};\x00]))([^{};\x00]*?)\{", rep, css2)
    return re.sub(r"\x00(\d+)\x00", lambda m: keep[int(m.group(1))], css2)


for path in sys.argv[1:]:
    src = open(path, encoding="utf-8").read()
    out = fix(src)
    open(path, "w", encoding="utf-8").write(out)
    print(path, "remaining :is( outside comments:", COMMENT.sub("", out).count(":is("))
