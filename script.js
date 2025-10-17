// ------ Estado ------
let steps = [];
let currentStep = 0;
let rowLabels = [];
let colLabels = [];
let assignmentsNamed = [];        // ["A2 = 7", ...]
let assignmentsStructured = [];   // [{row_index, col_index, row_label, col_label, value}, ...]
let lastInputMatrix = null;       // matriz original enviada al backend

// ===== Helper =====
const $ = (id) => document.getElementById(id);
const fmt = (n) => (Number.isInteger(n) ? n : +(+n).toFixed(3));

// ===== Render matriz de entrada =====
function generateMatrixInputs(size) {
  const container = $("matrixContainer");
  if (!container) {
    console.error("[Hungaro] No existe #matrixContainer en el HTML.");
    return;
  }
  container.innerHTML = "";

  const table = document.createElement("table");
  table.className = "matrix";

  for (let i = 0; i < size; i++) {
    const tr = document.createElement("tr");
    for (let j = 0; j < size; j++) {
      const td = document.createElement("td");
      const input = document.createElement("input");
      input.type = "number";
      input.className = "matrix-input";
      input.min = "0";
      input.value = Math.floor(Math.random() * 9) + 1; // valor inicial
      td.appendChild(input);
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  container.appendChild(table);

  const first = container.querySelector(".matrix-input");
  if (first) first.focus();
}

// ===== Leer valores de la tabla =====
function getMatrixValues() {
  const inputs = document.querySelectorAll(".matrix-input");
  if (!inputs.length) return null;
  const size = Math.sqrt(inputs.length);
  if (!Number.isInteger(size)) return null;

  const m = [];
  for (let i = 0; i < size; i++) {
    const row = [];
    for (let j = 0; j < size; j++) {
      const raw = inputs[i * size + j].value;
      const val = Number(raw);
      row.push(Number.isFinite(val) ? val : 0);
    }
    m.push(row);
  }
  return m;
}

// ===== Tabla de pasos con encabezados y resaltados =====
function matrixToHTMLWithHeaders(matrix, rLabels = [], cLabels = [], highlights = []) {
  if (!matrix || !matrix.length) return "";
  const head = `<tr><th></th>${cLabels.map(c => `<th>${c}</th>`).join("")}</tr>`;
  const highlightSet = new Set(highlights.map(p => `${p[0]}-${p[1]}`));
  const rows = matrix.map((row, ri) => {
    const th = `<th>${rLabels[ri] ?? String.fromCharCode(65 + ri)}</th>`;
    const tds = row.map((v, ci) => {
      const assigned = highlightSet.has(`${ri}-${ci}`) ? ' class="assigned"' : "";
      return `<td${assigned}>${Number.isFinite(v) ? fmt(v) : ""}</td>`;
    }).join("");
    return `<tr>${th}${tds}</tr>`;
  }).join("");
  return `<table class="matrix step">${head}${rows}</table>`;
}

// ===== Hacer A1 = N incluso si el backend NO lo manda =====
function buildAssignmentsFromFallback(resp) {
  // labels
  const n = lastInputMatrix?.length || 0;
  const fallbackRows = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)); // A,B,C,D
  const fallbackCols = Array.from({ length: n }, (_, j) => String(j + 1));               // 1..n
  const rL = resp.row_labels && resp.row_labels.length ? resp.row_labels : fallbackRows;
  const cL = resp.col_labels && resp.col_labels.length ? resp.col_labels : fallbackCols;

  // estructurado si no viene
  let structured = [];
  if (Array.isArray(resp.assignments_structured) && resp.assignments_structured.length) {
    structured = resp.assignments_structured.map(a => ({
      row_index: +a.row_index, col_index: +a.col_index,
      row_label: a.row_label, col_label: a.col_label,
      value: +a.value
    }));
  } else if (Array.isArray(resp.assignments) && lastInputMatrix) {
    structured = resp.assignments.map(pair => {
      const i = Array.isArray(pair) ? +pair[0] : +pair.i || +pair.row_index;
      const j = Array.isArray(pair) ? +pair[1] : +pair.j || +pair.col_index;
      const val = lastInputMatrix?.[i]?.[j];
      return {
        row_index: i, col_index: j,
        row_label: rL[i], col_label: cL[j],
        value: fmt(val)
      };
    });
  }

  // named
  const named = structured.map(a => `${a.row_label}${a.col_label} = ${fmt(a.value)}`);

  // guardar globalmente
  rowLabels = rL;
  colLabels = cL;
  assignmentsStructured = structured;
  assignmentsNamed = named;
}

