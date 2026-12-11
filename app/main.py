#!/usr/bin/env python3
"""Launcher: runs the Node/Express VPN form server located in the project root.

Passes all arguments through, e.g.:
    python app/main.py                  -> start server (http://localhost:33001)
    python app/main.py --screenshot x.png -> render a screenshot of the UI and exit
"""
import os
import sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
server = os.path.join(root, "server.js")

args = ["node", server] + sys.argv[1:]
os.chdir(root)
os.execvp("node", args)
