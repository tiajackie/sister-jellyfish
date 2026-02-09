export function getCurrencySymbol(currencyCode: string): string {
  return {
    "GHS": "GH₵",
    "NGN": "₦",
  }[currencyCode] ?? currencyCode;
}

export function getCurrencyName(currencyCode: string): string {
  return {
    "GHS": "Ghanaian cedi",
    "NGN": "Nigerian naira",
  }[currencyCode] ?? currencyCode;
}

export function getSupportedCurrencies() {
  return [
    "GHS",
    "NGN",
  ];
}
