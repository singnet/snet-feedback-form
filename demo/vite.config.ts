import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import {
  PUBLISHER_BASE_PATH,
  PUBLISHER_CONFIG_PATH,
  PUBLISHER_DEMO_HEADER,
  PUBLISHER_DEMO_HEADER_VALUE,
} from "./publisher-protocol";
import {
  S3_KEY_PARAMETER,
  S3_UPLOAD_PATH,
  s3FileUrl,
} from "../src/upload/urls";

const FEEDBACK_MESSAGE_PATH = "/user/message";
const ENV_PREFIX = "REACT_APP_";
const HTTPS_PROTOCOL = "https:";
const LOCAL_REQUEST_ORIGIN = "http://localhost";
const MISSING_CONFIG_MESSAGE = "Missing configuration";
const INVALID_URL_MESSAGE = "Invalid URL";
const PUBLISHER_UPLOAD_TIMEOUT_MS = 15_000;
const HTTP_STATUS = {
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  badGateway: 502,
  serviceUnavailable: 503,
} as const;

const root = fileURLToPath(new URL("../", import.meta.url));
const defaultEnv = fileURLToPath(
  new URL("../../snet-publisher-dapp/.env", import.meta.url),
);

function publisherSettings() {
  const env = parseEnv(
    readFileSync(process.env.PUBLISHER_ENV_FILE || defaultEnv, "utf8"),
  );

  function required(name: string) {
    const value = env[ENV_PREFIX + name]?.trim();

    if (!value) {
      throw Error(MISSING_CONFIG_MESSAGE);
    }

    return value;
  }

  function secureUrl(name: string) {
    const url = new URL(required(name));

    if (url.protocol !== HTTPS_PROTOCOL || url.username || url.password) {
      throw Error(INVALID_URL_MESSAGE);
    }

    return url.href.replace(/\/$/, "");
  }

  const endpoint = secureUrl("FEEDBACK_ENDPOINT");
  return {
    publicConfig: {
      endpoint: endpoint.endsWith(FEEDBACK_MESSAGE_PATH)
        ? endpoint
        : endpoint + FEEDBACK_MESSAGE_PATH,
      filesUrl: secureUrl("FEEDBACK_BASE_URL"),
      folder: required("FEEDBACK_ATTACHMENTS_FOLDER"),
      apiKey: required("CAPTCHA_TOKEN"),
      jsApiUrl: secureUrl("JSAPI_URL"),
    },
    authorization: required("FEEDBACK_AUTH_TOKEN"),
  };
}

export default defineConfig({
  server: { fs: { allow: [root] } },
  plugins: [
    {
      name: "publisher-local",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use(PUBLISHER_BASE_PATH, async (req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");

          const fail = (status: number) => {
            res.statusCode = status;
            res.end("{}");
          };

          if (
            req.method !== "GET" ||
            req.headers["sec-fetch-site"] !== "same-origin" ||
            req.headers[PUBLISHER_DEMO_HEADER] !==
              PUBLISHER_DEMO_HEADER_VALUE ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
              req.socket.remoteAddress ?? "",
            )
          ) {
            return fail(HTTP_STATUS.forbidden);
          }

          let settings;

          try {
            settings = publisherSettings();
          } catch {
            return fail(HTTP_STATUS.serviceUnavailable);
          }

          const { publicConfig, authorization } = settings;
          const request = new URL(req.url ?? "/", LOCAL_REQUEST_ORIGIN);

          if (request.pathname === PUBLISHER_CONFIG_PATH) {
            return res.end(JSON.stringify(publicConfig));
          }

          if (request.pathname !== S3_UPLOAD_PATH) {
            return fail(HTTP_STATUS.notFound);
          }

          const key = request.searchParams.get(S3_KEY_PARAMETER);

          if (
            !key?.startsWith(publicConfig.folder + "/") ||
            key.includes("../")
          ) {
            return fail(HTTP_STATUS.badRequest);
          }

          try {
            const result = await fetch(
              s3FileUrl(publicConfig.filesUrl, S3_UPLOAD_PATH, key),
              {
                headers: { Authorization: authorization },
                redirect: "error",
                signal: AbortSignal.timeout(PUBLISHER_UPLOAD_TIMEOUT_MS),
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
