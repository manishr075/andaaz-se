"""Conservative extraction. An ingredient mention isn't evidence for its amount."""
from __future__ import annotations

import re
from fractions import Fraction

PANTRY = {
    "Ghee": "ghee|घी",
    "Milk": "milk|doodh|dudh|दूध",
    "Carrots": "carrots?|gajar|गाजर",
    "Sugar": "sugar|cheeni|chini|चीनी|शक्कर",
    "Almonds": "almonds?|badam|badaam|बादाम",
    "Khoya": "khoya|mawa|खोया|मावा",
    "Cardamom": "cardamom|elaichi|इलायची",
    "Tea leaves": r"chai\s+patti|tea\s+leaves|चाय\s*पत्ती",
    "Ginger": "ginger|adrak|अदरक",
    "Cumin": "cumin(?: seeds)?|jeera|जीरा",
    "Salt": "salt|namak|नमक",
    "Water": "water|paani|pani|पानी",
    "Oil": "oil|tel|तेल",
    "Rice": "rice|chawal|चावल",
    "Lentils": "lentils?|daal|dal|दाल",
    "Tomatoes": "tomatoes|tomato|tamatar|टमाटर",
    "Onions": "onions?|pyaaz|pyaz|प्याज",
    "Garlic": "garlic|lehsun|lahsun|लहसुन",
    "Turmeric": "turmeric|haldi|हल्दी",
    "Flour": "flour|atta|आटा",
    "Butter": "butter|makhan|मक्खन",
    "Asafoetida": "asafoetida|hing|हींग",
    "Paneer": "paneer|पनीर",
    "Coriander": "coriander|dhaniya|धनिया",
    "Mustard seeds": "mustard seeds|rai|राई",
    "Jaggery": "jaggery|gud|gur|गुड़",
}
BOUND = r"[\w\u0900-\u097f]"
MENTION = re.compile(
    rf"(?<!{BOUND})(?:" + "|".join(f"(?P<i{i}>{p})" for i, p in enumerate(PANTRY.values())) + rf")(?!{BOUND})",
    re.I,
)
UNITS = {
    "kg": "kilograms?|kg|kilo|किलो",
    "g": "grams?|gms?|g|ग्राम",
    "ml": "millilit(?:re|er)s?|ml|मिली",
    "l": "lit(?:re|er)s?|l|लीटर",
    "tbsp": "tablespoons?|tbsps?",
    "tsp": "teaspoons?|tsps?",
    "cup": "cups?|कप",
    "spoon": "spoons?|chamm?ach|चम्मच",
    "piece": "pieces?|pcs?",
    "pod": "pods?",
    "clove": "cloves?",
}
UNIT = "|".join(UNITS.values())
AMOUNT = re.compile(
    rf"(?<![\d.,/–\-])(?P<n>\d+\s*[½¼¾]|(?:\d+\s+)?\d+/\d+|\d+(?:\.\d+)?|[½¼¾])\s*(?P<u>{UNIT})(?!{BOUND})", re.I
)


def read_amount(match: re.Match) -> tuple[float, str] | None:
    n = match["n"]
    glyphs = {"½": "1/2", "¼": "1/4", "¾": "3/4"}
    if n[-1] in glyphs:
        n = n[:-1] + " " + glyphs[n[-1]]
    if len(n) > 25:
        return None
    try:
        amount = float(sum(Fraction(part) for part in n.split()))
    except (ValueError, ZeroDivisionError):
        return None
    if not 0 < amount <= 1e7:
        return None
    unit = next(u for u, pattern in UNITS.items() if re.fullmatch(pattern, match["u"], re.I))
    return amount, unit


def quantity_prefix(gap: str) -> bool:
    words = gap.lower().split()
    if words and words[0] == "of":
        words.pop(0)
    return not words or bool(re.fullmatch(r"(?:finely )?(?:grated|chopped|diced|sliced|crushed)", " ".join(words)))


def extract_ingredients(lines: list[str]) -> list[dict]:
    found: dict[str, set] = {}
    names = list(PANTRY)
    for line in lines:
        mentions = list(MENTION.finditer(line))
        amounts = list(AMOUNT.finditer(line))
        for i, m in enumerate(mentions):
            name = names[int(m.lastgroup[1:])]
            values = found.setdefault(name, set())
            for a in amounts:
                before = a.end() <= m.start() and quantity_prefix(line[a.end():m.start()])
                after = m.end() <= a.start() and not line[m.end():a.start()].strip(" \t:-=")
                if (after and i + 1 < len(mentions) and a.end() <= mentions[i + 1].start()
                        and quantity_prefix(line[a.end():mentions[i + 1].start()])):
                    continue
                # A range or an incomplete decimal needs a person's decision.
                if not (before or after) or re.search(r"\d\s*(?:-|–|—|to|or|/|\.)\s*$", line[:a.start()], re.I):
                    continue
                pair = read_amount(a)
                if pair:
                    values.add(pair)
    result = []
    for name, values in found.items():
        amount, unit = next(iter(values)) if len(values) == 1 else (None, "")
        result.append({"name": name, "baseGramsOrMl": amount, "unit": unit})
    return result
