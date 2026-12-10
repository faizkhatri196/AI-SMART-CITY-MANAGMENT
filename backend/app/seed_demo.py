"""
Idempotent synthetic demo data generator powered by official Python Faker (`joke2k/faker`).
Usage:
    python -m app.seed_demo --count 1000
    python -m app.seed_demo --clean
"""

import argparse
import csv
import json
import os
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List

from faker import Faker
from sqlalchemy import delete, func, select

from app.config import settings
from app.db.database import SessionLocal, init_db
from app.db.models import SyntheticCitizen, SyntheticEntity

SEED_NAMESPACE = "demo_v1"

# Demo bounding box around central Ahmedabad (used ONLY for isolated DEMO DATA — SYNTHETIC)
DEMO_CENTER_LAT = 23.0225
DEMO_CENTER_LON = 72.5714
DEMO_BOUNDS = {
    "min_lat": 22.9900,
    "max_lat": 23.0650,
    "min_lon": 72.5200,
    "max_lon": 72.6200,
}

DEMO_AREAS = [
    ("Navrangpura", 23.0365, 72.5611),
    ("Ashram Road", 23.0272, 72.5702),
    ("Paldi", 23.0124, 72.5624),
    ("Ellisbridge", 23.0218, 72.5728),
    ("Satellite", 23.0258, 72.5174),
    ("Maninagar", 22.9962, 72.6033),
    ("Shahibaug", 23.0585, 72.5872),
    ("Vastrapur", 23.0350, 72.5293),
    ("Sabarmati", 23.0610, 72.5820),
    ("Bodakdev", 23.0405, 72.5130),
]

LANGUAGES = ["English", "Gujarati", "Hindi", "Marathi"]
EMERGENCY_CATEGORIES = ["Fire", "Road Accident", "Medical", "Flood", "Building Collapse", "Chemical Hazard", "Public Safety"]
TRAFFIC_TYPES = ["Lane Closure", "Heavy Congestion", "Signal Fault", "Utility Roadwork", "Breakdown Delay"]
SEVERITIES = ["LOW", "MODERATE", "HIGH", "CRITICAL"]


def _bounded_coords(rng: random.Random, base_lat: float, base_lon: float, spread: float = 0.008) -> tuple[float, float]:
    lat = max(DEMO_BOUNDS["min_lat"], min(DEMO_BOUNDS["max_lat"], base_lat + rng.uniform(-spread, spread)))
    lon = max(DEMO_BOUNDS["min_lon"], min(DEMO_BOUNDS["max_lon"], base_lon + rng.uniform(-spread, spread)))
    return round(lat, 6), round(lon, 6)


def clean_demo_data(namespace: str = SEED_NAMESPACE) -> Dict[str, int]:
    init_db()
    with SessionLocal() as db:
        c_del = db.execute(delete(SyntheticCitizen).where(SyntheticCitizen.seed_namespace == namespace)).rowcount or 0
        e_del = db.execute(delete(SyntheticEntity).where(SyntheticEntity.seed_namespace == namespace)).rowcount or 0
        db.commit()
    return {"citizens_removed": c_del, "entities_removed": e_del}


