"""
main.py — FastAPI application for the Smart Pharmacy Engine.

Based on TechSpec.md §5 (API Endpoints):
  - Medications CRUD   (POST / GET / GET by id / PATCH / DELETE)
  - Batches CRUD       (POST / GET / GET by id / PATCH / DELETE)
  - Ingredients CRUD   (POST / GET)
  - Substitute lookup  (GET /substitutes/{medication_id})
  - Expiry alerts      (GET /expiry/alerts, GET /expiry/upcoming)
  - FEFO dispense      (POST /batches/{id}/dispense)

Run:  uvicorn backend.main:app --reload
Docs: http://localhost:8000/docs
"""

from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.models import (
    Alert,
    Base,
    Batch,
    Ingredient,
    Medication,
    MedicationIngredient,
    get_db,
)
from backend.graph_engine import find_substitutes
from backend.heap_engine import get_expiring_batches, rebuild_heap

# ═══════════════════════════════════════════════════════════════════════════
# Pydantic Schemas  (kept here for the 5-file simplicity — move to
#                    schemas.py later if the file gets too long)
# ═══════════════════════════════════════════════════════════════════════════

# ---- Medications ----
class MedicationCreate(BaseModel):
    name: str
    type: str = "generic"           # 'brand' or 'generic'
    dosage_unit: Optional[str] = None
    unit_cost: Optional[float] = None
    therapeutic_class: Optional[str] = None

class MedicationOut(BaseModel):
    id: int
    name: str
    type: str
    dosage_unit: Optional[str]
    unit_cost: Optional[float]
    therapeutic_class: Optional[str]
    is_active: bool
    class Config:
        from_attributes = True

# ---- Ingredients ----
class IngredientCreate(BaseModel):
    name: str

class IngredientOut(BaseModel):
    id: int
    name: str
    class Config:
        from_attributes = True

# ---- Medication ↔ Ingredient link ----
class MedIngredientCreate(BaseModel):
    ingredient_id: int
    strength: Optional[str] = None
    equivalence_score: float = 1.0

class MedIngredientOut(BaseModel):
    id: int
    medication_id: int
    ingredient_id: int
    strength: Optional[str]
    equivalence_score: float
    class Config:
        from_attributes = True

# ---- Batches ----
class BatchCreate(BaseModel):
    medication_id: int
    lot_number: str
    quantity: int
    expiry_date: date               # ISO 8601 string → Python date
    shelf_location: Optional[str] = None
    storage_condition: Optional[str] = None

class BatchOut(BaseModel):
    id: int
    medication_id: int
    lot_number: str
    quantity: int
    expiry_date: date
    shelf_location: Optional[str]
    storage_condition: Optional[str]
    status: str
    class Config:
        from_attributes = True

# ---- Dispense ----
class DispenseRequest(BaseModel):
    quantity: int

# ---- Alerts ----
class AlertOut(BaseModel):
    id: int
    batch_id: int
    triggered_at: Optional[datetime]
    urgency: str
    acknowledged: bool
    class Config:
        from_attributes = True


