export const S3_UPLOAD_PATH = "/upload";

export const S3_DOWNLOAD_PATH = "/download";

export const S3_KEY_PARAMETER = "key";

export function s3FileUrl(
  base: string,
  path: typeof S3_UPLOAD_PATH | typeof S3_DOWNLOAD_PATH,
  key: string,
) {
  return base + path + "?" + S3_KEY_PARAMETER + "=" + encodeURIComponent(key);
}
