/** Lower-case, no accents, only letters/digits/dots (so "5.56x45" survives): for searching names. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.]+/gu, ' ')
    .trim();
}
