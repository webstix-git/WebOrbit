import { describe, expect, it } from "vitest";
import { bareDomain, clientDomain } from "./domain";

describe("domain", () => {
  it("keeps only the host", () => {
    expect(bareDomain(" https://www.Example-Client.com/about?x=1 ")).toBe("example-client.com");
    expect(bareDomain("shop.example.com:8080")).toBe("shop.example.com");
    expect(bareDomain(null)).toBe("");
  });
  it("prefers the client's domain, then its website, else empty", () => {
    expect(clientDomain(["acme.com", "acme.net"], "https://other.com")).toBe("acme.com");
    expect(clientDomain([], "http://www.acme.org/")).toBe("acme.org");
    expect(clientDomain([], null)).toBe("");
  });
});
