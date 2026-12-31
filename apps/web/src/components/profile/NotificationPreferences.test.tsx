import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const fetchNotificationPreferences = vi.hoisted(() => vi.fn());
vi.mock("@/features/account/client", () => ({
  fetchNotificationPreferences,
  saveNotificationPreferences: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: { id: "user-1" }, isLoading: false }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mergeLatestPrefs, NotificationPreferences } from "./NotificationPreferences";

it("offers another try, never the defaults to save, when the settings can't load", async () => {
  fetchNotificationPreferences.mockRejectedValueOnce(new Error("offline"));
  fetchNotificationPreferences.mockResolvedValueOnce({});

  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NotificationPreferences />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't load your notification settings.",
  );
  expect(screen.queryAllByRole("switch")).toHaveLength(0);

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect((await screen.findAllByRole("switch")).length).toBeGreaterThan(0);
});

it("takes in a change made on another device around the edit being made here", () => {
  const saved = {
    schedule: { in_app: true, email: false },
    requests: { in_app: true, email: true },
  };
  const edited = { ...saved, schedule: { in_app: false, email: false } };
  const latest = { ...saved, requests: { in_app: true, email: false } };

  expect(mergeLatestPrefs(edited, saved, latest)).toEqual({
    schedule: { in_app: false, email: false },
    requests: { in_app: true, email: false },
  });
});
