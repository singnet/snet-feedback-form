import type { FeedbackConfig } from "../src/core";
import { createS3Uploader } from "../src/upload/s3";
import { createAwsWafCaptcha } from "../src/captcha/aws-waf";

import {
  PUBLISHER_BASE_PATH,
  PUBLISHER_CONFIG_PATH,
  PUBLISHER_DEMO_HEADER,
  PUBLISHER_DEMO_HEADER_VALUE,
} from "./publisher-protocol";
import { S3_DOWNLOAD_PATH, s3FileUrl } from "../src/upload/urls";

const PUBLISHER_SOURCE = "PUBLISHER_PORTAL";
const PUBLISHER_UNAVAILABLE_MESSAGE = "Publisher unavailable";
const INCOMPLETE_CONFIG_MESSAGE = "Incomplete configuration";
const MISSING_ATTACHMENT_KEY_MESSAGE = "Missing attachment key";

export const MAX_DEMO_FILE_SIZE_BYTES = 5 * 1_024 ** 2;

export const DEMO_ATTACHMENT_TYPES = ["image/png", "image/jpeg"] as const;

const headers = { [PUBLISHER_DEMO_HEADER]: PUBLISHER_DEMO_HEADER_VALUE };

export interface PublisherSettings {
  endpoint: string;
  filesUrl: string;
  folder: string;
  apiKey: string;
  jsApiUrl: string;
}

export async function loadPublisher(): Promise<PublisherSettings> {
  const response = await fetch(PUBLISHER_BASE_PATH + PUBLISHER_CONFIG_PATH, {
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    throw Error(PUBLISHER_UNAVAILABLE_MESSAGE);
  }

  const settings = await response.json();

  if (
    !settings.endpoint ||
    !settings.filesUrl ||
    !settings.folder ||
    !settings.apiKey ||
    !settings.jsApiUrl
  ) {
    throw Error(INCOMPLETE_CONFIG_MESSAGE);
  }

  return settings;
}

export function publisherConfig(settings: PublisherSettings): FeedbackConfig {
  // Only the signing request goes through Vite. S3 and support need public URLs.
  const uploader = createS3Uploader({
    baseUrl: PUBLISHER_BASE_PATH,
    folder: settings.folder,
    getHeaders: () => headers,
  });
  return {
    source: PUBLISHER_SOURCE,
    endpoint: settings.endpoint,
    captcha: createAwsWafCaptcha(settings),
    attachments: {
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
    },
  };
}
