export { FEEDBACK_CATEGORIES } from "./feedback-categories.js";

const JSON_MEDIA_TYPE = "application/json";
const JSON_CONTENT_TYPE = "application/json;charset=UTF-8";
const MISSING_CONFIG_MESSAGE = "Missing feedback configuration";
const REQUEST_FAILED_MESSAGE = "Request failed";
const FEEDBACK_REJECTED_MESSAGE = "Feedback rejected";

export interface FileUploader {
  upload(
    file: File,
    context: { email: string; signal: AbortSignal },
  ): Promise<{ url: string; key?: string }>;
}

export interface AttachmentConfig {
  uploader: FileUploader;
  accept?: string[];
  maxFileSize?: number;
  maxTotalSize?: number;
  maxFiles?: number;
  uploadTimeoutMs?: number;
  uploadOn?: "select" | "submit";
}

export interface CaptchaAdapter {
  preload?(): void | Promise<void>;
  fetch: typeof fetch;
  destroy?(): void;
}

export interface FeedbackError {
  stage: "upload" | "validation" | "captcha" | "submit";
  code: string;
  message: string;
}

export interface Fields {
  name: string;
  email: string;
  category: string;
  feedback: string;
}

export type FeedbackTransport = (
  data: Fields & { attachmentUrls: string[] },
  context: { fetch: typeof fetch; signal: AbortSignal },
) => Promise<void>;

export const defaults = {
  title: "Feedback form",
  open: "Send feedback",
  close: "Close",
  category: "Support category",
  question: "Question",
  bug: "Bug",
  feedback: "Feedback",
  name: "Name",
  email: "Email",
  message: "Your text",
  namePlaceholder: "Enter your name",
  emailPlaceholder: "Enter your email",
  messagePlaceholder: "Enter your text",
  drop: "Drop files here or",
  upload: "browse files",
  remove: "Remove",
  retry: "Retry",
  uploading: "Uploading…",
  ready: "Uploaded",
  pending: "Selected",
  submit: "Submit",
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
};

export type FeedbackLabels = typeof defaults;

export type FeedbackCategory = string | { value: string; label: string };

export interface FeedbackOptions {
  categories?: readonly FeedbackCategory[];
  attachments?: AttachmentConfig;
  captcha?: CaptchaAdapter;
  variant?: "inline" | "floating" | "modal";
  position?: "bottom-left" | "bottom-right";
  theme?: "light" | "dark" | "auto";
  className?: string;
  icon?: string;
  labels?: Partial<FeedbackLabels>;
  disabled?: boolean;
  successTimeout?: number;
  submitTimeoutMs?: number;
  closeOnSuccess?: boolean;
  onOpen?(): void;
  onClose?(): void;
  onSuccess?(): void;
  onError?(error: FeedbackError): void;
}

export type FeedbackConfig = FeedbackOptions &
  (
    | { endpoint: string; source: string; transport?: never }
    | { transport: FeedbackTransport; endpoint?: never; source?: never }
  );

export async function sendMessage(
  config: FeedbackConfig,
  fields: Fields,
  attachmentUrls: string[],
  signal: AbortSignal,
) {
  const request = config.captcha
    ? config.captcha.fetch.bind(config.captcha)
    : globalThis.fetch.bind(globalThis);

  if (config.transport) {
    return config.transport(
      { ...fields, attachmentUrls },
      { fetch: request, signal },
    );
  }

  if (!config.endpoint || !config.source) {
    throw Error(MISSING_CONFIG_MESSAGE);
  }

  const result = await request(config.endpoint, {
    method: "POST",
    signal,
    headers: {
      Accept: JSON_MEDIA_TYPE,
      "Content-Type": JSON_CONTENT_TYPE,
    },
    body: JSON.stringify({
      source: config.source,
      name: fields.name,
      email: fields.email,
      address: "",
      phone_no: "",
      message_type: fields.category,
      subject: "",
      message: fields.feedback,
      attachment_details: {},
      ...(config.attachments ? { attachment_urls: attachmentUrls } : {}),
    }),
  });

  if (!result.ok) {
    throw Error(REQUEST_FAILED_MESSAGE);
  }

  const body = await result.text();

  if (body.trim() && JSON.parse(body)?.status === "failed") {
    throw Error(FEEDBACK_REJECTED_MESSAGE);
  }
}
