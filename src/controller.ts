import {
  defaults,
  sendMessage,
  type FeedbackConfig,
  type FeedbackError,
  type Fields,
} from "./core.js";
import { CAPTCHA_ERROR_NAME } from "./captcha/error.js";
import { FEEDBACK_CATEGORIES } from "./feedback-categories.js";
import { UploadQueue, withTimeout } from "./operations.js";

const DEFAULT_SUCCESS_TIMEOUT_MS = 5_000;
const DEFAULT_UPLOAD_TIMEOUT_MS = 60_000;
const DEFAULT_SUBMIT_TIMEOUT_MS = 180_000;
const TIMEOUT_CODE = "timeout";

function timedOut(job: AbortController) {
  return job.signal.reason?.name === "TimeoutError";
}

function acceptsFile(file: File, patterns: string[]) {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  return patterns.some((pattern) => {
    const rule = pattern.trim().toLowerCase();

    if (rule.startsWith(".")) {
      return name.endsWith(rule);
    }

    if (rule.endsWith("/*")) {
      return type.startsWith(rule.slice(0, -1));
    }

    return !!type && type === rule;
  });
}

const empty = (category: string): Fields => ({
  name: "",
  email: "",
  feedback: "",
  category,
});

interface Item {
  readonly id: number;
  file: File;
  url?: string;
  job?: AbortController;
  failed?: boolean;
}

export class Controller {
  fields: Fields;
  files: Item[] = [];
  private readonly uploads = new UploadQueue();
  private nextFileId = 0;
  opened = false;
  success = false;
  invalid = false;
  error = "";
  private timer?: ReturnType<typeof setTimeout>;
  private request?: AbortController;
  private listeners = new Set<() => void>();
  version = 0;
  snapshot = () => this.version;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  constructor(public config: FeedbackConfig) {
    this.fields = empty(this.categories[0].value);
  }

  get categories() {
    const labels = this.labels;
    const categories = this.config.categories?.length
      ? this.config.categories
      : FEEDBACK_CATEGORIES;

    return categories.map((category) => {
      if (typeof category !== "string") {
        return category;
      }

      const key = FEEDBACK_CATEGORIES.find((value) => value === category);
      return { value: category, label: key ? labels[key] : category };
    });
  }

  get selectedCategory() {
    const categories = this.categories;
    return (
      categories.find(({ value }) => value === this.fields.category)?.value ??
      categories[0].value
    );
  }

  get labels() {
    return { ...defaults, ...this.config.labels };
  }

