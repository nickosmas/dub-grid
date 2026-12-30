import { ORG_ID, organization, people } from "./willow-creek.mjs";

export const TIME_ZONE = "America/Los_Angeles";
/** When every picture is taken: Tuesday afternoon where the facility is. */
const NOW = new Date("2026-12-22T22:40:00Z");

/** Who the pictures are signed in as, and the account behind it from seed.ts. */
export const VIEWER = "Margaret Sullivan";
const ACCOUNT = { email: "marketing-demo@dubgrid.test", password: "password123" };

const SIGN_IN_ATTEMPTS = 3;

/** What the server says about the account, asked once and reused by every scene. */
const ACCOUNT_ANSWERS = [
  "/api/account/permissions",
  "/api/account/org-context",
  "/api/account/terms",
  "/api/account/mfa-status",
  `/api/billing?orgId=${ORG_ID}`,
];

const readAnswers = (paths) =>
  Promise.all(
    paths.map(async (path) => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      return [path.split("?")[0], await response.json()];
    }),
  );

/** The account's id, from the session the browser keeps in its cookies. */
function userIdOf({ cookies }) {
  const session = cookies
    .filter(({ name }) => /^sb-.*-auth-token(\.\d+)?$/.test(name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ value }) => decodeURIComponent(value))
    .join("")
    .replace(/^base64-/, "");
  return JSON.parse(Buffer.from(session, "base64url").toString()).user?.id ?? null;
}

async function trySignIn(browser, origin) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/login`, { timeout: 60_000 });
    // Until React takes the form over, it loses what is typed.
    await page.locator('[data-hydrated="true"] #auth-email').waitFor({ timeout: 60_000 });
    // The server's copy of the form can still be on the page beside the live one.
    await page.waitForFunction(() => document.querySelectorAll("#auth-email").length === 1);
    await page.locator("#auth-email").fill(ACCOUNT.email);
    await page.locator("#auth-password").fill(ACCOUNT.password);
    await page
      .getByRole("button", { name: /sign in/i })
      .first()
      .click();
    await page.waitForURL((url) => !url.pathname.includes("login"), {
      timeout: 30_000,
      waitUntil: "commit",
    });
    // A plain page of the same site, so nothing navigates away mid-question.
    await page.goto(`${origin}/api/health`);
    const answers = Object.fromEntries(await page.evaluate(readAnswers, ACCOUNT_ANSWERS));
    // The account menu wears the color its person has in the grid.
    answers["/api/account/permissions"].ownAvatarColor = people[VIEWER].avatarColor;
    // On a new database nobody has agreed to the terms, which would cover every page.
    answers["/api/account/terms"].acceptedCurrentTerms = true;
    const storageState = await context.storageState();
    return { storageState, answers, userId: userIdOf(storageState) };
  } finally {
    await context.close();
  }
}

/** Signs in to the local app once, for every scene to reuse. */
export async function signIn(browser, origin) {
  // A development server reloads the page when it first compiles the sign-in
  // route, which loses the first try.
  for (let attempt = 1; ; attempt++) {
    try {
      return await trySignIn(browser, origin);
    } catch (error) {
      const isUnreachable = error.message.includes("ERR_CONNECTION");
      if (attempt < SIGN_IN_ATTEMPTS && !isUnreachable) continue;
      throw new Error(
        `Couldn't sign in at ${origin}. Start the local database and \`npm run dev\` first (PORT says which port), and run \`npx tsx seed.ts\` if the marketing account is missing.\n${error.message}`,
      );
    }
  }
}

function defaultAnswers({ shifts, staff, needs, coverage }) {
  const [firstName, lastName] = VIEWER.split(" ");
  return {
    "/account/identity": { displayName: VIEWER, firstName, lastName },
    "/organization/employee-count": { employeeCount: Object.keys(people).length },
    "/organization/bootstrap": { ...organization, coverageRequirements: coverage },
    "/employees/manage:fetchEmployees": { employees: staff.map((name) => people[name]) },
    "/schedule/published-ranges": {
      ranges: [{ startDate: "2026-11-01", endDate: "2027-02-27" }],
    },
    "/schedule/manage:fetchShifts": () => ({ shifts: shifts() }),
    "/schedule/manage:fetchDayStaffingNeeds": { needs },
    "/schedule/manage:fetchCorrections": { corrections: [] },
    "/schedule/manage:fetchCalloffOpenShifts": { openShifts: [] },
    "/schedule/manage:fetchScheduleNotes": { notes: [] },
    "/schedule/manage:getScheduleLastViewed": { lastViewed: "2026-12-22T22:00:00Z" },
    "/schedule/requests:fetchShiftRequests": { requests: [] },
    "/schedule/request-results": { results: [], departed: [] },
    "/schedule/publish-history": { entries: [] },
    "/schedule/recurring:fetchRecurringShifts": { rows: [] },
    "/schedule/recurring:getRecurringDraft": { draft: null },
    "/schedule/recurring:fetchShiftPreferences": { preferences: [] },
    "/schedule/recurring:fetchJobPreferences": { preferences: [] },
    "/trial-welcome": { shouldShowWelcome: false, trialEndsAt: null, trialGraceDays: 3 },
    "/people/change-requests": { requests: [] },
    "/account/change-requests": { requests: [] },
    "/organizations/invitations": { invitations: [] },
    "/schedule/changes": { seenAt: NOW, entries: [] },
    "/schedule/actor-names": { names: {} },
    "editor-session": { ended: false, endedAt: null, sessions: [], otherSessions: 0 },
  };
}

