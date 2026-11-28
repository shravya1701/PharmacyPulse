"""
graph_engine.py — Generic Substitute Mapper using networkx.

Based on TechSpec.md §4.2:
  - Bipartite graph: Medication nodes ↔ Ingredient nodes.
  - Edge weight = equivalence_score from medication_ingredients table.
  - 2-hop traversal: target med → its ingredients → candidate meds.
  - Filter out-of-stock/expired, rank by (equivalence_score DESC, unit_cost ASC).

This module is ISOLATED from routes — it only exposes pure functions.
Can also be run standalone (python -m backend.graph_engine) for quick testing.
"""

import networkx as nx
from sqlalchemy.orm import Session


# ═══════════════════════════════════════════════════════════════════════════
# 1. Build the Graph from Database
# ═══════════════════════════════════════════════════════════════════════════

def build_graph(db: Session) -> nx.Graph:
    """
    Build an undirected bipartite graph from the medications, ingredients,
    and medication_ingredients tables.

    Node attributes:
      - type: "medication" or "ingredient"
      - (medications also carry name, unit_cost, is_active)

    Edge attributes:
      - equivalence_score: float (the graph edge weight)
      - strength: dosage strength string
    """
    from backend.models import Ingredient, Medication, MedicationIngredient

    G = nx.Graph()

    # Add medication nodes
    for med in db.query(Medication).filter(Medication.is_active == True).all():
        G.add_node(
            f"med_{med.id}",
            type="medication",
            name=med.name,
            med_id=med.id,
            unit_cost=float(med.unit_cost) if med.unit_cost else 0.0,
        )

    # Add ingredient nodes
    for ing in db.query(Ingredient).all():
        G.add_node(
            f"ing_{ing.id}",
            type="ingredient",
            name=ing.name,
            ing_id=ing.id,
        )

    # Add edges (medication ↔ ingredient)
    for link in db.query(MedicationIngredient).all():
        med_key = f"med_{link.medication_id}"
        ing_key = f"ing_{link.ingredient_id}"
        if G.has_node(med_key) and G.has_node(ing_key):
            G.add_edge(
                med_key,
                ing_key,
                equivalence_score=float(link.equivalence_score),
                strength=link.strength,
            )

    return G


# ═══════════════════════════════════════════════════════════════════════════
# 2. Two-Hop Substitute Search
# ═══════════════════════════════════════════════════════════════════════════

def find_substitutes(medication_id: int, db: Session) -> list:
    """
    Given a medication ID, perform a 2-hop graph traversal to find
    substitute medications that share active ingredients.

    Algorithm (TechSpec §4.2):
      1. Get target medication node.
      2. Get its neighboring ingredient nodes (hop 1).
      3. Get all medication nodes neighboring those ingredients (hop 2).
      4. Exclude the original medication + out-of-stock/expired.
      5. Sort by (equivalence_score DESC, unit_cost ASC).

    Returns a list of dicts ready for JSON response.
    """
    from backend.models import Batch, Medication

    G = build_graph(db)
    target_key = f"med_{medication_id}"

    if target_key not in G:
        return []

    # Hop 1: medication → ingredients
    ingredient_neighbors = [
        n for n in G.neighbors(target_key)
        if G.nodes[n].get("type") == "ingredient"
    ]

    if not ingredient_neighbors:
        return []

    # Hop 2: ingredients → candidate medications
    candidates = {}  # med_key → best equivalence score
    for ing_key in ingredient_neighbors:
        edge_data = G.edges[target_key, ing_key]
        for med_key in G.neighbors(ing_key):
            if G.nodes[med_key].get("type") != "medication":
                continue
            if med_key == target_key:
                continue  # skip self

            cand_edge = G.edges[ing_key, med_key]
            # Average the equivalence scores (target→ing and ing→candidate)
            avg_score = (edge_data["equivalence_score"] + cand_edge["equivalence_score"]) / 2

            if med_key not in candidates or avg_score > candidates[med_key]["score"]:
                candidates[med_key] = {
                    "score": avg_score,
                    "shared_ingredient": G.nodes[ing_key]["name"],
                }

    # Filter: only candidates with active in-stock batches
    results = []
    for med_key, info in candidates.items():
        med_id = G.nodes[med_key]["med_id"]

        # Check stock availability
        available_qty = (
            db.query(Batch)
            .filter(Batch.medication_id == med_id, Batch.status == "active", Batch.quantity > 0)
            .count()
        )
        total_qty = sum(
            b.quantity
            for b in db.query(Batch)
            .filter(Batch.medication_id == med_id, Batch.status == "active", Batch.quantity > 0)
            .all()
        )

        results.append({
            "medication_id": med_id,
            "name": G.nodes[med_key]["name"],
            "shared_ingredient": info["shared_ingredient"],
            "equivalence_score": round(info["score"], 3),
            "unit_cost": G.nodes[med_key]["unit_cost"],
            "available_batches": available_qty,
            "total_quantity": total_qty,
            "in_stock": total_qty > 0,
        })

    # Sort: best equivalence first, cheapest second
    results.sort(key=lambda r: (-r["equivalence_score"], r["unit_cost"]))

    # Only return in-stock substitutes
    return [r for r in results if r["in_stock"]]


