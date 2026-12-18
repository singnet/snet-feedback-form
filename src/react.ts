import {
  createElement,
  useId,
  useEffect,
  useState,
  useSyncExternalStore,
  useRef,
  type ReactNode,
  ReactElement,
} from "react";
import type { FeedbackConfig } from "./core.js";
import { Controller } from "./controller.js";
import { renderForm, syncFocus } from "./view.js";

export type FeedbackFormProps = FeedbackConfig & {
  renderTrigger?: (props: { open: () => void }) => ReactNode;
};

export function FeedbackForm(props: FeedbackFormProps) {
  const id = useId();
  const [controller] = useState(() => new Controller(props));
  controller.config = props;
  const wasOpen = useRef(false);
  const attachmentsEnabled = !!props.attachments;

  useEffect(() => {
    controller.syncAttachments();
  }, [controller, attachmentsEnabled]);

  useEffect(() => {
    if (props.variant === "inline" && !props.disabled) {
      void controller.preloadCaptcha();
    }
  }, [controller, props.variant, props.disabled, props.captcha]);

  useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot,
  );

  useEffect(() => {
    return controller.dispose;
  }, [controller]);

  useEffect(() => {
    syncFocus(id, controller.opened, wasOpen.current);
    wasOpen.current = controller.opened;
  }, [id, controller, controller.opened]);

  return renderForm<ReactNode>(
    controller,
    (tag, { class: className, ...attrs }, ...children) =>
      createElement(tag, { className, ...attrs }, ...children),
    !controller.opened && props.variant !== "inline"
      ? props.renderTrigger?.({ open: controller.open })
      : undefined,
    id,
  ) as ReactElement;
}