# ═══════════════════════════════════════════════════════════════════════════
# FastAPI App
# ═══════════════════════════════════════════════════════════════════════════
app = FastAPI(
    title="Smart Pharmacy Expiry & Substitute Engine",
    version="0.1.0",
    description="Hackathon MVP — CRUD + Graph Substitute Mapper + Min-Heap Expiry Tracker",
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IntegrityError)
async def integrity_error_handler(_request: Request, _exc: IntegrityError):
    """Return 409 JSON inside FastAPI so CORSMiddleware attaches CORS headers."""
    return JSONResponse(
        status_code=409,
        content={"detail": "Record already exists or violates a database constraint."},
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_error_handler(_request: Request, _exc: SQLAlchemyError):
    """Return 503 JSON inside FastAPI so DB hiccups surface cleanly with CORS headers."""
    return JSONResponse(
        status_code=503,
        content={"detail": "Database temporarily unavailable. Please retry."},
    )


# ───────────────────────────────────────────────────────────────────────────
# MEDICATIONS
# ───────────────────────────────────────────────────────────────────────────
@app.post("/medications", response_model=MedicationOut, status_code=201)
def create_medication(med: MedicationCreate, db: Session = Depends(get_db)):
    """Register a new drug in the catalog."""
    db_med = Medication(**med.model_dump())
    db.add(db_med)
    db.commit()
    db.refresh(db_med)
    return db_med


@app.get("/medications", response_model=List[MedicationOut])
def list_medications(
    active_only: bool = True,
    db: Session = Depends(get_db),
):
    """List all medications (active-only by default)."""
    q = db.query(Medication)
    if active_only:
        q = q.filter(Medication.is_active == True)
    return q.all()


@app.get("/medications/{med_id}", response_model=MedicationOut)
def get_medication(med_id: int, db: Session = Depends(get_db)):
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(404, "Medication not found")
    return med


@app.patch("/medications/{med_id}", response_model=MedicationOut)
def update_medication(med_id: int, updates: MedicationCreate, db: Session = Depends(get_db)):
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(404, "Medication not found")
    for key, val in updates.model_dump(exclude_unset=True).items():
        setattr(med, key, val)
    db.commit()
    db.refresh(med)
    return med


@app.delete("/medications/{med_id}")
def delete_medication(med_id: int, db: Session = Depends(get_db)):
    """Soft-delete: sets is_active = False."""
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(404, "Medication not found")
    med.is_active = False
    db.commit()
    return {"detail": f"Medication {med_id} soft-deleted"}


# ───────────────────────────────────────────────────────────────────────────
# INGREDIENTS
# ───────────────────────────────────────────────────────────────────────────
@app.post("/ingredients", response_model=IngredientOut, status_code=201)
def create_ingredient(ing: IngredientCreate, db: Session = Depends(get_db)):
    clean_name = ing.name.strip()
    existing = (
        db.query(Ingredient)
        .filter(func.lower(Ingredient.name) == clean_name.lower())
        .first()
    )
    if existing:
        raise HTTPException(409, f"Ingredient '{clean_name}' already exists")
    db_ing = Ingredient(name=clean_name)
    db.add(db_ing)
    db.commit()
    db.refresh(db_ing)
    return db_ing


@app.get("/ingredients", response_model=List[IngredientOut])
def list_ingredients(db: Session = Depends(get_db)):
    return db.query(Ingredient).all()


@app.post("/medications/{med_id}/ingredients", response_model=MedIngredientOut, status_code=201)
def link_ingredient(med_id: int, link: MedIngredientCreate, db: Session = Depends(get_db)):
    """Create a medication ↔ ingredient edge (graph edge)."""
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(404, "Medication not found")
    ing = db.query(Ingredient).filter(Ingredient.id == link.ingredient_id).first()
    if not ing:
        raise HTTPException(404, "Ingredient not found")
    existing_link = (
        db.query(MedicationIngredient)
        .filter(
            MedicationIngredient.medication_id == med_id,
            MedicationIngredient.ingredient_id == link.ingredient_id,
        )
        .first()
    )
    if existing_link:
        raise HTTPException(409, f"'{ing.name}' is already linked to '{med.name}'")
    db_link = MedicationIngredient(
        medication_id=med_id,
        ingredient_id=link.ingredient_id,
        strength=link.strength,
        equivalence_score=link.equivalence_score,
    )
    db.add(db_link)
    db.commit()
    db.refresh(db_link)
    return db_link


# ───────────────────────────────────────────────────────────────────────────
# BATCHES
# ───────────────────────────────────────────────────────────────────────────
@app.post("/batches", response_model=BatchOut, status_code=201)
def create_batch(batch: BatchCreate, db: Session = Depends(get_db)):
    """Add a new stock batch and push it onto the expiry heap."""
    db_batch = Batch(**batch.model_dump())
    db.add(db_batch)
    db.commit()
    db.refresh(db_batch)
    # Rebuild the in-memory heap so the new batch is included
    rebuild_heap(db)
    return db_batch


@app.get("/batches", response_model=List[BatchOut])
def list_batches(
    medication_id: Optional[int] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """List batches, optionally filtered by medication and/or status."""
    q = db.query(Batch)
    if medication_id:
        q = q.filter(Batch.medication_id == medication_id)
    if status:
        q = q.filter(Batch.status == status)
    return q.order_by(Batch.expiry_date.asc()).all()


@app.get("/batches/{batch_id}", response_model=BatchOut)
def get_batch(batch_id: int, db: Session = Depends(get_db)):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(404, "Batch not found")
    return batch


@app.delete("/batches/{batch_id}")
def delete_batch(batch_id: int, db: Session = Depends(get_db)):
    """Hard-delete a consumed/disposed batch."""
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(404, "Batch not found")
    db.delete(batch)
    db.commit()
    rebuild_heap(db)
    return {"detail": f"Batch {batch_id} deleted"}


# ───────────────────────────────────────────────────────────────────────────
# FEFO DISPENSE  (Special Feature 2 — heap-driven)
# ───────────────────────────────────────────────────────────────────────────
@app.post("/batches/{med_id}/dispense", response_model=BatchOut)
def dispense_batch(med_id: int, req: DispenseRequest, db: Session = Depends(get_db)):
    """
    FEFO dispense: pick the earliest-expiring ACTIVE batch for a medication
    and deduct the requested quantity.
    """
    batch = (
        db.query(Batch)
        .filter(Batch.medication_id == med_id, Batch.status == "active", Batch.quantity > 0)
        .order_by(Batch.expiry_date.asc())
        .first()
    )
    if not batch:
        raise HTTPException(404, "No active batch available for this medication")
    if req.quantity > batch.quantity:
        raise HTTPException(
            400,
            f"Requested {req.quantity} but batch {batch.lot_number} only has {batch.quantity}",
        )
    batch.quantity -= req.quantity
    if batch.quantity == 0:
        batch.status = "consumed"
    db.commit()
    db.refresh(batch)
    rebuild_heap(db)
    return batch


# ───────────────────────────────────────────────────────────────────────────
# SUBSTITUTE MAPPER  (Special Feature 1 — graph-driven)
# ───────────────────────────────────────────────────────────────────────────
@app.get("/substitutes/{med_id}")
def get_substitutes(med_id: int, db: Session = Depends(get_db)):
    """
    2-hop graph traversal: medication → ingredients → candidate medications.
    Returns ranked in-stock substitutes.
    """
    med = db.query(Medication).filter(Medication.id == med_id).first()
    if not med:
        raise HTTPException(404, "Medication not found")
    return find_substitutes(med_id, db)


# ───────────────────────────────────────────────────────────────────────────
# EXPIRY ALERTS  (Special Feature 2 — heap-driven)
# ───────────────────────────────────────────────────────────────────────────
@app.get("/expiry/alerts", response_model=List[AlertOut])
def list_alerts(db: Session = Depends(get_db)):
    """Return all unacknowledged alerts."""
    return db.query(Alert).filter(Alert.acknowledged == False).all()


@app.get("/expiry/upcoming")
def upcoming_expiry(days: int = Query(default=7, ge=1), db: Session = Depends(get_db)):
    """Return active batches expiring within N days (forward-looking)."""
    cutoff = date.today() + timedelta(days=days)
    batches = (
        db.query(Batch)
        .filter(Batch.status == "active", Batch.expiry_date <= cutoff)
        .order_by(Batch.expiry_date.asc())
        .all()
    )
    results = []
    for b in batches:
        days_left = (b.expiry_date - date.today()).days
        if days_left <= 3:
            urgency = "red"
        elif days_left <= 7:
            urgency = "yellow"
        else:
            urgency = "green"
        results.append({
            "batch_id": b.id,
            "medication_id": b.medication_id,
            "lot_number": b.lot_number,
            "quantity": b.quantity,
            "expiry_date": str(b.expiry_date),
            "days_remaining": days_left,
            "urgency": urgency,
            "shelf_location": b.shelf_location,
        })
    return results


@app.post("/expiry/check")
def trigger_expiry_check(db: Session = Depends(get_db)):
    """
    Manual trigger for the periodic expiry check (demo-friendly).
    Rebuilds the heap from DB and creates alerts for batches within the threshold.
    """
    alert_threshold = int(os.getenv("ALERT_THRESHOLD_DAYS", "7"))
    rebuild_heap(db)
    created = get_expiring_batches(db, threshold_days=alert_threshold)
    return {"alerts_created": created}


# Need os for the threshold env var above
import os


# ───────────────────────────────────────────────────────────────────────────
# Startup: rebuild in-memory heap from DB
# ───────────────────────────────────────────────────────────────────────────
@app.on_event("startup")
def startup_rebuild_heap():
    from backend.models import SessionLocal
    db = SessionLocal()
    try:
        rebuild_heap(db)
    finally:
        db.close()
