"""Per-user Windows tray and lifecycle, independent of the browser."""
import asyncio
import ctypes
from ctypes import wintypes as wt
import os
from pathlib import Path
import re
import sys
import threading
import time
import webbrowser

import win32api
import win32event
import win32con
import win32gui
import winreg
from updates import check, check_interface
from version import VERSION

NAME = "HomeTap"
RUN = r"Software\Microsoft\Windows\CurrentVersion\Run"
PREF = r"Software\HomeTap"
EXE = Path(sys.executable)
INSTALLED = getattr(sys, "frozen", False) and (EXE.parent / "installed.flag").exists()
STOP = r"Local\HomeTap.Stop"
LOCK = r"Local\HomeTap.Hub"
WM_TRAY = win32con.WM_USER + 31


# Keep the 64-bit window and menu handles intact and return the selected ID.
user32 = ctypes.WinDLL("user32", use_last_error=True)
user32.SetForegroundWindow.argtypes = [wt.HWND]
user32.SetForegroundWindow.restype = wt.BOOL
user32.TrackPopupMenuEx.argtypes = [wt.HMENU, wt.UINT, ctypes.c_int, ctypes.c_int, wt.HWND, ctypes.c_void_p]
user32.TrackPopupMenuEx.restype = wt.UINT


def message(text, flags=0):
    return ctypes.windll.user32.MessageBoxW(None, text, NAME, flags | 0x40000)


def get(key, name, default=None):
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as k:
            return winreg.QueryValueEx(k, name)[0]
    except FileNotFoundError:
        return default


def write(key, name, value):
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as k:
        if value is None:
            try:
                winreg.DeleteValue(k, name)
            except FileNotFoundError:
                pass
        else:
            winreg.SetValueEx(k, name, 0, winreg.REG_SZ if isinstance(value,str) else winreg.REG_DWORD, value)


