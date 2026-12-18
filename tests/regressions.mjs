import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { Controller } from "../dist/controller.js";
import { createS3Uploader } from "../dist/upload/s3.js";

const EMAIL = "demo@example.org";
const SHORT_TIMEOUT_MS = 15;
const UPLOAD_ORIGIN = "https://bucket.test";
const TEST_TIMESTAMP_MS = 1800000000000;
const UPLOAD_LIMIT = 3;

function file(name = "picture.png", type = "image/png") {
  return new File(["sample"], name, { type });
}

function form(context, config) {
  const controller = new Controller(config);
  context.after(controller.dispose);
  controller.open();
  controller.change("name", "Test");
  controller.change("email", EMAIL);
  controller.change("feedback", "Message");
  return controller;
}

function attachments(upload, uploadOn = "submit") {
  return { uploader: { upload }, uploadOn };
}

test("submission keeps the original destination and fields while uploading", async (context) => {
  const upload = Promise.withResolvers();
  const requests = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    return Response.json({ status: "success" });
  });

  const controller = form(context, {
    endpoint: "/original",
    source: "original",
    categories: ["billing"],
    attachments: attachments(() => upload.promise),
  });
  controller.add([file()]);
  const submitted = controller.submit();
  Object.assign(controller.config, {
    endpoint: "/other",
    source: "other",
    categories: ["support"],
  });
  upload.resolve({ url: "/saved" });
  await submitted;

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "/original");
  assert.equal(requests[0].body.source, "original");
  assert.equal(requests[0].body.message_type, "billing");
  assert.deepEqual(requests[0].body.attachment_urls, ["/saved"]);
});

for (const mode of ["select", "submit"]) {
  test(mode + " ignores hidden attachments when sending", async (context) => {
    const messages = [];
    const controller = form(context, {
      transport: async (data) => messages.push(data),
      attachments: attachments(async () => ({ url: "/file" }), mode),
    });
    controller.add([file()]);
    await tick();
    controller.config.attachments = undefined;
    await controller.submit();
    assert.equal(messages.length, 1);
    assert.deepEqual(messages[0].attachmentUrls, []);
    assert.equal(controller.files.length, 0);
  });

  test(
    mode + " limits concurrency, removes queued jobs and preserves file order",
    async (context) => {
      const jobs = [];
      const messages = [];
      const controller = form(context, {
        transport: async (data) => messages.push(data.attachmentUrls),
        attachments: attachments((item, { signal }) => {
          const task = Promise.withResolvers();
          jobs.push({
            name: item.name,
            signal,
            finish: () => task.resolve({ url: item.name }),
          });
          return task.promise;
        }, mode),
      });
      controller.add(["a", "b", "c", "d", "e"].map((name) => file(name)));
      const submission = mode === "submit" ? controller.submit() : undefined;
      assert.equal(jobs.length, UPLOAD_LIMIT);
      if (mode === "select") {
        controller.remove(controller.files[3].id);
      }

      jobs[1].finish();
      await tick();
      assert.equal(jobs.length, UPLOAD_LIMIT + 1);
      assert.equal(jobs.at(-1).name, mode === "select" ? "e" : "d");
      jobs[0].finish();
      await tick();
      for (const job of jobs.slice(2)) {
        job.finish();
      }

      await tick();
      await (submission ?? controller.submit());
      assert.deepEqual(messages, [
        mode === "select" ? ["a", "b", "c", "e"] : ["a", "b", "c", "d", "e"],
      ]);
    },
  );
}

test("turning off uploads aborts pending jobs and discards stale results", async (context) => {
  const pending = Promise.withResolvers();
  const signals = [];
  const controller = form(context, {
    transport: async () => assert.fail(),
    attachments: attachments((item, { signal }) => {
      signals.push(signal);
      return pending.promise;
    }, "select"),
  });
  controller.add(Array.from({ length: UPLOAD_LIMIT + 1 }, () => file()));
  controller.config.attachments = undefined;
  controller.syncAttachments();
  pending.resolve({ url: "/ignored" });
  await tick();
  assert.equal(signals.length, UPLOAD_LIMIT);
  assert.ok(signals.every((signal) => signal.aborted));
  assert.equal(controller.files.length, 0);
  assert.equal(controller.blocked, false);
});

test("accept supports MIME families, exact matches and extensions", (context) => {
  const controller = form(context, {
    transport: async () => {},
    attachments: {
      ...attachments(async () => ({ url: "/file" })),
      accept: ["image/*", "text/plain", ".pdf"],
    },
  });
  controller.add([
    file(),
    file("b.jpg", "image/jpeg"),
    file("c.txt", "text/plain"),
    file("D.PDF", ""),
  ]);
  assert.equal(controller.files.length, 4);
  controller.add([file("bad.zip", "application/zip")]);
  assert.equal(controller.files.length, 4);
  assert.match(controller.error, /Unsupported/);
});

