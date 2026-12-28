import { expect, test, type Locator, type Page } from "@playwright/test";
import { gridmasterMenu, loginAsQaGridmaster, QA_GRIDMASTER_ORIGIN } from "./helpers/auth";
import { collectUnexpectedRuntimeFailures } from "./helpers/role-variance";
import { holdRequests } from "./helpers/held-requests";

// 25d3: the /gridmaster route's states as a real gridmaster, who is the Owner
// and so sees every page. The manifest's entry (e2e/typography-route-manifest.ts)
// had browser evidence only for the super-admin redirect; this spec evidences
// the portal itself.

const LOADED = { timeout: 20_000 };

/** The page beside the menu, which names pages too. */
function contentOf(page: Page) {
  return page.getByLabel("Gridmaster content");
}

async function openPortal(page: Page) {
  await loginAsQaGridmaster(page);
  await page.goto(`${QA_GRIDMASTER_ORIGIN}/gridmaster`);
  await expect(page).not.toHaveURL(/\/(?:schedule|login)/);
  await expect(gridmasterMenu(page)).toBeVisible(LOADED);
}

/** Opens a page from the menu; each is a next/dynamic chunk, so the first open pays a load. */
async function openArea(page: Page, name: string, heading = name) {
  await gridmasterMenu(page).getByRole("button", { name, exact: true }).click();
  await expect(
    contentOf(page).getByRole("heading", { level: 1, name: heading, exact: true }),
  ).toBeVisible(LOADED);
}

/** Opens each tab and waits for something only its loaded content shows. */
async function openTabs(page: Page, tabs: [string, (content: Locator) => Locator][]) {
  const content = contentOf(page);
  for (const [name, marker] of tabs) {
    await content.getByRole("tab", { name, exact: true }).click();
    await expect(marker(content).first(), name).toBeVisible(LOADED);
  }
}

