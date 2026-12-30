import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const fetchNotificationPreferences = vi.hoisted(() => vi.fn());
vi.mock("@/features/account/client", () => ({
  fetchNotificationPreferences,
  saveNotificationPreferences: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: { id: "user-1" }, isLoading: false }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));

import { NotificationPreferences } from "./NotificationPreferences";

it("offers another try, never the defaults to save, when the settings can't load", async () => {
  fetchNotificationPreferences.mockRejectedValueOnce(new Error("offline"));
  fetchNotificationPreferences.mockResolvedValueOnce({});

  render(<NotificationPreferences />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't load your notification settings.",
  );
  expect(screen.queryAllByRole("switch")).toHaveLength(0);

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect((await screen.findAllByRole("switch")).length).toBeGreaterThan(0);
});
