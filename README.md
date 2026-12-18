# @singnet/feedback-form

An embeddable feedback form for React and Vue, with optional file attachments and AWS WAF CAPTCHA. The package ships ESM, TypeScript declarations, and a stylesheet.

## Installation

The React adapter supports React 18 and 19. The Vue adapter supports Vue 3.5.48 and later Vue 3 releases. Use the adapter for your framework in an existing application with an ESM-aware bundler.

1. From the feedback-form repository, use Node.js 24.x to build and pack the library.

   ```sh
   npm ci
   npm pack
   ```

2. From your application directory, install the resulting archive. Replace the sample path with the actual archive path.

   ```sh
   npm install "/path/to/snet-feedback-form-0.1.0.tgz"
   ```

### React

Render the form in an existing component, such as `App.tsx`.

```tsx
import { FeedbackForm } from "@singnet/feedback-form/react";
import "@singnet/feedback-form/styles.css";

export default function App() {
  return <FeedbackForm endpoint="/user/message" source="MY_REACT_APP" />;
}
```

### Vue

Render the form in a single-file component, such as `App.vue`.

```vue
<script setup lang="ts">
import { FeedbackForm } from "@singnet/feedback-form/vue";
import "@singnet/feedback-form/styles.css";
</script>

<template>
  <FeedbackForm endpoint="/user/message" source="MY_VUE_APP" />
</template>
```

Set `endpoint` to your feedback API URL and `source` to the application identifier expected by the API. A relative endpoint uses the application's origin. The built-in transport sends a JSON `POST`. It accepts an empty or valid JSON success response and treats HTTP errors and `{ "status": "failed" }` as failures.

## Customization

- **Layout and theme.** Set `variant` to `floating` (default), `inline`, or `modal`. Use `position` to choose `bottom-right` (default) or `bottom-left` for the floating widget. Set `theme` to `auto` (default), `light`, or `dark`.
- **Labels and trigger.** Pass a partial `labels` object to override strings such as `title`, `submit`, and `open`. Use `icon` for a custom image URL on the trigger. For custom trigger markup, use React's `renderTrigger` prop or Vue's `trigger` slot. Both receive `{ open }`.
- **Events and submission.** React supports `onOpen`, `onClose`, `onSuccess`, and `onError`; Vue uses `@open`, `@close`, `@success`, and `@error`. The success notice lasts 5,000 ms by default. Change it with `successTimeout` in milliseconds or set `closeOnSuccess={false}` (React) / `:closeOnSuccess="false"` (Vue) to keep the panel open.
- **Styles.** Pass `className="app-feedback"` and load your stylesheet after the package CSS. Set theme variables on that class. For a fully custom stylesheet, omit the package CSS import.

```css
.app-feedback {
  --snet-feedback-primary: #2947a6;
  --snet-feedback-primary-hover: #223b8e;
  --snet-feedback-background: #fff;
  --snet-feedback-text: #192236;
  --snet-feedback-radius: 12px;
  --snet-feedback-width: 400px;
  --snet-feedback-trigger-size: 60px;
  --snet-feedback-trigger-icon-size: 72%;
}
```

The [package stylesheet](src/styles.css) and [launcher stylesheet](src/components/FloatingButton/styles.css) show the supported styling variables and their defaults.

### Categories

Pass a project-specific list to replace the built-in categories. Omit `categories` or pass an empty array to use `question`, `bug`, and `feedback`. The first entry is selected initially and after a successful submission.

```ts
export const FEEDBACK_CATEGORIES = [
  "bug",
  { value: "billing", label: "Billing and payments" },
] as const;
```

- React uses `<FeedbackForm endpoint="/user/message" source="APP" categories={FEEDBACK_CATEGORIES} />`.
- Vue uses `<FeedbackForm endpoint="/user/message" source="APP" :categories="FEEDBACK_CATEGORIES" />`.

Use unique, nonempty values supported by your API. The built-in transport sends the value as `message_type`. A custom transport receives it as `data.category`. Built-in string keys use the form labels. Other strings are displayed as supplied. To extend the defaults, import `FEEDBACK_CATEGORIES` from `@singnet/feedback-form/core` and spread it into your list.

### Optional integrations

