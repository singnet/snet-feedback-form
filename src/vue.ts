import {
  defineComponent,
  h as createVueElement,
  useId,
  shallowRef,
  watchPostEffect,
  watch,
  onUnmounted,
  onUpdated,
  type VNodeChild,
  type DefineComponent,
} from "vue";
import { Controller } from "./controller.js";
import type { FeedbackConfig } from "./core.js";
import { renderForm, syncFocus } from "./view.js";

const VUE_EVENT_HANDLER_PREFIX = "on";

const component = defineComponent({
  name: "FeedbackForm",
  inheritAttrs: false,
  props: [
    "endpoint",
    "source",
    "transport",
    "categories",
    "attachments",
    "captcha",
    "variant",
    "position",
    "theme",
    "className",
    "icon",
    "labels",
    "disabled",
    "successTimeout",
    "submitTimeoutMs",
    "closeOnSuccess",
    "onOpen",
    "onClose",
    "onSuccess",
    "onError",
  ],
  setup(props, { slots }) {
    const controller = new Controller(props as FeedbackConfig);
    const id = useId();
    const revision = shallowRef(0);
    const unsubscribe = controller.subscribe(() => {
      revision.value++;
    });

    watch(
      () => !!props.attachments,
      () => controller.syncAttachments(),
    );

    watchPostEffect(() => {
      if (props.variant === "inline" && !props.disabled) {
        void controller.preloadCaptcha();
      }
    });

    onUnmounted(() => {
      unsubscribe();
      controller.dispose();
    });

    let wasOpen = false;
    onUpdated(() => {
      syncFocus(id, controller.opened, wasOpen);
      wasOpen = controller.opened;
    });

    return () => {
      void revision.value;
      const trigger =
        !controller.opened && props.variant !== "inline"
          ? slots.trigger?.({ open: controller.open })
          : undefined;

      return renderForm<VNodeChild>(
        controller,
        (tag, attrs, ...children) => {
          // Vue hyphenates multiword listener names, while native DOM events are lowercase.
          for (const key of ["onDragOver", "onDragLeave", "onKeyDown"]) {
            if (key in attrs) {
              attrs[
                "on:" + key.slice(VUE_EVENT_HANDLER_PREFIX.length).toLowerCase()
              ] = attrs[key];
              delete attrs[key];
            }
          }

          return createVueElement(tag, attrs, children);
        },
        trigger,
        id,
      );
    };
  },
});

export const FeedbackForm =
  component as unknown as DefineComponent<FeedbackConfig>;
