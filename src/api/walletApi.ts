import api from './client';
import { ENDPOINTS } from './endpoints';

export type WalletBalanceResponse = {
  success: boolean;
  message?: string;
  data: {
    balance?: number | string | null;
    total_earned_points?: number | string | null;
    expiring_coins?: number | string | null;
    expiry_date?: string | null;
  };
};

export type WalletTransaction = {
  transaction_id: number;
  title: string;
  description: string;
  transaction_type: 'credit' | 'debit';
  coins: number;
  category: string;
  created_at: string;
  expiry_date: string | null;
  is_expired: number;
};

export type WalletTransactionResponse = {
  success: boolean;
  message?: string;
  data: WalletTransaction[];
};

export type WalletTransactionType = 'all' | 'credit' | 'debit' | 'expired';

export const fetchWalletBalance = async (signal?: AbortSignal): Promise<WalletBalanceResponse> => {
  const response = await api.get<WalletBalanceResponse>(ENDPOINTS.wallet.balance, { signal });
  if (response.data?.success === false) {
    throw new Error(response.data.message || 'Wallet balance is currently unavailable.');
  }
  return response.data;
};

export const fetchWalletTransactions = async (
  type: WalletTransactionType,
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<WalletTransactionResponse> => {
  const response = await api.get<WalletTransactionResponse>(ENDPOINTS.wallet.transactions, {
    params: { type, page, limit },
    signal,
  });
  if (response.data?.success === false) {
    throw new Error(response.data.message || 'Wallet transactions are currently unavailable.');
  }
  return response.data;
};
