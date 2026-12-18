import type { AttachmentConfig, FeedbackConfig } from "../src/core";
import { createS3Uploader } from "../src/upload/s3";
import { createAwsWafCaptcha } from "../src/captcha/aws-waf";

import {
  LIVE_API_BASE_PATH,
  LIVE_API_CONFIG_PATH,
  LIVE_API_DEMO_HEADER,
  LIVE_API_DEMO_HEADER_VALUE,
} from "./live-api-protocol";
import { S3_DOWNLOAD_PATH, s3FileUrl } from "../src/upload/urls";

const LIVE_API_UNAVAILABLE_MESSAGE = "Live API unavailable";
const INCOMPLETE_CONFIG_MESSAGE = "Incomplete configuration";
const MISSING_ATTACHMENT_KEY_MESSAGE = "Missing attachment key";

export const MAX_DEMO_FILE_SIZE_BYTES = 5 * 1_024 ** 2;

export const DEMO_ATTACHMENT_TYPES = ["image/png", "image/jpeg"] as const;

const headers = { [LIVE_API_DEMO_HEADER]: LIVE_API_DEMO_HEADER_VALUE };

export interface LiveApiSettings {
  endpoint: string;
  source: string;
  attachments?: { filesUrl: string; folder: string };
  captcha?: { apiKey: string; jsApiUrl: string };
}

export async function loadLiveApi(): Promise<LiveApiSettings> {
  const response = await fetch(LIVE_API_BASE_PATH + LIVE_API_CONFIG_PATH, {
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    console.log(response);
    throw Error(LIVE_API_UNAVAILABLE_MESSAGE);
  }

  const settings = await response.json();

  if (!settings?.endpoint || !settings.source) {
    throw Error(INCOMPLETE_CONFIG_MESSAGE);
  }

  return settings;
}

function liveApiAttachments(
  settings: NonNullable<LiveApiSettings["attachments"]>,
): AttachmentConfig {
  // Vite proxies signed URL requests. The browser uses the public service URLs.
  const uploader = createS3Uploader({
    baseUrl: LIVE_API_BASE_PATH,
    folder: settings.folder,
    getHeaders: () => headers,
  });

  return {
    accept: [...DEMO_ATTACHMENT_TYPES],
    maxFileSize: MAX_DEMO_FILE_SIZE_BYTES,
    uploadOn: "select",
    uploader: {
      async upload(file, context) {
        const { key } = await uploader.upload(file, context);

        if (!key) {
          throw Error(MISSING_ATTACHMENT_KEY_MESSAGE);
        }

        return {
          key,
          url: s3FileUrl(settings.filesUrl, S3_DOWNLOAD_PATH, key),
        };
      },
    },
  };
}

export function liveApiConfig(settings: LiveApiSettings): FeedbackConfig {
  const { endpoint, source, attachments, captcha } = settings;

  return {
    endpoint,
    source,
    attachments: attachments ? liveApiAttachments(attachments) : undefined,
    captcha: captcha ? createAwsWafCaptcha(captcha) : undefined,
  };
}