class Desktop:
    def __init__(self, base):
        self.base=base
        self.mutex=win32event.CreateMutex(None,False,LOCK)
        self.duplicate=win32api.GetLastError()==183
        self.stop_event=win32event.CreateEvent(None, True, False, STOP)
        self.done=asyncio.Event()
        self.restart=False
        self.loop=asyncio.get_running_loop()
        self.hwnd=None
        self.warning=False
        self.checking=False
        self.updating=False
        self.ready=threading.Event()
        self.next_check=time.monotonic()+45
        self.cmd=f'"{EXE}" --no-browser'

    def exit(self,restart=False):
        self.restart=restart
        self.loop.call_soon_threadsafe(self.done.set)

    def menu(self):
        m=win32gui.CreatePopupMenu()
        try:
            def add(i,title,checked=False,enabled=True):
                flags=(win32con.MF_CHECKED if checked else 0) | (0 if enabled else win32con.MF_GRAYED)
                win32gui.AppendMenu(m,flags,i,title)
            def sep():
                win32gui.AppendMenu(m,win32con.MF_SEPARATOR,0,"")
            add(1,"Open dashboard")
            add(2,"Connections and settings")
            sep()
            startup=get(RUN,NAME)==self.cmd
            auto=bool(get(PREF,"AutoUpdate",1))
            add(3,"Start with Windows",startup,INSTALLED)
            add(4,"&Automatic updates",auto,INSTALLED)
            add(5,"Checking..." if self.checking else "Check for updates",False,INSTALLED and not self.checking)
            sep()
            add(6,"Restart HomeTap")
            add(7,"Exit HomeTap")
            sep()
            add(8,"Engine "+VERSION+"  /  UI "+str(self.hub.interface.revision),False,False)
            x,y=win32gui.GetCursorPos()
            # Windows can deny foreground activation. Still show the menu.
            user32.SetForegroundWindow(self.hwnd)
            flags=win32con.TPM_RETURNCMD | win32con.TPM_RIGHTBUTTON
            choice=user32.TrackPopupMenuEx(m,flags,x,y,self.hwnd,None)
            win32gui.PostMessage(self.hwnd,win32con.WM_NULL,0,0)
            if choice in (1,2):
                webbrowser.open(self.base+("/#connections" if choice==2 else ""))
            elif choice==3:
                write(RUN,NAME,None if startup else self.cmd)
                write(PREF,"StartupConfigured",1)
            elif choice==4:
                write(PREF,"AutoUpdate",int(not auto))
                self.next_check=time.monotonic()+5
            elif choice==5:
                self.loop.call_soon_threadsafe(lambda: asyncio.create_task(self.update(True)))
            elif choice in (6,7):
                self.exit(choice==6)
        finally:
            win32gui.DestroyMenu(m)

    def paint(self,add=False):
        caption="HomeTap · "+("Check connections" if self.warning else "Hub running")
        info=(self.hwnd,1,win32gui.NIF_ICON|win32gui.NIF_MESSAGE|win32gui.NIF_TIP,
              WM_TRAY,self.icons[int(self.warning)],caption)
        win32gui.Shell_NotifyIcon(win32gui.NIM_ADD if add else win32gui.NIM_MODIFY,info)

    def tray(self):
        taskbar=win32gui.RegisterWindowMessage("TaskbarCreated")
        def dispatch(hwnd,msg,w,l):
            try:
                if msg==WM_TRAY:
                    event=l & 0xffff
                    if event==win32con.WM_LBUTTONUP:
                        webbrowser.open(self.base)
                    elif event in (win32con.WM_RBUTTONUP,win32con.WM_CONTEXTMENU):
                        self.menu()
                elif msg==win32con.WM_CLOSE:
                    win32gui.DestroyWindow(hwnd)
                elif msg==win32con.WM_DESTROY:
                    try:
                        win32gui.Shell_NotifyIcon(win32gui.NIM_DELETE,(hwnd,1))
                    finally:
                        win32gui.PostQuitMessage(0)
                elif msg==taskbar:
                    self.paint(True)
                elif msg==WM_TRAY+1:
                    self.paint()
                elif msg==win32con.WM_ENDSESSION:
                    self.exit()
                else:
                    return win32gui.DefWindowProc(hwnd,msg,w,l)
            except Exception as exc:
                message("Tray error: "+str(exc))
            return 0
        try:
            wc=win32gui.WNDCLASS()
            wc.hInstance=win32api.GetModuleHandle(None)
            wc.lpszClassName="HomeTapTray"
            wc.lpfnWndProc=dispatch
            win32gui.RegisterClass(wc)
            self.icons=[win32gui.LoadImage(0,str(Path(__file__).parent/"web"/(k+".ico")),win32con.IMAGE_ICON,32,32,win32con.LR_LOADFROMFILE) for k in ("home","alert")]
            self.hwnd=win32gui.CreateWindow(wc.lpszClassName,NAME,0,0,0,0,0,0,0,wc.hInstance,None)
            self.paint(True)
            self.ready.set()
            win32gui.PumpMessages()
        except Exception as exc:
            self.failure=str(exc)
            self.ready.set()
            self.exit()

    async def update(self,manual):
        if self.checking or self.updating or not INSTALLED:
            return
        self.checking=True
        try:
            available=await check(VERSION)
            if not available:
                if not manual and not get(PREF,"AutoUpdate",1):
                    return
                revision=await check_interface(VERSION,self.hub.interface,apply=not manual)
                if manual and revision:
                    if await asyncio.to_thread(message,"Interface update "+str(revision)+" available. Install without restarting HomeTap?",4)==6:
                        revision=await check_interface(VERSION,self.hub.interface)
                        if revision:
                            await asyncio.to_thread(message,"Interface "+str(revision)+" installed. Refresh your browser. No restart required.")
                elif manual:
                    await asyncio.to_thread(message,"Engine "+VERSION+" / UI "+str(self.hub.interface.revision)+" are up to date.")
                return
            version,path=available
            if manual:
                if await asyncio.to_thread(message,"Install HomeTap "+version+" and restart now?",4)!=6:
                    return
            elif not get(PREF,"AutoUpdate",1):
                return
            if self.done.is_set():
                return
            while any(link.lock.locked() for link in self.hub.links.values()):
                await asyncio.sleep(.5)
                if self.done.is_set():
                    return
            import subprocess
            subprocess.Popen([str(path),"/VERYSILENT","/SUPPRESSMSGBOXES","/NORESTART","/UPDATE=1"],cwd=path.parent)
            self.updating=True
        except Exception as exc:
            if manual:
                await asyncio.to_thread(message,"Update failed. Your current install is unchanged.\n"+str(exc))
            self.next_check=time.monotonic()+300
        finally:
            self.checking=False

    async def run(self,hub):
        self.hub=hub
        if INSTALLED:
            try:
                if get(PREF,"StartupConfigured",0)!=1:
                    write(RUN,NAME,self.cmd)
                    write(PREF,"StartupConfigured",1)
            except OSError:
                pass
        def startup_status():
            try:
                return get(RUN,NAME)==self.cmd if INSTALLED else None
            except OSError:
                return None
        hub.startup_status=startup_status
        thread=threading.Thread(target=self.tray,daemon=True)
        thread.start()
        try:
            if not await asyncio.to_thread(self.ready.wait,10) or hasattr(self,"failure"):
                raise RuntimeError(getattr(self,"failure","Tray startup timeout"))
            if "--no-browser" not in sys.argv:
                webbrowser.open(self.base)
            while not self.done.is_set():
                if win32event.WaitForSingleObject(self.stop_event,0)==0:
                    self.restart=False
                    break
                warning=any(x.error or any("unavailable" in r["state"].lower() for r in x.rows) for x in hub.links.values())
                if warning!=self.warning:
                    self.warning=warning
                    win32gui.PostMessage(self.hwnd,WM_TRAY+1,0,0)
                if INSTALLED and time.monotonic()>=self.next_check:
                    self.next_check=time.monotonic()+300
                    if get(PREF,"AutoUpdate",1):
                        asyncio.create_task(self.update(False))
                await asyncio.sleep(.35)
        finally:
            if self.hwnd and win32gui.IsWindow(self.hwnd):
                win32gui.PostMessage(self.hwnd,win32con.WM_CLOSE,0,0)
            await asyncio.to_thread(thread.join,3)