- **Attachments.** Pass `attachments.uploader` or use `createS3Uploader` from `@singnet/feedback-form/upload/s3`. Set `accept`, `maxFiles`, `maxFileSize`, and `maxTotalSize` as needed. Size limits are in bytes. Use MIME types, families such as `image/*`, or extensions such as `.pdf` in `accept`. Validate file contents and limits on the server as well. Immediate uploads require a valid email. Set `uploadOn: "submit"` to defer uploads until submission.
- **Timeouts and cancellation.** Each form runs up to three concurrent uploads. The per-file `attachments.uploadTimeoutMs` defaults to 60,000 ms and excludes queue time. The `submitTimeoutMs` default is 180,000 ms after uploads, including CAPTCHA. Closing the form or pressing Cancel during an inline submission aborts the pending work and keeps the draft. Custom transports and uploaders should honor the supplied abort signal. Cancellation cannot recall a message already received by the server.
- **S3.** Use HTTPS for the signing service or a same-origin path such as `/files`. Signed PUT URLs must use HTTPS. Set `allowedUploadOrigins` on `createS3Uploader` to restrict destinations, for example `["https://my-bucket.s3.us-east-1.amazonaws.com"]`. List the exact destination origins for file PUT requests (scheme, hostname and non-default port), without paths or trailing slashes. The list does not apply to the signing service or feedback endpoint. An empty list blocks every PUT. Without this list, the signing service is trusted to choose the HTTPS origin. Redirects are rejected. Each new file gets a `folder/timestamp-uuid_filename` key using `crypto.randomUUID()` in a secure context. The same key is used for signing and downloading. The S3 adapter excludes the form email. The original filename may still contain personal information, so redact URL query strings in logs. The backend must prevent overwrites across clients.
- **CAPTCHA.** Pass `captcha` or create an AWS WAF adapter with `createAwsWafCaptcha({ apiKey, jsApiUrl })` from `@singnet/feedback-form/captcha/aws-waf`. Opening a floating or modal form starts loading the AWS SDK and requesting a background token. Inline forms start on client mount. The interactive challenge appears on submission. The configured AWS WAF key must allow the application's domain. See the [integration example](examples/config.ts) for both adapters. Create the integration configuration once per mounted form and keep server secrets on the server.
- **Custom backend.** Supply `transport(data, { fetch, signal })` in place of `endpoint` and `source`. Use the supplied `fetch` and pass through `signal` so CAPTCHA and cancellation work. Reject the promise if submission fails.

### Complete configuration

Place this example in `feedback-config.ts` and use it with either framework.
Replace the endpoint, source, icon path, signing service, upload origin, and AWS
WAF settings with your application's values. Create a configuration per mounted
form when using stateful adapters such as AWS WAF CAPTCHA. You can omit
`attachments`, `captcha`, and any individual label overrides.

```ts
import type {
  FeedbackConfig,
  FeedbackLabels,
} from "@singnet/feedback-form/core";
import { createAwsWafCaptcha } from "@singnet/feedback-form/captcha/aws-waf";
import { createS3Uploader } from "@singnet/feedback-form/upload/s3";

const BYTES_PER_MEBIBYTE = 1_024 ** 2;

const labels = {
  title: "Send us feedback",
  open: "Send feedback",
  close: "Close",
  category: "Category",
  question: "Question",
  bug: "Bug",
  feedback: "Feedback",
  name: "Name",
  email: "Email",
  message: "Message",
  namePlaceholder: "Enter your name",
  emailPlaceholder: "you@example.com",
  messagePlaceholder: "Tell us what happened",
  drop: "Drop files here or",
  upload: "browse files",
  remove: "Remove",
  retry: "Retry",
  uploading: "Uploading…",
  ready: "Uploaded",
  pending: "Selected",
  submit: "Send feedback",
  submitting: "Sending…",
  cancel: "Cancel",
  timeout: "The request timed out. Please try again.",
  success: "Thank you for your feedback!",
  error: "Could not send feedback. Please try again.",
  captchaError: "Verification incomplete. Please try again.",
  uploadError: "Upload failed. Retry or remove the file.",
  invalidEmail: "Enter a valid email address.",
  required: "Fill in all required fields.",
  typeError: "Unsupported file type.",
  sizeError: "File too large.",
  totalError: "Total file size exceeded.",
  countError: "Too many files.",
  maxFiles: "Maximum files",
  maxFileSize: "Per file",
  maxTotalSize: "Total size",
} satisfies FeedbackLabels;

export function createFeedbackConfig() {
  return {
    endpoint: "/user/message",
    source: "MY_APP",
    categories: [
      "question",
      "bug",
      "feedback",
      { value: "billing", label: "Billing and payments" },
    ],
    variant: "floating",
    position: "bottom-right",
    theme: "auto",
    className: "app-feedback",
    icon: "/icons/feedback.svg",
    labels,
    disabled: false,
    successTimeout: 5_000,
    submitTimeoutMs: 180_000,
    closeOnSuccess: true,
    attachments: {
      uploader: createS3Uploader({
        baseUrl: "/files",
        folder: "feedback",
        getHeaders: () => ({}),
        allowedUploadOrigins: ["https://my-bucket.s3.us-east-1.amazonaws.com"],
      }),
      accept: ["image/*", ".pdf"],
      maxFileSize: 5 * BYTES_PER_MEBIBYTE,
      maxTotalSize: 15 * BYTES_PER_MEBIBYTE,
      maxFiles: 3,
      uploadTimeoutMs: 60_000,
      uploadOn: "submit",
    },
    captcha: createAwsWafCaptcha({
      apiKey: "YOUR_AWS_WAF_CLIENT_API_KEY",
      jsApiUrl: "https://example.com/your-aws-waf-integration/jsapi.js",
    }),
    onOpen: () => console.info("Feedback form opened"),
    onClose: () => console.info("Feedback form closed"),
    onSuccess: () => console.info("Feedback sent"),
    onError: ({ stage, code }) => console.warn("Feedback error", stage, code),
  } satisfies FeedbackConfig;
}

export function createCustomFeedbackConfig() {
  const { endpoint, source, ...options } = createFeedbackConfig();

  return {
    ...options,
    async transport(data, { fetch, signal }) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, source }),
        signal,
      });

      if (!response.ok) {
        throw new Error("Could not send feedback");
      }

      const body = await response.text();

      if (body.trim() && JSON.parse(body)?.status === "failed") {
        throw new Error("The feedback API rejected the message");
      }
    },
  } satisfies FeedbackConfig;
}
```

