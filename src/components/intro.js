/**
 * Acto 1 · La semilla. Una semilla cae, brota y se abre una gran margarita
 * morada pétalo a pétalo; luego aparece su nombre. Saltable con un toque,
 * una tecla o scroll. Con reduced-motion todo aparece ya florecido.
 */
import { buildDaisy, el } from "./daisy.js";
import { growDaisy } from "./daisy.js";
import { animate } from "motion";
import { prefersReducedMotion, rafThrottle, watchVisibility, clamp } from "../lib/motion.js";

const HEAD = { x: 0, y: -104 };
const PETAL_TONES = ["#b48ee6", "#9d74d8", "#c9b6f2"];
const POLLEN_TONES = ["#f2c14e", "#f6d77f", "#fff1c4"];
const rand = (a, b) => a + Math.random() * (b - a);

/** Partículas efímeras dentro del SVG: se crean, se animan y se quitan solas. */
const makeFx = (layer) => {
  const spawn = (node, keyframes, options) => {
    layer.append(node);
    const anim = node.animate(keyframes, { fill: "both", ...options });
    anim.finished.catch(() => {}).finally(() => node.remove());
    return anim;
  };
  return {
    // Polvo de tierra cuando la semilla toca el suelo.
    dust(delay = 0) {
      for (let i = 0; i < 9; i++) {
        const dir = i % 2 ? 1 : -1;
        const dx = dir * rand(10, 34);
        const dy = -rand(3, 13);
        spawn(el("circle", { r: rand(1.2, 2.6).toFixed(1), fill: "#8a6a4f" }), [
          { transform: "translate(0px, 0px) scale(.6)", opacity: 0.75 },
          { transform: `translate(${dx}px, ${dy}px) scale(1.2)`, opacity: 0 },
        ], { duration: rand(520, 760), delay, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
      }
    },
    // Polen dorado que sube desde el centro de la flor.
    pollen(count = 12, delay = 0) {
      for (let i = 0; i < count; i++) {
        const x0 = HEAD.x + rand(-6, 6);
        const y0 = HEAD.y + rand(-5, 5);
        const dx = rand(-34, 34);
        const dy = -rand(30, 70);
        spawn(el("circle", { cx: x0, cy: y0, r: rand(0.8, 1.9).toFixed(1), fill: POLLEN_TONES[i % 3] }), [
          { transform: "translate(0px, 0px)", opacity: 0 },
          { transform: `translate(${dx * 0.3}px, ${dy * 0.3}px)`, opacity: 1, offset: 0.2 },
          { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 },
        ], { duration: rand(1300, 2300), delay: delay + i * 45, easing: "cubic-bezier(0.25, 0.6, 0.3, 1)" });
      }
    },
    // Un pétalo que se suelta y baja meciéndose hasta la tierra.
    petals(count = 3, delay = 0) {
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1;
        const x0 = HEAD.x + side * rand(8, 18);
        const drift = side * rand(18, 40);
        const fall = -HEAD.y - rand(2, 10);
        const spin = side * rand(160, 320);
        const petal = el("ellipse", { rx: 2.4, ry: 6, fill: PETAL_TONES[i % 3] });
        const g = el("g", { transform: `translate(${x0.toFixed(1)} ${HEAD.y})` }, [petal]);
        layer.append(g);
        petal
          .animate([
            { transform: "translate(0px, 0px) rotate(0deg)", opacity: 0 },
            { transform: `translate(${drift * 0.6}px, ${fall * 0.35}px) rotate(${spin * 0.4}deg)`, opacity: 1, offset: 0.25 },
            { transform: `translate(${-drift * 0.2}px, ${fall * 0.7}px) rotate(${spin * 0.75}deg)`, opacity: 0.9, offset: 0.65 },
            { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0 },
          ], { duration: rand(2400, 3200), delay: delay + i * 260, fill: "both", easing: "cubic-bezier(0.45, 0.05, 0.55, 0.95)" })
          .finished.catch(() => {})
          .finally(() => g.remove());
      }
    },
  };
};

/** Pulso del capítulo floral: los pétalos respiran una vez. */
const pulse = (daisy, delay = 0) => {
  const petals = daisy.querySelector(".daisy__petals:not(.daisy__petals--inner)");
  const center = daisy.querySelector(".daisy__center");
  petals?.animate([{ transform: "scale(1)" }, { transform: "scale(1.07)", offset: 0.35 }, { transform: "scale(1)" }], {
    duration: 700, delay, easing: "cubic-bezier(0.23, 1, 0.32, 1)",
  });
  center?.animate([{ transform: "scale(1)" }, { transform: "scale(1.14)", offset: 0.35 }, { transform: "scale(1)" }], {
    duration: 700, delay: delay + 40, easing: "cubic-bezier(0.23, 1, 0.32, 1)",
  });
};

/** Después de florecer: se inclina hacia el cursor y responde al tocarla. */
const makeAlive = (stage, svg, daisy, fx) => {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (fine) {
    let visible = true;
    watchVisibility(stage, (v) => {
      visible = v;
      if (!v) animate(stage, { rotate: 0 }, { type: "spring", duration: 0.8, bounce: 0.2 });
    }, { rootMargin: "0px" });
    const lean = rafThrottle((x) => {
      if (!visible) return;
      const rect = stage.getBoundingClientRect();
      const offset = clamp((x - (rect.left + rect.width / 2)) / (window.innerWidth / 2), -1, 1);
      animate(stage, { rotate: offset * 5 }, { type: "spring", duration: 0.9, bounce: 0.25 });
    });
    window.addEventListener("pointermove", (e) => lean(e.clientX), { passive: true });
  }

  let last = 0;
  stage.addEventListener("click", () => {
    const now = performance.now();
    if (now - last < 450) return;
    last = now;
    animate(svg, { rotate: [0, -7, 5, -2.5, 0] }, { duration: 0.75, ease: "easeOut" });
    pulse(daisy);
    fx.pollen(8);
    fx.petals(2, 80);
  });
};

export const mountIntro = ({ root, config }) => {
  const stage = root.querySelector("[data-hero-stage]");
  const copyNodes = root.querySelectorAll("[data-hero-reveal]");
  const skip = root.querySelector("[data-hero-skip]");
  root.querySelector("[data-hero-eyebrow]").textContent = config.intro.eyebrow;
  root.querySelector("[data-hero-name]").textContent = config.name ?? "";
  root.querySelector("[data-hero-phrase]").textContent = config.intro.phrase;
  root.querySelector("[data-hero-body]").textContent = config.intro.body;

  const svg = el("svg", { class: "hero-daisy", viewBox: "-62 -150 124 160", "aria-hidden": "true", focusable: "false" });
  svg.append(el("ellipse", { cx: 0, cy: 2, rx: 46, ry: 7, fill: "#8a6a4f", opacity: 0.22 }));
  const daisy = buildDaisy({ stage: "full", petals: 21, seed: "margarita", color: "morada", stemHeight: 104 });
  const seed = el("g", { class: "hero-seed" }, [el("ellipse", { cx: 0, cy: -3, rx: 4.6, ry: 3, transform: "rotate(-20)", fill: "#6e5139" })]);
  const fxLayer = el("g", { class: "hero-fx" });
  svg.append(daisy, seed, fxLayer);
  stage.append(svg);
  const fx = makeFx(fxLayer);

  const reveal = () => {
    root.classList.remove("is-intro");
    root.classList.add("is-bloomed");
    skip?.setAttribute("hidden", "");
  };

  if (prefersReducedMotion()) {
    seed.remove();
    reveal();
    return;
  }
  makeAlive(stage, svg, daisy, fx);

  root.classList.add("is-intro");
  skip?.removeAttribute("hidden");
  const animations = [];
  animations.push(
    seed.animate(
      [
        { transform: "translateY(-150px)", opacity: 0 },
        { transform: "translateY(-150px)", opacity: 1, offset: 0.1 },
        { transform: "translateY(0)", opacity: 1, offset: 0.78 },
        { transform: "translateY(-4px)", opacity: 1, offset: 0.88 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      { duration: 900, easing: "cubic-bezier(.45,0,.85,.6)", fill: "both" },
    ),
    seed.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 1100, fill: "forwards" }),
  );
  const growth = growDaisy(daisy, { delay: 950, petalStagger: 40 });
  animations.push(...growth.animations);
  // Efectos que no bloquean: si se salta la intro, simplemente no se lanzan.
  const timers = [
    setTimeout(() => !done && fx.dust(), 700),
    setTimeout(() => {
      if (done) return;
      pulse(daisy);
      fx.pollen(14);
      fx.petals(3, 400);
    }, 3150),
  ];
  const copyDelay = 2300;
  copyNodes.forEach((node, i) => {
    animations.push(
      node.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], {
        duration: 800,
        delay: copyDelay + i * 160,
        easing: "cubic-bezier(.22,.8,.3,1)",
        fill: "backwards",
      }),
    );
  });

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    animations.forEach((a) => a.finish());
    timers.forEach(clearTimeout);
    reveal();
    cleanup();
  };
  const events = ["pointerdown", "keydown", "wheel", "touchmove"];
  const onScroll = () => window.scrollY > 24 && finish();
  const cleanup = () => {
    events.forEach((e) => window.removeEventListener(e, finish));
    window.removeEventListener("scroll", onScroll);
  };
  events.forEach((e) => window.addEventListener(e, finish, { passive: true }));
  window.addEventListener("scroll", onScroll, { passive: true });
  skip?.addEventListener("click", finish);
  Promise.all(animations.map((a) => a.finished.catch(() => {}))).then(() => {
    done = true;
    reveal();
    cleanup();
  });
};

/**
 * Transición al Acto 2: el tallo crece hacia abajo con el scroll y se vuelve
 * el camino del jardín. Una sola escritura de estilo por frame y solo cuando
 * está en pantalla.
 */
export const mountStemPath = (container) => {
  const clip = container.querySelector("[data-stem-clip]");
  if (!clip) return;
  if (prefersReducedMotion()) {
    clip.setAttribute("height", "100");
    return;
  }
  let visible = false;
  const update = rafThrottle(() => {
    if (!visible) return;
    const rect = container.getBoundingClientRect();
    const progress = clamp((window.innerHeight * 0.85 - rect.top) / (rect.height + window.innerHeight * 0.2));
    clip.setAttribute("height", (progress * 100).toFixed(2));
  });
  watchVisibility(container, (v) => {
    visible = v;
    if (v) update();
  }, { rootMargin: "0px" });
  window.addEventListener("scroll", update, { passive: true });
  update();
};
