/** Proposal and follow-up emails opened in the rep's own email app (tested in email.test.ts). */

export interface EmailFacts {
  /** Contact's name as typed; the first word is used in the greeting. */
  contact: string;
  client: string;
  products: string[];
  /** Already formatted, e.g. "$450". */
  monthly: string;
  /** Formatted one-time amount, or "" when there is none. */
  oneTime: string;
  /** Contract length in months (0 when only one-time items). */
  months: number;
  /** Start month, e.g. "January 2027". */
  start: string;
  /** When the proposal was sent, e.g. "5 days ago". */
  sentAgo: string;
  /** The day we remind the rep to follow up, formatted for the rep. */
  remindOn: string;
  rep: string;
  company: string;
}

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

export function emailTemplate(kind: "proposal" | "follow-up", f: EmailFacts): { subject: string; body: string } {
  const first = f.contact.trim().split(/\s+/)[0];
  const hi = first ? `Hi ${first},` : "Hello,";
  const sign = `${f.rep}\n${f.company}`;
  if (kind === "follow-up")
    return {
      subject: `Following up: SEO proposal for ${f.client}`,
      body: `${hi}\n\nI wanted to check in on the SEO proposal I sent ${f.sentAgo}. I have attached it again in case it got buried.\n\nIs there anything I can answer, or would a quick call help?\n\n${sign}`,
    };
  const what = f.products.length ? `${list(f.products)}, ` : "";
  const length = f.months ? ` for ${f.months} months` : "";
  const extra = f.oneTime ? `, plus ${f.oneTime} one time` : "";
  return {
    subject: `SEO proposal for ${f.client}`,
    body: `${hi}\n\nThank you for your time. Attached is the SEO proposal for ${f.client} we talked about.\n\nIn short: ${what}${f.monthly} a month${length}, starting ${f.start}${extra}.\n\nI will check in on ${f.remindOn}. Happy to answer any questions before then.\n\n${sign}`,
  };
}

/** mailto: link; every part encoded, so names with "&" or "?" stay intact. */
export function mailtoLink(m: { to: string; bcc?: string; subject: string; body: string }): string {
  const q = [
    m.bcc ? `bcc=${encodeURIComponent(m.bcc)}` : "",
    `subject=${encodeURIComponent(m.subject)}`,
    `body=${encodeURIComponent(m.body.replace(/\r?\n/g, "\r\n"))}`,
  ].filter(Boolean);
  return `mailto:${encodeURIComponent(m.to)}?${q.join("&")}`;
}
