import {
  DEMO_ATTACHMENT_TYPES,
  loadLiveApi,
  MAX_DEMO_FILE_SIZE_BYTES,
  liveApiConfig,
  type LiveApiSettings,
} from "./live-api";
import "@fontsource-variable/inter";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { createApp, h as createVueElement, shallowRef } from "vue";
import { FeedbackForm as ReactForm } from "../src/react";
import { FeedbackForm as VueForm } from "../src/vue";
import type { FeedbackConfig, CaptchaAdapter } from "../src/core";
import { CAPTCHA_ERROR_NAME } from "../src/captcha/error";

const LIVE_API_BACKEND = "live-api";
const UPLOAD_ERROR_MODE = "upload";
const SLOW_RESPONSE_MODE = "slow";
const ERROR_RESPONSE_MODE = "error";
const SUCCESS_RESPONSE_MODE = "success";
const DEMO_FILE_URL_PREFIX = "demo://local/";
const DEMO_CAPTCHA_URL = "demo://verification";
const CAPTCHA_CANCELLED_MESSAGE = "Cancelled";
const UPLOAD_FAILED_MESSAGE = "Simulated upload failure";
const REQUEST_FAILED_MESSAGE = "Simulated failure";
const LIVE_API_LOADING_MESSAGE = "Loading Live API settings…";
const LIVE_API_UNAVAILABLE_MESSAGE =
  "Live API configuration unavailable. Check demo/.env and start the demo with npm run demo. Select Mock and switch back to retry.";
const MOCK_UPLOAD_DELAY_MS = 650;
const SLOW_RESPONSE_DELAY_MS = 4_000;
const MOCK_RESPONSE_DELAY_MS = 550;
const HTTP_NO_CONTENT = 204;
const HEX_RADIX = 16;
const MAX_RGB_CHANNEL = 255;
const SRGB_LINEAR_THRESHOLD = 0.04045;
const SRGB_LINEAR_DIVISOR = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_SCALE = 1.055;
const SRGB_EXPONENT = 2.4;
const RGB_LUMINANCE_WEIGHTS = { red: 0.2126, green: 0.7152, blue: 0.0722 };
const DARK_TEXT_LUMINANCE_THRESHOLD = 0.179;

const input = (id: string) =>
  document.querySelector<HTMLInputElement>("#" + id)!;

const selected = (name: string) =>
  document.querySelector<HTMLInputElement>("input[name=" + name + "]:checked")!
    .value;

const canvas = document.querySelector<HTMLElement>(".canvas")!;
const mount = document.querySelector<HTMLElement>("#app")!;
const response = document.querySelector<HTMLSelectElement>("#response")!;
const challenge = document.querySelector<HTMLDialogElement>("#challenge")!;
const accent = input("accent");
const colors = { light: "#315efb", dark: "#9061f7", mint: "#087962" };

const skin = () => selected("skin") as keyof typeof colors;

function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);

    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }

    signal.addEventListener("abort", cancel, { once: true });
  });
}

function verificationError() {
  return Object.assign(new Error(CAPTCHA_CANCELLED_MESSAGE), {
    name: CAPTCHA_ERROR_NAME,
  });
}

function mockCaptcha(): CaptchaAdapter {
  return {
    async fetch(_request, init) {
      const signal = init?.signal;

      if (signal?.aborted) {
        throw verificationError();
      }

      const confirmed = await new Promise<boolean>((resolve) => {
        const cancel = () => challenge.close("cancel");

        challenge.returnValue = "";
        challenge.addEventListener(
          "close",
          () => {
            signal?.removeEventListener("abort", cancel);
            resolve(challenge.returnValue === "confirm");
          },
          { once: true },
        );
        signal?.addEventListener("abort", cancel, { once: true });
        challenge.showModal();
      });

      if (!confirmed) {
        throw verificationError();
      }

      return new Response(null, { status: HTTP_NO_CONTENT });
    },
    destroy() {
      if (challenge.open) {
        challenge.close("cancel");
      }
    },
  };
}

let liveApi: LiveApiSettings | undefined;
let liveApiLoading = false;
const notice = document.querySelector<HTMLElement>("#live-api-notice")!;
const simulation = document.querySelector<HTMLElement>("#simulation")!;
const live = document.querySelector<HTMLElement>("#live")!;
const filesToggle = input("files");
const captchaToggle = input("captcha");
const integrations = [filesToggle, captchaToggle];
let mockOptions = integrations.map((el) => el.checked);
let selection = 0;

