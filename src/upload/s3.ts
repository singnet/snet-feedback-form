import type { FileUploader } from "../core.js";

import { S3_UPLOAD_PATH, S3_DOWNLOAD_PATH, s3FileUrl } from "./urls.js";

const MISSING_CONFIG_MESSAGE = "Missing upload configuration";
const UPLOAD_URL_REQUEST_FAILED_MESSAGE = "Upload URL request failed";
const MISSING_UPLOAD_URL_MESSAGE = "Missing upload URL";
const UPLOAD_FAILED_MESSAGE = "File upload failed";

interface Options {
  baseUrl: string;
  folder: string;
  getHeaders: () => HeadersInit | Promise<HeadersInit>;
}

export function createS3Uploader({
  baseUrl,
  folder,
  getHeaders,
}: Options): FileUploader {
  let last = 0;
  return {
    async upload(file, { email, signal }) {
      if (!email || !baseUrl) {
        throw Error(MISSING_CONFIG_MESSAGE);
      }

      last = Math.max(last + 1, Date.now());
      const key =
        (folder ? folder + "/" : "") + last + "_" + email + "_" + file.name;
      const base = baseUrl.replace(/\/$/, "");
      const link = await fetch(s3FileUrl(base, S3_UPLOAD_PATH, key), {
        headers: await getHeaders(),
        signal,
      });

      if (!link.ok) {
        throw Error(UPLOAD_URL_REQUEST_FAILED_MESSAGE);
      }

      const { uploadURL } = await link.json();

      if (typeof uploadURL !== "string" || !uploadURL) {
        throw Error(MISSING_UPLOAD_URL_MESSAGE);
      }

      const result = await fetch(uploadURL, {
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
