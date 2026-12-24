import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { InsideSheetContext } from "../../../shared/layout/insideSheet";

vi.mock("../../../shared/lib/native-list", () => ({ IS_NATIVE_LIST: true }));

const { ProfilePanel, ProfileTextInput } = await import("./ProfilePrimitives");

function fieldGroupClasses(insideSheet: boolean) {
  const { container } = render(
    <InsideSheetContext.Provider value={insideSheet}>
      <ProfilePanel>
        <ProfileTextInput label="First name" value="Maria" />
        <ProfileTextInput label="Last name" value="Lopez" />
      </ProfilePanel>
    </InsideSheetContext.Provider>,
  );
  return container.firstElementChild?.className ?? "";
}

describe("ProfilePanel holding fields", () => {
  it("is a card with a shadow on a page", () => {
    expect(fieldGroupClasses(false)).toContain("r-boxShadow");
  });

  it("is a white card with a gray outline in a sheet, with no shadow", () => {
    const classes = fieldGroupClasses(true);
    expect(classes).toContain("r-borderWidth");
    expect(classes).not.toContain("r-boxShadow");
  });
});
