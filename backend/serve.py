"""Start the bundled web app and API on the same origin."""
import argparse
import os
from pathlib import Path
import secrets
import socket
import subprocess

import uvicorn
from dotenv import load_dotenv


def lan_addresses():
    addresses = set()
    try:
        addresses.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    if os.name == "posix":
        try:
            addresses.update(subprocess.check_output(["hostname", "-I"], text=True, stderr=subprocess.DEVNULL).split())
        except (OSError, subprocess.CalledProcessError):
            pass
    return sorted(ip for ip in addresses if not ip.startswith("127.") and ":" not in ip)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Andaaz Se family cookbook")
    cli.add_argument("--lan", action="store_true", help="Also listen on your private network with an access key.")
    cli.add_argument("--port", default=8000, type=int)
    args = cli.parse_args()
    here = Path(__file__).resolve().parent
    os.chdir(here)
    load_dotenv(here / ".env")
    if not (here.parent / "frontend" / "dist" / "index.html").exists():
        raise SystemExit("Web build missing. In frontend run npm install and npm run build first.")
    print(f"Laptop   http://127.0.0.1:{args.port}", flush=True)
    if args.lan:
        print("Use a trusted private network only. LAN traffic uses plain HTTP.")
        if not os.getenv("ANDAAZ_ACCESS_KEY"):
            os.environ["ANDAAZ_ACCESS_KEY"] = secrets.token_urlsafe(18)
            print("Temporary kitchen key   " + os.environ["ANDAAZ_ACCESS_KEY"])
        else:
            print("Use the kitchen key configured on this server.")
        for ip in lan_addresses():
            print(f"Phone    http://{ip}:{args.port}", flush=True)
    uvicorn.run("app.main:app", host="0.0.0.0" if args.lan else "127.0.0.1", port=args.port, access_log=False)
