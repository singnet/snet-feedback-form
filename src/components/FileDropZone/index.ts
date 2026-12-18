import type { Controller } from "../../controller.js";
import type { AttachmentConfig } from "../../core.js";
import { cls, type ElementFactory } from "../shared.js";

const BYTES_PER_KIBIBYTE = 1_024;
const BYTES_PER_MEBIBYTE = BYTES_PER_KIBIBYTE ** 2;
const FILE_SIZE_DECIMAL_PLACES = 2;
const SINGLE_FILE_LIMIT = 1;

function formatSize(bytes: number) {
  if (bytes < BYTES_PER_KIBIBYTE) {
    return bytes + " B";
  }

  const usesMebibytes = bytes >= BYTES_PER_MEBIBYTE;
  const unit = usesMebibytes ? BYTES_PER_MEBIBYTE : BYTES_PER_KIBIBYTE;
  const size = Number((bytes / unit).toFixed(FILE_SIZE_DECIMAL_PLACES));

  return size + (usesMebibytes ? " MiB" : " KiB");
}

export function fileDropZone<RenderedElement>(
  createElement: ElementFactory<RenderedElement>,
  controller: Controller,
  options: AttachmentConfig,
) {
  const labels = controller.labels;
  const limits = [
    options.accept
      ?.map((mime) =>
        mime.endsWith("/*") ? mime : mime.split("/").pop()?.toUpperCase(),
      )
      .join(", "),
    options.maxFileSize != null &&
      labels.maxFileSize + ": " + formatSize(options.maxFileSize),
    options.maxFiles != null && labels.maxFiles + ": " + options.maxFiles,
    options.maxTotalSize != null &&
      labels.maxTotalSize + ": " + formatSize(options.maxTotalSize),
  ]
    .filter(Boolean)
    .join(" · ");
  const disabled = controller.busy || !!controller.config.disabled;
  const zone = createElement(
    "label",
    {
      class: cls("upload"),
      "aria-disabled": disabled,
      onDragOver: (event: DragEvent) => {
        event.preventDefault();

        if (disabled || !event.dataTransfer?.types.includes("Files")) {
          return;
        }

        event.dataTransfer.dropEffect = "copy";
        (event.currentTarget as HTMLElement).dataset.dragging = "true";
      },
      onDragLeave: (event: DragEvent) => {
        const zone = event.currentTarget as HTMLElement;

        if (!zone.contains(event.relatedTarget as Node | null)) {
          delete zone.dataset.dragging;
        }
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        delete (event.currentTarget as HTMLElement).dataset.dragging;

        if (!disabled && event.dataTransfer) {
          controller.add(Array.from(event.dataTransfer.files));
        }
      },
    },
    createElement("input", {
      type: "file",
      class: cls("file-input"),
      multiple: options.maxFiles !== SINGLE_FILE_LIMIT,
      accept: options.accept?.join(","),
      onChange: (event: Event) => {
        const input = event.currentTarget as HTMLInputElement;
        controller.add(Array.from(input.files ?? []));
        input.value = "";
      },
    }),
    createElement("span", { class: cls("upload-icon"), "aria-hidden": true }),
    createElement(
      "span",
      { class: cls("upload-prompt") },
      labels.drop as RenderedElement,
      " " as RenderedElement,
      createElement("strong", {}, labels.upload as RenderedElement),
    ),
    ...(limits ? [createElement("small", {}, limits as RenderedElement)] : []),
  );
  const rows = controller.files.map((item) => {
    const state = item.job
      ? "uploading"
      : item.failed
        ? "error"
        : item.url
          ? "ready"
          : "pending";
    const status = state === "error" ? labels.uploadError : labels[state];
    // React can retain old handlers. Bind only the ID, never the File.
    const action = (name: "retry" | "remove", onClick: () => void) =>
      createElement(
        "button",
        {
          type: "button",
          class: cls(name),
          onClick,
          "aria-label": labels[name] + ": " + item.file.name,
        },
        labels[name] as RenderedElement,
      );

    return createElement(
      "div",
      { key: item.id, class: cls("file"), "data-state": state },
      createElement(
        "div",
        { class: cls("file-info") },
        createElement(
          "span",
          { title: item.file.name },
          item.file.name as RenderedElement,
        ),
        createElement(
          "small",
          { "aria-live": "polite" },
          (formatSize(item.file.size) + " · " + status) as RenderedElement,
        ),
      ),
      ...(item.failed
        ? [action("retry", controller.retry.bind(controller, item.id))]
        : []),
      action("remove", controller.remove.bind(controller, item.id)),
    );
  });
  return [zone, ...rows];
}
