# PharmaPulse — Smart Pharmacy Expiry & Substitute Engine

A pharmacy inventory, expiry monitoring, and bio-equivalent substitute recommendation platform built with **FastAPI**, **Supabase (PostgreSQL) / SQLAlchemy**, **NetworkX**, **`heapq`**, and a **React + Vite + Tailwind CSS** Single Page Application.

---

## Key Capabilities

1. **Drug & Batch Inventory CRUD**
   - Register brand and generic medication profiles with dosage units, unit cost, and therapeutic class.
   - Ingest stock batches with LOT numbers, quantities, expiry dates, shelf locations, and storage conditions.
   - Link medications to active pharmaceutical ingredients with therapeutic equivalence scores.

2. **2-Hop Generic Substitute Mapper (`backend/graph_engine.py`)**
   - Models `medications ↔ ingredients` as a weighted bipartite graph using **NetworkX** (`nx.Graph()`).
   - When a requested brand is out of stock, executes a **2-hop traversal** (`target medication → active ingredient(s) → candidate medications`), filters out expired or zero-stock options, and ranks alternatives by `(equivalence_score DESC, unit_cost ASC)`.

3. **Min-Heap Expiry Tracker & FEFO Dispensing (`backend/heap_engine.py`)**
   - Maintains an in-memory **Binary Min-Heap** (`heapq`) keyed by batch expiration Unix timestamp `(expiry_ts, batch_id)`.
   - Supports **FEFO (First-Expired-First-Out)** dispensing via `POST /batches/{med_id}/dispense`, pulling from the earliest-expiring active batch first.
   - Surfaces urgency-classified alerts (**Critical ≤3d**, **Warning 4–7d**, **Healthy 8–30d**) and on-demand expiry scans (`POST /expiry/check`).

4. **PharmaPulse Operations Dashboard (`frontend/`)**
   - Decoupled React SPA styled with Tailwind CSS featuring a persistent dark slate/indigo navigation sidebar, live backend health indicator, KPI cards, modal workflows, and color-coded alert tables.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite, Tailwind CSS v3, React Router, Axios, Lucide React |
| **Backend API** | FastAPI, Uvicorn, Pydantic |
| **Database & ORM** | Supabase (PostgreSQL) / SQLite fallback, SQLAlchemy |
| **Graph Engine** | `networkx` (bipartite 2-hop traversal) |
| **Expiry Priority Queue** | Python `heapq` (Min-Heap + FEFO) |

---

## Project Structure

```text
smart-pharmacy-engine/
├── backend/
│   ├── main.py                 # FastAPI app, CORS, and all REST endpoints
│   ├── models.py               # SQLAlchemy ORM models & DB session setup
│   ├── graph_engine.py         # NetworkX 2-hop substitute mapper
│   └── heap_engine.py          # heapq Min-Heap expiry tracker & alert scanner
├── frontend/
│   ├── index.html              # App shell (PharmaPulse)
│   ├── package.json            # Frontend scripts & dependencies
│   ├── tailwind.config.js      # Tailwind theme configuration
│   └── src/
│       ├── App.jsx             # React Router + persistent sidebar layout
│       ├── api.js              # Axios API client & error formatter
│       ├── index.css           # Tailwind directives & reusable UI classes
│       └── pages/
│           ├── Dashboard.jsx           # `/` — KPIs & 30-day FEFO watchlist
│           ├── Medications.jsx         # `/medications` — Catalog & ingredient modals
│           ├── Batches.jsx             # `/batches` — Batch ingestion & FEFO dispense
│           ├── SubstituteFinder.jsx    # `/substitutes` — 2-hop substitute lookup
│           └── ExpiryAlerts.jsx        # `/expiry-alerts` — Min-Heap alert tracker
├── .env                        # Environment variables (not committed)
├── .gitignore
└── requirements.txt            # Python backend dependencies
```

---

## Getting Started

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** & **npm**
- A **Supabase (PostgreSQL)** connection string (or use the built-in local SQLite fallback)

### 1. Configure Environment Variables
Create a `.env` file in `smart-pharmacy-engine/` (if not already present):

```env
# Supabase PostgreSQL connection
DATABASE_URL="postgresql+psycopg2://postgres:<PASSWORD>@<HOST>:5432/postgres"

# Or use local SQLite for instant offline development:
# DATABASE_URL=sqlite:///./pharmacy_dev.db

# Expiry alert lookahead threshold (days)
ALERT_THRESHOLD_DAYS=7
```

*(Optional)* For the frontend, `src/api.js` defaults to `http://localhost:8000` and can be overridden with `VITE_API_BASE_URL` in `frontend/.env`.

### 2. Install & Run the FastAPI Backend (`:8000`)

```powershell
cd smart-pharmacy-engine
pip install -r requirements.txt
python -m uvicorn backend.main:app --reload
```

- **Backend API:** `http://localhost:8000`
- **Interactive Swagger Docs:** `http://localhost:8000/docs`

> Tables are auto-created via `Base.metadata.create_all(bind=engine)` in `backend/models.py`, and the in-memory expiry heap is rebuilt automatically on server startup.

### 3. Install & Run the React Frontend (`:5173`)

Open a second terminal:

```powershell
cd smart-pharmacy-engine/frontend
npm install
npm run dev
```

*(On Windows PowerShell, use `npm.cmd` instead of `npm` if script execution policy blocks `npm.ps1`.)*

- **Frontend URL:** `http://localhost:5173`

---

## Frontend Routes

| Route | Page | Purpose |
|---|---|---|
| `/` | `Dashboard` | KPI summary cards, 30-day FEFO watchlist, therapeutic class breakdown |
| `/medications` | `Medications` | Searchable drug catalog, Add Medication & Link Ingredient modals |
| `/batches` | `Batches` | Add incoming stock batches, dispense via FEFO, filter batch statuses |
| `/substitutes` | `SubstituteFinder` | Select an out-of-stock brand to view ranked bio-equivalent substitutes |
| `/expiry-alerts` | `ExpiryAlerts` | Lookahead horizon filter, urgency badges, and manual heap scan trigger |

---

## Core API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` / `GET` | `/medications` | Create or list medications (`active_only` filter) |
| `GET` / `PATCH` / `DELETE` | `/medications/{med_id}` | Read, update, or soft-delete a medication |
| `POST` / `GET` | `/ingredients` | Create or list active pharmaceutical ingredients |
| `POST` | `/medications/{med_id}/ingredients` | Link a medication to an ingredient with `equivalence_score` |
| `POST` / `GET` | `/batches` | Ingest a batch (updates Min-Heap) or list batches |
| `GET` / `DELETE` | `/batches/{batch_id}` | Inspect or purge a batch |
| `POST` | `/batches/{med_id}/dispense` | **FEFO dispense** from the earliest-expiring active batch |
| `GET` | `/substitutes/{med_id}` | **2-hop NetworkX lookup** returning ranked in-stock substitutes |
| `GET` | `/expiry/alerts` | List unacknowledged expiry alerts |
| `GET` | `/expiry/upcoming?days=N` | Forward-looking expiring batches with urgency flags |
| `POST` | `/expiry/check` | Manually trigger the Min-Heap expiry scan |

---

## Standalone Engine & Frontend Checks

Run the isolated graph and heap module demos directly:

```powershell
# Test NetworkX 2-hop substitute traversal standalone
python -m backend.graph_engine

# Test heapq Min-Heap expiry priority queue standalone
python -m backend.heap_engine
```

Lint and build the React frontend:

```powershell
cd smart-pharmacy-engine/frontend
npm run lint
npm run build
```
