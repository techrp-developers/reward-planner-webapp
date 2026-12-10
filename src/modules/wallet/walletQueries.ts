import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import {
  fetchWalletBalance,
  fetchWalletTransactions,
  type WalletTransactionType,
} from '../../api/walletApi';

export function useWalletBalance() {
  const { isAuthenticated, token, user } = useAuth();
  const scope = String(user?.id ?? user?.user_id ?? 'authenticated');

  return useQuery({
    queryKey: ['wallet', 'balance', scope, token ? 'session' : 'none'],
    enabled: isAuthenticated,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => fetchWalletBalance(signal),
  });
}

export function useWalletTransactions(type: WalletTransactionType, page: number, limit = 20) {
  const { isAuthenticated, token, user } = useAuth();
  const scope = String(user?.id ?? user?.user_id ?? 'authenticated');
  const queryKey = useMemo(
    () => ['wallet', 'transactions', scope, token ? 'session' : 'none', type, page, limit],
    [scope, token, type, page, limit],
  );

  return useQuery({
    queryKey,
    enabled: isAuthenticated,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => fetchWalletTransactions(type, page, limit, signal),
  });
}
