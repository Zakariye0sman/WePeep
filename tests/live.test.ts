// The live site. With no mail server it cannot send a sign-in link, so it must not offer one: only a developer's
// machine shows the link on the page instead.
import { afterEach, describe, expect, it, vi } from "vitest";

import { devMailAllowed, emailSignInWorks, mailIsConfigured } from "@/lib/dev-mail";

afterEach(() => vi.unstubAllEnvs());

describe("signing in by an emailed link", () => {
  it("is offered on a live site only when there is a mail server to send the link", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_SERVER_HOST", "");
    expect([mailIsConfigured(), emailSignInWorks(), devMailAllowed()]).toEqual([false, false, false]);
    vi.stubEnv("EMAIL_SERVER_HOST", "smtp.example.test");
    expect([mailIsConfigured(), emailSignInWorks(), devMailAllowed()]).toEqual([true, true, false]);
  });

  it("always works on a developer's machine, where the link is shown on the page when nothing can send it", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("EMAIL_SERVER_HOST", "");
    expect([emailSignInWorks(), devMailAllowed()]).toEqual([true, true]);
  });
});
