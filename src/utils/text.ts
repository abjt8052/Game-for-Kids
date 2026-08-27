/** Tiny text helpers. A grown-up reads these strings; they should read well. */

/** `countOf(1, 'star')` -> "1 star", `countOf(4, 'star')` -> "4 stars". */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
