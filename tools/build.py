#!/usr/bin/env python3
"""Write the catalogue from projects.json into index.html.

The page works without this step: app.js draws the list from projects.json in
the browser. This script copies the same list into index.html so that readers
without JavaScript, and crawlers, get the full index too.

    python3 tools/build.py          rewrite index.html
    python3 tools/build.py --check  change nothing; exit 1 if index.html is stale

Standard library only. The markup must match app.js.
"""

import json
import re
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "projects.json"
PAGE = ROOT / "index.html"
GO8 = "https://go8.eu/app/"
GITHUB = "https://github.com/"
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
REPO_NAME = re.compile(r"^[A-Za-z0-9._-]+$")
UPSTREAM = re.compile(r"^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$")
DATE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")


def fail(message):
    sys.exit("projects.json: " + message)


def load():
    try:
        data = json.loads(DATA.read_text(encoding="utf-8"))
    except json.JSONDecodeError as err:
        fail("not valid JSON (%s)" % err)
    return data


def validate(data):
    if not REPO_NAME.match(data.get("org", "")):
        fail('"org" is missing or not a GitHub name')
    cats = [c.get("id") for c in data.get("categories", [])]
    if len(set(cats)) != len(cats) or not all(cats) or "all" in cats:
        fail("category ids must be unique, non-empty and not \"all\"")
    seen = set()
    for p in data.get("projects", []):
        name = p.get("name", "")
        where = name or "(unnamed project)"
        if not REPO_NAME.match(name):
            fail("%s: \"name\" must be the repository name" % where)
        if name.lower() in seen:
            fail("%s: listed twice" % where)
        seen.add(name.lower())
        if p.get("category") not in cats:
            fail("%s: unknown category %r" % (where, p.get("category")))
        if not p.get("description"):
            fail("%s: needs a description" % where)
        if "updated" in p and not DATE.match(p["updated"]):
            fail("%s: \"updated\" must look like 2026-12-25" % where)
        if "upstream" in p and not UPSTREAM.match(p["upstream"]):
            fail("%s: \"upstream\" must look like owner/repo" % where)
        if p.get("fork") and not p.get("upstream"):
            fail("%s: a fork needs \"upstream\"" % where)
        for key in ("fork", "archived"):
            if key in p and not isinstance(p[key], bool):
                fail("%s: %r must be true or false" % (where, key))
        if not isinstance(p.get("tags", []), list):
            fail("%s: \"tags\" must be a list" % where)
        if "go8" in p and not re.fullmatch(r"[a-z0-9-]+", str(p["go8"])):
            fail("%s: \"go8\" must be the app's slug on go8.eu, like sourcemap-detector" % where)
        featured = p.get("featured")
        if featured:
            urls = [featured.get("video")] + [l.get("url") for l in featured.get("links", [])]
            for url in urls:
                if url and not url.startswith("https://"):
                    fail("%s: featured links must start with https://" % where)
            image = featured.get("image")
            if image and not (ROOT / image).is_file():
                fail("%s: image %s does not exist" % (where, image))


def e(text):
    return escape(str(text), quote=True)


def month_year(iso):
    return "%s %s" % (MONTHS[int(iso[5:7]) - 1], iso[:4])


def sort_key(p):
    """Own projects first, featured ones leading, then newest, then name."""
    newest_first = tuple(-ord(ch) for ch in p.get("updated", ""))
    return (bool(p.get("fork")), 0 if p.get("featured") else 1, newest_first, p["name"].lower())


def render_entry(p, org, labels):
    fork = p.get("fork") is True
    out = ['<li class="entry"><div class="entry-head"><p class="entry-name">']
    out.append('<a href="%s%s/%s">%s</a>' % (GITHUB, e(org), e(p["name"]), e(p["name"])))
    if fork:
        out.append('<span class="flag flag-fork">Fork</span>')
    if p.get("archived"):
        out.append('<span class="flag flag-archived">Archived</span>')
    out.append("</p>")
    if p.get("upstream"):
        out.append('<p class="entry-origin">%s<a href="%s%s">%s</a></p>' % (
            "Fork of " if fork else "Based on ", GITHUB, e(p["upstream"]), e(p["upstream"])))
    out.append('</div><div class="entry-body"><p class="entry-desc">%s</p>' % e(p["description"]))
    if p.get("tags"):
        out.append('<ul class="entry-tags" aria-label="Tags">%s</ul>' % "".join(
            "<li>%s</li>" % e(tag) for tag in p["tags"]))
    out.append('</div><ul class="entry-meta">')
    out.append('<li class="cat cat-%s">%s</li>' % (e(p["category"]), e(labels[p["category"]])))
    if p.get("go8"):
        out.append('<li><a class="go8" href="%s%s">Download from go8</a></li>' % (GO8, e(p["go8"])))
    lang_license = " \u00b7 ".join(x for x in (p.get("language"), p.get("license")) if x)
    if lang_license:
        out.append("<li>%s</li>" % e(lang_license))
    if p.get("updated"):
        out.append('<li>Updated <time datetime="%s">%s</time></li>' % (e(p["updated"]), month_year(p["updated"])))
    stars = p.get("stars", 0)
    if stars > 0:
        out.append('<li><span aria-hidden="true">\u2605</span> %d<span class="visually-hidden"> %s</span></li>' % (
            stars, "star" if stars == 1 else "stars"))
    out.append("</ul></li>")
    return "".join(out)


