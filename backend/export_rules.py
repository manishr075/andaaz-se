"""Export the cookbook vocabulary for the standalone, TypeScript-only edition."""
import json
from pathlib import Path

from app.ingredients import PANTRY, UNITS
from app.strands_pipeline import RULES

TARGET = Path(__file__).resolve().parents[1] / "frontend/src/lib/vocabulary.json"


def vocabulary():
    return {"ingredients": PANTRY, "units": UNITS, "cues": RULES}


if __name__ == "__main__":
    TARGET.write_text(json.dumps(vocabulary(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