Use `createFeedbackConfig()` for the built-in backend. Use
`createCustomFeedbackConfig()` for an API that accepts the example's custom
JSON payload, or adapt the payload to your API. The `transport` option replaces
`endpoint` and `source` on the form configuration. The supplied `fetch` and
`signal` preserve CAPTCHA and cancellation support.

The example assumes the same-origin `/files` signing service uses the
application's session. If your service requires a header, return it from
`getHeaders`. Keep server credentials on the server. You can also supply your
own uploader with `upload(file, { email, signal })`, which returns a promise
that resolves to `{ url, key? }`. A custom CAPTCHA adapter supplies `fetch` and
can also implement `preload()` and `destroy()`.

Pass the configuration with `<FeedbackForm {...config} />` in React or
`<FeedbackForm v-bind="config" />` in Vue. Either framework can also supply a
custom trigger for floating and modal forms. The `icon` option applies to the
built-in trigger.

**React**

```tsx
import { useState } from "react";
import { FeedbackForm } from "@singnet/feedback-form/react";
import "@singnet/feedback-form/styles.css";
import { createFeedbackConfig } from "./feedback-config";

export default function App() {
  const [config] = useState(createFeedbackConfig);

  return (
    <FeedbackForm
      {...config}
      renderTrigger={({ open }) => (
        <button type="button" onClick={open}>
          Send feedback
        </button>
      )}
    />
  );
}
```

**Vue**

```vue
<script setup lang="ts">
import { FeedbackForm } from "@singnet/feedback-form/vue";
import "@singnet/feedback-form/styles.css";
import { createFeedbackConfig } from "./feedback-config";

const config = createFeedbackConfig();
</script>

<template>
  <FeedbackForm v-bind="config">
    <template #trigger="{ open }">
      <button type="button" @click="open">Send feedback</button>
    </template>
  </FeedbackForm>
</template>
```

## Development

Use **Node.js 24.x** with npm to install dependencies, build, test, run the demo, or create an archive. This is the repository's development version. An application consuming the built package uses its own Node.js toolchain.

Run these commands from the repository root.

```sh
node --version
npm ci
npm test
npm run demo
```

- `npm test` builds the library and runs the tests with mock network responses.
- `npm run demo` starts the local Vite server. Open the loopback URL printed in the terminal. The demo defaults to the Mock backend and can switch between React and Vue.
- `npm run build` writes the library to `dist/`.
- `npm run demo:build` writes the static demo to `demo/build/`.
- `npm pack` builds the library and creates the installable archive.

### Optional Live API demo

The [environment template](demo/.env.example) contains the settings for the **Live API** backend. From the repository root, copy it to `demo/.env`.

```sh
cp demo/.env.example demo/.env
```

In PowerShell, use `Copy-Item demo/.env.example demo/.env`. Set `DEMO_FEEDBACK_ENDPOINT` and `DEMO_FEEDBACK_SOURCE` to send feedback. Attachments and CAPTCHA are optional and turn on independently when all fields in their group are set.

- `DEMO_FEEDBACK_ENDPOINT` is the full HTTPS message URL, including its path. `DEMO_FEEDBACK_SOURCE` is the source identifier your API expects.
- **Optional attachments.** `DEMO_FILES_BASE_URL` is the HTTPS file service base URL. `DEMO_ATTACHMENTS_FOLDER` is the folder used for upload keys. `DEMO_FILES_AUTH_TOKEN` is the complete `Authorization` header value expected by the file service, including a scheme such as `Bearer` if required. The Vite server reads it from the local file and uses it to request signed upload URLs.
- **Optional CAPTCHA.** `DEMO_CAPTCHA_API_KEY` and `DEMO_CAPTCHA_SCRIPT_URL` are the AWS WAF client integration key and HTTPS script URL. Configure the key and your services to allow the demo origin printed by Vite.

Run `npm run demo` and select **Live API**. This mode sends feedback to the configured endpoint. Use the switches to turn configured integrations on or off. When enabled, attachments upload on selection and CAPTCHA runs before submission. Vite reads the file again each time you enter Live API mode, so you can switch to Mock and back after editing it. The static demo uses Mock mode because it has no local Live API configuration service.