test("closing aborts a hung transport without losing the draft or accepting a late success", async (context) => {
  const pending = Promise.withResolvers();
  let signal;
  const controller = form(context, {
    transport: async (data, options) => {
      signal = options.signal;
      return pending.promise;
    },
  });
  const submission = controller.submit();
  await tick();
  controller.close();
  assert.equal(signal.aborted, true);
  assert.equal(controller.opened, false);
  await submission;
  pending.resolve();
  await tick();
  assert.equal(controller.success, false);
  assert.equal(controller.fields.feedback, "Message");
  assert.equal(controller.error, "");
});

test("submit timeout releases a transport that ignores abort", async (context) => {
  const errors = [];
  const controller = form(context, {
    transport: () => new Promise(() => {}),
    submitTimeoutMs: SHORT_TIMEOUT_MS,
    onError: (error) => errors.push(error),
  });
  await controller.submit();
  assert.equal(controller.busy, false);
  assert.equal(errors[0].code, "timeout");
  assert.equal(controller.success, false);
  controller.config.transport = async () => {};
  await controller.submit();
  assert.equal(controller.success, true);
});

test("upload timeout aborts the upload and allows retry", async (context) => {
  let signal;
  const controller = form(context, {
    transport: async () => {},
    attachments: {
      ...attachments((item, options) => {
        signal = options.signal;
        return new Promise(() => {});
      }),
      uploadTimeoutMs: SHORT_TIMEOUT_MS,
    },
  });
  controller.add([file()]);
  await controller.submit();
  assert.equal(signal.aborted, true);
  assert.equal(controller.files[0].failed, true);
  assert.equal(controller.busy, false);
  controller.config.attachments.uploader.upload = async () => ({
    url: "/file",
  });
  controller.retry(controller.files[0].id);
  await tick();
  await controller.submit();
  assert.equal(controller.success, true);
});

function uploadFile() {
  const uploader = createS3Uploader({
    baseUrl: "https://files.test",
    folder: "demo",
    getHeaders: () => ({ Authorization: "mock" }),
    allowedUploadOrigins: [UPLOAD_ORIGIN],
  });
  return uploader.upload(file(), {
    email: EMAIL,
    signal: new AbortController().signal,
  });
}

test("rejects insecure signing services before retrieving credentials", async (context) => {
  const uploader = createS3Uploader({
    baseUrl: "http://files.test",
    folder: "demo",
    getHeaders: () => assert.fail("Unexpected credentials request"),
  });
  context.mock.method(globalThis, "fetch", () =>
    assert.fail("Unexpected request"),
  );
  await assert.rejects(
    uploader.upload(file(), {
      email: EMAIL,
      signal: new AbortController().signal,
    }),
    /Untrusted upload URL/,
  );
});

test("untrusted signed URLs never receive a file", async (context) => {
  let uploadURL;
  let puts = 0;
  context.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === "PUT") {
      puts++;
    }
    return Response.json({ uploadURL });
  });

  for (uploadURL of [
    "http://bucket.test/file",
    "/relative",
    "https://user@bucket.test/file",
    "https://other.test/file",
    "data:,bad",
  ]) {
    await assert.rejects(uploadFile());
  }
  assert.equal(puts, 0);
});

test("S3 generates a distinct UUID for identical files in the same millisecond and isolates credentials", async (context) => {
  context.mock.method(Date, "now", () => TEST_TIMESTAMP_MS);
  const calls = [];
  context.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return Response.json({ uploadURL: UPLOAD_ORIGIN + "/signed" });
  });

  const [first, second] = await Promise.all([uploadFile(), uploadFile()]);
  assert.notEqual(first.key, second.key);
  for (const result of [first, second]) {
    assert.ok(result.key.startsWith("demo/" + TEST_TIMESTAMP_MS + "-"));
    assert.match(
      result.key,
      /^demo\/\d+-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}_picture\.png$/,
    );
    assert.equal(new URL(result.url).searchParams.get("key"), result.key);
    assert.ok(
      calls.some(
        ({ url }) => new URL(url).searchParams.get("key") === result.key,
      ),
    );
    assert.ok(!decodeURIComponent(result.url).includes(EMAIL));
  }

  for (const { url, init } of calls) {
    assert.ok(!decodeURIComponent(url).includes(EMAIL));
    assert.equal(init.redirect, "error");
    if (init.method === "PUT") {
      assert.equal(init.credentials, "omit");
      assert.equal(init.headers, undefined);
    } else {
      assert.equal(init.cache, "no-store");
    }
  }
});
