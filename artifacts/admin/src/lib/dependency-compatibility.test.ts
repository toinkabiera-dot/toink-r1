import { describe, expect, it } from "vitest";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import * as XLSX from "xlsx";

describe("patched dependency compatibility", () => {
  it("resolves valid form values and reports invalid Zod 4 form values", async () => {
    const schema = z.object({
      username: z.string().min(1),
      password: z.string().min(1),
    });
    const resolver = zodResolver(schema);
    const options = { fields: {}, shouldUseNativeValidation: false };
    const values = { username: "test-admin", password: "test-password" };

    expect(await resolver(values, {}, options)).toEqual({ values, errors: {} });
    const invalid = await resolver({ ...values, username: "" }, {}, options);
    expect(invalid.values).toEqual({});
    expect(invalid.errors.username?.message).toBeTruthy();
  });

  for (const bookType of ["xlsx", "xls"] as const) {
    it(`round-trips customer names, leading-zero phone numbers and decimal points through ${bookType}`, () => {
      const customers = [
        { Phone: "09123456789", Name: "Sample Customer", Points: 12.345 },
      ];
      const sheet = XLSX.utils.json_to_sheet(customers);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, "Customers");
      const bytes = XLSX.write(workbook, { type: "array", bookType });
      const imported = XLSX.read(bytes, { type: "array", cellText: true });
      const importedSheet = imported.Sheets[imported.SheetNames[0]];

      expect(XLSX.utils.sheet_to_json(importedSheet)).toEqual(customers);
      expect(XLSX.utils.sheet_to_json(importedSheet, { header: 1, defval: "" })[0])
        .toEqual(["Phone", "Name", "Points"]);
      expect(importedSheet[XLSX.utils.encode_cell({ r: 1, c: 0 })].v)
        .toBe("09123456789");
    });
  }

  it("uses the patched upstream SheetJS release", () => {
    expect(XLSX.version).toBe("0.20.3");
  });
});
