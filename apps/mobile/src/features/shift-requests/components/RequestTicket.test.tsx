import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));

let RequestWho: (typeof import("./RequestTicket"))["RequestWho"];

beforeAll(async () => {
  ({ RequestWho } = await import("./RequestTicket"));
});

describe("a request card's header", () => {
  it("keeps the status beside the name, never beside what they asked", () => {
    render(
      <RequestWho
        avatarSeed="emp-1"
        name="Nic Kosmas"
        onPress={vi.fn()}
        sentence="asked to call off this shift"
        tag={{ label: "Pending approval", backgroundColor: "#FEF3C7", textColor: "#92400E" }}
      />,
    );

    const top = screen.getByText("Nic Kosmas").parentElement;
    expect(top).toContainElement(screen.getByText("Pending approval"));
    expect(top).not.toContainElement(screen.getByText("asked to call off this shift"));
    expect(
      screen.getByRole("button", {
        name: "Nic Kosmas asked to call off this shift, Pending approval",
      }),
    ).toBeInTheDocument();
  });
});
