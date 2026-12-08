/**
 * Ajustes del jardín: fecha de inicio y nombres (editables desde la app),
 * y el modo de guardado (local o compartido).
 */
import { createDialog } from "./modal.js";
import { showToast } from "./toast.js";
import { isDateKey, todayKey } from "../lib/dates.js";
import { rememberGardenCode } from "../lib/storage.js";
import { disablePush, enablePush, pushStatus, refreshPushOwner } from "../lib/push.js";

const h = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const createSettings = ({ store }) => {
  const dialog = createDialog({ className: "settings", labelledBy: "settings-title" });
  const title = h("h2", "settings__title", "Ajustes del jardín");
  title.id = "settings-title";

  const form = h("form", "settings__form");
  form.noValidate = true;
  const field = (labelText, input, hint) => {
    const wrap = h("label", "field");
    wrap.append(h("span", "field__label", labelText), input);
    if (hint) wrap.append(h("span", "field__hint", hint));
    return wrap;
  };
  const nameInput = Object.assign(h("input", "field__input"), { type: "text", maxLength: 60, autocomplete: "off" });
  const startInput = Object.assign(h("input", "field__input"), { type: "date" });
  const elInput = Object.assign(h("input", "field__input"), { type: "text", maxLength: 40, autocomplete: "off" });
  const ellaInput = Object.assign(h("input", "field__input"), { type: "text", maxLength: 40, autocomplete: "off" });
  const clearStart = Object.assign(h("button", "btn btn--quiet", "Aún no empieza"), { type: "button" });
  const startRow = h("div", "settings__start");
  startRow.append(field("El día en que todo empezó", startInput, "Con esta fecha se cuentan los días juntos."), clearStart);

  const names = h("fieldset", "settings__names");
  names.append(h("legend", "", "Cómo os llamáis en el jardín"), field("Él", elInput), field("Ella", ellaInput));

  const error = h("p", "form-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const save = Object.assign(h("button", "btn btn--primary", "Guardar ajustes"), { type: "submit" });
  form.append(field("Su nombre (el de la portada)", nameInput), startRow, names, error, save);

  const modeBox = h("section", "settings__mode");
  modeBox.setAttribute("aria-labelledby", "settings-mode-title");

  dialog.body.append(title, form, modeBox);

  const renderMode = () => {
    const heading = h("h3", "", "");
    heading.id = "settings-mode-title";
    const text = h("p", "field__hint");
    modeBox.replaceChildren(heading, text);
    if (store.mode === "shared") {
      heading.textContent = "La llave del jardín";
      text.textContent = "Solo quien tiene la llave ve el jardín. Quien entre sin ella verá un jardín que está creciendo.";
      modeBox.append(renderWho(), renderAvisos(), renderKeyForm());
      const row = h("div", "settings__io");
      const forget = Object.assign(h("button", "btn btn--ghost", "Cerrar el jardín en este dispositivo"), { type: "button" });
      forget.addEventListener("click", () => {
        rememberGardenCode(null);
        try {
          localStorage.removeItem("jardin:shared-cache");
          localStorage.removeItem("jardin:photo-urls");
        } catch {
          /* ignorar */
        }
        window.location.reload();
      });
      row.append(forget);
      modeBox.append(row);
    } else {
      heading.textContent = "Guardado en este dispositivo";
      text.textContent = "Se guarda solo en este dispositivo.";
      const row = h("div", "settings__io");
      const exportBtn = Object.assign(h("button", "btn btn--ghost", "Descargar copia"), { type: "button" });
      const importLabel = h("label", "btn btn--ghost settings__import");
      const importInput = Object.assign(document.createElement("input"), { type: "file", accept: "application/json,.json", className: "visually-hidden" });
      importLabel.append(document.createTextNode("Restaurar copia"), importInput);
      exportBtn.addEventListener("click", () => {
        const blob = new Blob([store.exportData()], { type: "application/json" });
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `jardin-${todayKey()}.json` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      importInput.addEventListener("change", async () => {
        const file = importInput.files?.[0];
        if (!file) return;
        try {
          await store.importData(await file.text());
          showToast("Copia restaurada. El jardín volvió a crecer.");
        } catch {
          showToast("Ese archivo no parece una copia del jardín.", { tone: "error" });
        }
      });
      row.append(exportBtn, importLabel);
      modeBox.append(row);
    }
  };

  // Quién usa este dispositivo: sus corazones en las fotos llevan su nombre.
  const renderWho = () => {
    const box = h("div", "settings__who");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "En este dispositivo soy");
    box.append(h("span", "field__label", "En este dispositivo soy"));
    const row = h("div", "settings__who-row");
    const { authors } = store.settings();
    for (const who of ["ella", "el"]) {
      const btn = Object.assign(h("button", "btn btn--ghost", authors[who]), { type: "button" });
      btn.setAttribute("aria-pressed", String(store.me() === who));
      btn.addEventListener("click", () => {
        store.setMe(who);
        if (store.push) refreshPushOwner(store.push, who);
        row.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      });
      row.append(btn);
    }
    box.append(row, h("span", "field__hint", "Tus corazones en las fotos llevan tu nombre."));
    return box;
  };

  // Avisos en este dispositivo (notificaciones push).
  const renderAvisos = () => {
    const box = h("div", "settings__avisos");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Avisos en este dispositivo");
    box.append(h("span", "field__label", "Avisos en este dispositivo"));
    const text = h("p", "field__hint", "");
    const btn = Object.assign(h("button", "btn btn--ghost", ""), { type: "button" });
    const steps = h("ol", "settings__steps");
    steps.hidden = true;
    const msg = h("p", "settings__ok");
    msg.setAttribute("role", "status");
    msg.hidden = true;
    box.append(text, steps, btn, msg);

    const paint = (status) => {
      btn.hidden = false;
      steps.hidden = true;
      btn.disabled = false;
      if (status === "on") {
        text.textContent = "Te avisaremos cuando te escriban una carta, planten un recuerdo o den ❤️, y en los días especiales.";
        btn.textContent = "Desactivar avisos";
      } else if (status === "off") {
        text.textContent = "Recibe un aviso cuando te escriban una carta, planten un recuerdo o den ❤️ a una foto, y en los días especiales.";
        btn.textContent = "Activar avisos";
      } else if (status === "denied") {
        text.textContent = "Los avisos están bloqueados para esta página. Actívalos en los ajustes del navegador (permisos del sitio → Notificaciones) y vuelve aquí.";
        btn.hidden = true;
      } else if (status === "install-first") {
        text.textContent = "En iPhone los avisos llegan solo si el jardín está en tu pantalla de inicio:";
        steps.replaceChildren(
          h("li", "", "Ábrelo en Safari y toca Compartir (el cuadrado con la flecha)."),
          h("li", "", "Elige “Agregar a pantalla de inicio”."),
          h("li", "", "Abre el jardín desde el nuevo ícono y vuelve a Ajustes → Activar avisos."),
        );
        steps.hidden = false;
        btn.hidden = true;
      } else {
        text.textContent = "Este navegador no puede recibir avisos. Prueba con Chrome en Android o con el jardín instalado en tu iPhone.";
        btn.hidden = true;
      }
    };
    text.textContent = "Comprobando…";
    btn.hidden = true;
    pushStatus().then(paint);

    btn.addEventListener("click", async () => {
      msg.hidden = true;
      btn.disabled = true;
      try {
        const current = await pushStatus();
        if (current === "on") {
          paint(await disablePush(store.push));
          msg.textContent = "Avisos desactivados en este dispositivo.";
        } else {
          if (!store.me()) {
            msg.textContent = "Primero elige arriba quién eres en este dispositivo.";
            msg.hidden = false;
            btn.disabled = false;
            return;
          }
          const next = await enablePush(store.push, store.me());
          paint(next);
          msg.textContent = next === "on" ? "¡Listo! Los avisos llegarán a este dispositivo ✿" : "Sin permiso no puedo enviar avisos.";
        }
        msg.hidden = false;
      } catch (error) {
        btn.disabled = false;
        msg.textContent = error.message || "No se pudieron activar los avisos.";
        msg.hidden = false;
      }
    });
    return box;
  };

  // Cambiar la llave: nueva + repetirla.
  const renderKeyForm = () => {
    const keyForm = h("form", "settings__key");
    keyForm.noValidate = true;
    const newKey = Object.assign(h("input", "field__input"), { type: "password", autocomplete: "new-password", minLength: 8, maxLength: 200 });
    const repeat = Object.assign(h("input", "field__input"), { type: "password", autocomplete: "new-password", maxLength: 200 });
    const show = h("label", "check settings__show");
    const showInput = Object.assign(document.createElement("input"), { type: "checkbox" });
    show.append(showInput, h("span", "", "Mostrar"));
    showInput.addEventListener("change", () => {
      newKey.type = repeat.type = showInput.checked ? "text" : "password";
    });
    const keyError = h("p", "form-error");
    keyError.setAttribute("role", "alert");
    keyError.hidden = true;
    const keyOk = h("p", "settings__ok");
    keyOk.setAttribute("role", "status");
    const change = Object.assign(h("button", "btn btn--ghost", "Cambiar la llave"), { type: "submit" });
    keyForm.append(
      field("Nueva llave", newKey, "Mínimo 8 letras. Mejor varias palabras, p. ej. luna-de-margaritas-2019."),
      field("Repítela", repeat),
      show,
      keyError,
      keyOk,
      change,
    );
    keyForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const value = newKey.value.trim();
      const fail = (message, input = newKey) => {
        keyError.textContent = message;
        keyError.hidden = false;
        keyOk.textContent = "";
        input.focus();
      };
      if (value.length < 8) return fail("La llave necesita al menos 8 letras.");
      if (value !== repeat.value.trim()) return fail("Las dos no coinciden.", repeat);
      change.disabled = true;
      try {
        await store.changeCode(value);
        rememberGardenCode(value);
        newKey.value = repeat.value = "";
        keyError.hidden = true;
        keyOk.textContent = "Llave cambiada. En el otro dispositivo habrá que escribir la nueva.";
      } catch (e) {
        fail(e.code === "code_taken" ? "Esa llave no se puede usar. Elige otra." : e.code === "code_too_short" ? "La llave necesita al menos 8 letras." : "No se pudo cambiar. Revisa la conexión.");
      } finally {
        change.disabled = false;
      }
    });
    return keyForm;
  };

  clearStart.addEventListener("click", () => {
    startInput.value = "";
    startInput.focus();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const start = startInput.value;
    if (start && !isDateKey(start)) {
      error.textContent = "Esa fecha no es válida.";
      error.hidden = false;
      return;
    }
    try {
      await store.saveSettings({ name: nameInput.value.trim(), start: start || null, authors: { el: elInput.value.trim(), ella: ellaInput.value.trim() } });
      dialog.close();
      showToast(start ? "Listo. El jardín ya sabe cuándo empezó todo." : "Ajustes guardados.");
    } catch (e) {
      error.textContent = `No se pudo guardar: ${e.message}`;
      error.hidden = false;
    }
  });

  return {
    open(opener, { focus = "start" } = {}) {
      const s = store.settings();
      nameInput.value = s.name;
      startInput.value = s.start ?? "";
      elInput.value = s.authors.el;
      ellaInput.value = s.authors.ella;
      error.hidden = true;
      renderMode();
      dialog.open(opener);
      setTimeout(() => (focus === "start" ? startInput : elInput).focus(), 30);
    },
  };
};

