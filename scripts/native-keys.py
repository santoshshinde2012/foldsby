"""Deliver test keystrokes to the disposable Chrome display, never a host display."""

from ctypes import CDLL, c_ulong, c_void_p
from os import environ
from pathlib import Path
from sys import argv
from time import sleep

if not Path("/.dockerenv").exists() or "xvfb-run." not in environ.get("XAUTHORITY", ""):
    raise SystemExit("Run pnpm e2e:native in the Foldsby checkout")

x11 = CDLL("libX11.so.6")
xtest = CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = c_void_p
x11.XStringToKeysym.restype = c_ulong
display = c_void_p(x11.XOpenDisplay(None))
if not display:
    raise SystemExit("Cannot open the test display")

for chord in argv[1:]:
    codes = [
        x11.XKeysymToKeycode(display, x11.XStringToKeysym(name.encode()))
        for name in chord.split("+")
    ]
    if not all(codes):
        raise ValueError(chord)
    for code in codes:
        xtest.XTestFakeKeyEvent(display, code, True, 0)
    for code in reversed(codes):
        xtest.XTestFakeKeyEvent(display, code, False, 0)
    x11.XFlush(display)
    sleep(0.55 if chord in ("F6", "Control_L+l", "Tab") else 0.1)
x11.XCloseDisplay(display)
