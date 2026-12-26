"""Select UI-only updates by comparing HEAD with the latest published core."""
import re
import subprocess
import sys
from ui_updates import allowed

def ui_only(paths):
    return bool(paths) and all(
        (p.startswith("web/") and allowed(p[4:]))
        or p in {"README.md","tests/command_smoke.cjs"}
        for p in paths
    )

if __name__=="__main__":
    base=sys.argv[1]
    paths=subprocess.check_output(["git","diff","--name-only","--no-renames",base,"HEAD"],text=True).splitlines()
    print("ui" if ui_only(paths) else "core")
