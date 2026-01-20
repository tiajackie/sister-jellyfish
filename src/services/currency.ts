export function getCurrencyDisplayString(currencyCode: string): string {
  return {
    "GHS": "GH₵",
  }[currencyCode] ?? currencyCode;
}