// ===== Control de botones prev/next =====
function updateControls() {
  const prev = $("prevStep");
  const next = $("nextStep");
  if (!prev || !next) return;
  prev.disabled = currentStep <= 0;
  next.disabled = currentStep >= steps.length - 1;
  prev.style.opacity = prev.disabled ? 0.5 : 1;
  next.style.opacity = next.disabled ? 0.5 : 1;
}

// ===== Mostrar un paso =====
function showStep(i) {
  currentStep = i;
  const s = steps[i];

  // Avance de la “pincelada” rosa si existe
  const yellow = $("yellowLine");
  if (yellow) yellow.style.width = `${((i + 1) / steps.length) * 100}%`;

  // Si es el paso de asignaciones, sobrescribimos el texto con A1 = N...
  let bodyText = s.text;
  const isAssignStep = s.text.toLowerCase().includes("asignaciones");
  if (isAssignStep && assignmentsNamed.length) {
    bodyText = "Asignaciones óptimas: " + assignmentsNamed.join(", ");
  }

  // pares para resaltar
  const highlights = isAssignStep
    ? assignmentsStructured.map(a => [a.row_index, a.col_index])
    : [];

  $("stepContent").innerHTML = `
    <b>Paso ${i + 1}:</b><br>${bodyText}<br>
    ${matrixToHTMLWithHeaders(s.matrix, rowLabels, colLabels, highlights)}
  `;

  updateControls();
}

// ===== Eventos y flujo =====
document.addEventListener("DOMContentLoaded", () => {
  const sizeSel = $("matrixSize");
  const initial = parseInt(sizeSel?.value || "3", 10);
  generateMatrixInputs(initial);

  $("generateMatrix")?.addEventListener("click", () => {
    const size = parseInt(sizeSel.value, 10);
    generateMatrixInputs(size);
  });
  sizeSel?.addEventListener("change", () => {
    const size = parseInt(sizeSel.value, 10);
    generateMatrixInputs(size);
  });

  $("solveBtn")?.addEventListener("click", async () => {
    try {
      let matrix = getMatrixValues();
      if (!matrix) {
        const size = parseInt(sizeSel?.value || "3", 10);
        console.warn("[Hungaro] No había inputs, generando matriz automáticamente…");
        generateMatrixInputs(size);
        matrix = getMatrixValues();
      }
      lastInputMatrix = matrix; // guardamos para calcular valores A1=N

      const res = await fetch("http://127.0.0.1:8000/solve_steps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matrix }),
      });

      if (!res.ok) {
        const msg = await res.text();
        throw new Error(`Error ${res.status}: ${msg}`);
      }

      const data = await res.json();

      steps = data.steps || [];

      // construir etiquetas y A1=N aunque el backend no lo envíe
      buildAssignmentsFromFallback(data);

      $("stepsSection")?.classList.remove("hidden");
      $("finalResult")?.classList.remove("hidden");

      // Resultado en formato humano
      const pretty = assignmentsNamed.map(s => `<code>${s}</code>`).join(" &nbsp;•&nbsp; ");
      $("assignments").innerHTML = `Asignaciones: ${pretty}`;
      $("cost").innerText = `Costo total mínimo: ${fmt(data.total_cost ?? 0)}`;

      if (steps.length) showStep(0);
    } catch (err) {
      console.error(err);
      alert("No se pudo resolver la matriz. Revisa que sea cuadrada 2×2, 3×3 o 4×4.");
    }
  });

  $("nextStep")?.addEventListener("click", () => {
    if (currentStep < steps.length - 1) showStep(currentStep + 1);
  });
  $("prevStep")?.addEventListener("click", () => {
    if (currentStep > 0) showStep(currentStep - 1);
  });

  // Navegación con teclado
  document.addEventListener("keydown", (e) => {
    if (!steps.length) return;
    if (e.key === "ArrowRight") {
      if (currentStep < steps.length - 1) showStep(currentStep + 1);
    } else if (e.key === "ArrowLeft") {
      if (currentStep > 0) showStep(currentStep - 1);
    }
  });
});
