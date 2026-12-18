import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createS3Uploader } from "../dist/upload/s3.js";
import { createAwsWafCaptcha } from "../dist/captcha/aws-waf.js";
import { Controller } from "../dist/controller.js";

const TEST_ORIGIN = "https://example.test";
const TICK_DELAY_MS = 0;
const HTTP_FORBIDDEN = 403;

const dom = new JSDOM("<body></body>", { url: TEST_ORIGIN });

for (const key of [
  "window",
  "document",
  "HTMLElement",
  "SVGElement",
  "Element",
  "Node",
  "Event",
])
  globalThis[key] = dom.window[key];

const { createApp, h: createVueElement, nextTick } = await import("vue");
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const tick = async () => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, TICK_DELAY_MS));
};

for (const framework of ["react", "vue"]) {
  const { FeedbackForm } = await import("../dist/" + framework + ".js");

  test(
    framework + " uses project categories and resets after submission",
    async (testContext) => {
      const root = document.createElement("div");
      document.body.append(root);
      const requests = [];
      testContext.mock.method(globalThis, "fetch", async (_, init) => {
        requests.push(JSON.parse(init.body));
        return Response.json({ status: "success" });
      });

      const config = {
        endpoint: "/message",
        source: "DEMO",
        variant: "inline",
        categories: [
          "billing",
          { value: "account", label: "My account" },
          "bug",
        ],
        labels: { bug: "Report a bug" },
      };
      const app =
        framework === "react"
          ? createRoot(root)
          : createApp({ render: () => createVueElement(FeedbackForm, config) });

      try {
        await act(async () => {
          if (framework === "react") {
            app.render(createElement(FeedbackForm, config));
          } else {
            app.mount(root);
          }
        });

        const select = root.querySelector("select");
        assert.deepEqual(
          Array.from(select.options, (option) => option.textContent),
          ["billing", "My account", "Report a bug"],
        );
        assert.equal(select.value, "billing");

        await act(async () => {
          select.value = "account";
          select.dispatchEvent(new Event("change", { bubbles: true }));
          for (const [name, value] of Object.entries({
            email: "me@example.org",
            name: "N",
            feedback: "Hi",
          })) {
            const field = root.querySelector("[name=" + name + "]");
            field.value = value;
            field.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });

        await act(async () => {
          root.querySelector("button[type=submit]").click();
          await tick();
        });
        assert.equal(requests[0].message_type, "account");
        assert.equal(root.querySelector("select").value, "billing");
      } finally {
        await act(async () => app.unmount());
        root.remove();
      }
    },
  );

  for (const attachments of [false, true])
    for (const captcha of [false, true]) {
      test(
        framework + " attachments=" + attachments + " captcha=" + captcha,
        async () => {
          const root = document.createElement("div");
          document.body.append(root);
          const requests = [];

          const send = async (url, init) => {
            requests.push(JSON.parse(init.body));
            return Response.json({
              status: requests.length === 1 ? "failed" : "success",
            });
          };

          const config = {
            endpoint: "/message",
            source: "DEMO",
            ...(captcha ? { captcha: { fetch: send } } : {}),
            ...(attachments
              ? {
                  attachments: {
                    uploader: { upload: async () => ({ url: "/a" }) },
                  },
                }
              : {}),
          };
          const previous = globalThis.fetch;
          globalThis.fetch = captcha
            ? () => {
                throw Error("unexpected fetch");
              }
            : send;
          const app =
            framework === "react"
              ? createRoot(root)
              : createApp({
                  render: () => createVueElement(FeedbackForm, config),
                });

          const step = async (fn) => {
            await act(async () => {
              fn();
              await tick();
            });
          };

          const find = (selector) => root.querySelector(selector);

          try {
            await step(() =>
              framework === "react"
                ? app.render(createElement(FeedbackForm, config))
                : app.mount(root),
            );
            await step(() => find("button").click());

            const fill = (name, value) =>
              step(() => {
                const field = find("[name=" + name + "]");
                field.value = value;
                field.dispatchEvent(new Event("input", { bubbles: true }));
              });

            const submit = find("button[type=submit]");
            assert.equal(submit.disabled, true);
            await fill("name", "N");
            await fill("feedback", "Hi");
            assert.equal(submit.disabled, true);
            await fill("email", "me@example.org");
            await fill("feedback", "404");
            assert.equal(submit.disabled, true);
            await fill("feedback", "\u042f");
            assert.equal(submit.disabled, false);
            await fill("feedback", "Hi");

            await step(() => {
              const select = find("select");
              select.value = "bug";
              select.dispatchEvent(new Event("change", { bubbles: true }));
            });

            if (attachments) {
              const zone = find(".snet-feedback__upload");
              const transfer = {
                types: ["Files"],
                files: [new File(["b"], "b.png")],
              };

              for (const type of ["dragover", "drop"]) {
                const event = new Event(type, {
                  bubbles: true,
                  cancelable: true,
                });
                Object.defineProperty(event, "dataTransfer", {
                  value: transfer,
                });
                await step(() => zone.dispatchEvent(event));
                assert.equal(event.defaultPrevented, true);
                assert.equal(
                  zone.dataset.dragging,
                  type === "dragover" ? "true" : undefined,
                );
              }

              assert.match(find(".snet-feedback__file").textContent, /b\.png/);
              await step(() => find(".snet-feedback__remove").click());
              assert.equal(find(".snet-feedback__file"), null);
              const file = find("input[type=file]");
              Object.defineProperty(file, "files", {
                value: [new File(["a"], "a.png")],
              });
              await step(() =>
                file.dispatchEvent(new Event("change", { bubbles: true })),
              );
            }

            await step(() => find("button[type=submit]").click());
            assert.equal(find("textarea").value, "Hi");
            assert.ok(find("[role=alert]").textContent);
            await step(() => find("button[type=submit]").click());
            assert.equal(requests.length, 2);
            assert.equal(requests[0].message_type, "bug");
            assert.deepEqual(requests[0], requests[1]);
            assert.deepEqual(
              requests[1].attachment_urls,
              attachments ? ["/a"] : undefined,
            );
            assert.ok(find("[role=status]"));
          } finally {
            await step(() => app.unmount());
            root.remove();
            globalThis.fetch = previous;
          }
        },
      );
    }
}

test("empty categories use defaults and updated categories reach the custom transport", async () => {
  const submitted = [];
  const controller = new Controller({
    categories: [],
    transport: async (data) => {
      submitted.push(data.category);
    },
  });
  assert.deepEqual(
    controller.categories.map(({ value }) => value),
    ["question", "bug", "feedback"],
  );
  assert.equal(controller.selectedCategory, "question");
  controller.change("category", "bug");
  controller.config.categories = ["billing"];
  assert.equal(controller.selectedCategory, "billing");
  controller.change("name", "Test");
  controller.change("email", "me@example.org");
  controller.change("feedback", "Hi");
  await controller.submit();
  assert.deepEqual(submitted, ["billing"]);
  controller.dispose();
});

test("S3 checks PUT and encodes keys", async (testContext) => {
  const calls = [];
  testContext.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return calls.length === 1
      ? Response.json({ uploadURL: "https://upload.test" })
      : new Response(null, { status: HTTP_FORBIDDEN });
  });
  const uploader = createS3Uploader({
    baseUrl: "https://files.test",
    folder: "a",
    getHeaders: () => ({ Authorization: "example" }),
  });
  await assert.rejects(
    uploader.upload(new File(["a"], "x&y"), {
      email: "a+b@example.org",
      signal: new AbortController().signal,
    }),
  );
  assert.match(calls[0].url, /_x%26y$/);
  assert.ok(!decodeURIComponent(calls[0].url).includes("a+b@example.org"));
  assert.equal(calls[1].init.headers, undefined);
});

