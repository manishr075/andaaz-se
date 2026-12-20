"""Stage only the deployable API, excluding recipes, media, virtual environments and local secrets."""
from pathlib import Path
from shutil import copyfile

root = Path(__file__).resolve().parent
src = root.parent / "backend"
target = root / ".lambda-source"
files = [Path("requirements.txt"), *(p.relative_to(src) for p in (src / "app").glob("*.py"))]
if target.exists():
    unexpected = [p for p in target.rglob("*") if p.is_symlink() or (p.is_file() and p.relative_to(target) not in files)]
    if unexpected:
        raise SystemExit("Unexpected files in staging. Move them out before building.")
for rel in files:
    (target / rel).parent.mkdir(parents=True, exist_ok=True)
    copyfile(src / rel, target / rel)
print(f"Staged {len(files)} files. Run sam build from the infra directory.")
