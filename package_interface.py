"""Build a deterministic-format, checksum-verified UI release asset."""
import sys
from pathlib import Path
from ui_updates import make_bundle, sha

core, revision=sys.argv[1],int(sys.argv[2])
data=make_bundle(Path("web"),core,revision)
out=Path("HomeTapUI-"+str(revision)+".zip")
out.write_bytes(data)
out.with_suffix(".zip.sha256").write_text(sha(data)+"\n",encoding="ascii")
