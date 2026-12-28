#!/usr/bin/env python3
"""
Drop-in installer for the first-party visit counter (analytics.js).

Run it from the site root (the folder with server.js):

    python3 apply-analytics.py
    python3 apply-analytics.py --root /workspace/deploy

It is idempotent: running it twice changes nothing the second time.
Every edit is anchored on an exact line and asserts; if an anchor moved it
stops with a clear message and leaves the file untouched, instead of writing
a half patch.

What it does:
  1. copies analytics.js into the site root
  2. server.js: requires the module and calls its hook at the top of the
     request handler (before any routing, so it can count and serve the
     private stats page)
  3. robots: adds "Disallow: /s-" so the stats page is never crawled
  4. public/js/app.js: a tiny first-party beacon on in-app (hash) navigation,
     and the privacy text corrected to describe what is actually counted
  5. public/sw.js: bumps the cache version so clients pick up the new app.js
"""

import argparse
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

STATS_DISALLOW = "Disallow: /s-"


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(p, s):
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(s)
    os.replace(tmp, p)


def patch(path, edits, label):
    """edits: list of (anchor, replacement_or_None, description)"""
    s = read(path)
    changed = False
    for old, new, what in edits:
        if new is None:
            continue
        if new.strip() and new.strip() in s and old not in s:
            print("  = already applied: %s" % what)
            continue
        n = s.count(old)
        if n != 1:
            print("  ! anchor for '%s' found %d times in %s — stopping" % (what, n, path))
            sys.exit(2)
        s = s.replace(old, new, 1)
        changed = True
        print("  + %s" % what)
    if changed:
        write(path, s)
    return changed


# --------------------------------------------------------------------------
# server.js
# --------------------------------------------------------------------------

REQUIRE_ANCHOR = "const DB_FILE = path.join(DATA, 'db.json');"
REQUIRE_LINE = (
    REQUIRE_ANCHOR
    + "\n"
    + "// عدّاد الزيارات: يعمل على الخادم نفسه، بدون أي خدمة خارجية\n"
    + "const analytics = require('./analytics')({ dataDir: DATA });"
)

HOOK_ANCHOR = "  const method = req.method;"
HOOK_LINE = (
    HOOK_ANCHOR
    + "\n\n"
    + "  // عدّاد الزيارات + صفحة الإحصائيات الخاصة (تتعامل مع طلبها وترجع true، غير كده مفيش أي تأثير)\n"
    + "  if (analytics.handle(req, res, pathname, method, parsed)) return;"
)


def patch_server(root):
    p = os.path.join(root, "server.js")
    if not os.path.exists(p):
        print("! server.js not found in", root)
        sys.exit(2)
    s = read(p)
    if "require('./analytics')" not in s:
        patch(p, [(REQUIRE_ANCHOR, REQUIRE_LINE, "server.js: require analytics")], "server")
        s = read(p)
    else:
        print("  = already applied: server.js require")
    if "analytics.handle(" not in s:
        patch(p, [(HOOK_ANCHOR, HOOK_LINE, "server.js: request hook")], "server")
    else:
        print("  = already applied: server.js hook")
    s = read(p)
    # robots: the text may be inline in server.js or a real public/robots.txt
    if STATS_DISALLOW in s:
        print("  = already applied: robots disallow")
    elif "Disallow: /api/" in s:
        # keep it inside whatever JS string holds the robots text: an escaped
        # newline is a newline in a template literal and in a quoted string alike
        s = s.replace("Disallow: /api/", "Disallow: /api/\\n" + STATS_DISALLOW, 1)
        write(p, s)
        print("  + robots: " + STATS_DISALLOW)
    else:
        rb = os.path.join(root, "public", "robots.txt")
        if os.path.exists(rb):
            t = read(rb)
            if STATS_DISALLOW not in t:
                t = t.replace("Disallow: /api/", "Disallow: /api/\n" + STATS_DISALLOW, 1)
                write(rb, t)
                print("  + public/robots.txt: " + STATS_DISALLOW)
            else:
                print("  = already applied: robots disallow")
        else:
            print("  ~ robots: no robots route found — skipped (the stats page also sends X-Robots-Tag: noindex)")


# --------------------------------------------------------------------------
# public/js/app.js
# --------------------------------------------------------------------------

BEACON_ANCHOR = "  window.addEventListener('hashchange', route);"
BEACON_CODE = BEACON_ANCHOR + """
  // عدّاد الزيارات: نبضة صغيرة عند التنقل داخل الموقع فقط (لا تعطّل الصفحة، ولا تعمل مع إشارة عدم التتبع)
  window.addEventListener('hashchange', () => {
    try {
      const dnt = navigator.doNotTrack || window.doNotTrack || navigator.msDoNotTrack;
      if (dnt === '1' || dnt === 'yes' || navigator.globalPrivacyControl === true) return;
      const body = JSON.stringify({ p: '/#/' + String(location.hash || '').replace(/^#\\/?/, '') });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/pv', new Blob([body], { type: 'application/json' }));
      else fetch('/api/pv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    } catch (_) {}
  });"""

