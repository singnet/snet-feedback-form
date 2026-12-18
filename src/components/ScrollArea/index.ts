import { cls, type ElementFactory } from "../shared.js";

export function scrollArea<RenderedElement>(
  createElement: ElementFactory<RenderedElement>,
  fields: RenderedElement[],
  disabled: boolean,
) {
  return createElement(
    "div",
    { class: cls("scroll") },
    createElement("fieldset", { disabled }, ...fields),
  );
}
