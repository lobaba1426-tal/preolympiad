function fallbackDigestHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const partA = h1.toString(16).padStart(8, '0');
  const partB = h2.toString(16).padStart(8, '0');
  return `${partA}${partB}${partA}${partB}`;
}

export async function deriveStudentCredential(
  email: string,
  projectScope: string
): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const payload = `hasanah-hadith-2027::${projectScope.trim()}::${normalizedEmail}`;

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `Hho_${hex.slice(0, 32)}!9`;
  }

  return `Hho_${fallbackDigestHex(payload)}!9`;
}
