import type { Controller } from "../../controller.js";
import { cls, type ElementFactory } from "../shared.js";

export function floatingButton<RenderedElement>(
  createElement: ElementFactory<RenderedElement>,
  controller: Controller,
) {
  const { config, labels } = controller;
  return createElement(
    "button",
    {
      type: "button",
      class: cls("trigger") + " " + cls("floating"),
      disabled: config.disabled,
      onClick: controller.open,
      "aria-label": labels.open,
      title: labels.open,
    },
    config.icon
      ? createElement("img", { src: config.icon, alt: "" })
      : createElement(
          "span",
          { class: cls("feedback-icon"), "aria-hidden": true },
          labels.open as RenderedElement,
        ),
  );
}
