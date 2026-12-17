import type { WalletBalanceResponse } from '../../api/walletApi';

type WalletBalance = Partial<WalletBalanceResponse['data']> | null | undefined;

export function parseWalletNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;

  const parsed = Number(value.trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export type ExpiryInformation =
  | { status: 'unavailable' }
  | { status: 'none' }
  | { status: 'expiring'; coins: number; expiryDate: string };

export function getTotalEarnedPoints(balance: WalletBalance): number | null {
  if (!balance) return null;
  return parseWalletNumber(balance.total_earned_points);
}

export function getExpiryInformation(balance: WalletBalance): ExpiryInformation {
  if (!balance) {
    return { status: 'unavailable' };
  }

  const coins = parseWalletNumber(balance.expiring_coins);
  if (coins === null) return { status: 'unavailable' };
  if (coins === 0) return { status: 'none' };

  const expiryDate = balance.expiry_date;
  if (typeof expiryDate !== 'string' || !expiryDate.trim()) {
    return { status: 'unavailable' };
  }

  const normalizedDate = expiryDate.includes(' ')
    ? expiryDate.replace(' ', 'T')
    : expiryDate;
  if (Number.isNaN(new Date(normalizedDate).getTime())) {
    return { status: 'unavailable' };
  }

  return { status: 'expiring', coins, expiryDate: normalizedDate };
}
