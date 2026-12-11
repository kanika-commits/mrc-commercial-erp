import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../app/work-orders/new/structured/page.tsx", import.meta.url), "utf8");

describe("structured Work Order date persistence", () => {
  it("uses the functional form updater for the controlled date input", () => {
    expect(source).toMatch(/data-testid="work-order-date"[\s\S]*onInput=\{[\s\S]*setForm\(\(current: any\) => \(\{ \.\.\.current, wo_date:/);
    expect(source).toMatch(/data-testid="work-order-date"[\s\S]*onChange=\{[\s\S]*setForm\(\(current: any\) => \(\{ \.\.\.current, wo_date:/);
    expect(source).toMatch(/data-testid="work-order-date"[\s\S]*onBlur=\{[\s\S]*setForm\(\(current: any\) => \(\{ \.\.\.current, wo_date:/);
    expect(source).not.toMatch(/value=\{revision \? applicableDate : form\.wo_date\}[\s\S]*setForm\(\{ \.\.\.form, wo_date:/);
  });
});