function actionOf(request) {
  try {
    return JSON.parse(request.postData() ?? "{}").action ?? "";
  } catch {
    return "";
  }
}

const unanswered = new Set();

/**
 * Opens the app as the invented facility: every answer that shows in a picture
 * comes from `scene.answers` or the ones above, and nothing is ever written.
 */
export async function openScene(browser, { theme, width, height, session, scene }) {
  const context = await browser.newContext({
    viewport: { width, height },
    storageState: session.storageState,
    timezoneId: TIME_ZONE,
    colorScheme: theme,
  });
  // The session was saved with a theme of its own, and the cookie wins.
  for (const domain of ["localhost", "calmhaven.localhost"]) {
    await context.addCookies([{ name: "dg-theme", value: theme, domain, path: "/" }]);
  }
  await context.addInitScript((value) => localStorage.setItem("theme", value), theme);
  // Linux gives a scroll bar width of its own, which a Mac doesn't.
  await context.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("*{scrollbar-width:none!important;scrollbar-gutter:auto!important}");
    document.adoptedStyleSheets = [sheet];
  });

  const answers = Object.entries({
    "/api/onboarding": {
      completed: true,
      completedAt: NOW,
      tooltipToursCompleted: { "first-draft": NOW },
    },
    "/api/platform-messages": { messages: [] },
    ...session.answers,
    ...defaultAnswers({ shifts: () => ({}), staff: [], needs: [], coverage: [], ...scene }),
    ...scene.answers,
  }).reverse();
  await context.route("**/api/**", (route) => {
    const request = route.request();
    const key = `${new URL(request.url()).pathname}:${actionOf(request)}`;
    const answer = answers.find(([match]) => key.includes(match))?.[1];
    if (answer) {
      return route.fulfill({ json: answer instanceof Function ? answer(request) : answer });
    }
    if (key.endsWith("/notifications:") && request.method() === "GET") {
      return route.fulfill({ json: { unreadCount: 0 } });
    }
    if (request.method() === "GET") {
      if (!unanswered.has(key)) {
        console.warn(`  ${key} came from the database: give it an answer in web/session.mjs`);
      }
      unanswered.add(key);
      return route.continue();
    }
    return route.fulfill({ json: { success: true } });
  });
  await context.routeWebSocket(/realtime/, () => {});

  const page = await context.newPage();
  page.setDefaultNavigationTimeout(70_000);
  await page.clock.setFixedTime(NOW);
  return { context, page };
}

/** Clears whatever isn't the app's own screen, and stops it moving. */
export async function tidy(page) {
  await page.addStyleTag({
    content:
      "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
  });
  await page.mouse.move(0, 0);
  await page.evaluate(() => {
    document.activeElement?.blur();
    document
      .querySelectorAll("nextjs-portal,[data-sonner-toaster]")
      .forEach((element) => element.style.setProperty("display", "none", "important"));

    const buttons = [...document.querySelectorAll("button")];
    let consent = buttons.find((button) => button.textContent.includes("Essential only"));
    while (consent?.parentElement && getComputedStyle(consent).position !== "fixed") {
      consent = consent.parentElement;
    }
    if (consent) consent.style.display = "none";
    for (const button of buttons) {
      const label = button.textContent.trim();
      const isFloating = getComputedStyle(button).position === "fixed";
      const isScroller = !label && /scroll/i.test(button.getAttribute("aria-label") ?? "");
      const isMoreDays = innerWidth < 500 && label.startsWith("More days");
      if (isFloating || isScroller || isMoreDays) button.style.visibility = "hidden";
    }
  });
}
