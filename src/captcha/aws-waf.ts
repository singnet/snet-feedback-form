import type { CaptchaAdapter } from "../core.js";
import { CAPTCHA_ERROR_NAME } from "./error.js";

const SDK_UNAVAILABLE_MESSAGE = "SDK unavailable";
const CAPTCHA_FAILURE_MESSAGE = "Verification failed";
const CAPTCHA_LABEL = "Let's confirm you are human";
const CAPTCHA_LOADING_LABEL = "Loading CAPTCHA…";
const CLOSE_CAPTCHA_LABEL = "Close CAPTCHA";
const SDK_READY_CHECK_MS = 50;
const SDK_LOAD_TIMEOUT_MS = 15_000;
const CAPTCHA_TIMEOUT_MS = 120_000;

interface Sdk {
  AwsWafIntegration?: {
    fetch: typeof fetch;
    getToken?(): Promise<string | null>;
  };
  AwsWafCaptcha?: {
    renderCaptcha(
      container: HTMLElement,
      options: {
        apiKey: string;
        onSuccess: () => void;
        onError: () => void;
        onPuzzleTimeout: () => void;
        dynamicWidth: boolean;
        skipTitle: boolean;
        onLoad: () => void;
      },
    ): void;
  };
}

const scripts = new Map<string, Promise<void>>();

function load(url: string) {
  const sdk = window as Window & Sdk;

  if (sdk.AwsWafCaptcha && sdk.AwsWafIntegration) {
    return Promise.resolve();
  }

  const existing = scripts.get(url);

  if (existing) {
    return existing;
  }

  const pending = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");

    const cleanup = () => {
      clearTimeout(timer);
      clearInterval(interval);

      script.onload = null;
      script.onerror = null;
    };

    const fail = () => {
      cleanup();
      script.remove();
      reject(Error(SDK_UNAVAILABLE_MESSAGE));
    };

    const checkReady = () => {
      if (sdk.AwsWafCaptcha && sdk.AwsWafIntegration) {
        cleanup();
        resolve();
      }
    };

    const timer = setTimeout(fail, SDK_LOAD_TIMEOUT_MS);
    const interval = setInterval(checkReady, SDK_READY_CHECK_MS);

    try {
      script.src = url;
      script.onload = checkReady;
      script.onerror = fail;
      document.head.append(script);
    } catch {
      fail();
    }
  });
  scripts.set(url, pending);

  const release = () => scripts.delete(url);

  pending.then(release, release);
  return pending;
}

export function createAwsWafCaptcha({
  apiKey,
  jsApiUrl,
}: {
  apiKey: string;
  jsApiUrl: string;
}): CaptchaAdapter {
  let cancel: (() => void) | undefined;
  let preparing: Promise<void> | undefined;

  function prepare() {
    preparing ??= load(jsApiUrl)
      .then(async () => {
        const integration = (window as Window & Sdk).AwsWafIntegration!;
        // A missing background token still requires the interactive challenge.
        try {
          await integration.getToken?.();
        } catch {
          // The CAPTCHA can issue a token even if background acquisition failed.
        }
      })
      .finally(() => {
        preparing = undefined;
      });

    return preparing;
  }

  return {
    preload() {
      if (apiKey && jsApiUrl && typeof window !== "undefined") {
        return prepare();
      }
    },

    destroy() {
      cancel?.();
    },
    async fetch(input, init) {
      const sdk = window as Window & Sdk;
      const signal = init?.signal;
      const dialog = document.createElement("dialog");
      dialog.className = "snet-feedback__captcha";
      dialog.setAttribute("aria-label", CAPTCHA_LABEL);

      const header = document.createElement("div");
      header.className = "snet-feedback__captcha-header";
      const title = document.createElement("span");
      title.textContent = CAPTCHA_LABEL;
      const close = document.createElement("button");
      close.type = "button";
      close.className = "snet-feedback__close";
      close.textContent = "×";
      close.setAttribute("aria-label", CLOSE_CAPTCHA_LABEL);
      header.append(title, close);

      const loader = document.createElement("div");
      loader.setAttribute("role", "status");
      loader.textContent = CAPTCHA_LOADING_LABEL;
      const puzzle = document.createElement("div");
      puzzle.className = "snet-feedback__captcha-puzzle";
      dialog.append(header, loader, puzzle);
      document.body.append(dialog);
      const failure = Object.assign(Error(CAPTCHA_FAILURE_MESSAGE), {
        name: CAPTCHA_ERROR_NAME,
      });
      let timer: ReturnType<typeof setTimeout> | undefined;

      try {
        if (!apiKey || !jsApiUrl || signal?.aborted || cancel) {
          throw failure;
        }

        await new Promise<void>((resolve, reject) => {
          const stop = () => reject(failure);

          cancel = stop;
          timer = setTimeout(stop, CAPTCHA_TIMEOUT_MS);
          signal?.addEventListener("abort", stop, { once: true });
          close.onclick = stop;
          dialog.oncancel = stop;
          dialog.onclose = stop;
          dialog.showModal();
          prepare()
            .then(() => {
              if (dialog.open) {
                sdk.AwsWafCaptcha!.renderCaptcha(puzzle, {
                  apiKey,
                  dynamicWidth: true,
                  skipTitle: true,
                  onLoad: () => loader.remove(),
                  onSuccess: resolve,
                  onError: stop,
                  onPuzzleTimeout: stop,
                });
              }
            })
            .catch(stop);
        });
      } finally {
        clearTimeout(timer);

        if (timer !== undefined && cancel) {
          signal?.removeEventListener("abort", cancel);
          cancel = undefined;
        }

        close.onclick = null;
        dialog.oncancel = null;
        dialog.onclose = null;

        if (dialog.open) {
          dialog.close();
        }

        dialog.remove();
      }

      return sdk.AwsWafIntegration!.fetch(input, init);
    },
  };
}
