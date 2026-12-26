"""Versioned, verified interface bundles; no installer or Python from UI ZIPs."""
import hashlib
import io
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

REQUIRED = frozenset(("index.html","app.js","style.css","icons.svg","classic.css",
                      "theme.js","original.css","original.js","command.css","command.js"))
EXTENSIONS = {".css",".js",".svg",".png",".jpg",".jpeg",".webp",".gif",".woff2"}
MAX_FILE = 5_000_000
MAX_TOTAL = 20_000_000

def allowed(name):
    return (isinstance(name,str) and len(name)<=180
            and all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*",part) and not part.endswith(".")
                    for part in name.split("/"))
            and (name=="index.html" or Path(name).suffix.lower() in EXTENSIONS))

def sha(data):
    return hashlib.sha256(data).hexdigest()

def make_bundle(web, core, revision):
    files = {p.relative_to(web).as_posix():p.read_bytes()
             for p in sorted(web.rglob("*")) if p.is_file() and allowed(p.relative_to(web).as_posix())}
    if not REQUIRED <= files.keys():
        raise ValueError("Missing interface files")
    if len(files)>200 or sum(map(len,files.values()))>MAX_TOTAL or any(len(d)>MAX_FILE for d in files.values()):
        raise ValueError("Interface size limit")
    # Windows paths are case-insensitive.
    if len({n.lower() for n in files})!=len(files):
        raise ValueError("Duplicate interface paths")
    manifest = dict(core=core, revision=revision, files={n:sha(d) for n,d in files.items()})
    out=io.BytesIO()
    with zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json",json.dumps(manifest,sort_keys=True))
        for n,d in files.items():
            z.writestr(n,d)
    return out.getvalue()

class Interface:
    def __init__(self,bundled,root,core):
        if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",core):
            raise ValueError("Invalid engine version")
        self.bundled=Path(bundled)
        self.root=Path(root)/core
        self.core=core
        self.base=int(core.rsplit(".",1)[1])
        self.revision=self.base
        self.versions={self.base:self.bundled}
        # Only complete, compatible packages are eligible; older engines never load newer-engine UI.
        if self.root.is_dir():
            for p in self.root.iterdir():
                if p.is_dir() and p.name.isascii() and p.name.isdigit() and not p.is_symlink():
                    try:
                        revision=int(p.name)
                        if revision>self.base and self.validate(p,revision):
                            self.versions[revision]=p
                    except (OSError,ValueError,TypeError,KeyError):
                        continue
        self.revision=max(self.versions)

    def validate(self,path,revision):
        m=json.loads((path/"manifest.json").read_text(encoding="utf-8"))
        if m["core"]!=self.core or m["revision"]!=revision or not isinstance(m["files"],dict):
            return False
        files=m["files"]
        if not REQUIRED<=files.keys() or len(files)>200 or len({n.lower() for n in files})!=len(files):
            return False
        total=0
        for n,digest in files.items():
            if not allowed(n):
                return False
            p=path/n
            if p.is_symlink() or not p.is_file() or not p.resolve().is_relative_to(path.resolve()):
                return False
            size=p.stat().st_size
            total+=size
            if size>MAX_FILE or total>MAX_TOTAL or sha(p.read_bytes())!=digest:
                return False
        return True

    def install(self,data,revision):
        if type(revision) is not int or revision<=self.revision:
            raise ValueError("Interface is not newer")
        self.root.mkdir(parents=True,exist_ok=True)
        stage=Path(tempfile.mkdtemp(prefix=".stage-",dir=self.root))
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                infos=z.infolist()
                names=[i.filename for i in infos]
                if (len(names)>201 or len({n.lower() for n in names})!=len(names)
                    or "manifest.json" not in names or any(i.is_dir() or i.file_size>MAX_FILE for i in infos)
                    or sum(i.file_size for i in infos)>MAX_TOTAL+100_000
                    or any(n!="manifest.json" and not allowed(n) for n in names)):
                    raise ValueError("Unsafe interface archive")
                manifest=json.loads(z.read("manifest.json"))
                if (not isinstance(manifest.get("files"),dict)
                    or set(names)!={"manifest.json",*manifest["files"]}):
                    raise ValueError("Unexpected interface archive contents")
                for n in names:
                    p=stage/n
                    p.parent.mkdir(parents=True,exist_ok=True)
                    p.write_bytes(z.read(n))
            if not self.validate(stage,revision):
                raise ValueError("Interface compatibility or integrity check failed")
            dest=self.root/str(revision)
            # A failed old installation is not active and may be replaced.
            if dest.exists():
                if dest.is_symlink() or not dest.is_dir():
                    raise ValueError("Unexpected interface destination")
                shutil.rmtree(dest)
            stage.rename(dest)
            self.versions[revision]=dest
            self.revision=revision
        finally:
            if stage.exists():
                shutil.rmtree(stage,ignore_errors=True)

    def asset(self,name,revision=None):
        if not allowed(name):
            return None
        root=self.versions.get(self.revision if revision is None else revision)
        if root is None:
            return None
        p=root/name
        if not p.is_file() or not p.resolve().is_relative_to(root.resolve()):
            return None
        return p

    def index(self):
        revision=self.revision
        p=self.asset("index.html",revision)
        html=p.read_text(encoding="utf-8")
        # Pin the document's own script and stylesheet URLs to its immutable version.
        def pin(m):
            name=m.group(2)
            return m.group(1)+"/ui/"+str(revision)+"/"+name+m.group(3) if self.asset(name,revision) else m.group(0)
        return re.sub(r"""((?:src|href)=["'])/([^"'?#]+)(["'])""",pin,html)
