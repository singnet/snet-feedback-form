import type { FileUploader } from "../core.js";

import { S3_UPLOAD_PATH, S3_DOWNLOAD_PATH, s3FileUrl } from "./urls.js";

const MISSING_CONFIG_MESSAGE = "Missing upload configuration";
const UPLOAD_URL_REQUEST_FAILED_MESSAGE = "Upload URL request failed";
const MISSING_UPLOAD_URL_MESSAGE = "Missing upload URL";
const UPLOAD_FAILED_MESSAGE = "File upload failed";

const UNTRUSTED_URL_MESSAGE = "Untrusted upload URL";
const HTTPS_PROTOCOL = "https:";

function secureUrl(value: string) {
  const url = new URL(value);

  if (
    !/^https:\/\//i.test(value) ||
    url.protocol !== HTTPS_PROTOCOL ||
    url.username ||
    url.password
  ) {
    throw Error(UNTRUSTED_URL_MESSAGE);
  }

  return url;
}

interface Options {
  allowedUploadOrigins?: readonly string[];
  baseUrl: string;
  folder: string;
  getHeaders: () => HeadersInit | Promise<HeadersInit>;
}

export function createS3Uploader({
  baseUrl,
  folder,
  getHeaders,
  allowedUploadOrigins,
}: Options): FileUploader {
  const origins = allowedUploadOrigins && new Set(allowedUploadOrigins);

  return {
    async upload(file, { signal }) {
      if (!baseUrl) {
        throw Error(MISSING_CONFIG_MESSAGE);
      }

      // Resolve local proxy paths against the page origin, independent of the document base.
      let base = baseUrl.replace(/\/$/, "");
      if (baseUrl.startsWith("/")) {
        const url = new URL(baseUrl, location.origin);
        if (url.origin !== location.origin) {
          throw Error(UNTRUSTED_URL_MESSAGE);
        }

        base = url.href.replace(/\/$/, "");
      } else {
        secureUrl(baseUrl);
      }

      const prefix = folder ? folder + "/" : "";
      const key = `${prefix}${Date.now()}-${crypto.randomUUID()}_${file.name}`;

      const link = await fetch(s3FileUrl(base, S3_UPLOAD_PATH, key), {
        headers: await getHeaders(),
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal,
      });

      if (!link.ok) {
        throw Error(UPLOAD_URL_REQUEST_FAILED_MESSAGE);
      }

      const { uploadURL } = await link.json();

      if (typeof uploadURL !== "string" || !uploadURL) {
        throw Error(MISSING_UPLOAD_URL_MESSAGE);
      }

      const destination = secureUrl(uploadURL);

      if (origins && !origins.has(destination.origin)) {
        throw Error(UNTRUSTED_URL_MESSAGE);
      }

      const result = await fetch(uploadURL, {
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        method: "PUT",
        body: file,
        signal,
      });

      if (!result.ok) {
        throw Error(UPLOAD_FAILED_MESSAGE);
      }

      return { url: s3FileUrl(base, S3_DOWNLOAD_PATH, key), key };
    },
  };
}
