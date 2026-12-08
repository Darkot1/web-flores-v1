/**
 * Chrome marca como "issue" cada campo de formulario sin id ni name (el
 * autocompletado no puede identificarlo). Los campos se crean en JS en muchos
 * sitios; aquí se les da a todos un name/id estable en cuanto aparecen.
 */
const slug = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);

let counter = 0;

const nameFor = (field) => {
  const label = field.closest("label")?.textContent || field.getAttribute("aria-label") || field.placeholder || field.type || field.tagName;
  return slug(label) || "campo";
};

const LABELS = { file: "Elegir fotos", checkbox: "Opción", radio: "Opción" };

export const nameField = (field) => {
  if (!field.name) field.name = nameFor(field);
  if (!field.id) field.id = `f-${field.name}-${++counter}`;
  // Sin <label> asociado (p. ej. los selectores de archivo ocultos): uno invisible.
  if (field.type !== "hidden" && !field.labels?.length && field.parentNode) {
    const label = document.createElement("label");
    label.className = "visually-hidden";
    label.htmlFor = field.id;
    label.textContent = field.getAttribute("aria-label") || field.placeholder || LABELS[field.type] || field.name;
    field.before(label);
  }
};

const scan = (root) => {
  if (root.matches?.("input, textarea, select")) nameField(root);
  root.querySelectorAll?.("input, textarea, select").forEach((f) => (!f.id || !f.name || !f.labels?.length) && nameField(f));
};

export const watchFormFields = (root = document.body) => {
  scan(root);
  new MutationObserver((records) => {
    for (const record of records) record.addedNodes.forEach((node) => node.nodeType === 1 && scan(node));
  }).observe(root, { childList: true, subtree: true });
};
