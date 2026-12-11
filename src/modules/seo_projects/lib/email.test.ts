import { describe, expect, it } from "vitest";
import { emailTemplate, mailtoLink } from "./email";

const facts = {
  contact: "Anna Berg",
  client: "Riverside Dental",
  products: ["Local Advanced"],
  monthly: "$450",
  oneTime: "$300",
  months: 12,
  start: "January 2027",
  sentAgo: "5 days ago",
  remindOn: "Dec 14, 2026",
  rep: "Sam",
  company: "Midwest Family Support",
};

describe("email templates", () => {
  it("writes the proposal email", () => {
    const m = emailTemplate("proposal", facts);
    expect(m.subject).toBe("SEO proposal for Riverside Dental");
    expect(m.body).toContain("Hi Anna,");
    expect(m.body).toContain(
      "In short: Local Advanced, $450 a month for 12 months, starting January 2027, plus $300 one time.",
    );
    expect(m.body).toContain("I will check in on Dec 14, 2026.");
    expect(m.body.endsWith("Sam\nMidwest Family Support")).toBe(true);
  });
  it("greets without a name and leaves out what is not there", () => {
    const m = emailTemplate("proposal", { ...facts, contact: " ", oneTime: "", months: 0, products: [] });
    expect(m.body.startsWith("Hello,")).toBe(true);
    expect(m.body).toContain("In short: $450 a month, starting January 2027.");
  });
  it("writes the follow-up", () => {
    const m = emailTemplate("follow-up", facts);
    expect(m.subject).toBe("Following up: SEO proposal for Riverside Dental");
    expect(m.body).toContain("the SEO proposal I sent 5 days ago");
  });
  it("encodes the mailto link", () => {
    const l = mailtoLink({ to: "Anna <a@b.com>", bcc: "me@x.com", subject: "A & B?", body: "x\ny" });
    expect(l).toBe("mailto:Anna%20%3Ca%40b.com%3E?bcc=me%40x.com&subject=A%20%26%20B%3F&body=x%0D%0Ay");
  });
});