/** Pide el código privado del jardín compartido. Resuelve con el código o null (usar local). */
export const askGardenCode = ({ invalid = false } = {}) =>
  new Promise((resolve) => {
    const dialog = createDialog({ className: "settings", labelledBy: "code-title" });
    const title = h("h2", "settings__title", "Abrir el jardín");
    title.id = "code-title";
    const text = h("p", "", invalid ? "Esa llave no abre el jardín. Revísala e inténtalo otra vez." : "Escribe la llave del jardín.");
    const form = h("form", "settings__form");
    const input = Object.assign(h("input", "field__input"), { type: "password", autocomplete: "current-password", required: true });
    const label = h("label", "field");
    label.append(h("span", "field__label", "Llave"), input);
    const enter = Object.assign(h("button", "btn btn--primary", "Entrar"), { type: "submit" });
    const local = Object.assign(h("button", "btn btn--ghost", "Ahora no"), { type: "button" });
    form.append(label, enter, local);
    dialog.body.append(title, text, form);
    let result = null;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!input.value.trim()) return input.focus();
      result = input.value.trim();
      dialog.close();
    });
    local.addEventListener("click", () => dialog.close());
    dialog.onClose(() => {
      setTimeout(() => dialog.dialog.remove(), 300);
      resolve(result);
    });
    dialog.open();
    setTimeout(() => input.focus(), 30);
  });
