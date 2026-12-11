import { describe, expect, it } from "vitest";
import { emailTemplate, mailtoLink } from "./email";

const facts = {
  contact: "Anna Berg",
  client: "Riverside Dental",
  code: "EST-1012",
  products: ["Local Advanced", "Citation cleanup"],
  monthly: "$450.00",
  oneTime: "$300.00",
  sentOn: "Dec 06, 2026",
  rep: "Sam",
  company: "Midwest Family Support",
};

describe("email templates", () => {
  it("writes the proposal email", () => {
    const m = emailTemplate("proposal", facts);
    expect(m.subject).toBe("Midwest Family Support proposal for Riverside Dental (EST-1012)");
    expect(m.body).toContain("Hi Anna,");
    expect(m.body).toContain("Local Advanced and Citation cleanup, $450.00 per month, plus $300.00 one-time.");
    expect(m.body.endsWith("Sam\nMidwest Family Support")).toBe(true);
  });
  it("greets without a name", () => {
    expect(emailTemplate("proposal", { ...facts, contact: " " }).body.startsWith("Hello,")).toBe(true);
  });
  it("writes the follow-up", () => {
    const m = emailTemplate("follow-up", facts);
    expect(m.subject).toBe("Following up: Midwest Family Support proposal for Riverside Dental");
    expect(m.body).toContain("sent on Dec 06, 2026");
  });
  it("encodes the mailto link", () => {
    const l = mailtoLink({ to: "Anna <a@b.com>", bcc: "me@x.com", subject: "A & B?", body: "x\ny" });
    expect(l).toBe("mailto:Anna%20%3Ca%40b.com%3E?bcc=me%40x.com&subject=A%20%26%20B%3F&body=x%0D%0Ay");
  });
});
