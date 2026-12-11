import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("wage reopen organization ownership contract", () => {
  it("constrains recoveries, advances, and wage-period update to the verified organization", () => {
    const source = fs.readFileSync(new URL("../../app/api/labour/wages/[id]/route.ts", import.meta.url), "utf8");
    expect(source).toMatch(/labour_advance_recoveries.*eq\("organization_id", period\.organization_id\)/s);
    expect(source).toMatch(/labour_advances.*eq\("organization_id", period\.organization_id\)/s);
    expect(source).toMatch(/eq\("id", advance\.id\).*eq\("organization_id", period\.organization_id\)/s);
    expect(source).toMatch(/eq\("wage_period_id", id\).*eq\("organization_id", period\.organization_id\)/s);
    expect(source).toMatch(/eq\("id", id\).*eq\("organization_id", period\.organization_id\)/s);
  });
});
