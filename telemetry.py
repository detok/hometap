"""Local machine instrumentation and bounded opt-in LAN discovery."""
import asyncio
import ipaddress
import os
import platform
import re
import shutil
import socket
import subprocess
import time
from pathlib import Path
import psutil

PRIVATE=tuple(ipaddress.ip_network(s) for s in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16"))

def local_networks():
    result=[]
    stats=psutil.net_if_stats()
    for name,addresses in psutil.net_if_addrs().items():
        if not stats.get(name) or not stats[name].isup:
            continue
        for a in addresses:
            if a.family!=socket.AF_INET or not a.netmask:
                continue
            try:
                iface=ipaddress.IPv4Interface(f"{a.address}/{a.netmask}")
            except ValueError:
                continue
            if not any(iface.network.subnet_of(n) for n in PRIVATE):
                continue
            scan=iface.network if iface.network.prefixlen>=24 else ipaddress.ip_network(f"{iface.ip}/24",strict=False)
            result.append(dict(name=name,ip=str(iface.ip),network=str(iface.network),scan=str(scan)))
    return result

def parse_neighbors(text,networks):
    nets=[ipaddress.ip_network(n["network"]) for n in networks]
    out={}
    for line in text.splitlines():
        m=re.match(r"^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F]{2}(?:[-:][0-9a-fA-F]{2}){5})\s+",line)
        if not m:
            continue
        try:
            ip=ipaddress.ip_address(m[1])
        except ValueError:
            continue
        mac=m[2].lower().replace("-",":")
        if not any(ip in n and ip not in (n.network_address,n.broadcast_address) for n in nets):
            continue
        if mac=="00:00:00:00:00:00" or int(mac[:2],16)&1:
            continue
        out[str(ip)]=dict(ip=str(ip),mac=mac,source="Neighbor cache")
    return out

def run_tool(args,timeout=4):
    return subprocess.run(args,capture_output=True,text=True,errors="replace",timeout=timeout,
                          creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0),check=False)

def windows_tool(name):
    return str(Path(os.environ.get("SystemRoot",r"C:\Windows"))/"System32"/name)

def neighbors(networks):
    if os.name!="nt":
        return {}
    try:
        return parse_neighbors(run_tool([windows_tool("arp.exe"),"-a"]).stdout,networks)
    except (OSError,subprocess.SubprocessError):
        return {}

def gpu_stats():
    candidates=[shutil.which("nvidia-smi")]
    if os.name=="nt":
        candidates.extend([windows_tool("nvidia-smi.exe"),str(Path(os.environ.get("ProgramFiles",r"C:\Program Files"))/"NVIDIA Corporation"/"NVSMI"/"nvidia-smi.exe")])
    exe=next((p for p in candidates if p and Path(p).is_file()),None)
    if not exe:
        return []
    try:
        result=run_tool([exe,"--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu","--format=csv,noheader,nounits"],3)
        out=[]
        def num(s):
            try:
                return float(s)
            except ValueError:
                return None
        if result.returncode==0:
            for line in result.stdout.splitlines():
                p=[x.strip() for x in line.split(",")]
                if len(p)==5:
                    out.append(dict(name=p[0],load=num(p[1]),usedMiB=num(p[2]),totalMiB=num(p[3]),tempC=num(p[4])))
        return out
    except (OSError,subprocess.SubprocessError):
        return []

