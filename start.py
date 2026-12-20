"""Run with python3 start.py. No Node installation is needed to use this ZIP."""
from pathlib import Path
import os
import shutil
import subprocess
import sys


def main():
    backend = Path(__file__).resolve().parent / "backend"
    os.chdir(backend)
    if shutil.which("uv"):
        command = ["uv", "run", "--frozen", "--python", "3.12", "python", "serve.py"]
    else:
        if sys.version_info < (3, 11):
            raise SystemExit("Install Python 3.12 or uv and run again.")
        python = backend / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        if not python.exists():
            subprocess.run([sys.executable, "-m", "venv", ".venv"], check=True)
        subprocess.run([str(python), "-m", "pip", "install", "-q", "-r", "requirements.txt"], check=True)
        command = [str(python), "serve.py"]
    os.execvp(command[0], [*command, *sys.argv[1:]])


if __name__ == "__main__":
    main()