  get validEmail() {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.fields.email);
  }

  get hasMessageLetter() {
    return /\p{L}/u.test(this.fields.feedback);
  }

  get canSubmit() {
    return (
      !this.blocked &&
      Boolean(this.fields.email.trim()) &&
      this.hasMessageLetter
    );
  }

  get busy() {
    return !!this.request;
  }

  get blocked() {
    return (
      this.busy ||
      this.config.disabled ||
      this.files.some((item) => item.job || item.failed)
    );
  }

  private notify() {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }

  private report(stage: FeedbackError["stage"], code: string, message: string) {
    this.error = message;
    this.notify();
    this.config.onError?.({ stage, code, message });
  }

  private resetSuccess() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.success = false;
  }

  private cancelUpload(item: Item) {
    const job = item.job;
    item.job = undefined;
    job?.abort();
  }

  async preloadCaptcha() {
    try {
      await this.config.captcha?.preload?.();
    } catch {
      // A failed preload must not block opening. The adapter retries on submit.
    }
  }

  open = () => {
    if (this.opened || this.config.disabled) {
      return;
    }

    this.opened = true;
    void this.preloadCaptcha();
    this.resetSuccess();
    this.notify();
    this.config.onOpen?.();
  };

  private abortRequest() {
    this.request?.abort();
    this.request = undefined;
    this.files.forEach((item) => this.cancelUpload(item));
  }

  cancel = () => {
    this.abortRequest();
    this.notify();
  };

  syncAttachments() {
    if (!this.config.attachments && this.files.length) {
      this.abortRequest();
      this.files = [];
      this.error = "";
      this.notify();
    }
  }

  close = () => {
    if (!this.opened) {
      return;
    }

    this.abortRequest();
    this.opened = false;
    this.notify();
    this.config.onClose?.();
  };

  change<FieldName extends keyof Fields>(
    key: FieldName,
    value: Fields[FieldName],
  ) {
    if (this.busy) {
      return;
    }

    if (key === "email" && value !== this.fields.email) {
      for (const item of this.files) {
        this.cancelUpload(item);
        item.url = undefined;
        item.failed = false;
      }
    }

    this.fields[key] = value;
    this.error = "";
    this.resetSuccess();
    this.notify();
  }

  add(files: File[]) {
    const options = this.config.attachments;

    if (!options || this.busy || !files.length) {
      return;
    }

    const labels = this.labels;

    if (options.uploadOn !== "submit" && !this.validEmail) {
      return this.report("validation", "email", labels.invalidEmail);
    }

    const all = [...this.files.map((item) => item.file), ...files];

    if (all.length > (options.maxFiles ?? Infinity)) {
      return this.report("validation", "count", labels.countError);
    }

    if (
      all.reduce((sum, file) => sum + file.size, 0) >
      (options.maxTotalSize ?? Infinity)
    ) {
      return this.report("validation", "total", labels.totalError);
    }

    const errors: string[] = [];

    for (const file of files) {
      if (options.accept?.length && !acceptsFile(file, options.accept)) {
        errors.push(file.name + ": " + labels.typeError);
      }

      if (file.size > (options.maxFileSize ?? Infinity)) {
        errors.push(file.name + ": " + labels.sizeError);
      }
    }

    if (errors.length) {
      return this.report("validation", "file", errors.join(" "));
    }

    this.error = "";
    const items = files.map((file) => ({ id: this.nextFileId++, file }));
    this.files.push(...items);

    if (options.uploadOn !== "submit") {
      items.forEach((item) => void this.upload(item));
    }

    this.notify();
  }

  retry(id: number) {
    const item = this.files.find((file) => file.id === id);

    if (item?.failed && !this.busy) {
      void this.upload(item);
    }
  }

  remove(id: number) {
    const item = this.files.find((file) => file.id === id);

    if (!item || this.busy) {
      return;
    }

    this.cancelUpload(item);
    this.files = this.files.filter((file) => file !== item);
    this.error = "";
    this.notify();
  }

  private async upload(item: Item, options = this.config.attachments) {
    if (!options || item.job || item.url) {
      return;
    }

    if (!this.validEmail) {
      return this.report("validation", "email", this.labels.invalidEmail);
    }

    const job = new AbortController();
    item.job = job;
    item.failed = false;
    this.error = "";
    this.notify();

    try {
      const { uploader, uploadTimeoutMs = DEFAULT_UPLOAD_TIMEOUT_MS } = options;
      const email = this.fields.email;
      const result = await this.uploads.run(job.signal, () =>
        withTimeout(job, uploadTimeoutMs, () =>
          uploader.upload(item.file, { email, signal: job.signal }),
        ),
      );

      if (job.signal.aborted) {
        return;
      }

      if (!result.url) {
        throw Error("Missing file URL");
      }

      item.url = result.url;
    } catch {
      if (item.job !== job) {
        return;
      }

      item.failed = true;
      this.report(
        "upload",
        timedOut(job) ? TIMEOUT_CODE : "upload",
        this.labels.uploadError,
      );
    } finally {
      if (item.job === job) {
        item.job = undefined;
        this.notify();
      }
    }
  }

  async submit() {
    this.syncAttachments();

    if (this.blocked) {
      return;
    }

    const labels = this.labels;
    this.invalid = true;

    if (!this.fields.name.trim() || !this.hasMessageLetter) {
      return this.report("validation", "required", labels.required);
    }

    if (!this.validEmail) {
      return this.report("validation", "email", labels.invalidEmail);
    }

    this.invalid = false;
    this.error = "";
    this.resetSuccess();
    const job = new AbortController();
    const config = { ...this.config };
    const fields = { ...this.fields, category: this.selectedCategory };
    const files = [...this.files];
    this.request = job;
    this.notify();

    try {
      await Promise.all(
        files.map((file) => this.upload(file, config.attachments)),
      );

      if (job.signal.aborted || files.some((item) => !item.url)) {
        return;
      }

      const urls = files.map((item) => item.url!);
      await withTimeout(
        job,
        config.submitTimeoutMs ?? DEFAULT_SUBMIT_TIMEOUT_MS,
        () => sendMessage(config, fields, urls, job.signal),
      );

      if (job.signal.aborted) {
        return;
      }
    } catch (err) {
      if (this.request !== job) {
        return;
      }

      if (timedOut(job)) {
        this.report("submit", TIMEOUT_CODE, labels.timeout);
      } else if (!job.signal.aborted) {
        const captcha = err instanceof Error && err.name === CAPTCHA_ERROR_NAME;
        this.report(
          captcha ? "captcha" : "submit",
          captcha ? "captcha" : "request",
          captcha ? labels.captchaError : labels.error,
        );
      }

      return;
    } finally {
      if (this.request === job) {
        this.request = undefined;
        this.notify();
      }
    }

    this.fields = empty(this.categories[0].value);
    this.files = [];
    this.success = true;

    this.timer = setTimeout(() => {
      this.resetSuccess();
      this.notify();
    }, config.successTimeout ?? DEFAULT_SUCCESS_TIMEOUT_MS);

    if (config.closeOnSuccess !== false) {
      this.close();
    }

    this.notify();
    config.onSuccess?.();
  }

  dispose = () => {
    this.listeners.clear();
    this.resetSuccess();
    this.abortRequest();
    this.files = [];
    this.fields = empty(this.categories[0].value);
    this.config.captcha?.destroy?.();
  };
}