test.describe("gridmaster portal states", () => {
  test("renders every page in the menu and its tabs", async ({ page }) => {
    test.setTimeout(180_000);
    const failures = collectUnexpectedRuntimeFailures(page);
    await openPortal(page);
    const content = contentOf(page);

    await expect(content.getByRole("region", { name: "Needs attention" })).toBeVisible(LOADED);
    await expect(content.getByRole("region", { name: "All figures" })).toBeVisible(LOADED);

    await openArea(page, "People");
    await expect(content.getByRole("table", { name: "People" })).toBeVisible(LOADED);
    // Playwright's default window is 1280px wide, where the list has room.
    const organizations = content.getByRole("navigation", { name: "Organizations" });
    await organizations.getByRole("searchbox").fill("calm");
    await organizations.getByRole("button", { name: /^Calm Haven/ }).click();
    await expect(content.getByRole("heading", { level: 2, name: /^Calm Haven/ })).toBeVisible(
      LOADED,
    );

    await openArea(page, "Billing");
    await openTabs(page, [
      ["Accounts", (c) => c.getByRole("table", { name: "Billing accounts" })],
      ["History", (c) => c.getByRole("tabpanel", { name: "History" })],
      ["Defaults", (c) => c.getByRole("tabpanel", { name: "Defaults" })],
    ]);

    await openArea(page, "Activity log");
    await expect(content.getByRole("table").first()).toBeVisible(LOADED);
    await openArea(page, "Sessions");
    await expect(content.getByText("Used in 24 hours")).toBeVisible(LOADED);
    await openArea(page, "Support access");
    await expect(content.getByRole("group", { name: "Session type" })).toBeVisible(LOADED);
    await openArea(page, "Compliance");
    await expect(content.getByText("How long each organization keeps data")).toBeVisible(LOADED);

    await openArea(page, "Features and jobs");
    await expect(content.getByText("Error Reporting")).toBeVisible(LOADED);

    await openArea(page, "Team");
    await expect(content.getByRole("button", { name: "Add someone" }).first()).toBeVisible(LOADED);

    // The page is in the address: a refresh stays on it, and Back leaves it.
    await page.reload();
    await expect(content.getByRole("heading", { level: 1, name: "Team" })).toBeVisible(LOADED);
    await page.goBack();
    await expect(content.getByRole("heading", { level: 1, name: "Features and jobs" })).toBeVisible(
      LOADED,
    );

    await page.getByRole("button", { name: "Collapse menu" }).click();
    await openArea(page, "Home");
    await page.getByRole("button", { name: "Expand menu" }).click();

    await page.getByRole("button", { name: /^Alerts/ }).click();
    await page.getByRole("button", { name: "View all alerts" }).click();
    await expect(page.getByRole("heading", { name: "Alerts", exact: true })).toBeVisible(LOADED);

    expect(failures).toEqual([]);
  });

  test("renders an organization's tabs, a new organization and a person", async ({ page }) => {
    test.setTimeout(180_000);
    const failures = collectUnexpectedRuntimeFailures(page);
    await openPortal(page);
    const content = contentOf(page);

    await openArea(page, "Organizations");
    await content.getByRole("button", { name: "New organization", exact: true }).click();
    await expect(content.getByRole("heading", { name: "New Organization" })).toBeVisible(LOADED);
    await content.getByRole("button", { name: "Cancel", exact: true }).first().click();
    // Cancel goes back in the tab's history, which finishes after the click does.
    await expect(content.getByRole("heading", { level: 1, name: "Organizations" })).toBeVisible(
      LOADED,
    );

    // The search over every page finds organizations and people.
    const search = page.getByRole("searchbox", { name: "Search", exact: true });
    await search.fill("Calm");
    await content
      .getByRole("button", { name: /Calm Haven/ })
      .first()
      .click();
    await expect(content.getByRole("heading", { level: 1, name: "Calm Haven" })).toBeVisible(
      LOADED,
    );
    await openTabs(page, [
      ["Staff", (c) => c.getByRole("table", { name: "Staff" })],
      ["Accounts", (c) => c.getByRole("table", { name: "Accounts" })],
      ["Invitations", (c) => c.getByRole("tabpanel", { name: "Invitations" })],
      [
        "Schedule",
        (c) =>
          c
            .getByRole("table", { name: "Schedule" })
            .or(c.getByText("Nothing is scheduled in these dates")),
      ],
      ["Billing", (c) => c.getByRole("heading", { name: "Subscription" })],
      ["Configuration", (c) => c.getByText("Short code")],
      ["Activity", (c) => c.getByRole("heading", { name: "Organization activity" })],
      ["Overview", (c) => c.getByRole("heading", { name: "Status", exact: true })],
    ]);

    await search.fill("qa-regular@dubgrid.test");
    await content
      .getByRole("button", { name: /QA Regular/ })
      .first()
      .click();
    await expect(content.getByRole("heading", { level: 1, name: "QA Regular" })).toBeVisible(
      LOADED,
    );
    await content.getByRole("button", { name: "Impersonate", exact: true }).click();
    await expect(content.getByRole("heading", { level: 1, name: "Impersonate" })).toBeVisible(
      LOADED,
    );
    await expect(content.getByPlaceholder(/Why are you impersonating/)).toBeVisible(LOADED);

    expect(failures).toEqual([]);
  });

  test("shows loading rows while Home's numbers are in flight", async ({ page }) => {
    test.setTimeout(120_000);
    const failures = collectUnexpectedRuntimeFailures(page);
    await loginAsQaGridmaster(page);
    await page.waitForLoadState("networkidle");

    const releaseOverview = await holdRequests(page, "**/api/gridmaster/overview");
    await page.goto(`${QA_GRIDMASTER_ORIGIN}/gridmaster`);
    const attention = contentOf(page).getByRole("region", { name: "Needs attention" });
    const loading = attention.getByLabel("Loading", { exact: true });
    await expect(loading).toBeVisible({ timeout: 15_000 });
    releaseOverview();
    await expect(loading).toHaveCount(0, { timeout: 15_000 });
    await expect(contentOf(page).getByRole("region", { name: "All figures" })).toBeVisible(LOADED);
    await page.unroute("**/api/gridmaster/overview");

    expect(failures).toEqual([]);
  });

  test("says so inline when Home's data fails, and the menu still works", async ({ page }) => {
    test.setTimeout(120_000);
    const failures = collectUnexpectedRuntimeFailures(page);
    await loginAsQaGridmaster(page);
    await page.waitForLoadState("networkidle");

    // A failed query never reaches the route's error.tsx: Home shows it in a
    // banner and the menu stays usable.
    await page.route("**/api/gridmaster/dashboard", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary test failure" }),
      });
    });
    await page.goto(`${QA_GRIDMASTER_ORIGIN}/gridmaster`);
    await expect(page.getByText(/Temporary test failure|Couldn't load everything/)).toBeVisible(
      LOADED,
    );
    await openArea(page, "Billing");
    await page.unroute("**/api/gridmaster/dashboard");

    // Only the failure this test injected (and its console echo) may appear.
    const unexpected = failures.filter(
      (failure) =>
        failure !== "response:503:/api/gridmaster/dashboard" &&
        !/responded with a status of 503/.test(failure),
    );
    expect(unexpected).toEqual([]);
  });

  test("shows the not-found boundary for an unknown portal path", async ({ page }) => {
    test.setTimeout(120_000);
    const failures = collectUnexpectedRuntimeFailures(page);
    await loginAsQaGridmaster(page);

    // /gridmaster has no dynamic segment and calls notFound() nowhere, so an
    // unknown child path never enters the segment: Next answers it with the
    // app root's boundary, and (app)/gridmaster/not-found.tsx ("Back to
    // Gridmaster") is unreachable (findings F-74). This pins the boundary
    // that actually renders.
    await page.goto(`${QA_GRIDMASTER_ORIGIN}/gridmaster/does-not-exist`);
    await expect(page.getByText("Page not found", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("Check the address, or go back home.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Go home" })).toBeVisible();
    await expect(page.getByText("Back to Gridmaster")).toHaveCount(0);

    // A host's root opens its own app, so home on the Gridmaster host is the portal.
    await page.getByRole("link", { name: "Go home" }).click();
    await expect(page).toHaveURL(`${QA_GRIDMASTER_ORIGIN}/gridmaster`);

    // The 404 document itself is the state under test, not a failure.
    const unexpected = failures.filter(
      (failure) => !/responded with a status of 404/.test(failure),
    );
    expect(unexpected).toEqual([]);
  });
});
