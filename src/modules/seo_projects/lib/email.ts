/** Proposal and follow-up emails opened in the rep's own email app (tested in email.test.ts). */

export interface EmailFacts {
  /** Contact's name as typed; the first word is used in the greeting. */
  contact: string;
  client: string;
  code: string;
  products: string[];
  /** Already formatted, e.g. "$450.00". */
  monthly: string;
  /** Formatted one-time amount, or "" when there is none. */
  oneTime: string;
  /** When the proposal was sent, formatted for the rep. */
  sentOn: string;
  rep: string;
  company: string;
}

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

export function emailTemplate(kind: "proposal" | "follow-up", f: EmailFacts): { subject: string; body: string } {
  const first = f.contact.trim().split(/\s+/)[0];
  const hi = first ? `Hi ${first},` : "Hello,";
  const sign = `Best regards,\n${f.rep}\n${f.company}`;
  if (kind === "follow-up")
    return {
      subject: `Following up: ${f.company} proposal for ${f.client}`,
      body: `${hi}\n\nI wanted to follow up on the proposal I sent on ${f.sentOn} for ${f.client}. Do you have any questions, or would a short call help?\n\n${sign}`,
    };
  const what = f.products.length ? `${list(f.products)}, ` : "";
  const extra = f.oneTime ? `, plus ${f.oneTime} one-time` : "";
  return {
    subject: `${f.company} proposal for ${f.client} (${f.code})`,
    body: `${hi}\n\nThank you for your time. As promised, here is our proposal for ${f.client}: ${what}${f.monthly} per month${extra}.\n\nThe proposal is attached. I am happy to walk you through it or answer any questions.\n\n${sign}`,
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
