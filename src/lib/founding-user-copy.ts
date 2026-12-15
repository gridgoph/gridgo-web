/** Older campaigns and notices keep their original wording in storage. */
export function foundingUserCopy(text: string): string {
  return text.replace(/\bFounding Tester(s?)\b/gi, (_, plural) =>
    plural ? "Founding Users" : "Founding User",
  );
}