EN_DATA_OLD = "      <li>Automatic technical data: IP address, device and browser type, operating system, the pages you visited, the file you downloaded and the time of the visit. This is used for visit statistics and to protect the site from automated downloading.</li>"
EN_DATA_NEW = """      <li>Automatic technical data: device and browser type, operating system, the pages you visited, the file you downloaded and the time of the visit. This is used for visit statistics and to protect the site from automated downloading.</li>
      <li>We do not store the IP address of any visitor. To count unique visitors an address is turned into a one-way hash with a salt that changes every day, and that hash cannot be traced back to a person.</li>"""

EN_COOKIE_OLD = "      <li>The site uses cookies that are necessary to run the pages and to remember the chosen language (Arabic or English).</li>"
EN_COOKIE_NEW = EN_COOKIE_OLD + """
      <li>Our own visit counter runs on this server, not on anyone else's. It sets one first-party cookie (from this site, not from any outside company) so that a returning browser is not counted as a new visitor, and it records which pages were opened and which files were downloaded. It stores no IP address, it does not follow you to other sites, and it does not run at all when your browser sends a Do Not Track signal.</li>"""

AR_DATA_OLD = "      <li>بيانات تقنية تلقائية: عنوان IP، نوع الجهاز والمتصفح، نظام التشغيل، الصفحات التي زرتها، الملف الذي حمّلته، ووقت الزيارة. تُستخدم لإحصاءات الزيارات وحماية الموقع من التحميل الآلي.</li>"
AR_DATA_NEW = """      <li>بيانات تقنية تلقائية: نوع الجهاز والمتصفح، نظام التشغيل، الصفحات التي زرتها، الملف الذي حمّلته، ووقت الزيارة. تُستخدم لإحصاءات الزيارات وحماية الموقع من التحميل الآلي.</li>
      <li>لا نخزّن عنوان IP لأي زائر. ولعدّ الزوار الفريدين يتحوّل العنوان إلى بصمة مشفّرة في اتجاه واحد (hash) بملح يتغيّر كل يوم، ولا يمكن الرجوع منها إلى شخص.</li>"""

AR_COOKIE_OLD = "      <li>يستخدم الموقع كوكيز ضرورية لتشغيل الصفحات وتذكّر اللغة المختارة (عربي/إنجليزي).</li>"
AR_COOKIE_NEW = AR_COOKIE_OLD + """
      <li>عدّاد الزيارات عندنا يعمل على خادم الموقع نفسه وليس عند أي شركة خارجية. يضع كوكي واحد من طرف أول (من موقعنا) حتى لا يُحسب المتصفح العائد زائرًا جديدًا، ويسجّل الصفحات التي فُتحت والملفات التي حُمّلت. لا يخزّن عنوان IP، ولا يتتبعك في مواقع أخرى، ولا يعمل إطلاقًا إذا كان متصفحك يرسل إشارة «عدم التتبع» (Do Not Track).</li>"""


def patch_app(root):
    """returns True when app.js changed"""
    p = os.path.join(root, "public", "js", "app.js")
    if not os.path.exists(p):
        print("! public/js/app.js not found")
        sys.exit(2)
    s = read(p)
    edits = []
    if "/api/pv" in s:
        print("  = already applied: app.js beacon")
    else:
        edits.append((BEACON_ANCHOR, BEACON_CODE, "app.js: in-app navigation beacon"))
    if EN_DATA_NEW.splitlines()[0] in s and "one-way hash" in s:
        print("  = already applied: privacy EN")
    else:
        edits.append((EN_DATA_OLD, EN_DATA_NEW, "privacy EN: data we collect"))
        edits.append((EN_COOKIE_OLD, EN_COOKIE_NEW, "privacy EN: own counter cookie"))
    if "بصمة مشفّرة في اتجاه واحد" in s:
        print("  = already applied: privacy AR")
    else:
        edits.append((AR_DATA_OLD, AR_DATA_NEW, "privacy AR: البيانات التي نجمعها"))
        edits.append((AR_COOKIE_OLD, AR_COOKIE_NEW, "privacy AR: كوكي العدّاد"))
    return patch(p, edits, "app")


def patch_sw(root):
    p = os.path.join(root, "public", "sw.js")
    if not os.path.exists(p):
        print("  ~ no service worker — skipped")
        return
    s = read(p)
    m = re.search(r"const CACHE = 'sofa-v(\d+)';", s)
    if not m:
        print("  ~ cache version not found — skipped")
        return
    nxt = int(m.group(1)) + 1
    s = s[: m.start()] + "const CACHE = 'sofa-v%d';" % nxt + s[m.end():]
    write(p, s)
    print("  + sw.js: cache sofa-v%d" % nxt)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=os.getcwd())
    a = ap.parse_args()
    root = os.path.abspath(a.root)

    src = os.path.join(HERE, "analytics.js")
    if not os.path.exists(src):
        src = os.path.join(root, "analytics.js")
    dst = os.path.join(root, "analytics.js")
    if os.path.abspath(src) != os.path.abspath(dst):
        shutil.copyfile(src, dst)
    print("  + analytics.js -> %s" % dst)

    patch_server(root)
    if patch_app(root):
        patch_sw(root)
    else:
        print("  = app.js unchanged, service-worker cache left alone")
    print("done. restart the app (node server.js) and open the stats path.")


if __name__ == "__main__":
    main()
