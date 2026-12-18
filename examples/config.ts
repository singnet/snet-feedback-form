import type { FeedbackConfig } from "@snet/feedback-form/core";
import { createAwsWafCaptcha } from "@snet/feedback-form/captcha/aws-waf";
import { createS3Uploader } from "@snet/feedback-form/upload/s3";

const PUBLISHER_SOURCE = "PUBLISHER_PORTAL";

const MAX_ATTACHMENT_FILE_SIZE_BYTES = 5 * 1_024 ** 2;

export function publisher(options: {
  endpoint: string;
  filesUrl: string;
  folder: string;
  apiKey: string;
  jsApiUrl: string;
  getHeaders: () => Promise<HeadersInit>;
}): FeedbackConfig {
  return {
    endpoint: options.endpoint,
    source: PUBLISHER_SOURCE,
    captcha: createAwsWafCaptcha(options),
    attachments: {
      accept: ["image/jpeg", "image/png"],
      maxFileSize: MAX_ATTACHMENT_FILE_SIZE_BYTES,
      uploadOn: "select",
      uploader: createS3Uploader({
        baseUrl: options.filesUrl,
        folder: options.folder,
        getHeaders: options.getHeaders,
      }),
    },
  };
}
