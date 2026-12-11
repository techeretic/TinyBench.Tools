/** Remove <…> tags, repeating until none are left, so pieces that join into a new tag after one pass are removed too. */
export function stripTags(text: string, tag = /<[^>]*>/g): string {
  let prev: string;
  do { prev = text; text = text.replace(tag, ''); } while (text !== prev);
  return text;
}
