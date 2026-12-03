"""Record the LPs visited by the uploaded solver without editing its source."""

import json
import sys

import solver


def solve_with_trace():
    original_linprog = solver.linprog
    root_size = len(solver.A)
    nodes = []
    by_path = {}

    def record_lp(*args, **kwargs):
        incumbent = float(sys._getframe(1).f_locals["best_objective"])
        result = original_linprog(*args, **kwargs)
        path = tuple(
            (*row, rhs)
            for row, rhs in zip(kwargs["A_ub"][root_size:], kwargs["b_ub"][root_size:])
        )
        node_id = len(nodes)
        parent_id = by_path[path[:-1]] if path else None
        branch = None
        if path:
            a, b, rhs = path[-1]
            variable = "x₁" if a else "x₂"
            sign = a or b
            branch = f"{variable} ≤ {rhs}" if sign == 1 else f"{variable} ≥ {-rhs}"

        node = {
            "id": node_id, "parent": parent_id, "children": [],
            "branch": branch, "point": None, "bound": None, "status": "Infeasible",
        }
        if result.success:
            node["point"] = result.x.tolist()
            node["bound"] = float(-result.fun)
            node["status"] = "Pruned by bound" if node["bound"] <= incumbent else "Integer solution"

        if parent_id is not None:
            parent = nodes[parent_id]
            parent["children"].append(node_id)
            parent["status"] = "Branched"
        by_path[path] = node_id
        nodes.append(node)
        return result

    solver.linprog = record_lp
    try:
        point, value = solver.branch_and_bound(
            solver.c, solver.A, solver.b, solver.x1_bounds, solver.x2_bounds
        )

    finally:
        solver.linprog = original_linprog

    return json.dumps({
        "nodes": nodes, "solution": point,
        "objective": float(value) if point is not None else None,
    }, allow_nan=False)