class Telemetry:
    def __init__(self):
        self.lock=asyncio.Lock()
        self.net_lock=asyncio.Lock()
        self.cached=None
        self.at=0
        self.last_io=None
        self.last_cpu=None
        self.gpus=[]
        self.gpu_at=0
        self.scan_task=None
        self.scan=dict(state="idle",scope=None,checked=0,total=0,devices=[],finished=None)
        self.last_network=None
        self.network_at=0

    def collect(self):
        now=time.monotonic()
        times=psutil.cpu_times(percpu=True)
        cores=[]
        for i,t in enumerate(times):
            old=self.last_cpu[i] if self.last_cpu and i<len(self.last_cpu) else None
            dt=sum(t)-sum(old) if old else 0
            idle=t.idle-old.idle if old else 0
            cores.append(round(max(0,min(100,100*(dt-idle)/dt)),1) if dt>0 else None)
        self.last_cpu=times
        valid=[n for n in cores if n is not None]
        ram=psutil.virtual_memory()
        try:
            freq=psutil.cpu_freq()
        except (OSError,NotImplementedError):
            freq=None
        disks=[]
        for disk in psutil.disk_partitions(all=False):
            try:
                d=psutil.disk_usage(disk.mountpoint)
            except OSError:
                continue
            disks.append(dict(name=disk.mountpoint,filesystem=disk.fstype,total=d.total,used=d.used,free=d.free,percent=d.percent))
        io=psutil.net_io_counters(pernic=True)
        previous=self.last_io
        self.last_io=(now,io)
        rates=[]
        stats=psutil.net_if_stats()
        for name,val in io.items():
            if name not in stats or not stats[name].isup:
                continue
            old=previous[1].get(name) if previous else None
            dt=now-previous[0] if previous else 0
            rates.append(dict(name=name,rx=max(0,(val.bytes_recv-old.bytes_recv)/dt) if old and dt>0 else None,
                              tx=max(0,(val.bytes_sent-old.bytes_sent)/dt) if old and dt>0 else None,
                              speedMbps=stats[name].speed or None))
        if not self.gpu_at or now-self.gpu_at>=15:
            self.gpus=gpu_stats()
            self.gpu_at=now
        return dict(host=socket.gethostname(),os=platform.system()+" "+platform.release(),
                    cpu=dict(percent=round(sum(valid)/len(valid),1) if valid else None,cores=cores,
                             physical=psutil.cpu_count(logical=False),logical=psutil.cpu_count(),mhz=round(freq.current) if freq else None),
                    memory=dict(total=ram.total,used=ram.total-ram.available,available=ram.available,percent=ram.percent),
                    disks=disks,gpus=self.gpus,interfaces=rates,uptime=max(0,int(time.time()-psutil.boot_time())),timestamp=time.time())

    async def system(self):
        async with self.lock:
            if self.cached is None or time.monotonic()-self.at>=2:
                self.cached=await asyncio.to_thread(self.collect)
                self.at=time.monotonic()
            return self.cached

    async def network(self):
        async with self.net_lock:
            if self.last_network is None or time.monotonic()-self.network_at>=5:
                nets=await asyncio.to_thread(local_networks)
                arp=await asyncio.to_thread(neighbors,nets)
                self.last_network=dict(adapters=nets,neighbors=list(arp.values()))
                self.network_at=time.monotonic()
            return {**self.last_network,"scan":self.scan.copy()}

    async def start(self,scope):
        async with self.net_lock:
            if self.scan_task and not self.scan_task.done():
                raise ValueError("Discovery already running")
            nets=await asyncio.to_thread(local_networks)
            if not isinstance(scope,str) or scope not in {n["scan"] for n in nets}:
                raise ValueError("Choose a directly connected private subnet")
            own={n["ip"] for n in nets}
            targets=[str(ip) for ip in ipaddress.ip_network(scope).hosts() if str(ip) not in own]
            self.scan=dict(state="running",scope=scope,checked=0,total=len(targets),devices=[],finished=None)
            self.scan_task=asyncio.create_task(self.sweep(targets,nets))

    async def sweep(self,targets,nets):
        found=set()
        sem=asyncio.Semaphore(16)
        async def probe(ip):
            async with sem:
                try:
                    if os.name=="nt":
                        args=[windows_tool("ping.exe"),"-4","-n","1","-w","350",ip]
                    else:
                        exe=shutil.which("ping")
                        if not exe:
                            return
                        args=[exe,"-c","1","-W","1",ip]
                    p=await asyncio.to_thread(run_tool,args,3)
                    if p.returncode==0 and (os.name!="nt" or re.search(r"\bTTL[=\s]",p.stdout,re.I)):
                        found.add(ip)
                except (OSError,subprocess.SubprocessError):
                    pass
                finally:
                    self.scan["checked"]+=1
        try:
            await asyncio.gather(*(probe(ip) for ip in targets))
            arp=await asyncio.to_thread(neighbors,nets)
            allowed=set(targets)
            for ip in found:
                arp.setdefault(ip,dict(ip=ip,mac=None,source="ICMP reply"))
                arp[ip]["source"]="ICMP reply"
            self.scan.update(state="complete",devices=sorted((r for ip,r in arp.items() if ip in allowed),key=lambda r:ipaddress.ip_address(r["ip"])),finished=time.time())
            self.network_at=0
        except asyncio.CancelledError:
            self.scan["state"]="cancelled"
            raise
        except Exception:
            self.scan.update(state="error",finished=time.time())

    async def close(self):
        if self.scan_task and not self.scan_task.done():
            self.scan_task.cancel()
            await asyncio.gather(self.scan_task,return_exceptions=True)
