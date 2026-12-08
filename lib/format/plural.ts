/** `1 issue`, `2 issues`: the count followed by the singular or plural noun. */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
