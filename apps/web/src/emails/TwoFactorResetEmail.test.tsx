import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import { TwoFactorResetEmail } from "./TwoFactorResetEmail";

async function text(partial?: boolean, authenticatorRemoved?: boolean) {
  return render(
    <TwoFactorResetEmail
      logoUrl="https://www.dubgrid.com/logo.png"
      partial={partial}
      authenticatorRemoved={authenticatorRemoved}
    />,
    {
      plainText: true,
    },
  );
}

describe("TwoFactorResetEmail", () => {
  it("says the person was signed out everywhere after a full reset", async () => {
    expect(await text()).toContain("signed you out everywhere");
  });

  it("never claims everywhere when the reset stopped part way (F-102)", async () => {
    const body = await text(true);
    expect(body).not.toContain("everywhere");
    expect(body).toContain("sign out of any you don't recognize");
  });

  it.each([false, true])(
    "never says an authenticator was removed when there was none (partial: %s)",
    async (partial) => {
      const body = await text(partial, false);
      expect(body).not.toMatch(/removed|reset|again/i);
      expect(body).toContain("you'll set up an authenticator app before you continue");
    },
  );
});
