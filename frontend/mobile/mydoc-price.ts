export type MyDocPrice = { cost?: number; minCost?: number; maxCost?: number };

const numberFmt = new Intl.NumberFormat('ru-KZ', { maximumFractionDigits: 2 });

export function formatMyDocMoney(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? numberFmt.format(value) + ' ₸' : undefined;
}

export function servicePriceLabel({ cost, minCost, maxCost }: MyDocPrice) {
  const low = formatMyDocMoney(minCost);
  const high = formatMyDocMoney(maxCost);
  if (low && high && minCost !== undefined && maxCost !== undefined && minCost <= maxCost) {
    return minCost === maxCost ? low : numberFmt.format(minCost) + '–' + high;
  }
  if (low && !high) return 'от ' + low;
  if (high && !low) return 'до ' + high;
  return formatMyDocMoney(cost) ?? 'Цена не указана';
}
