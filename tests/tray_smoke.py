"""Exercise the installed Windows app's notification callback and popup menu."""
import time
import winreg
import win32con as c
import win32gui as gui
import win32process

hwnd = gui.FindWindow("HomeTapTray", "HomeTap")
assert hwnd, "Tray window missing"
thread, pid = win32process.GetWindowThreadProcessId(hwnd)


def setting():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\HomeTap") as key:
            return winreg.QueryValueEx(key, "AutoUpdate")[0]
    except FileNotFoundError:
        return 1


def wait_for(predicate, reason):
    for _ in range(100):
        if predicate():
            return
        time.sleep(.05)
    raise RuntimeError(reason)


def visible_menu():
    popup = gui.FindWindow("#32768", None)
    return popup and gui.IsWindowVisible(popup) and win32process.GetWindowThreadProcessId(popup)[0] == thread


original = setting()
for expected in (1-original, original):
    gui.PostMessage(hwnd, c.WM_USER+31, 1, c.WM_RBUTTONUP)
    wait_for(visible_menu, "Right-click did not show the HomeTap menu")
    # Select the Automatic updates mnemonic without moving the mouse.
    gui.PostMessage(hwnd, c.WM_CHAR, ord("a"), 1)
    wait_for(lambda: setting() == expected, "Menu command did not toggle automatic updates")
    wait_for(lambda: not visible_menu(), "Popup stayed open")
print("Tray right-click and Automatic updates toggle passed")
