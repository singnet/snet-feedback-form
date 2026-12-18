import type { Controller } from "../../controller.js";
import { cls, type ElementFactory } from "../shared.js";

export function dropdown<RenderedElement>(
  createElement: ElementFactory<RenderedElement>,
  controller: Controller,
) {
  const labels = controller.labels;
  return createElement(
    "label",
    { class: cls("field") },
    createElement(
      "span",
      { class: cls("label") },
      labels.category as RenderedElement,
    ),
    createElement(
      "span",
      { class: cls("dropdown") },
      createElement(
        "select",
        {
          class: cls("select"),
          name: "category",
          required: true,
          value: controller.selectedCategory,
          onChange: (event: Event) =>
            controller.change(
              "category",
              (event.currentTarget as HTMLSelectElement).value,
            ),
        },
        ...controller.categories.map(({ value, label }) =>
          createElement(
            "option",
            { key: value, value },
            label as RenderedElement,
          ),
        ),
      ),
    ),
  );
}
