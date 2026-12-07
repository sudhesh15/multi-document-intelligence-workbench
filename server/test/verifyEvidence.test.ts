import { describe, expect, it } from "vitest";
import { normalise, verifyEvidence } from "../src/pipeline/verifyEvidence.js";

describe("verifyEvidence", () => {
  it("verifies an exact quote", () => {
    expect(
      verifyEvidence(
        "Company Name: Brightwave Logistics",
        "Company Name: Brightwave Logistics",
      ),
    ).toBe(true);
  });

  it("normalizes whitespace, case, and quote characters", () => {
    expect(
      verifyEvidence(
        '  "COMPANY   NAME: Brightwave"  ',
        "Company Name: Brightwave",
      ),
    ).toBe(true);
    expect(normalise("A\u00a0B\nC")).toBe("a b c");
  });

  it("rejects fabricated and empty evidence", () => {
    expect(verifyEvidence("Different value", "Company Name: Brightwave")).toBe(
      false,
    );
    expect(verifyEvidence("  \n", "Company Name: Brightwave")).toBe(false);
  });
});