def render_group(group_id, title, items, org, labels):
    if not items:
        return ""
    lines = ['<section class="group" aria-labelledby="%s">' % group_id,
             '<h3 class="group-title" id="%s">%s <span class="count">%d</span></h3>' % (group_id, title, len(items)),
             '<ul class="entries">']
    lines += [render_entry(p, org, labels) for p in items]
    lines += ["</ul>", "</section>"]
    return "\n".join(lines)


def render_list(data):
    labels = {c["id"]: c["label"] for c in data["categories"]}
    ordered = sorted(data["projects"], key=sort_key)
    own = [p for p in ordered if not p.get("fork")]
    forks = [p for p in ordered if p.get("fork")]
    groups = [render_group("group-own", "Own projects", own, data["org"], labels),
              render_group("group-forks", "Forks", forks, data["org"], labels)]
    return "\n".join(g for g in groups if g)


def render_featured(data):
    cards = []
    for p in data["projects"]:
        f = p.get("featured")
        if not f:
            continue
        repo = "%s%s/%s" % (GITHUB, data["org"], p["name"])
        out = ['<article class="feature">']
        if f.get("image"):
            out.append('<a class="feature-shot" href="%s"><img src="%s" alt="%s" width="1920" height="1080" loading="lazy" decoding="async">' % (
                e(f.get("video") or repo), e(f["image"]), e(f.get("imageAlt", ""))))
            if f.get("video"):
                out.append('<span class="feature-play">Watch the walkthrough</span>')
            out.append("</a>")
        out.append('<div class="feature-text"><h3><a href="%s">%s</a></h3><p>%s</p><ul class="feature-links">' % (
            e(repo), e(f.get("title") or p["name"]), e(f.get("summary") or p["description"])))
        if f.get("video"):
            out.append('<li><a href="%s">Walkthrough video</a></li>' % e(f["video"]))
        for link in f.get("links", []):
            out.append('<li><a href="%s">%s</a></li>' % (e(link["url"]), e(link["label"])))
        out.append('<li><a href="%s">Source</a></li></ul></div></article>' % e(repo))
        cards.append("".join(out))
    return "\n".join(cards)


def render_tabs(data):
    counts = {}
    for p in data["projects"]:
        counts[p["category"]] = counts.get(p["category"], 0) + 1
    tabs = [("all", "All", len(data["projects"]))]
    tabs += [(c["id"], c["label"], counts.get(c["id"], 0)) for c in data["categories"]]
    lines = []
    for tab_id, label, count in tabs:
        selected = tab_id == "all"
        lines.append(
            '<button type="button" role="tab" id="tab-%s" class="tab%s" data-cat="%s" aria-selected="%s" '
            'aria-controls="panel" tabindex="%s">%s <span class="tab-count">%d</span></button>' % (
                e(tab_id), "" if count else " is-empty", e(tab_id), "true" if selected else "false",
                "0" if selected else "-1", e(label), count))
    return "\n".join(lines)


def render_lede(data):
    total = len(data["projects"])
    forks = sum(1 for p in data["projects"] if p.get("fork"))
    return "%d public repositories: %d started here and %d %s of other people\u2019s projects." % (
        total, total - forks, forks, "fork" if forks == 1 else "forks")


def render_status(data):
    total = len(data["projects"])
    return "%d %s" % (total, "repository" if total == 1 else "repositories")


def fill(page, name, content, inline=False):
    pattern = re.compile(r"(<!-- build:%s -->)(.*?)(<!-- /build:%s -->)" % (name, name), re.S)
    if not pattern.search(page):
        sys.exit("index.html: missing the <!-- build:%s --> markers" % name)
    body = content if inline else "\n" + content + "\n"
    return pattern.sub(lambda m: m.group(1) + body + m.group(3), page, count=1)


def main():
    data = load()
    validate(data)
    page = PAGE.read_text(encoding="utf-8")
    built = page
    built = fill(built, "lede", render_lede(data), inline=True)
    built = fill(built, "status", render_status(data), inline=True)
    built = fill(built, "featured", render_featured(data))
    built = fill(built, "tabs", render_tabs(data))
    built = fill(built, "list", render_list(data))

    if "--check" in sys.argv[1:]:
        if built != page:
            sys.exit("index.html is out of date. Run: python3 tools/build.py")
        print("index.html is up to date (%d projects)." % len(data["projects"]))
        return
    if built != page:
        PAGE.write_text(built, encoding="utf-8")
        print("index.html updated (%d projects)." % len(data["projects"]))
    else:
        print("index.html already up to date (%d projects)." % len(data["projects"]))


if __name__ == "__main__":
    main()
