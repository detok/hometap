"""Download a complete published HomeTap installer to a private staging directory."""
import hashlib
import os
from pathlib import Path
import re
import tempfile
import aiohttp
from yarl import URL

API="https://api.github.com/repos/detok/hometap/releases"
ROOT="https://github.com/detok/hometap/releases/download/"
HOSTS={"github.com","api.github.com","objects.githubusercontent.com","release-assets.githubusercontent.com"}


def select(releases,current):
    choices=[]
    for r in releases:
        tag=r.get("tag_name","")
        if r.get("draft") or not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+",tag):
            continue
        names={a["name"] for a in r.get("assets",[])}
        if {"HomeTapSetup.exe","HomeTapSetup.exe.sha256"}<=names:
            choices.append((tuple(map(int,tag[1:].split("."))),tag))
    if choices and max(choices)[0]>tuple(map(int,current.split("."))):
        return max(choices)[1]


async def download(session,url,limit):
    url=URL(url)
    for _ in range(5):
        if url.scheme!="https" or url.host not in HOSTS or url.port!=443 or url.user:
            raise ValueError("Unexpected download host")
        async with session.get(url,allow_redirects=False) as res:
            if res.status in (301,302,303,307,308):
                url=url.join(URL(res.headers["Location"],encoded=True))
                continue
            if res.status!=200:
                raise RuntimeError("GitHub response "+str(res.status))
            data=bytearray()
            async for chunk in res.content.iter_chunked(65536):
                data.extend(chunk)
                if len(data)>limit:
                    raise ValueError("Download size limit exceeded")
            return data
    raise ValueError("Redirect limit exceeded")


async def check(current):
    import json
    async with aiohttp.ClientSession(headers={"User-Agent":"HomeTap/"+current},timeout=aiohttp.ClientTimeout(total=150)) as session:
        tag=select(json.loads(await download(session,API+'?per_page=100',12_000_000)),current)
        if not tag:
            return None
        url=ROOT+tag+"/HomeTapSetup.exe"
        expected=(await download(session,url+".sha256",256)).decode("ascii").strip().lower()
        data=await download(session,url,140_000_000)
        if not data.startswith(b"MZ") or hashlib.sha256(data).hexdigest()!=expected:
            raise ValueError("Installer checksum mismatch")
        root=Path(os.environ["LOCALAPPDATA"])/"HomeTap"/"Updates"
        root.mkdir(parents=True,exist_ok=True)
        for old in root.glob("HomeTap-*.exe"):
            try:
                old.unlink()
            except OSError:
                pass
        with tempfile.NamedTemporaryFile(dir=root,prefix="HomeTap-",suffix=".exe",delete=False) as stage:
            stage.write(data)
        return tag[1:],Path(stage.name)

def select_ui(assets,current_revision):
    names={a.get("name","") for a in assets}
    revisions=[]
    for name in names:
        m=re.fullmatch(r"HomeTapUI-([0-9]+)\.zip",name)
        if m and name+".sha256" in names and int(m.group(1))>current_revision:
            revisions.append(int(m.group(1)))
    return max(revisions,default=None)


async def check_interface(current,interface,apply=True):
    """UI assets live on their exact compatible core release, not a new release tag."""
    import json
    async with aiohttp.ClientSession(headers={"User-Agent":"HomeTap/"+current},timeout=aiohttp.ClientTimeout(total=60)) as session:
        release=json.loads(await download(session,API+"/tags/v"+current,12_000_000))
        assets=[]
        for page in range(1,21):
            part=json.loads(await download(session,API+"/"+str(int(release["id"]))+"/assets?per_page=100&page="+str(page),2_000_000))
            assets.extend(part)
            if len(part)<100:
                break
        revision=select_ui(assets,interface.revision)
        if revision is None:
            return None
        if not apply:
            return revision
        url=ROOT+"v"+current+"/HomeTapUI-"+str(revision)+".zip"
        expected=(await download(session,url+".sha256",256)).decode("ascii").strip().lower()
        data=await download(session,url,22_000_000)
        if not re.fullmatch(r"[0-9a-f]{64}",expected) or hashlib.sha256(data).hexdigest()!=expected:
            raise ValueError("Interface checksum mismatch")
        import asyncio
        await asyncio.to_thread(interface.install,data,revision)
        return revision
