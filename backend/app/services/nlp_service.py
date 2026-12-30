from typing import Any, Dict, Optional
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

CATEGORIES = [
    "Overcharging",
    "Refusal",
    "Misconduct",
    "Unregistered Auto",
    "Unsafe Driving",
]

# Training prototypes for TF-IDF similarity scoring
TRAINING_CORPUS = {
    "Overcharging": (
        "charged double fare excess money extra rupees meter not used refused prepaid receipt "
        "demanded 200 instead of 60 overcharged tourist night surcharge fraud"
    ),
    "Refusal": (
        "refused to go denied ride rejected passenger short distance cancelled trip "
        "would not take passenger to hospital railway station bus stand"
    ),
    "Misconduct": (
        "rude behaviour verbal abuse shouted threatened passenger misbehaved drunk driver "
        "harassment inappropriate behavior argument intimidation"
    ),
    "Unregistered Auto": (
        "no qr code fake number plate unregistered auto no permit illegal auto "
        "without licence no badge tampered qr unauthorised vehicle"
    ),
    "Unsafe Driving": (
        "rash driving overspeeding wrong side signal jump accident near miss "
        "phone while driving zig zag reckless dangerous speed"
    ),
}

HIGH_PRIORITY_KEYWORDS = {
    "night", "midnight", "11 pm", "12 am", "1 am", "2 am", "3 am", "4 am",
    "late night", "harass", "threat", "drunk", "alcohol", "unsafe", "accident",
    "rash", "wrong side", "assault", "abuse", "unregistered", "fake qr", "woman", "elderly",
}

_vectorizer = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
_category_names = list(TRAINING_CORPUS.keys())
_category_matrix = _vectorizer.fit_transform([TRAINING_CORPUS[c] for c in _category_names])


def classify_complaint(
    description: str,
    incident_hour: Optional[int] = None,
    prior_offense_count: int = 0,
) -> Dict[str, Any]:
    """
    Classify citizen grievance using TF-IDF cosine similarity + domain rules
    and compute priority (LOW / MEDIUM / HIGH).
    """
    text = (description or "").strip()
    lower = text.lower()

    # TF-IDF similarity
    vec = _vectorizer.transform([text])
    sims = cosine_similarity(vec, _category_matrix).flatten()

    # Boost via explicit domain keyword cues
    keyword_boosts = {
        "Overcharging": ["overcharg", "extra fare", "double", "excess", "fare", "money", "meter", "rupees", "rs"],
        "Refusal": ["refus", "denied", "reject", "would not go", "short distance", "didn't stop"],
        "Misconduct": ["rude", "abus", "shout", "threat", "harass", "drunk", "misbehav"],
        "Unregistered Auto": ["unregistered", "no qr", "fake", "no permit", "unauthorised", "without badge"],
        "Unsafe Driving": ["rash", "speed", "accident", "signal", "wrong side", "reckless", "dangerous"],
    }

    scores = {}
    for idx, cat in enumerate(_category_names):
        boost = sum(0.25 for kw in keyword_boosts[cat] if kw in lower)
        scores[cat] = float(sims[idx]) + boost

    best_cat = max(scores, key=scores.get)
    best_score = scores[best_cat]
    confidence = round(min(0.99, max(0.52, best_score + 0.45)), 2)

    # Priority calculation
    reasons = []
    is_night_hour = incident_hour is not None and (incident_hour >= 22 or incident_hour < 5)
    has_high_kw = any(kw in lower for kw in HIGH_PRIORITY_KEYWORDS)

    if is_night_hour:
        reasons.append("Night-time incident (10 PM - 5 AM)")
    if has_high_kw:
        reasons.append("Safety / misconduct / unregistered risk keywords detected")
    if prior_offense_count >= 1:
        reasons.append(f"Vehicle has {prior_offense_count} prior offense(s)")
    if best_cat in ("Misconduct", "Unsafe Driving", "Unregistered Auto"):
        reasons.append(f"High-risk category: {best_cat}")

    if is_night_hour or has_high_kw or prior_offense_count >= 2 or best_cat in ("Misconduct", "Unsafe Driving"):
        priority = "HIGH"
    elif best_cat in ("Overcharging", "Refusal", "Unregistered Auto"):
        priority = "MEDIUM"
    else:
        priority = "LOW"

    if not reasons:
        reasons.append(f"Standard {best_cat} grievance")

    return {
        "category": best_cat,
        "priority": priority,
        "confidence": confidence,
        "reasoning": "; ".join(reasons),
    }
