import { parseRupees, type Paise } from '../money/index.ts';

export interface ParsedNotification {
  amountPaise: Paise;
  direction: 'debit' | 'credit';
  merchant: string | null;
  reference: string | null;
  accountLast4: string | null;
  /** 0-100. Heuristic, based on how many independent fields were extracted. */
  confidence: number;
}

const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i;
const DEBIT = /\b(debited|spent|paid|sent|withdrawn|purchase|deducted)\b/i;
const CREDIT = /\b(credited|received|deposited|refunded)\b/i;
const REFERENCE =
  /(?:upi\s*ref(?:erence)?(?:\s*(?:no|number|id))?\.?|ref(?:erence)?(?:\s*(?:no|number|id))?\.?|rrn|utr|txn\s*id)\s*[:\-]?\s*(\d{6,})/i;
const LAST4 =
  /(?:a\/c|acct?|account|card|ending(?:\s+with)?)\s*(?:no\.?)?\s*[:\-]?\s*(?:[xX*]+\s*)?(\d{4})\b/i;
const NOT_A_MERCHANT = '(?!(?:a\\/c|acct|account|card|your|bank)\\b)';
const TAIL = '(?=\\s+(?:on|via|ref|upi|using|a\\/c|account|avl|bal|for)\\b|\\s*[(,;]|\\.(?:\\s|$)|\\s*$)';
const BODY = "([A-Za-z0-9][A-Za-z0-9@._&'\\- ]{1,40}?)";
const MERCHANT_DEBIT = new RegExp(`\\b(?:to|at|towards)\\s+(?:vpa\\s+)?${NOT_A_MERCHANT}${BODY}${TAIL}`, 'i');
const MERCHANT_CREDIT = new RegExp(`\\bfrom\\s+(?:vpa\\s+)?${NOT_A_MERCHANT}${BODY}${TAIL}`, 'i');

/**
 * Conservative parser for common Indian bank/UPI SMS and app notifications.
 * Returns null whenever amount or direction is missing or contradictory; callers record that
 * as an "unparsed" event. The raw text is never returned or stored by this module.
 * It does NOT claim to support every bank or UPI app.
 */
export function parseIndianNotification(text: string): ParsedNotification | null {
  const amt = AMOUNT.exec(text);
  if (!amt) return null;
  const hasDebit = DEBIT.test(text);
  const hasCredit = CREDIT.test(text);
  if (hasDebit === hasCredit) return null; // neither, or contradictory
  let amountPaise: Paise;
  try {
    amountPaise = parseRupees(amt[1] as string);
  } catch {
    return null;
  }
  if (amountPaise <= 0) return null;

  const direction = hasDebit ? 'debit' : 'credit';
  const merchant = (direction === 'debit' ? MERCHANT_DEBIT : MERCHANT_CREDIT).exec(text)?.[1]?.trim() ?? null;
  const reference = REFERENCE.exec(text)?.[1] ?? null;
  const accountLast4 = LAST4.exec(text)?.[1] ?? null;

  let confidence = 50;
  if (reference) confidence += 20;
  if (merchant) confidence += 15;
  if (accountLast4) confidence += 10;
  return { amountPaise, direction, merchant, reference, accountLast4, confidence };
}

const KEYWORDS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['subscriptions', ['netflix', 'spotify', 'hotstar', 'prime video', 'youtube premium', 'jiosaavn']],
  ['food', ['swiggy', 'zomato', 'restaurant', 'cafe', 'dominos', 'mcdonald', 'kfc', 'starbucks']],
  ['groceries', ['bigbasket', 'blinkit', 'zepto', 'dmart', 'instamart', 'grofers', 'supermarket']],
  ['shopping', ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho']],
  ['travel', ['uber', 'ola', 'rapido', 'irctc', 'redbus', 'makemytrip', 'indigo', 'metro']],
  ['utilities', ['electricity', 'bescom', 'airtel', 'jio', 'vodafone', 'bsnl', 'gas', 'water']],
  ['entertainment', ['bookmyshow', 'pvr', 'inox']],
];

/** Default keyword categorization. User rules (applied first by the API) override this. */
export function categorizeMerchant(merchant: string | null | undefined): string {
  if (!merchant) return 'other';
  const m = merchant.toLowerCase();
  if (/^\d{10}@/.test(m)) return 'transfers'; // phone-number VPA = person-to-person
  for (const [slug, words] of KEYWORDS) {
    if (words.some((w) => m.includes(w))) return slug;
  }
  return 'other';
}
