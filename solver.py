from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from scipy.optimize import linear_sum_assignment
import numpy as np
import uvicorn

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

class MatrixInput(BaseModel):
    matrix: list[list[float]]

def to_py(obj):
    if isinstance(obj, (np.integer,)): return int(obj)
    if isinstance(obj, (np.floating,)): return float(obj)
    if isinstance(obj, np.ndarray): return [to_py(x) for x in obj.tolist()]
    if isinstance(obj, (list, tuple)): return [to_py(x) for x in obj]
    if isinstance(obj, dict): return {k: to_py(v) for k, v in obj.items()}
    return obj

@app.post("/solve_steps")
def hungarian_with_steps(data: MatrixInput):
    n = len(data.matrix)
    if n == 0 or any(len(r) != n for r in data.matrix):
        raise HTTPException(status_code=422, detail="La matriz debe ser cuadrada (n x n).")
    if n not in (2, 3, 4):
        raise HTTPException(status_code=422, detail="Tamaño permitido: 2x2, 3x3 o 4x4.")

    C = np.array(data.matrix, dtype=float)
    steps = []
    def add_step(text, M): steps.append({"text": text, "matrix": to_py(M)})

    # Etiquetas
    row_labels = [chr(65+i) for i in range(n)]          # A, B, C, D...
    col_labels = [str(j+1) for j in range(n)]           # 1, 2, 3, 4...

    # 1) Original
    add_step("Matriz original", C)

    # 2) Reducción por filas
    C = C - C.min(axis=1)[:, np.newaxis]
    add_step("Reducción por filas (resta mínimo de cada fila)", C)

    # 3) Reducción por columnas
    C = C - C.min(axis=0)
    add_step("Reducción por columnas (resta mínimo de cada columna)", C)

    # 4) Asignación óptima (sobre reducida)
    row_ind, col_ind = linear_sum_assignment(C)

    # Costo real con datos originales
    total_cost = float(sum(float(data.matrix[int(i)][int(j)]) for i, j in zip(row_ind, col_ind)))

    # Estructuras de salida
    assignments = [(int(i), int(j)) for i, j in zip(row_ind.tolist(), col_ind.tolist())]
    assignments_named = [
        f"{row_labels[i]}{col_labels[j]} = {data.matrix[i][j]}" for i, j in assignments
    ]
    assignments_structured = [
        {
            "row_index": int(i), "col_index": int(j),
            "row_label": row_labels[i], "col_label": col_labels[j],
            "value": float(data.matrix[i][j]),
        }
        for i, j in assignments
    ]

    add_step(f"Asignaciones óptimas (índices base 0): {assignments}", C)

    return to_py({
        "steps": steps,
        "row_labels": row_labels,
        "col_labels": col_labels,
        "assignments": assignments,                 # base 0
        "assignments_named": assignments_named,     # p.ej. ["A1 = 7", "B3 = 2", ...]
        "assignments_structured": assignments_structured,
        "total_cost": total_cost
    })

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