test("limits, stale uploads and cancellation", async () => {
  const MAX_FILE_SIZE_BYTES = 1;
  let resolve;
  const controller = new Controller({
    source: "test",
    endpoint: "/test",
    attachments: {
      maxFileSize: MAX_FILE_SIZE_BYTES,
      uploader: {
        upload: () =>
          new Promise((resolveUpload) => {
            resolve = resolveUpload;
          }),
      },
    },
  });
  controller.change("email", "me@example.org");
  controller.add([new File(["aa"], "a")]);
  assert.equal(controller.files.length, 0);
  controller.add([new File(["a"], "a")]);
  assert.ok(controller.blocked);
  controller.change("email", "other@example.org");
  resolve({ url: "stale" });
  await tick();
  assert.equal(controller.files[0].url, undefined);
  controller.dispose();
});

test("captcha cancellation prevents sending", async () => {
  const proto = window.HTMLDialogElement.prototype;
  proto.showModal = function () {
    this.open = true;
  };
  proto.close = function () {
    this.open = false;
  };
  let sent = false;
  window.AwsWafIntegration = {
    fetch: () => {
      sent = true;
    },
  };
  window.AwsWafCaptcha = { renderCaptcha() {} };
  const captcha = createAwsWafCaptcha({
    apiKey: "example",
    jsApiUrl: TEST_ORIGIN,
  });
  const result = captcha.fetch("/message");
  document.querySelector("dialog button").click();
  await assert.rejects(result, { name: "CaptchaError" });
  assert.equal(sent, false);
  assert.equal(document.querySelector("dialog"), null);
});

test("stale actions cannot remove or retry a replacement file", async () => {
  const SUCCESSFUL_UPLOAD_ATTEMPT = 3;
  let calls = 0;
  const controller = new Controller({
    endpoint: "/test",
    source: "test",
    attachments: {
      uploader: {
        async upload() {
          calls++;

          if (calls < SUCCESSFUL_UPLOAD_ATTEMPT) {
            throw Error("failed");
          }

          return { url: "/ok" };
        },
      },
    },
  });
  controller.change("email", "me@example.org");
  controller.add([new File(["a"], "same.png")]);
  await tick();
  const oldId = controller.files[0].id;
  controller.remove(oldId);
  controller.add([new File(["b"], "same.png")]);
  await tick();
  controller.retry(oldId);
  controller.remove(oldId);
  assert.equal(calls, 2);
  assert.equal(controller.files.length, 1);
  controller.retry(controller.files[0].id);
  await tick();
  assert.equal(controller.files[0].url, "/ok");
  controller.dispose();
});