# ═══════════════════════════════════════════════════════════════════════════
# 3. Standalone Demo  (run: python -m backend.graph_engine)
# ═══════════════════════════════════════════════════════════════════════════

def demo():
    """
    Quick standalone test with a hardcoded mock graph.
    4 medications sharing 2 ingredients — no DB needed.
    """
    G = nx.Graph()

    # Medications
    G.add_node("med_crocin",     type="medication", name="Crocin (Brand)",          med_id=1, unit_cost=25.0)
    G.add_node("med_dolo",       type="medication", name="Dolo 650 (Brand)",        med_id=2, unit_cost=30.0)
    G.add_node("med_para_gen",   type="medication", name="Paracetamol 500mg (Generic)", med_id=3, unit_cost=5.0)
    G.add_node("med_brufen",     type="medication", name="Brufen (Brand)",          med_id=4, unit_cost=40.0)
    G.add_node("med_ibu_gen",    type="medication", name="Ibuprofen 400mg (Generic)", med_id=5, unit_cost=8.0)

    # Ingredients
    G.add_node("ing_paracetamol", type="ingredient", name="Paracetamol")
    G.add_node("ing_ibuprofen",   type="ingredient", name="Ibuprofen")

    # Edges (medication ↔ ingredient with equivalence scores)
    G.add_edge("med_crocin",   "ing_paracetamol", equivalence_score=0.95)
    G.add_edge("med_dolo",     "ing_paracetamol", equivalence_score=0.90)
    G.add_edge("med_para_gen", "ing_paracetamol", equivalence_score=1.00)
    G.add_edge("med_brufen",   "ing_ibuprofen",   equivalence_score=0.92)
    G.add_edge("med_ibu_gen",  "ing_ibuprofen",   equivalence_score=1.00)

    print("=" * 60)
    print("GRAPH SUBSTITUTE MAPPER — Standalone Demo")
    print("=" * 60)
    print(f"\nGraph has {G.number_of_nodes()} nodes and {G.number_of_edges()} edges\n")

    # Simulate: "Crocin is out of stock — what can we substitute?"
    target = "med_crocin"
    print(f"Looking for substitutes for: {G.nodes[target]['name']}")
    print("-" * 50)

    # Hop 1: Crocin → Paracetamol (ingredient)
    ingredients = [n for n in G.neighbors(target) if G.nodes[n]["type"] == "ingredient"]
    print(f"   Hop 1 → Shared ingredients: {[G.nodes[i]['name'] for i in ingredients]}")

    # Hop 2: Paracetamol → all other medications with that ingredient
    for ing in ingredients:
        candidates = [n for n in G.neighbors(ing) if G.nodes[n]["type"] == "medication" and n != target]
        print(f"   Hop 2 → Candidates via {G.nodes[ing]['name']}:")
        for c in candidates:
            score = G.edges[ing, c]["equivalence_score"]
            print(f"      [OK] {G.nodes[c]['name']}  (score: {score}, cost: ₹{G.nodes[c]['unit_cost']})")

    print("\n" + "=" * 60)

    # Also demo for Brufen
    target2 = "med_brufen"
    print(f"\nLooking for substitutes for: {G.nodes[target2]['name']}")
    print("-" * 50)
    ingredients2 = [n for n in G.neighbors(target2) if G.nodes[n]["type"] == "ingredient"]
    print(f"   Hop 1 → Shared ingredients: {[G.nodes[i]['name'] for i in ingredients2]}")
    for ing in ingredients2:
        candidates = [n for n in G.neighbors(ing) if G.nodes[n]["type"] == "medication" and n != target2]
        print(f"   Hop 2 → Candidates via {G.nodes[ing]['name']}:")
        for c in candidates:
            score = G.edges[ing, c]["equivalence_score"]
            print(f"      [OK] {G.nodes[c]['name']}  (score: {score}, cost: ₹{G.nodes[c]['unit_cost']})")


if __name__ == "__main__":
    demo()
