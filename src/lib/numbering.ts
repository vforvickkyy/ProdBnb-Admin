/** Same rules as the server, for the live preview only (the server has the final say). */
export function previewNumber(pattern: string, prefix: string, at: Date, seq: number): string {
  const y = at.getFullYear();
  const fyStart = at.getMonth() >= 3 ? y : y - 1;
  const fy = `${String(fyStart).slice(2)}-${String(fyStart + 1).slice(2)}`;
  return pattern
    .replace(/\{PREFIX\}/g, prefix)
    .replace(/\{FY\}/g, fy)
    .replace(/\{YYYY\}/g, String(y))
    .replace(/\{YY\}/g, String(y).slice(2))
    .replace(/\{MM\}/g, String(at.getMonth() + 1).padStart(2, "0"))
    .replace(/\{SEQ(?::(\d))?\}/g, (_m, w: string | undefined) => String(seq).padStart(w ? Number(w) : 1, "0"));
}