test("removal and disposal detach pending uploads", async () => {
  const jobs = [];
  const controller = new Controller({
    endpoint: "/test",
    source: "test",
    attachments: {
      uploader: {
        upload: (_file, { signal }) =>
          new Promise((resolve) => jobs.push({ signal, resolve })),
      },
    },
  });
  let updates = 0;
  controller.subscribe(() => updates++);
  controller.change("email", "me@example.org");
  controller.add([new File(["a"], "a"), new File(["b"], "b")]);
  controller.remove(controller.files[0].id);
  assert.ok(jobs[0].signal.aborted);
  const version = controller.version;
  jobs[0].resolve({ url: "removed" });
  await tick();
  assert.equal(controller.version, version);
  controller.dispose();
  assert.ok(jobs[1].signal.aborted);
  assert.equal(controller.files.length, 0);
  jobs[1].resolve({ url: "disposed" });
  await tick();
  assert.equal(controller.version, version);
  controller.open();
  assert.equal(updates, version);
});

test("AWS SDK load releases handlers and can retry after failure", async (testContext) => {
  const proto = window.HTMLDialogElement.prototype;
  proto.showModal = function () {
    this.open = true;
  };
  proto.close = function () {
    this.open = false;
  };
  delete window.AwsWafCaptcha;
  delete window.AwsWafIntegration;
  testContext.after(() => {
    delete window.AwsWafCaptcha;
    delete window.AwsWafIntegration;
  });
  const captcha = createAwsWafCaptcha({
    apiKey: "test",
    jsApiUrl: "https://example.test/sdk.js",
  });
  const first = captcha.fetch("/message");
  const failed = document.head.querySelector("script");
  failed.dispatchEvent(new Event("error"));
  await assert.rejects(first, { name: "CaptchaError" });
  assert.equal(failed.isConnected, false);
  assert.equal(failed.onerror, null);
  const retry = captcha.fetch("/message");
  const script = document.head.querySelector("script");
  window.AwsWafCaptcha = {
    renderCaptcha(_container, options) {
      assert.equal(options.skipTitle, true);
      const dialog = _container.closest("dialog.snet-feedback__captcha");
      assert.ok(dialog.querySelector('[role="status"]'));
      options.onLoad();
      assert.equal(dialog.querySelector('[role="status"]'), null);
      options.onSuccess();
    },
  };
  window.AwsWafIntegration = { fetch: async () => "sent" };
  script.dispatchEvent(new Event("load"));
  assert.equal(await retry, "sent");
  assert.equal(script.onload, null);
  assert.equal(script.onerror, null);
  assert.equal(document.querySelector("dialog"), null);
  script.remove();
});

test("opening preloads AWS and a fast first submit waits for SDK and token", async (testContext) => {
  const scriptUrl = TEST_ORIGIN + "/delayed-sdk.js";
  const captcha = createAwsWafCaptcha({ apiKey: "test", jsApiUrl: scriptUrl });
  const controller = new Controller({
    captcha,
    endpoint: "/message",
    source: "TEST",
  });
  const calls = [];
  const token = Promise.withResolvers();
  const started = Promise.withResolvers();

  testContext.after(() => {
    controller.dispose();
    document.querySelector('script[src="' + scriptUrl + '"]')?.remove();
    delete window.AwsWafCaptcha;
    delete window.AwsWafIntegration;
  });
  const dialog = window.HTMLDialogElement.prototype;
  dialog.showModal = function () {
    this.open = true;
  };
  dialog.close = function () {
    this.open = false;
  };

  controller.open();
  const script = document.querySelector('script[src="' + scriptUrl + '"]');
  assert.ok(script);
  assert.equal(document.querySelector("dialog"), null);
  script.dispatchEvent(new Event("load"));
  controller.change("name", "Test");
  controller.change("email", "me@example.org");
  controller.change("feedback", "Hi");
  const submission = controller.submit();
  await tick();
  assert.equal(
    document.querySelectorAll('script[src="' + scriptUrl + '"]').length,
    1,
  );

  window.AwsWafIntegration = {
    getToken() {
      calls.push("token");
      started.resolve();
      return token.promise;
    },
    async fetch() {
      calls.push("send");
      return Response.json({ status: "success" });
    },
  };
  window.AwsWafCaptcha = {
    renderCaptcha(container, options) {
      calls.push("captcha");
      options.onSuccess();
    },
  };
  await started.promise;
  assert.deepEqual(calls, ["token"]);
  token.resolve("test");
  await submission;
  assert.deepEqual(calls, ["token", "captcha", "send"]);
  assert.ok(controller.success);
});
