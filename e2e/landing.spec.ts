import { expect, test, type Page } from "@playwright/test";

// Marketing pages render on the canonical apex. This explicit target keeps the
// test independent of whichever origin authenticated-flow tests use.
const port = process.env.PORT || 3000;
const baseDomain = process.env.NEXT_PUBLIC_BASE_DOMAIN || "localhost";
const apexURL = `http://${baseDomain}:${port}/`;

const SECTIONS = [
  "What stops happening.",
  "Start with a blank grid. Let Auto-build fill it.",
  "Know who’s on, right now.",
  "Swaps without the sticky notes.",
  "Catch overtime while you can still fix it.",
  "Nobody has to ask when they work next.",
  "You decide who can change what.",
  "No more “who moved my shift?”",
  "And nobody emails the file around.",
  "Moving off the spreadsheet.",
  "Ready when you are.",
];

// Every screen shown is the app's own, drawn in markup.
const PICTURES = [
  "The same two weeks in DubGrid",
  /^Tuesday in DubGrid/,
  /^Hours these 2 weeks in DubGrid/,
  /^Home in the DubGrid app/,
  /^What changed in the DubGrid app/,
  /^The activity log in DubGrid/,
];

async function expectWholePage(page: Page) {
  await expect(
    page.getByRole("heading", { level: 1, name: "Ditch the spreadsheet." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Get a demo" })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Theme:/ })).toBeVisible();
  for (const name of SECTIONS) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  for (const name of PICTURES) {
    await expect(page.getByRole("img", { name })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

/** A nurse goes from User to Admin, then gets two more permissions. */
async function expectWorkingAccess(page: Page) {
  const access = page.getByRole("group", { name: "Making someone an Admin in DubGrid" });
  await access.scrollIntoViewIfNeeded();
  await access.getByRole("button", { name: "Access role: User" }).click();
  await access.getByRole("button", { name: /^Admin/ }).click();
  await expect(access.getByRole("status")).toHaveText(/^Diane Patterson is now an Admin/);
  for (const name of ["Shift requests", "Staff"]) {
    const permission = access.getByRole("switch", { name });
    await expect(permission).toHaveAttribute("aria-checked", "false");
    await permission.click();
    await expect(permission).toHaveAttribute("aria-checked", "true");
  }
  await expect(access.getByRole("switch", { name: "Reports" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await access.getByRole("button", { name: "Back to Diane Patterson" }).click();
  await expect(access.getByRole("button", { name: "Access role: Admin" })).toBeVisible();
}

/** Where a demo can't be followed whole, it is a still with nothing to press. */
async function expectStills(page: Page) {
  const builder = page.getByRole("img", { name: /^Two weeks in DubGrid/ });
  await builder.scrollIntoViewIfNeeded();
  await expect(builder.locator('[data-do="b=plan"]:visible')).toHaveCount(0);
  const phones = page.getByRole("img", { name: /^Requests in the DubGrid app/ });
  await expect(phones.locator('[data-do^="trade=waiting"]:visible')).toHaveText(/^Accept/);
  await expect(phones.locator('[data-do*="note=swap-approved"]:visible')).toHaveText(/^Approve/);
  const permissions = page.getByRole("img", { name: /^Permissions in DubGrid/ });
  await expect(permissions.locator("> [inert]")).toHaveCount(1);
  await expect(permissions.locator('[role="switch"][aria-checked="true"]:visible')).toHaveCount(4);
  await expect(permissions.getByText("Access role")).toBeHidden();
  await expect(page.getByRole("button", { name: /^(Play|Pause|Replay) demo$/ })).toHaveCount(0);

  // Nothing presses itself, however long the visitor looks.
  for (const still of [builder, phones, permissions]) {
    await still.evaluate((root) => root.scrollIntoView({ block: "center" }));
    const isPressed = await still.evaluate(
      (root) =>
        new Promise<boolean>((resolve) => {
          new MutationObserver(() => resolve(true)).observe(root, {
            attributeFilter: ["data-pointed", "data-pressed"],
            subtree: true,
          });
          setTimeout(() => resolve(false), 3_000);
        }),
    );
    expect(isPressed).toBe(false);
  }
}

async function expectWorkingDemos(page: Page) {
  // With reduced motion nothing plays by itself, so every press here is ours.
  await expect(page.getByRole("button", { name: "Play demo" })).toHaveCount(3);

  const slider = page.getByRole("slider", { name: /Drag to compare/ });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("0");
  // At either end the handle waits outside the frame, clear of what it uncovers.
  await expect(page.locator(".landing-compare-handle")).toHaveCSS("left", "-30px");

  const builder = page.getByRole("group", { name: "The Schedule Builder in DubGrid" });
  await builder.scrollIntoViewIfNeeded();
  await builder.getByRole("button", { name: "Build schedule" }).click();
  await builder.getByRole("button", { name: "Apply" }).click();
  await builder.getByRole("button", { name: "Done" }).click();
  await builder.getByRole("button", { name: "Publish" }).click();
  // The app asks first, over the banner's own Publish button.
  await builder.getByRole("button", { name: "Publish" }).last().click();
  await expect(builder.getByRole("status")).toHaveText("Schedule published.");

  // Answering on the staff member's phone reaches the manager's.
  const phones = page.getByRole("group", { name: /^Requests on a staff/ });
  await phones.getByRole("button", { name: "Open Chloe Park's request" }).click();
  await phones.getByRole("button", { name: "Accept" }).click();
  await expect(phones.getByRole("button", { name: "Accept" })).toHaveCount(0);
  await phones.getByRole("button", { name: "Open Chloe Park's request" }).click();
  await phones.getByRole("button", { name: "Approve" }).click();
  await expect(phones.locator(".landing-note:visible")).toContainText("Swap approved");
  await phones.getByRole("button", { name: "Open the Evening Shift" }).click();
  await phones.getByRole("button", { name: "Claim" }).click();
  await expect(phones.getByText("Ava Nguyen sent a pickup request.")).toBeAttached();
  await expect(phones.getByRole("button", { name: "Claim" })).toHaveCount(0);
  await phones.getByRole("button", { name: "Open Ava Nguyen's request" }).last().click();
  await phones.getByRole("button", { name: "Approve" }).click();
  await expect(phones.getByRole("button", { name: "Open Ava Nguyen's request" })).toHaveCount(0);
  await expect(phones.locator(".landing-note:visible")).toContainText("Pickup request approved");
  // With everything answered, both phones end with an empty list.
  await expect(phones.getByText("Nothing needs you").filter({ visible: true })).toHaveCount(2);

  // Past requests opens on each phone, and a past request as its receipt.
  await phones.getByRole("button", { name: "Past requests" }).last().click();
  await phones.getByRole("button", { name: /Grace Holloway/ }).click();
  await expect(phones.getByText("Marcus Owens accepted")).toBeVisible();
  await phones.getByRole("button", { name: "Close request" }).click({ position: { x: 20, y: 20 } });
  await phones.getByRole("button", { name: "Back to Requests" }).click();
  await expect(phones.getByRole("button", { name: "Past requests" })).toHaveCount(2);

  // A phone shows one screen of the app and never scrolls, however long a list gets.
  const scrolling = await page
    .locator(".landing-phone, .landing-phone *")
    .evaluateAll((parts) =>
      parts
        .filter((part) => /auto|scroll/.test(getComputedStyle(part).overflowY))
        .map((part) => part.className),
    );
  expect(scrolling).toEqual([]);

  await expectWorkingAccess(page);

  await page.getByText("What do staff need?").click();
  await expect(page.getByText(/An invitation from you and an email address/)).toBeVisible();
}

test("landing page renders the public DubGrid surface", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(apexURL);
  await expect(page).toHaveTitle(/DubGrid/);
  await expectWholePage(page);
  await expectWorkingDemos(page);
});

test.describe("landing page for a visitor whose year has already turned", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("matches the server's page, and keeps its pictures when returned to", async ({ page }) => {
    test.setTimeout(120_000);
    const mismatches: string[] = [];
    const note = (text: string) => {
      if (/hydrat|#418|#423|#425/i.test(text)) mismatches.push(text);
    };
    page.on("console", (message) => message.type() === "error" && note(message.text()));
    page.on("pageerror", (error) => note(error.message));
    await page.clock.setFixedTime(new Date("2031-01-01T00:30:00Z"));
    await page.goto(apexURL);
    await expectWholePage(page);
    expect(mismatches).toEqual([]);

    await page.getByRole("link", { name: "Get a demo" }).first().click();
    await expect(page).toHaveURL(/request-demo/);
    await page.goBack();
    await expect(page.getByText("Kenneth Crawford").first()).toBeAttached();
    expect(
      await page
        .locator(".landing-picture")
        .evaluateAll((pictures) => pictures.filter((picture) => !picture.innerHTML).length),
    ).toBe(0);
  });
});

test.describe("landing page at mobile width", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("fits the phone and shows its demos as stills", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(apexURL);
    // The banner would cover the buttons a demo presses.
    await page.getByRole("button", { name: "Essential only" }).click();
    await expectWholePage(page);
    await expectStills(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await expectStills(page);
  });
});

test("landing page pictures keep to the margins at every width", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(apexURL);
  // The page streams in, and a picture has no size until it is shown. Some
  // browsers take a scroll bar out of the 20px margin, so 16px is the least.
  const pictures = page.locator(".landing-compare, .landing-window, .landing-phone");
  await expect(pictures.last()).toBeVisible();
  for (const width of [320, 390, 600, 761, 768, 844, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          pictures.evaluateAll((elements) =>
            elements
              .map((element) => element.getBoundingClientRect())
              .filter(({ left, right }) => left < 16 || right > window.innerWidth - 16)
              .map(({ left, right }) => `${Math.round(left)} to ${Math.round(right)}`),
          ),
        { message: `at ${width}px` },
      )
      .toEqual([]);
  }
});

test("landing page demos play as they scroll in and stop for the visitor", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(apexURL);
  // The banner would cover the buttons the demos press.
  await page.getByRole("button", { name: "Essential only" }).click();

  const builder = page.getByRole("group", { name: "The Schedule Builder in DubGrid" });
  await expect(builder.getByRole("button", { name: "Build schedule" })).toBeVisible();
  await builder.getByRole("button", { name: "Build schedule" }).scrollIntoViewIfNeeded();
  // The mouse is drawn over the Builder's own panel, which stacks high.
  const mouse = page.locator(".landing-tap svg");
  await expect(mouse).toBeVisible({ timeout: 30_000 });
  const isOnTop = await mouse.evaluate((dot) => {
    dot.style.pointerEvents = "auto";
    const arrow = dot.querySelector("path")!.getBoundingClientRect();
    const hit = document.elementFromPoint(
      arrow.left + arrow.width / 3,
      arrow.top + arrow.height / 2,
    );
    return dot.contains(hit);
  });
  expect(isOnTop).toBe(true);
  // What it draws stays in its box, or a browser leaves a trail of it behind.
  const spill = await page.locator(".landing-tap").evaluate((pointer) => {
    const box = pointer.getBoundingClientRect();
    return [...pointer.querySelectorAll("path")]
      .map((part) => part.getBoundingClientRect())
      .filter(
        (part) =>
          part.left - 2 < box.left ||
          part.top - 2 < box.top ||
          part.right + 2 > box.right ||
          part.bottom + 2 > box.bottom,
      ).length;
  });
  expect(spill).toBe(0);
  // Five presses, each aimed and then left up to read, take about fifteen seconds.
  await expect(page.getByRole("button", { name: "Replay demo" })).toBeVisible({ timeout: 30_000 });

  const phones = page.getByRole("group", { name: /^Requests on a staff/ });
  await phones.evaluate((root) => root.scrollIntoView({ block: "center" }));
  await expect(phones.locator(".landing-note:visible")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".landing-tap svg")).toHaveCount(0);
  // Once the visitor presses something, the demo leaves the phones alone.
  await phones.getByRole("button", { name: "Past requests" }).first().click();
  await expect(phones.getByRole("button", { name: "Back to Requests" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay demo" })).toHaveCount(2);
});

test("landing page and its pictures follow dark mode", async ({ page }) => {
  test.setTimeout(120_000);
  // The app intentionally defaults new visitors to light mode. Set the same
  // explicit preference a user creates with the theme control; emulating a
  // dark operating-system scheme alone must not override that default.
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(apexURL);

  await expectWholePage(page);
  await expect(page.locator(".landing-page")).toHaveCSS("background-color", "rgb(5, 6, 9)");
  await expect(page.locator(".landing-hero-gradient")).toHaveCSS(
    "background-image",
    /^linear-gradient\(rgb\(29, 58, 160\) 0%, .*rgb\(5, 6, 9\) 100%\)$/,
  );
  await expect(page.locator(".landing-sheet")).toHaveCSS("background-color", "rgb(33, 31, 28)");
  await expect(page.locator(".landing-phone-screen").first()).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
});
