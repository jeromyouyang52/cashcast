import { beforeEach, describe, expect, it } from "vitest";
import { _resetLimits, limited } from "@/server/route";
import { uid } from "@/lib/model";

const req = (ip: string) => new Request("http://localhost/api/x", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });

describe("rate limiter", () => {
  beforeEach(() => _resetLimits());

  it("allows up to the limit, then refuses", () => {
    const t = 1_000_000;
    const results = Array.from({ length: 4 }, () => limited(req("1.1.1.1"), "b", 3, 60_000, t));
    expect(results).toEqual([false, false, false, true]);
  });

  it("counts each IP and bucket separately", () => {
    for (let i = 0; i < 3; i++) limited(req("1.1.1.1"), "b", 2, 60_000, 0);
    expect(limited(req("2.2.2.2"), "b", 2, 60_000, 0)).toBe(false);
    expect(limited(req("1.1.1.1"), "other", 2, 60_000, 0)).toBe(false);
  });

  it("resets after the window", () => {
    for (let i = 0; i < 5; i++) limited(req("1.1.1.1"), "b", 2, 60_000, 0);
    expect(limited(req("1.1.1.1"), "b", 2, 60_000, 60_001)).toBe(false);
  });
});

describe("uid", () => {
  it("is 8 base-36 chars and varies", () => {
    const ids = new Set(Array.from({ length: 200 }, uid));
    expect([...ids].every((x) => /^[a-z0-9]{8}$/.test(x))).toBe(true);
    expect(ids.size).toBe(200);
  });
});
