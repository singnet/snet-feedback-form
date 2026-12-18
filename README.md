# @snet/feedback-form

An embeddable feedback form for React and Vue, with optional file attachments and AWS WAF CAPTCHA. The package ships ESM, TypeScript declarations, and a stylesheet.

## Installation

The React adapter supports React 18 and 19. The Vue adapter supports Vue 3.5 and later Vue 3 releases. Use the adapter for your framework in an existing application with an ESM-aware bundler.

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
import { FeedbackForm } from "@snet/feedback-form/react";
import "@snet/feedback-form/styles.css";

export default function App() {
  return <FeedbackForm endpoint="/user/message" source="MY_REACT_APP" />;
}
```

### Vue

Render the form in a single-file component, such as `App.vue`.

```vue
<script setup lang="ts">
import { FeedbackForm } from "@snet/feedback-form/vue";
import "@snet/feedback-form/styles.css";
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

Use unique, nonempty values supported by your API. The built-in transport sends the value as `message_type`. A custom transport receives it as `data.category`. Built-in string keys use the form labels. Other strings are displayed as supplied. To extend the defaults, import `FEEDBACK_CATEGORIES` from `@snet/feedback-form/core` and spread it into your list.

### Optional integrations

- **Attachments.** Pass `attachments.uploader` or use `createS3Uploader` from `@snet/feedback-form/upload/s3`. Set `accept`, `maxFiles`, `maxFileSize`, and `maxTotalSize` as needed. Size limits are in bytes. Immediate uploads require a valid email. Set `uploadOn: "submit"` to defer uploads until submission.
- **CAPTCHA.** Pass `captcha` or create an AWS WAF adapter with `createAwsWafCaptcha({ apiKey, jsApiUrl })` from `@snet/feedback-form/captcha/aws-waf`. Opening a floating or modal form starts loading the AWS SDK and requesting a background token. Inline forms start on client mount. The interactive challenge appears on submission. The configured AWS WAF key must allow the application's domain. See the [Publisher integration example](examples/config.ts) for both adapters. Create the integration configuration once per mounted form and keep server secrets on the server.
- **Custom backend.** Supply `transport(data, { fetch, signal })` in place of `endpoint` and `source`. Use the supplied `fetch` and pass through `signal` so CAPTCHA and cancellation work. Reject the promise if submission fails.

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

### Optional Publisher demo

The dev server can use the sibling `../snet-publisher-dapp/.env` file or the file specified by the `PUBLISHER_ENV_FILE` environment variable. See [the demo configuration](demo/vite.config.ts) for the required variable names. Start the dev server and select **Publisher** to use the configured services. This mode uploads real files on selection and requires the API and AWS WAF configuration to allow the demo origin. The static demo uses Mock mode because it has no local Publisher configuration service.
