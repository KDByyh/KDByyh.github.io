(() => {
  "use strict";

  const root = document.documentElement;
  const STORAGE_KEY = "kdbyyh:mode";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const modeToggle = document.getElementById("modeToggle");
  const modeLabel = modeToggle.querySelector(".mode-toggle__label");
  const pureStage = document.getElementById("pureStage");
  const reactorCanvas = document.getElementById("reactorCanvas");
  const reactorHud = document.getElementById("reactorHud");
  const siteContent = document.querySelector(".site-content");
  const footer = document.querySelector(".site-footer");
  const brand = document.querySelector(".brand");
  const nav = document.querySelector(".site-nav");
  const status = document.getElementById("status");
  const year = document.getElementById("year");

  let isPure = root.classList.contains("is-pure");
  let switching = false;
  let reactor = null;
  let reactorModule = null;
  let reactorModulePromise = null;

  /* ------------------------------------------------------------------------
     Mode UI
     ------------------------------------------------------------------------ */

  function updateModeUI(pure) {
    modeToggle.setAttribute("aria-pressed", String(pure));
    modeToggle.setAttribute("aria-label", pure ? "返回个人主页" : "切换到纯净模式");
    modeLabel.textContent = pure ? "返回主页" : "纯净模式";

    // Keep the native <main> landmark alive for assistive technology while
    // taking the regular page out of both the tab order and the render.
    siteContent.toggleAttribute("inert", pure);
    footer.toggleAttribute("inert", pure);
    brand.toggleAttribute("inert", pure);
    nav.toggleAttribute("inert", pure);
  }

  function announce(message) {
    if (!status) return;
    status.textContent = "";
    window.setTimeout(() => {
      status.textContent = message;
    }, 30);
  }

  function applyMode(pure) {
    isPure = pure;
    root.classList.toggle("is-pure", pure);

    try {
      localStorage.setItem(STORAGE_KEY, pure ? "pure" : "glass");
    } catch (error) {
      /* Storage is an enhancement; the mode still works without it. */
    }

    updateModeUI(pure);

    if (pure) startReactor();
    else stopReactor();

    announce(
      pure
        ? "已进入纯净模式。按 Escape 或再次点击按钮返回主页。"
        : "已返回个人主页。"
    );
  }

  function toggleMode() {
    if (switching) return;

    const next = !isPure;
    const canTransition =
      typeof document.startViewTransition === "function" && !reduceMotion.matches;

    if (!canTransition) {
      applyMode(next);
      return;
    }

    const rect = modeToggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    switching = true;
    root.classList.add("is-switching");

    let transition;
    try {
      transition = document.startViewTransition(() => applyMode(next));
    } catch (error) {
      root.classList.remove("is-switching");
      switching = false;
      applyMode(next);
      return;
    }

    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 680,
            easing: "cubic-bezier(0.65, 0, 0.35, 1)",
            pseudoElement: "::view-transition-new(root)",
          }
        );
      })
      .catch(() => {
        /* The mode already changed; the fallback is simply no wipe. */
      });

    transition.finished.finally(() => {
      root.classList.remove("is-switching");
      switching = false;
    });
  }

  /* ------------------------------------------------------------------------
     Arc reactor, loaded only on demand
     ------------------------------------------------------------------------ */

  function loadReactorModule() {
    if (reactorModule) return Promise.resolve(reactorModule);
    if (!reactorModulePromise) {
      reactorModulePromise = import("./assets/js/reactor.js")
        .then((module) => {
          reactorModule = module;
          return module;
        })
        .catch((error) => {
          reactorModulePromise = null;
          throw error;
        });
    }
    return reactorModulePromise;
  }

  function preloadReactor() {
    if (reactor || reactorModule || reactorModulePromise) return;
    loadReactorModule().catch(() => {
      /* The CSS fallback remains visible if WebGL or the module is unavailable. */
    });
  }

  async function ensureReactor() {
    if (reactor) return reactor;

    const module = await loadReactorModule();

    if (!reactor) {
      reactor = module.createReactor(reactorCanvas, {
        hudCanvas: reactorHud,
        reducedMotion: reduceMotion.matches,
        onFirstFrame: () => {
          pureStage.classList.add("is-ready");
        },
      });
    }

    return reactor;
  }

  function startReactor() {
    ensureReactor()
      .then((instance) => {
        if (isPure) instance.start();
      })
      .catch((error) => {
        pureStage.classList.remove("is-ready");
        console.warn("[KDB] Arc reactor unavailable; showing the static fallback.", error);
      });
  }

  function stopReactor() {
    if (reactor) reactor.stop();
  }

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */

  modeToggle.addEventListener("click", toggleMode);

  ["pointerenter", "focus", "touchstart"].forEach((eventName) => {
    modeToggle.addEventListener(eventName, preloadReactor, { passive: true });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isPure) {
      event.preventDefault();
      toggleMode();
      return;
    }

    const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
    if (isPure && !hasModifier && event.key.toLowerCase() === "r" && reactor) {
      reactor.reset();
    }
  });

  function onReducedMotionChange() {
    if (isPure && reactor) reactor.setReducedMotion(reduceMotion.matches);
  }

  if (typeof reduceMotion.addEventListener === "function") {
    reduceMotion.addEventListener("change", onReducedMotionChange);
  } else if (typeof reduceMotion.addListener === "function") {
    reduceMotion.addListener(onReducedMotionChange);
  }

  window.addEventListener("pagehide", stopReactor);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && isPure) startReactor();
  });

  /* ------------------------------------------------------------------------
     Initial state
     ------------------------------------------------------------------------ */

  if (year) year.textContent = String(new Date().getFullYear());

  updateModeUI(isPure);

  if (isPure) startReactor();
})();
