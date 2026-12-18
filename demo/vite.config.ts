import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { LiveApiSettings } from "./live-api";

import {
  LIVE_API_BASE_PATH,
  LIVE_API_CONFIG_PATH,
  LIVE_API_DEMO_HEADER,
  LIVE_API_DEMO_HEADER_VALUE,
} from "./live-api-protocol";
import {
  S3_KEY_PARAMETER,
  S3_UPLOAD_PATH,
  s3FileUrl,
} from "../src/upload/urls";

const HTTPS_PROTOCOL = "https:";
const LOCAL_REQUEST_ORIGIN = "http://localhost";
const MISSING_CONFIG_MESSAGE = "Missing configuration";
const INVALID_URL_MESSAGE = "Invalid URL";
const LIVE_API_UPLOAD_TIMEOUT_MS = 15_000;
const HTTP_STATUS = {
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  badGateway: 502,
  serviceUnavailable: 503,
} as const;

const root = fileURLToPath(new URL("../", import.meta.url));
const demoEnv = new URL("./.env", import.meta.url);

function liveApiSettings() {
  const env = parseEnv(readFileSync(demoEnv, "utf8"));

  function required(name: string) {
    const value = env[name]?.trim();

    if (!value) {
      throw Error(MISSING_CONFIG_MESSAGE);
    }

    return value;
  }

  function secureUrl(value: string) {
    const url = new URL(value);

    if (url.protocol !== HTTPS_PROTOCOL || url.username || url.password) {
      throw Error(INVALID_URL_MESSAGE);
    }

    return url.href;
  }

  const publicConfig: LiveApiSettings = {
    endpoint: secureUrl(required("DEMO_FEEDBACK_ENDPOINT")),
    source: required("DEMO_FEEDBACK_SOURCE"),
  };
  const filesUrl = env.DEMO_FILES_BASE_URL?.trim();
  const folder = env.DEMO_ATTACHMENTS_FOLDER?.trim();
  const authorization = env.DEMO_FILES_AUTH_TOKEN?.trim();
  const apiKey = env.DEMO_CAPTCHA_API_KEY?.trim();
  const jsApiUrl = env.DEMO_CAPTCHA_SCRIPT_URL?.trim();

  if (filesUrl && folder && authorization) {
    publicConfig.attachments = {
      filesUrl: secureUrl(filesUrl).replace(/\/$/, ""),
      folder,
    };
  }

  if (apiKey && jsApiUrl) {
    publicConfig.captcha = { apiKey, jsApiUrl: secureUrl(jsApiUrl) };
  }

  return { publicConfig, authorization };
}

export default defineConfig({
  server: { fs: { allow: [root] } },
  plugins: [
    {
      name: "live-api-local",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use(LIVE_API_BASE_PATH, async (req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");

          const fail = (status: number) => {
            res.statusCode = status;
            res.end("{}");
          };

          if (
            req.method !== "GET" ||
            req.headers["sec-fetch-site"] !== "same-origin" ||
            req.headers[LIVE_API_DEMO_HEADER] !== LIVE_API_DEMO_HEADER_VALUE ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
              req.socket.remoteAddress ?? "",
            )
          ) {
            return fail(HTTP_STATUS.forbidden);
          }

          let settings;

          try {
            settings = liveApiSettings();
          } catch {
            return fail(HTTP_STATUS.serviceUnavailable);
          }

          const { publicConfig, authorization } = settings;
          const request = new URL(req.url ?? "/", LOCAL_REQUEST_ORIGIN);

          if (request.pathname === LIVE_API_CONFIG_PATH) {
            return res.end(JSON.stringify(publicConfig));
          }

          const { attachments } = publicConfig;

          if (
            request.pathname !== S3_UPLOAD_PATH ||
            !attachments ||
            !authorization
          ) {
            return fail(HTTP_STATUS.notFound);
          }

          const key = request.searchParams.get(S3_KEY_PARAMETER);

          if (
            !key?.startsWith(attachments.folder + "/") ||
            key.includes("../")
          ) {
            return fail(HTTP_STATUS.badRequest);
          }

          try {
            const result = await fetch(
              s3FileUrl(attachments.filesUrl, S3_UPLOAD_PATH, key),
              {
                headers: { Authorization: authorization },
                redirect: "error",
                signal: AbortSignal.timeout(LIVE_API_UPLOAD_TIMEOUT_MS),
              },
            );

            if (!result.ok) {
              return fail(HTTP_STATUS.badGateway);
            }

            const { uploadURL } = await result.json();

            if (new URL(uploadURL).protocol !== HTTPS_PROTOCOL) {
              return fail(HTTP_STATUS.badGateway);
            }

            res.end(JSON.stringify({ uploadURL }));
          } catch {
            fail(HTTP_STATUS.badGateway);
          }
        });
      },
    },
  ],
});
