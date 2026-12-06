import { describe, expect, it } from "vitest";
import { previewNumber } from "./numbering";

describe("previewNumber", () => {
  it("matches the server's formats", () => {
    const at = new Date(2026, 11, 6);
    expect(previewNumber("{PREFIX}/{FY}/{SEQ:4}", "INV", at, 7)).toBe("INV/26-27/0007");
    expect(previewNumber("{PREFIX}-{YYYY}{MM}-{SEQ}", "CN", at, 12)).toBe("CN-202612-12");
    expect(previewNumber("{PREFIX}/{FY}/{SEQ:4}", "INV", new Date(2027, 2, 31), 1)).toBe("INV/26-27/0001");
    expect(previewNumber("{PREFIX}/{FY}/{SEQ:4}", "INV", new Date(2027, 3, 1), 1)).toBe("INV/27-28/0001");
  });
});