async function changeBackend() {
  const current = ++selection;
  const real = selected("backend") === LIVE_API_BACKEND;
  liveApi = undefined;
  liveApiLoading = real;

  if (real) {
    mockOptions = integrations.map((el) => el.checked);
  }

  integrations.forEach((el, index) => {
    el.disabled = real;
    el.checked = !real && mockOptions[index];
  });
  simulation.hidden = real;
  notice.hidden = !real;
  live.hidden = !real;

  if (!real) {
    render();
    return;
  }

  notice.textContent = LIVE_API_LOADING_MESSAGE;
  render();

  try {
    const settings = await loadLiveApi();

    if (selection !== current) {
      return;
    }

    liveApi = settings;
    filesToggle.disabled = !settings.attachments;
    filesToggle.checked = Boolean(settings.attachments);
    captchaToggle.disabled = !settings.captcha;
    captchaToggle.checked = Boolean(settings.captcha);
    notice.textContent = [
      `Feedback is sent to ${settings.endpoint}.`,
      settings.attachments
        ? "When file attachments are enabled, files upload to S3 on selection."
        : "",
      settings.captcha
        ? "When CAPTCHA is enabled, AWS WAF verification runs before submission."
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  } catch {
    if (selection !== current) {
      return;
    }

    notice.textContent = LIVE_API_UNAVAILABLE_MESSAGE;
  }

  liveApiLoading = false;
  render();
}

function configuration(): FeedbackConfig {
  const verify = captchaToggle.checked;
  const appearance = {
    variant: selected("variant") as FeedbackConfig["variant"],

    labels: {
      category: "Category",
      email: "Email address",
      emailPlaceholder: "you@example.com",
      message: "Message",
      messagePlaceholder: "Tell us what you think…",
      submit: liveApi ? "Send to Live API" : "Send feedback",
      success: liveApi
        ? "Feedback sent to Live API."
        : "Feedback sent locally!",
    },
  };

  if (liveApi) {
    return {
      ...appearance,
      ...liveApiConfig({
        ...liveApi,
        attachments: filesToggle.checked ? liveApi.attachments : undefined,
        captcha: verify ? liveApi.captcha : undefined,
      }),
    };
  }

  return {
    ...appearance,
    captcha: verify ? mockCaptcha() : undefined,
    attachments: filesToggle.checked
      ? {
          accept: [...DEMO_ATTACHMENT_TYPES],
          maxFileSize: MAX_DEMO_FILE_SIZE_BYTES,
          uploader: {
            async upload(file, { signal }) {
              await delay(MOCK_UPLOAD_DELAY_MS, signal);
              signal.throwIfAborted();

              if (response.value === UPLOAD_ERROR_MODE) {
                throw new Error(UPLOAD_FAILED_MESSAGE);
              }

              return {
                url: DEMO_FILE_URL_PREFIX + encodeURIComponent(file.name),
              };
            },
          },
        }
      : undefined,
    async transport(_feedback, context) {
      if (verify) {
        await context.fetch(DEMO_CAPTCHA_URL, { signal: context.signal });
      }

      const mode = response.value;
      await delay(
        mode === SLOW_RESPONSE_MODE
          ? SLOW_RESPONSE_DELAY_MS
          : MOCK_RESPONSE_DELAY_MS,
        context.signal,
      );
      context.signal.throwIfAborted();

      if (mode === ERROR_RESPONSE_MODE) {
        throw new Error(REQUEST_FAILED_MESSAGE);
      }
    },
  };
}

const diameter = input("diameter");
const buttonColor = input("button-color");
const buttonIcon = input("button-icon");
const restore = document.querySelector<HTMLButtonElement>("#default-icon")!;
let iconUrl: string | undefined;

function setIcon(file?: File) {
  if (iconUrl) {
    URL.revokeObjectURL(iconUrl);
  }

  iconUrl = file ? URL.createObjectURL(file) : undefined;
  restore.hidden = !iconUrl;

  if (!file) {
    buttonIcon.value = "";
  }

  updateTheme();
}

function styleLauncher() {
  canvas.style.setProperty(
    "--snet-feedback-trigger-color",
    contrastColor(buttonColor.value),
  );
  canvas.style.setProperty(
    "--snet-feedback-trigger-size",
    diameter.value + "px",
  );
  canvas.style.setProperty(
    "--snet-feedback-trigger-background",
    buttonColor.value,
  );
  document.querySelector('output[for="diameter"]')!.textContent =
    diameter.value + " px";
}

diameter.oninput = buttonColor.oninput = styleLauncher;
buttonIcon.onchange = () => setIcon(buttonIcon.files?.[0]);
restore.onclick = () => setIcon();

let unmount = () => {};

let updateTheme = () => {};

function paint() {
  canvas.style.setProperty("--demo-color", accent.value);
  document.querySelector('output[for="accent"]')!.textContent =
    accent.value.toUpperCase();
  canvas.style.setProperty("--ink", contrastColor(accent.value));
}

function contrastColor(color: string) {
  const [red, green, blue] = color
    .slice(1)
    .match(/../g)!
    .map((hexComponent) => parseInt(hexComponent, HEX_RADIX) / MAX_RGB_CHANNEL)
    .map((channel) =>
      channel <= SRGB_LINEAR_THRESHOLD
        ? channel / SRGB_LINEAR_DIVISOR
        : ((channel + SRGB_OFFSET) / SRGB_SCALE) ** SRGB_EXPONENT,
    );
  const luminance =
    red * RGB_LUMINANCE_WEIGHTS.red +
    green * RGB_LUMINANCE_WEIGHTS.green +
    blue * RGB_LUMINANCE_WEIGHTS.blue;

  return luminance > DARK_TEXT_LUMINANCE_THRESHOLD ? "black" : "white";
}

function render() {
  unmount();
  unmount = () => {};
  updateTheme = () => {};
  mount.replaceChildren();
  document.querySelector<HTMLElement>("#launcher")!.hidden =
    selected("variant") !== "floating";
  styleLauncher();

  if (selected("backend") === LIVE_API_BACKEND && !liveApi) {
    const message = document.createElement("p");
    message.textContent = notice.textContent;

    if (liveApiLoading) {
      message.classList.add("demo-loading");
    }

    mount.append(message);
    return;
  }

  const config = configuration();

  const themed = () => ({
    ...config,
    icon: selected("variant") === "floating" ? iconUrl : undefined,
    className: "sample " + skin(),
    theme: skin() === "dark" ? ("dark" as const) : ("light" as const),
  });

  if (selected("framework") === "react") {
    const root = createRoot(mount);
    updateTheme = () => root.render(createElement(ReactForm, themed()));
    unmount = () => root.unmount();
  } else {
    const props = shallowRef(themed());
    const app = createApp({
      render: () => createVueElement(VueForm, props.value),
    });
    app.mount(mount);
    updateTheme = () => {
      props.value = themed();
    };
    unmount = () => app.unmount();
  }

  updateTheme();
  canvas.dataset.device = selected("device");
  canvas.dataset.mode = selected("variant");
  response.querySelector<HTMLOptionElement>('[value="upload"]')!.disabled =
    !config.attachments;

  if (!config.attachments && response.value === UPLOAD_ERROR_MODE) {
    response.value = SUCCESS_RESPONSE_MODE;
  }

  paint();
}

accent.oninput = paint;
document.querySelector("main")!.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement;

  if (target.name === "backend") {
    void changeBackend();
  } else if (target.name === "device") {
    canvas.dataset.device = selected("device");
  } else if (target.name === "skin") {
    accent.value = colors[skin()];
    paint();
    updateTheme();
  } else if (
    ["variant", "framework"].includes(target.name) ||
    ["captcha", "files"].includes(target.id)
  ) {
    render();
  }
});
document.querySelector("#reload")!.addEventListener("click", render);
document.querySelector("#reset")!.addEventListener("click", () => {
  document
    .querySelectorAll<HTMLInputElement>("aside input,.devices input")
    .forEach((el) => {
      el.checked = el.defaultChecked;
    });
  diameter.value = diameter.defaultValue;
  buttonColor.value = buttonColor.defaultValue;
  setIcon();
  accent.value = colors.light;
  response.value = SUCCESS_RESPONSE_MODE;
  mockOptions = [false, false];
  void changeBackend();
});
document.querySelector<HTMLInputElement>(
  '[name="backend"][value="mock"]',
)!.checked = true;
render();
