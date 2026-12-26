"""Local cache of original RX-V677 web artwork. Never execute receiver HTML or JS."""
import asyncio
from pathlib import Path
import tempfile
import aiohttp
from aiohttp import web
from devices import private_ip

SIZES=((1572,600),(1,439),(1,439),(1,439),(1,439),(1,439),(261,1),(207,1),(1,400),(800,625),(300,3330))
NAMES=tuple(f"img{i}.jpg" for i in range(len(SIZES)))
LIMIT=256*1024


def jpeg_size(data):
    """Read the JPEG SOF dimensions without decoding untrusted pixels."""
    if not data.startswith(b"\xff\xd8") or not data.endswith(b"\xff\xd9"):
        return None
    p=2
    while p+4<=len(data) and data[p]==255:
        while p<len(data) and data[p]==255:
            p+=1
        if p>=len(data):
            break
        marker=data[p]
        p+=1
        if marker in (0xd9,0xda):
            break
        if marker==1 or 0xd0<=marker<=0xd7:
            continue
        n=int.from_bytes(data[p:p+2],"big")
        if n<2 or p+n>len(data):
            break
        if marker in (0xc0,0xc1,0xc2) and n>=8:
            return int.from_bytes(data[p+5:p+7],"big"),int.from_bytes(data[p+3:p+5],"big")
        p+=n
    return None


def valid(data,index):
    return len(data)<=LIMIT and jpeg_size(data)==SIZES[index]


class ReceiverArtwork:
    def __init__(self,folder,hub):
        self.folder=Path(folder)
        self.hub=hub
        self.lock=asyncio.Lock()

    def ready(self):
        try:
            return all(valid((self.folder/name).read_bytes(),i) for i,name in enumerate(NAMES))
        except OSError:
            return False

    def sources(self):
        return [(key,link.c) for key,link in self.hub.links.items() if link.c.get("kind")=="yamaha"]

    async def download(self,host):
        host=private_ip(host)
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8),trust_env=False,auto_decompress=False) as session:
            async def one(i,name):
                async with session.get(f"http://{host}/Images/{name}",allow_redirects=False) as res:
                    if res.status!=200:
                        raise ValueError("Missing artwork")
                    data=bytearray()
                    async for chunk in res.content.iter_chunked(16384):
                        data.extend(chunk)
                        if len(data)>LIMIT:
                            raise ValueError("Artwork too large")
                    if not valid(data,i):
                        raise ValueError("Incompatible artwork dimensions")
                    return bytes(data)
            # All downloads must validate before replacing any cached files.
            results=await asyncio.gather(*(one(i,n) for i,n in enumerate(NAMES)),return_exceptions=True)
            if any(isinstance(x,BaseException) for x in results):
                raise ValueError("This receiver did not supply compatible RX-V677 artwork.")
        self.folder.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=self.folder) as tmp:
            for name,data in zip(NAMES,results):
                (Path(tmp)/name).write_bytes(data)
            for name in NAMES:
                (Path(tmp)/name).replace(self.folder/name)

    async def endpoint(self,request):
        sources=self.sources()
        if request.method=="GET":
            return web.json_response({"ready":self.ready(),"sources":[{"id":k,"name":c["name"]} for k,c in sources]})
        if request.content_type!="application/json":
            raise web.HTTPForbidden()
        try:
            body=await request.json()
            if not isinstance(body,dict):
                raise ValueError()
            chosen=body.get("id")
            config=next((c for k,c in sources if k==chosen),None) if chosen else (sources[0][1] if sources else None)
            if not config:
                return web.json_response({"message":"Connect a Yamaha receiver first.","ready":self.ready()},status=400)
            async with self.lock:
                if body.get("refresh") or not self.ready():
                    await self.download(config["host"])
            return web.json_response({"ready":True})
        except (ValueError,TypeError,KeyError,OSError,aiohttp.ClientError,asyncio.TimeoutError):
            return web.json_response({"message":"Could not cache compatible RX-V677 artwork. Check the receiver and Network Standby, then retry.","ready":self.ready()},status=400)

    async def asset(self,request):
        name=request.match_info["name"]
        if name not in NAMES:
            raise web.HTTPNotFound()
        try:
            data=(self.folder/name).read_bytes()
        except OSError:
            raise web.HTTPNotFound()
        if not valid(data,NAMES.index(name)):
            raise web.HTTPNotFound()
        return web.Response(body=data,content_type="image/jpeg")
