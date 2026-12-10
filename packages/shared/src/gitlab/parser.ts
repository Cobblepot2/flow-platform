export function extractWorkItemKeys(text: string, projectKey: string): number[] {
  const expected = projectKey.toUpperCase()
  const numbers = new Set<number>()
  for (const [, key, raw] of text.matchAll(/(?:^|[^\p{L}\p{N}_])([A-Z][A-Z0-9]{1,7})-([1-9][0-9]*)(?![\p{L}\p{N}_])/giu)) {
    const seq = Number(raw)
    if (key?.toUpperCase() === expected && seq > 0 && seq <= 2147483647) numbers.add(seq)
  }
  return [...numbers]
}
