export function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, " ")
    .replace(/["'“”‘’]/g, "")
    .trim();
}

export function verifyEvidence(
  evidence: string,
  documentText: string,
): boolean {
  const normalizedEvidence = normalise(evidence);
  return (
    normalizedEvidence.length > 0 &&
    normalise(documentText).includes(normalizedEvidence)
  );
}
