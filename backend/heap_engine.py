"""
heap_engine.py — Min-Heap Expiry Tracker using heapq.

Based on TechSpec.md §4.3:
  - Binary Min-Heap keyed on batch expiry (Unix timestamp).
  - Rebuild from DB on startup; push on new batch insert.
  - Periodic check: pop while root.expiry <= now + threshold → create alert.
  - FEFO dispensing: earliest-expiring active batch gets dispensed first.

This module is ISOLATED from routes — it only exposes pure functions.
Can also be run standalone (python -m backend.heap_engine) for quick testing.
"""

import heapq
import time
from datetime import date, datetime, timedelta
from typing import List, Tuple

from sqlalchemy.orm import Session

# ═══════════════════════════════════════════════════════════════════════════
# Global in-memory heap  (rebuilt from DB at startup and on writes)
# ═══════════════════════════════════════════════════════════════════════════

# Each entry: (expiry_unix_timestamp, batch_id)
_expiry_heap: List[Tuple[float, int]] = []


def _date_to_ts(d: date) -> float:
    """Convert a date to a Unix timestamp (midnight UTC)."""
    return datetime.combine(d, datetime.min.time()).timestamp()


# ═══════════════════════════════════════════════════════════════════════════
# 1. Rebuild Heap from Database
# ═══════════════════════════════════════════════════════════════════════════

def rebuild_heap(db: Session) -> int:
    """
    Clear and rebuild the in-memory heap from all active batches in the DB.
    Called at startup and after any batch insert/delete/dispense.
    Returns the number of entries pushed.
    """
    from backend.models import Batch

    global _expiry_heap
    _expiry_heap = []

    active_batches = (
        db.query(Batch)
        .filter(Batch.status == "active", Batch.quantity > 0)
        .all()
    )

    for batch in active_batches:
        ts = _date_to_ts(batch.expiry_date)
        heapq.heappush(_expiry_heap, (ts, batch.id))

    return len(_expiry_heap)


# ═══════════════════════════════════════════════════════════════════════════
# 2. Push a Single Entry (called when a new batch is added)
# ═══════════════════════════════════════════════════════════════════════════

def push_batch(batch_id: int, expiry_date: date):
    """Push a new batch onto the heap. O(log N)."""
    ts = _date_to_ts(expiry_date)
    heapq.heappush(_expiry_heap, (ts, batch_id))


# ═══════════════════════════════════════════════════════════════════════════
# 3. Peek / Pop the Soonest-Expiring Batch
# ═══════════════════════════════════════════════════════════════════════════

def peek_soonest() -> Tuple[float, int] | None:
    """Return (expiry_ts, batch_id) of the soonest-expiring batch without removing it."""
    if _expiry_heap:
        return _expiry_heap[0]
    return None


def pop_soonest() -> Tuple[float, int] | None:
    """Remove and return the soonest-expiring batch."""
    if _expiry_heap:
        return heapq.heappop(_expiry_heap)
    return None


# ═══════════════════════════════════════════════════════════════════════════
# 4. Periodic Expiry Check  (creates alerts — TechSpec §4.3)
# ═══════════════════════════════════════════════════════════════════════════

def get_expiring_batches(db: Session, threshold_days: int = 7) -> int:
    """
    Scan the heap and create Alert records for any batch expiring within
    the threshold.  Returns the count of new alerts created.

    Algorithm:
      - Peek root; while root.expiry <= now + threshold:
        - Pop root.
        - Validate batch still active in DB (lazy-delete stale entries).
        - Determine urgency: red (<=3d), yellow (<=7d), green (<=30d).
        - Insert Alert row if one doesn't already exist for this batch.
    """
    from backend.models import Alert, Batch

    now_ts = time.time()
    threshold_ts = now_ts + (threshold_days * 86400)  # seconds in a day
    alerts_created = 0
    to_repush = []

    while _expiry_heap and _expiry_heap[0][0] <= threshold_ts:
        expiry_ts, batch_id = heapq.heappop(_expiry_heap)

        # Validate: is this batch still active?
        batch = db.query(Batch).filter(Batch.id == batch_id).first()
        if not batch or batch.status != "active" or batch.quantity <= 0:
            continue  # stale entry — skip (lazy delete)

        # Check if alert already exists for this batch
        existing = db.query(Alert).filter(Alert.batch_id == batch_id).first()
        if existing:
            # Defer re-push until after loop so we don't re-pop the same root infinitely
            to_repush.append((expiry_ts, batch_id))
            continue

        # Determine urgency
        days_left = (batch.expiry_date - date.today()).days
        if days_left <= 3:
            urgency = "red"
        elif days_left <= 7:
            urgency = "yellow"
        else:
            urgency = "green"

        # Create alert
        alert = Alert(
            batch_id=batch_id,
            urgency=urgency,
            acknowledged=False,
        )
        db.add(alert)
        alerts_created += 1

        # Re-push after loop finishes (batch is still active)
        to_repush.append((expiry_ts, batch_id))

    for entry in to_repush:
        heapq.heappush(_expiry_heap, entry)

    db.commit()
    return alerts_created


def get_heap_size() -> int:
    """Return the current number of entries in the heap."""
    return len(_expiry_heap)


# ═══════════════════════════════════════════════════════════════════════════
# 5. Standalone Demo  (run: python -m backend.heap_engine)
# ═══════════════════════════════════════════════════════════════════════════

def demo():
    """
    Quick standalone test with mock batch data — no DB needed.
    Creates 5 batches, pushes them into a heap, and pops them in order.
    """
    print("=" * 60)
    print("MIN-HEAP EXPIRY TRACKER — Standalone Demo")
    print("=" * 60)

    # Mock batches: (name, expiry_date, quantity)
    mock_batches = [
        {"id": 1, "name": "Crocin Batch-A",       "expiry": date(2026, 12, 1),  "qty": 100},
        {"id": 2, "name": "Dolo 650 Batch-B",     "expiry": date(2026, 11, 27), "qty": 50},   # 2 days away!
        {"id": 3, "name": "Paracetamol Batch-C",  "expiry": date(2027, 3, 15),  "qty": 200},
        {"id": 4, "name": "Brufen Batch-D",       "expiry": date(2026, 11, 29), "qty": 75},    # 4 days
        {"id": 5, "name": "Ibuprofen Batch-E",    "expiry": date(2026, 12, 25), "qty": 150},
    ]

    # Push all into the heap
    demo_heap = []
    print("\nPushing batches onto the heap:\n")
    for b in mock_batches:
        ts = _date_to_ts(b["expiry"])
        heapq.heappush(demo_heap, (ts, b["id"], b["name"]))
        print(f"   heappush → {b['name']}  (expires: {b['expiry']}, ts: {ts:.0f})")

    print(f"\n   Heap size: {len(demo_heap)}")

    # Pop them in order (soonest first)
    print("\nPopping in FEFO order (soonest expires first):\n")
    order = 1
    while demo_heap:
        ts, bid, name = heapq.heappop(demo_heap)
        exp_date = datetime.fromtimestamp(ts).date()
        days_left = (exp_date - date.today()).days
        if days_left <= 3:
            flag = "[RED]"
        elif days_left <= 7:
            flag = "[YELLOW]"
        else:
            flag = "[GREEN]"
        print(f"   {order}. {name}  →  expires {exp_date}  ({days_left}d left)  {flag}")
        order += 1

    print("\n" + "=" * 60)


if __name__ == "__main__":
    demo()
