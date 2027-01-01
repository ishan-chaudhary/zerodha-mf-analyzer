/** What must never reach Gemini: an ID, an email address, a long number, or an amount of money. */
const PRIVATE =
  /\b[A-Z]{2,3}\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b|@|\d{4,}|₹|\b(rs|inr|rupees?)\b|\d\s*(lakhs?|lacs?|crores?|cr|k|l)\b/i;

export function isPrivate(question: string): boolean {
  const text = question
    .replace(/(\d)[,\s]+(?=\d)/g, "$1") // 5,00,000 and 98765 43210
    .replace(/\b(19|20)\d\d\b/g, " ") // years
    .replace(/\b(nifty|bse|s&p|midcap|smallcap|largemidcap)\s*\d+/gi, " "); // indexes
  return PRIVATE.test(text);
}
