import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple


MAX_AUTO_RADIUS_KM = 10.0

SHIVAMOGGA_LANDMARKS: Dict[str, Tuple[float, float]] = {
    "Shivamogga Town Railway Station": (13.9325, 75.5768),
    "KSRTC Bus Stand": (13.9308, 75.5715),
    "Private Bus Stand": (13.9281, 75.5698),
    "McGann District Hospital": (13.9344, 75.5656),
    "Sahyadri College": (13.9197, 75.5744),
    "Vidyanagar Circle": (13.9412, 75.5588),
    "Gopala Bus Stop": (13.9445, 75.5522),
    "Gandhi Bazar": (13.9275, 75.5740),
    "Durgigudi": (13.9336, 75.5702),
    "Alkola Circle": (13.9380, 75.5535),
    "Vinoba Nagar": (13.9395, 75.5635),
    "Nehru Nagar": (13.9362, 75.5625),
    "Gopi Circle (B.H. Road)": (13.9315, 75.5691),
    "Shivamogga City Centre Mall": (13.9321, 75.5678),
    "Kuvempu Rangamandira": (13.9355, 75.5662),
    "Tilak Nagar": (13.9358, 75.5688),
    "Tank Mohalla": (13.9296, 75.5758),
    "Basavanagudi": (13.9255, 75.5672),
    "Jayanagar": (13.9372, 75.5670),
    "Kuvempu Nagar": (13.9428, 75.5548),
    "Gopal Gowda Extension": (13.9470, 75.5495),
    "Sharavathi Nagar": (13.9375, 75.5608),
    "Rajendra Nagar": (13.9382, 75.5718),
    "Savlanga Road": (13.9290, 75.5678),
    "Jail Road": (13.9349, 75.5675),
    "Mission Compound": (13.9328, 75.5735),
    "Nehru Stadium": (13.9352, 75.5696),
    "SIMS Medical College": (13.9339, 75.5648),
    "PESITM (Sagar Road)": (13.9598, 75.5056),
    "JNNCE Engineering College (Savalanga Road)": (13.9642, 75.5812),
    "Tunga River Bridge": (13.9205, 75.5692),
    "Mattur Road": (13.8992, 75.5760),
    "Nidige Industrial Area": (13.9050, 75.6290),
    "Sogane Airport Terminal": (13.8820, 75.6180),
    "Kuvempu University (Shankarghatta - Outstation >10km)": (13.7380, 75.6310),
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def detect_traffic_level(mode: str = "AUTO") -> str:
    norm = (mode or "AUTO").upper()
    if norm in ("LOW", "MODERATE", "HEAVY"):
        return norm
    ist = timezone(timedelta(hours=5, minutes=30))
    hour = datetime.now(ist).hour
    if (8 <= hour <= 11) or (17 <= hour <= 20):
        return "HEAVY"
    if 11 < hour < 17:
        return "MODERATE"
    return "LOW"


def resolve_landmark(name: str, fallback_lat: float = 13.9344, fallback_lng: float = 75.5656) -> Tuple[float, float]:
    lower = (name or "").strip().lower()
    for key, coords in SHIVAMOGGA_LANDMARKS.items():
        if key.lower() == lower or lower in key.lower() or key.lower() in lower:
            return coords
    return fallback_lat, fallback_lng


def calculate_road_distance_km(
    origin_lat: float,
    origin_lng: float,
    destination_name: str,
    drop_lat: Optional[float] = None,
    drop_lng: Optional[float] = None,
) -> Tuple[float, float, float]:
    """Compute realistic Shivamogga urban road distance (~1.28x Haversine) and drop coordinates."""
    if drop_lat is not None and drop_lng is not None:
        d_lat, d_lng = float(drop_lat), float(drop_lng)
    else:
        d_lat, d_lng = resolve_landmark(destination_name, origin_lat, origin_lng)

    straight_km = haversine_km(origin_lat, origin_lng, d_lat, d_lng)
    if straight_km < 0.25:
        road_km = 1.2
    else:
        road_km = round(max(0.8, straight_km * 1.28), 2)
    return road_km, d_lat, d_lng


def recommend_routes(
    *,
    origin_name: str,
    origin_lat: float,
    origin_lng: float,
    destination_name: str,
    destination_lat: Optional[float] = None,
    destination_lng: Optional[float] = None,
    traffic_mode: str = "AUTO",
) -> Dict[str, Any]:
    """
    Compute Fastest, Shortest, and Alternative auto-rickshaw routes in Shivamogga
    considering live/selected traffic conditions.
    """
    if destination_lat is None or destination_lng is None:
        d_lat, d_lng = resolve_landmark(destination_name)
    else:
        d_lat, d_lng = destination_lat, destination_lng

    straight_km = max(0.8, haversine_km(origin_lat, origin_lng, d_lat, d_lng))
    traffic_level = detect_traffic_level(traffic_mode)

    # Road factor over straight-line Haversine distance
    shortest_dist = round(straight_km * 1.24, 2)
    fastest_dist = round(straight_km * 1.38, 2)
    alt_dist = round(straight_km * 1.54, 2)

    mid_lat = (origin_lat + d_lat) / 2.0
    mid_lng = (origin_lng + d_lng) / 2.0

    # Traffic speeds (km/h) for Shivamogga central vs bypass corridors
    if traffic_level == "HEAVY":
        short_speed, fast_speed, alt_speed = 13.5, 25.0, 23.0
        short_traffic, fast_traffic, alt_traffic = "HEAVY", "MODERATE", "LOW"
    elif traffic_level == "MODERATE":
        short_speed, fast_speed, alt_speed = 19.0, 27.0, 25.0
        short_traffic, fast_traffic, alt_traffic = "MODERATE", "LOW", "LOW"
    else:
        short_speed, fast_speed, alt_speed = 26.0, 29.0, 27.0
        short_traffic, fast_traffic, alt_traffic = "LOW", "LOW", "LOW"

    shortest_mins = max(3, round((shortest_dist / short_speed) * 60))
    fastest_mins = max(3, round((fastest_dist / fast_speed) * 60))
    alt_mins = max(4, round((alt_dist / alt_speed) * 60))

    # Ensure Fastest <= Shortest in travel time during Moderate/Heavy traffic
    if traffic_level in ("MODERATE", "HEAVY") and fastest_mins >= shortest_mins:
        fastest_mins = max(2, shortest_mins - 3)

    # Waypoints for clean visual separation on Leaflet map
    durgigudi_wp = (13.9336, 75.5702)
    bypass_wp = (round(mid_lat + 0.0045, 5), round(mid_lng - 0.0055, 5))
    ring_wp = (round(mid_lat - 0.0050, 5), round(mid_lng + 0.0050, 5))

    routes: List[Dict[str, Any]] = [
        {
            "route_type": "FASTEST",
            "title": "Fastest Route (Traffic-Optimized)",
            "corridor": f"{origin_name} → Durgigudi / Sagar Bypass → {destination_name}",
            "distance_km": fastest_dist,
            "estimated_mins": fastest_mins,
            "traffic_level": fast_traffic,
            "color": "#059669",
            "recommended": True,
            "reason": (
                "Avoids B.H. Road & Savlanga junction bottlenecks."
                if traffic_level != "LOW"
                else "Smooth arterial flow across central Shivamogga."
            ),
            "polyline": [
                [origin_lat, origin_lng],
                list(bypass_wp),
                [d_lat, d_lng],
            ],
        },
        {
            "route_type": "SHORTEST",
            "title": "Shortest Route (Minimum Distance)",
            "corridor": f"{origin_name} → Central B.H. Road / Gandhi Bazar → {destination_name}",
            "distance_km": shortest_dist,
            "estimated_mins": shortest_mins,
            "traffic_level": short_traffic,
            "color": "#2563eb",
            "recommended": traffic_level == "LOW",
            "reason": (
                f"Shortest distance ({shortest_dist} km), but {short_traffic.lower()} central traffic adds ~{max(0, shortest_mins - fastest_mins)} min delay."
                if traffic_level != "LOW"
                else "Shortest direct city route with light traffic."
            ),
            "polyline": [
                [origin_lat, origin_lng],
                list(durgigudi_wp),
                [d_lat, d_lng],
            ],
        },
        {
            "route_type": "ALTERNATIVE",
            "title": "Alternative Route (Ring / Outer Corridor)",
            "corridor": f"{origin_name} → Vinoba Nagar / Alkola Ring → {destination_name}",
            "distance_km": alt_dist,
            "estimated_mins": alt_mins,
            "traffic_level": alt_traffic,
            "color": "#d97706",
            "recommended": False,
            "reason": "Steady backup corridor if central roads are blocked or during processions.",
            "polyline": [
                [origin_lat, origin_lng],
                list(ring_wp),
                [d_lat, d_lng],
            ],
        },
    ]

    return {
        "origin": {"name": origin_name, "lat": origin_lat, "lng": origin_lng},
        "destination": {"name": destination_name, "lat": d_lat, "lng": d_lng},
        "traffic_condition": traffic_level,
        "max_radius_km": MAX_AUTO_RADIUS_KM,
        "exceeds_radius_limit": shortest_dist > MAX_AUTO_RADIUS_KM,
        "routes": routes,
    }