def seed_demo_data(
    citizen_count: int = 1000,
    seed_value: int = 2026,
    namespace: str = SEED_NAMESPACE,
    export_files: bool = True,
) -> Dict[str, int]:
    if settings.ENV.lower() == "production":
        raise RuntimeError("Demo seeding is strictly disabled when ENV=production.")

    init_db()
    Faker.seed(seed_value)
    fake_in = Faker("en_IN")
    fake_us = Faker("en_US")
    rng = random.Random(seed_value)
    base_dt = datetime(2026, 1, 15, 9, 0, tzinfo=timezone.utc)

    # Clear only this demo namespace (idempotent; production tables `users`, `incidents`, `emergency_resources` untouched)
    clean_demo_data(namespace=namespace)

    citizens: List[SyntheticCitizen] = []
    seen_emails = set()

    for idx in range(1, citizen_count + 1):
        first = fake_in.first_name()
        last = fake_in.last_name()
        full_name = f"{first} {last}"
        area_name, _, _ = DEMO_AREAS[idx % len(DEMO_AREAS)]
        # Strictly .invalid TLD & non-dialable placeholder range (zero real PII)
        slug = f"{first}.{last}.{idx}".lower().replace(" ", "")
        email = f"demo.{slug}@cityverse.invalid"
        while email in seen_emails:
            email = f"demo.{slug}.{rng.randint(10, 99)}@cityverse.invalid"
        seen_emails.add(email)

        street = fake_us.street_name()
        masked_phone = f"+91-90000-{(10000 + idx) % 90000:05d}"
        reg_dt = (base_dt + timedelta(days=rng.randint(0, 300))).strftime("%Y-%m-%d")

        citizens.append(
            SyntheticCitizen(
                citizen_id=f"SYN-CIT-{idx:04d}",
                first_name=first,
                last_name=last,
                full_name=full_name,
                age=rng.randint(18, 78),
                city="Ahmedabad (Demo Region)",
                area=area_name,
                synthetic_address=f"Plot {rng.randint(1, 250)}, {street}, {area_name} (Synthetic Demo)",
                email=email,
                masked_phone=masked_phone,
                registration_date=reg_dt,
                account_status="ACTIVE" if idx % 17 != 0 else "INACTIVE",
                preferred_language=LANGUAGES[idx % len(LANGUAGES)],
                demo_user=True,
                is_synthetic=True,
                seed_namespace=namespace,
            )
        )

    entities: List[SyntheticEntity] = []

    def _add_entity_batch(entity_type: str, count: int, title_prefix: str, categories: List[str], prefix_id: str, default_status: str):
        for i in range(1, count + 1):
            area_name, a_lat, a_lon = DEMO_AREAS[(i - 1) % len(DEMO_AREAS)]
            lat, lon = _bounded_coords(rng, a_lat, a_lon, spread=0.007)
            cat = categories[(i - 1) % len(categories)]
            sev = SEVERITIES[i % len(SEVERITIES)]
            entities.append(
                SyntheticEntity(
                    id=f"{prefix_id}-{i:03d}",
                    entity_type=entity_type,
                    title=f"[DEMO] {title_prefix} #{i} ({cat}) — {area_name}",
                    category=cat,
                    severity=sev,
                    status=default_status,
                    latitude=lat,
                    longitude=lon,
                    area=area_name,
                    details_json=json.dumps({
                        "is_synthetic": True,
                        "label": "DEMO DATA — SYNTHETIC",
                        "area": area_name,
                        "note": "Generated by Faker for development & workflow testing. Not a live operational record.",
                    }),
                    is_synthetic=True,
                    seed_namespace=namespace,
                )
            )

    _add_entity_batch("EMERGENCY_REPORT", 50, "Synthetic Incident", EMERGENCY_CATEGORIES, "SYN-EMG", "SIMULATED_REPORTED")
    _add_entity_batch("TRAFFIC_INCIDENT", 30, "Synthetic Traffic Event", TRAFFIC_TYPES, "SYN-TRF", "SIMULATED_ACTIVE")
    _add_entity_batch("HOSPITAL", 20, "Demo Civic Hospital", ["Hospital & ER"], "SYN-HSP", "DEMO_FACILITY")
    _add_entity_batch("POLICE_STATION", 15, "Demo Police Precinct", ["Police Station"], "SYN-POL", "DEMO_FACILITY")
    _add_entity_batch("FIRE_STATION", 10, "Demo Fire Station", ["Fire Station"], "SYN-FIR", "DEMO_FACILITY")
    _add_entity_batch("AMBULANCE", 25, "Demo EMS Ambulance Unit", ["ALS Ambulance"], "SYN-AMB", "DEMO_STANDBY")

    with SessionLocal() as db:
        db.bulk_save_objects(citizens)
        db.bulk_save_objects(entities)
        db.commit()

    if export_files:
        export_dir = Path(__file__).resolve().parent.parent / "demo_exports"
        export_dir.mkdir(parents=True, exist_ok=True)
        citizen_dicts = [
            {
                "citizen_id": c.citizen_id,
                "first_name": c.first_name,
                "last_name": c.last_name,
                "full_name": c.full_name,
                "age": c.age,
                "city": c.city,
                "area": c.area,
                "synthetic_address": c.synthetic_address,
                "email": c.email,
                "masked_phone": c.masked_phone,
                "registration_date": c.registration_date,
                "account_status": c.account_status,
                "preferred_language": c.preferred_language,
                "demo_user": c.demo_user,
                "is_synthetic": c.is_synthetic,
            }
            for c in citizens
        ]
        (export_dir / "synthetic_citizens.json").write_text(json.dumps(citizen_dicts, indent=2), encoding="utf-8")
        with (export_dir / "synthetic_citizens.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(citizen_dicts[0].keys()))
            writer.writeheader()
            writer.writerows(citizen_dicts)

        entity_dicts = [
            {
                "id": e.id,
                "entity_type": e.entity_type,
                "title": e.title,
                "category": e.category,
                "severity": e.severity,
                "status": e.status,
                "latitude": e.latitude,
                "longitude": e.longitude,
                "area": e.area,
                "is_synthetic": e.is_synthetic,
            }
            for e in entities
        ]
        (export_dir / "synthetic_entities.json").write_text(json.dumps(entity_dicts, indent=2), encoding="utf-8")

    return {
        "citizens": len(citizens),
        "emergency_reports": 50,
        "traffic_incidents": 30,
        "hospitals": 20,
        "police_stations": 15,
        "fire_stations": 10,
        "ambulances": 25,
        "total_entities": len(entities),
        "is_synthetic": True,
        "seed_namespace": namespace,
    }


def get_demo_summary(limit_citizens: int = 25) -> Dict:
    init_db()
    with SessionLocal() as db:
        cit_count = db.execute(select(func.count(SyntheticCitizen.citizen_id))).scalar() or 0
        sample_cits = db.execute(select(SyntheticCitizen).limit(limit_citizens)).scalars().all()
        ent_rows = db.execute(
            select(SyntheticEntity.entity_type, func.count(SyntheticEntity.id)).group_by(SyntheticEntity.entity_type)
        ).all()
        sample_ents = db.execute(select(SyntheticEntity).limit(60)).scalars().all()

    return {
        "label": "DEMO DATA — SYNTHETIC",
        "is_synthetic": True,
        "citizen_count": cit_count,
        "entity_counts": {et: cnt for et, cnt in ent_rows},
        "citizens_preview": [
            {
                "citizen_id": c.citizen_id,
                "full_name": c.full_name,
                "age": c.age,
                "area": c.area,
                "email": c.email,
                "masked_phone": c.masked_phone,
                "preferred_language": c.preferred_language,
                "account_status": c.account_status,
                "is_synthetic": c.is_synthetic,
            }
            for c in sample_cits
        ],
        "entities_preview": [
            {
                "id": e.id,
                "entity_type": e.entity_type,
                "title": e.title,
                "category": e.category,
                "severity": e.severity,
                "status": e.status,
                "latitude": e.latitude,
                "longitude": e.longitude,
                "area": e.area,
                "is_synthetic": e.is_synthetic,
            }
            for e in sample_ents
        ],
    }


def main():
    parser = argparse.ArgumentParser(description="CityVerse OS Synthetic Demo Seeder (Faker)")
    parser.add_argument("--count", type=int, default=1000, help="Number of synthetic citizens to generate")
    parser.add_argument("--seed", type=int, default=2026, help="Fixed RNG seed")
    parser.add_argument("--clean", action="store_true", help="Remove demo records and exit")
    args = parser.parse_args()

    if args.clean:
        res = clean_demo_data()
        print(json.dumps(res, indent=2))
        return

    res = seed_demo_data(citizen_count=args.count, seed_value=args.seed)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
