"""Run with python3 start.py. No Node installation is needed to use this ZIP."""
from pathlib import Path
import os
import shutil
import subprocess
import sys


def main():
    backend = Path(__file__).resolve().parent / "backend"
    frontend = backend.parent / "frontend"
    if not (frontend / "dist/index.html").exists():
        if not shutil.which("npm"):
            raise SystemExit("Install Node.js and npm for the first frontend build.")
        subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=frontend, check=True)
        subprocess.run(["npm", "run", "build"], cwd=frontend, check=True)
    os.chdir(backend)
    speech = "--speech" in sys.argv
    if speech:
        sys.argv.remove("--speech")
        if not shutil.which("uv"):
            raise SystemExit("Install uv to start with --speech.")
    if shutil.which("uv"):
        command = ["uv", "run", "--frozen", "--python", "3.12", *(["--with", "faster-whisper>=1.1,<2", "--with", "socksio"] if speech else []), "python", "serve.py"]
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
