const CLASS_NAME_PREFIX = "snet-feedback__";

export type ElementFactory<RenderedElement> = (
  tag: string,
  props: Record<string, unknown>,
  ...children: RenderedElement[]
) => RenderedElement;

export const cls = (name: string) => CLASS_NAME_PREFIX + name;
