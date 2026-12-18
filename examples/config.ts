import type { FeedbackConfig } from "@singnet/feedback-form/core";
import { createAwsWafCaptcha } from "@singnet/feedback-form/captcha/aws-waf";
import { createS3Uploader } from "@singnet/feedback-form/upload/s3";

const MAX_ATTACHMENT_FILE_SIZE_BYTES = 5 * 1_024 ** 2;

export function createFeedbackConfig(options: {
  endpoint: string;
  source: string;
  filesUrl: string;
  folder: string;
  apiKey: string;
  jsApiUrl: string;
  getHeaders: () => Promise<HeadersInit>;
}): FeedbackConfig {
  return {
    endpoint: options.endpoint,
    source: options.source,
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
