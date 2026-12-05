import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isAuthorizedCronRequest } from "./cron-auth.ts";

const handlerSource = readFileSync(
  new URL("../cron-expire-subscriptions.ts", import.meta.url),
  "utf8",
);

const production = { cronSecret: "s3cret-value-for-tests", isDevelopment: false };

test("cron requests carrying the configured secret are accepted", () => {
  for (const authorizationHeader of [
    "Bearer s3cret-value-for-tests",
    "bearer s3cret-value-for-tests",
  ]) {
    assert.equal(
      isAuthorizedCronRequest({ ...production, authorizationHeader }),
      true,
    );
  }
});

test("cron requests without the right secret are refused", () => {
  for (const authorizationHeader of [
    null,
    undefined,
    "",
    "Bearer ",
    "Bearer wrong",
    "Bearer s3cret-value-for-tests-and-more",
    "s3cret-value-for-tests",
    "Basic s3cret-value-for-tests",
  ]) {
    assert.equal(
      isAuthorizedCronRequest({ ...production, authorizationHeader }),
      false,
      `accepted ${JSON.stringify(authorizationHeader)}`,
    );
  }
});

test("a deployment without CRON_SECRET refuses every cron request", () => {
  for (const cronSecret of [undefined, null, ""]) {
    assert.equal(
      isAuthorizedCronRequest({
        cronSecret,
        authorizationHeader: "Bearer anything",
        isDevelopment: false,
      }),
      false,
    );
  }
});

test("local development can call the cron handler without a secret", () => {
  assert.equal(
    isAuthorizedCronRequest({
      cronSecret: undefined,
      authorizationHeader: null,
      isDevelopment: true,
    }),
    true,
  );
});

test("the expiry cron handler does not trust the x-vercel-cron header", () => {
  assert.match(handlerSource, /isAuthorizedCronRequest\(/);
  assert.doesNotMatch(handlerSource, /x-vercel-cron/);
});
