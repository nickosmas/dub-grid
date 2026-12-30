import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";
import { assertCredentialsConfigured, BASE_URL, TEST_EMAILS, TEST_PASSWORD } from "./config.js";

/**
 * Many people opening the phone app at once, as at a shift change.
 *
 * One iteration is one cold open: bootstrap, then the reads Home starts from
 * its answer (`prefetchHomeQueries`), then the weeks either side 1.5 seconds
 * later (`usePrefetchAdjacentHomeWeeks`). Keep it in step with those two.
 *
 * Run it with `k6 run load-tests/phone-open.js`.
 *
 * RATE is opens per second, held for DURATION. Opens keep arriving when the
 * server falls behind, as people do, so a queue shows as time and failures.
 * BURST instead opens that many phones in the same second, once.
 */
const BURST = Number(__ENV.BURST || "0");
const RATE = Number(__ENV.RATE || "1");
const DURATION = __ENV.DURATION || "30s";
/** Calm Haven in the seed; any organization the accounts belong to. */
const ORG_SLUG = __ENV.TEST_ORG_SLUG || "calmhaven";
const MOBILE_TIMEOUT = "20s";

const homeReady = new Trend("home_ready", true);
const failedOpens = new Counter("failed_opens");

export const options = {
  scenarios: {
    opens: BURST
      ? { executor: "per-vu-iterations", vus: BURST, iterations: 1 }
      : {
          executor: "constant-arrival-rate",
          rate: Math.round(RATE * 60),
          timeUnit: "1m",
          duration: DURATION,
          preAllocatedVUs: Math.max(5, Math.ceil(RATE * 5)),
          maxVUs: Math.max(20, Math.ceil(RATE * 60)),
        },
  },
  thresholds: {
    home_ready: ["p(95)<3000"],
    http_req_failed: ["rate<0.01"],
    dropped_iterations: ["count<1"],
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
};

export function setup() {
  assertCredentialsConfigured();
  return TEST_EMAILS.map((email) => {
    const res = http.post(
      `${BASE_URL}/api/mobile/v1/auth/login`,
      JSON.stringify({ orgSlug: ORG_SLUG, email, password: TEST_PASSWORD }),
      { headers: { "Content-Type": "application/json" } },
    );
    const token = res.json("session.accessToken");
    if (!token) throw new Error(`Sign-in failed for a test account (${res.status}).`);
    return token;
  });
}

function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function get(path, range) {
  const query = range ? `?startDate=${range[0]}&endDate=${range[1]}` : "";
  return ["GET", `${BASE_URL}/api/mobile/v1/${path}${query}`];
}

function send(requests, token) {
  const params = {
    headers: { Authorization: `Bearer ${token}` },
    timeout: MOBILE_TIMEOUT,
  };
  const responses = http.batch(
    requests.map(([method, url]) => ({
      method,
      url,
      params: { ...params, tags: { name: url.split("?")[0].replace(BASE_URL, "") } },
    })),
  );
  return responses.every((res) => check(res, { "answers 200": (r) => r.status === 200 }));
}

function homeReads(week, isManager) {
  return [
    get("me/schedule", week),
    get("org/schedule", week),
    get("shift-requests", week),
    ...(isManager ? [get("dashboard", week)] : []),
  ];
}

export default function phoneOpen(tokens) {
  const token = tokens[(__VU + __ITER) % tokens.length];
  const startedAt = Date.now();
  const bootstrap = http.get(`${BASE_URL}/api/mobile/v1/bootstrap`, {
    headers: { Authorization: `Bearer ${token}` },
    timeout: MOBILE_TIMEOUT,
  });
  if (!check(bootstrap, { "bootstrap answers 200": (r) => r.status === 200 })) {
    failedOpens.add(1);
    return;
  }
  const isManager = bootstrap.json("effectiveRole") !== "user";
  const today = new Date().toISOString().slice(0, 10);
  const sunday = addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
  const week = [sunday, addDays(sunday, 6)];

  const ok = send(
    [
      ...homeReads(week, isManager),
      get("me/schedule-changes"),
      get("me/schedule", [addDays(today, -1), addDays(today, 29)]),
    ],
    token,
  );
  if (!ok) {
    failedOpens.add(1);
    return;
  }
  homeReady.add(Date.now() - startedAt);

  if (__ENV.NEIGHBOURS === "0") return;
  sleep(1.5);
  send(
    [-7, 7].flatMap((days) =>
      homeReads(
        week.map((date) => addDays(date, days)),
        false,
      ),
    ),
    token,
  );
}
