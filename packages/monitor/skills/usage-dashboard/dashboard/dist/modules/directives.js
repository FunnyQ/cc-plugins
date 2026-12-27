import { createStage } from "./stage.js";

export function installDirectives(app) {
  app.directive("roll", ({ el, get, effect }) => {
    el.classList.add("roll-number");
    const spoken = document.createElement("span");
    const cells = document.createElement("span");
    spoken.className = "spoken";
    cells.setAttribute("aria-hidden", "true");
    el.replaceChildren(spoken, cells);
    effect(() => {
      const text = String(get() ?? "");
      if (spoken.textContent === text) return;
      spoken.textContent = text;
      const chars = [...text];
      while (cells.children.length > chars.length) cells.firstChild.remove();
      while (cells.children.length < chars.length)
        cells.prepend(document.createElement("i"));
      chars.forEach((char, i) => {
        const cell = cells.children[i];
        const digit = char >= "0" && char <= "9";
        if (digit !== (cell.className === "digit")) {
          cell.className = digit ? "digit" : "";
          cell.innerHTML = digit
            ? "<b>0</b><u>" +
              [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
                .map((n) => "<s>" + n + "</s>")
                .join("") +
              "</u>"
            : "";
        }
        if (digit) {
          cell.style.setProperty("--digit", char);
          cell.firstChild.textContent = char;
        } else cell.textContent = char;
      });
    });
  });

  app.directive("slide", ({ el }) => {
    const place = () => {
      const on = el.querySelector(
        '[aria-pressed="true"], [aria-selected="true"]',
      );
      if (!on) return;
      el.style.setProperty("--slide-x", on.offsetLeft + "px");
      el.style.setProperty("--slide-w", on.offsetWidth + "px");
      el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    };
    const resized = new ResizeObserver(place);
    const pressed = new MutationObserver(place);
    resized.observe(el);
    pressed.observe(el, {
      subtree: true,
      attributeFilter: ["aria-pressed", "aria-selected"],
    });
    return () => {
      resized.disconnect();
      pressed.disconnect();
    };
  });

  app.directive("stage", ({ el, get, effect }) => {
    const stage = createStage(el);
    effect(() => stage.update(get()));
    return () => stage.stop();
  });

  app.directive("size", ({ el, get }) => {
    const watch = new ResizeObserver(([{ contentRect: box }]) => {
      if (box.width) get()(Math.round(box.width), Math.round(box.height));
    });
    watch.observe(el);
    return () => watch.disconnect();
  });
}
