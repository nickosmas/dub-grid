// @vitest-environment node
import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import { NotificationEmail } from "./NotificationEmail";

describe("NotificationEmail", () => {
  it("keeps each changed day in one card, with only what changed in bold", async () => {
    const html = await render(
      <NotificationEmail
        title="Your schedule changed on 2 days"
        message="The latest published schedule changed these days for you."
        logoUrl="https://dubgrid.com"
        days={[
          {
            date: "2027-01-05",
            rows: [
              {
                label: "Before",
                tone: "muted",
                total: null,
                items: [{ kicker: null, lines: [[{ text: "7:00 AM", changed: true }]] }],
              },
              {
                label: "After",
                tone: "after",
                total: null,
                items: [
                  {
                    kicker: null,
                    lines: [[{ text: "9:00 AM", changed: true }, { text: " - 3:00 PM" }]],
                  },
                ],
              },
            ],
          },
          {
            date: "2027-01-07",
            rows: [
              {
                label: "Removed",
                tone: "removed",
                total: null,
                items: [{ kicker: null, lines: [[{ text: "Evening Shift" }]] }],
              },
            ],
          },
        ]}
      />,
    );
    const cards = html.split('class="dg-card"').slice(1);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain("Tuesday, January 5");
    expect(cards[0]).toMatch(/Before[\s\S]*7:00 AM[\s\S]*After[\s\S]*<strong>9:00 AM<\/strong>/);
    expect(cards[1]).toContain("Thursday, January 7");
    expect(cards[1]).toContain("Removed");
    expect(cards[1]).not.toMatch(/Before|After|No shift/);
  });
});
