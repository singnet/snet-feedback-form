import type { Controller } from "./controller.js";
import type { Fields } from "./core.js";
import { floatingButton } from "./components/FloatingButton/index.js";
import { dropdown } from "./components/Dropdown/index.js";
import { fileDropZone } from "./components/FileDropZone/index.js";
import { scrollArea } from "./components/ScrollArea/index.js";
import { cls, type ElementFactory } from "./components/shared.js";

export function renderForm<RenderedElement>(
  controller: Controller,
  createElement: ElementFactory<RenderedElement>,
  trigger: RenderedElement,
  id: string,
) {
  const config = controller.config,
    labels = controller.labels;
  const variant = config.variant ?? "floating";
  const inline = variant === "inline";
  const show = inline || controller.opened;

  const text = (value: string) => value as RenderedElement;

  const content: RenderedElement[] = [];

  if (!inline && !show) {
    content.push(
      trigger ??
        (variant === "floating"
          ? floatingButton(createElement, controller)
          : createElement(
              "button",
              {
                type: "button",
                class: cls("trigger"),
                disabled: config.disabled,
                onClick: controller.open,
                "aria-label": labels.open,
              },
              config.icon
                ? createElement("img", { src: config.icon, alt: "" })
                : text(labels.open),
            )),
    );
  }

  if (show) {
    const field = (
      key: Exclude<keyof Fields, "category">,
      label: string,
      tag = "input",
    ) => {
      const invalid =
        key === "email"
          ? !controller.validEmail &&
            (controller.invalid || !!controller.fields.email)
          : controller.invalid &&
            (key === "feedback"
              ? !controller.hasMessageLetter
              : !controller.fields[key].trim());
      const props: Record<string, unknown> = {
        class: cls(tag),
        name: key,
        required: true,
        value: controller.fields[key],
        "aria-invalid": invalid,
        "aria-describedby": invalid ? id + "-error" : undefined,
        onInput: (event: Event) =>
          controller.change(
            key,
            (event.target as HTMLInputElement).value as Fields[typeof key],
          ),
      };

      if (tag === "input") {
        props.type = key === "email" ? "email" : "text";
      }

      props.placeholder =
        labels[
          ((key === "feedback" ? "message" : key) +
            "Placeholder") as keyof typeof labels
        ];
      return createElement(
        "label",
        { class: cls("field"), "data-invalid": invalid },
        createElement("span", { class: cls("label") }, text(label)),
        createElement(tag, props),
      );
    };

    const fields = [
      dropdown(createElement, controller),
      field("name", labels.name),
      field("email", labels.email),
      field("feedback", labels.message, "textarea"),
    ];

    if (config.attachments) {
      fields.push(
        ...fileDropZone(createElement, controller, config.attachments),
      );
    }

    const error =
      controller.error ||
      (controller.fields.email && !controller.validEmail
        ? labels.invalidEmail
        : "");
    const panel = createElement(
      "form",
      {
        class: cls("panel"),
        noValidate: true,
        "aria-labelledby": id,
        onSubmit: (event: Event) => {
          event.preventDefault();
          void controller.submit();
        },
        onKeyDown: (event: KeyboardEvent) => {
          if (event.key === "Escape" && !inline) {
            event.preventDefault();
            controller.close();
          }
        },
      },
      createElement(
        "div",
        { class: cls("header") },
        createElement("h2", { id, class: cls("title") }, text(labels.title)),
        ...(inline
          ? controller.busy
            ? [
                createElement(
                  "button",
                  {
                    type: "button",
                    class: cls("cancel"),
                    onClick: controller.cancel,
                  },
                  text(labels.cancel),
                ),
              ]
            : []
          : [
              createElement(
                "button",
                {
                  type: "button",
                  class: cls("close"),
                  onClick: controller.close,
                  "aria-label": labels.close,
                  title: labels.close,
                },
                text("×"),
              ),
            ]),
      ),
      scrollArea(createElement, fields, controller.busy || !!config.disabled),
      createElement(
        "div",
        { class: cls("footer") },
        createElement(
          "div",
          { role: "alert", id: id + "-error", class: cls("error") },
          text(error),
        ),
        createElement(
          "button",
          {
            type: "submit",
            class: cls("submit"),
            disabled: !controller.canSubmit,
          },
          text(controller.busy ? labels.submitting : labels.submit),
        ),
      ),
    );
    content.push(
      variant === "modal"
        ? createElement(
            "dialog",
            {
              class: cls("dialog"),
              "aria-labelledby": id,
              onCancel: (event: Event) => {
                event.preventDefault();
                controller.close();
              },
            },
            panel,
          )
        : panel,
    );
  }

  if (controller.success) {
    content.push(
      createElement(
        "div",
        { role: "status", class: cls("success") },
        text(labels.success),
      ),
    );
  }

  return createElement(
    "div",
    {
      id: id + "-root",
      class: ["snet-feedback", config.className].filter(Boolean).join(" "),
      "data-state": controller.busy ? "submitting" : "idle",
      "data-theme": config.theme ?? "auto",
      "data-position": config.position ?? "bottom-right",
      "data-variant": variant,
      "data-open": String(show),
    },
    ...content,
  );
}

export function syncFocus(id: string, opened: boolean, wasOpen: boolean) {
  if (opened === wasOpen) {
    return;
  }

  const title = document.getElementById(id);

  if (!opened) {
    const root = document.getElementById(id + "-root");
    root?.querySelector("button")?.focus();

    return;
  }

  const dialog = title?.closest("dialog");

  if (dialog && !dialog.open) {
    dialog.showModal();
  }

  title?.closest("form")?.querySelector("select")?.focus();
}
