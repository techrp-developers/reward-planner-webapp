import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Clock3,
  Coins,
  RefreshCw,
  ReceiptText,
  TrendingUp,
  WalletCards,
} from 'lucide-react';
import './RewardsWalletPage.css';
import type { WalletTransaction, WalletTransactionType } from '../../api/walletApi';
import { useWalletBalance, useWalletTransactions } from './walletQueries';
import { getExpiryInformation, getTotalEarnedPoints, parseWalletNumber } from './walletData';

const FILTERS: Array<{ label: string; value: WalletTransactionType }> = [
  { label: 'All Transactions', value: 'all' },
  { label: 'Additions', value: 'credit' },
  { label: 'Deductions', value: 'debit' },
  { label: 'Expired', value: 'expired' },
];

const formatNumber = (value: number | string | null | undefined) => {
  const parsed = parseWalletNumber(value);
  return parsed !== null
    ? parsed.toLocaleString('en-IN', { maximumFractionDigits: 2 })
    : 'Unavailable';
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

function WalletCardSkeleton() {
  return <div className="rp-wallet-summary-skeleton" role="status" aria-label="Loading wallet balance" />;
}

function TransactionSkeleton() {
  return (
    <div className="rp-wallet-transaction rp-wallet-transaction-skeleton" aria-hidden="true">
      <span />
      <div><span /><span /></div>
      <span />
    </div>
  );
}

export default function RewardsWalletPage() {
  const [selectedType, setSelectedType] = useState<WalletTransactionType>('all');
  const [page, setPage] = useState(1);
  const [visibleTransactions, setVisibleTransactions] = useState<WalletTransaction[]>([]);
  const balanceQuery = useWalletBalance();
  const transactionsQuery = useWalletTransactions(selectedType, page, 20);
  const [cacheType, setCacheType] = useState(selectedType);

  useEffect(() => {
    if (selectedType !== cacheType) {
      setVisibleTransactions([]);
      setPage(1);
      setCacheType(selectedType);
    }
  }, [cacheType, selectedType]);

  useEffect(() => {
    if (!transactionsQuery.isSuccess || !transactionsQuery.data) return;
    const incoming = transactionsQuery.data.data;
    if (!Array.isArray(incoming)) return;
    setVisibleTransactions((current) => {
      if (page === 1) return incoming;
      const ids = new Set(current.map((item) => item.transaction_id));
      return [...current, ...incoming.filter((item) => !ids.has(item.transaction_id))];
    });
  }, [page, transactionsQuery.data, transactionsQuery.isSuccess]);

  const balance = balanceQuery.data?.data;
  const hasValidBalanceResponse = balanceQuery.isSuccess && balanceQuery.data?.success !== false;
  const balanceValue = hasValidBalanceResponse ? balance?.balance : null;
  const totalEarned = getTotalEarnedPoints(balance);
  const expiryInformation = getExpiryInformation(balance);

  const changeFilter = (type: WalletTransactionType) => {
    if (type === selectedType) return;
    setSelectedType(type);
    setVisibleTransactions([]);
    setPage(1);
  };

  const hasMore = (transactionsQuery.data?.data?.length ?? 0) >= 20;
  const isInitialLoading = transactionsQuery.isLoading && page === 1;

  return (
    <div className="rp-wallet">
      <div className="rp-wallet-content">
        <header className="rp-wallet-header">
          <h1>My Rewards Wallet</h1>
        </header>

        {balanceQuery.isError ? (
          <div className="rp-wallet-error" role="alert">
            <AlertCircle size={20} aria-hidden="true" />
            <div>
              <p>Wallet balance and expiry information unavailable</p>
              <p>{(balanceQuery.error as Error)?.message || 'Unable to load your wallet balance.'}</p>
              <button type="button" className="rp-wallet-button" onClick={() => void balanceQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" /> Retry
              </button>
            </div>
          </div>
        ) : balanceQuery.isLoading ? (
          <WalletCardSkeleton />
        ) : (
          <section className="rp-wallet-summary" aria-label="Wallet summary">
            <div className="rp-wallet-balance">
              <div className="rp-wallet-balance-label">
                <span className="rp-wallet-emblem"><WalletCards size={21} aria-hidden="true" /></span>
                <h2>Available balance</h2>
              </div>
              <p className="rp-wallet-value">
                <strong>{formatNumber(balanceValue)}</strong>
                <span>RP Points</span>
              </p>
              <p className="rp-wallet-conversion">
                <Coins size={14} aria-hidden="true" /> 1 Coin = ₹1
              </p>
              <span className="rp-wallet-coin-watermark" aria-hidden="true" />
            </div>
            <div className="rp-wallet-metrics">
              <div className="rp-wallet-metric">
                <span className="rp-wallet-metric-icon rp-wallet-mint"><TrendingUp size={18} aria-hidden="true" /></span>
                <div>
                  <p className="rp-wallet-metric-label">Total earned</p>
                  <p className="rp-wallet-metric-value">{formatNumber(totalEarned)} <span>RP Points</span></p>
                </div>
              </div>
              <div className="rp-wallet-metric">
                <span className="rp-wallet-metric-icon rp-wallet-gold"><Clock3 size={18} aria-hidden="true" /></span>
                <div>
                  <p className="rp-wallet-metric-label">Expiring coins</p>
                  {expiryInformation.status === 'expiring' ? (
                    <>
                      <p className="rp-wallet-metric-value">{formatNumber(expiryInformation.coins)} <span>{expiryInformation.coins === 1 ? 'Coin' : 'Coins'}</span></p>
                      <p className="rp-wallet-metric-note">Expires {formatDate(expiryInformation.expiryDate)}</p>
                    </>
                  ) : (
                    <p className="rp-wallet-metric-note">
                      {expiryInformation.status === 'none' ? 'No points are expiring soon' : 'Expiry information unavailable'}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="rp-wallet-history" aria-labelledby="transaction-history-title">
          <div className="rp-wallet-history-head">
            <h2 id="transaction-history-title">
              <span className="rp-wallet-history-icon"><ReceiptText size={18} aria-hidden="true" /></span>
              Transaction History
            </h2>
            <div className="rp-wallet-filters" role="tablist" aria-label="Filter wallet transactions">
              {FILTERS.map((filter) => {
                const active = selectedType === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => changeFilter(filter.value)}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rp-wallet-history-body">
            {isInitialLoading ? (
              <div role="status" aria-label="Loading transactions">
                <TransactionSkeleton />
                <TransactionSkeleton />
                <TransactionSkeleton />
              </div>
            ) : transactionsQuery.isError ? (
              <div className="rp-wallet-error" role="alert">
                <AlertCircle size={20} aria-hidden="true" />
                <div>
                  <p>Transactions unavailable</p>
                  <p>{(transactionsQuery.error as Error)?.message || 'Unable to load wallet transactions.'}</p>
                  <button type="button" className="rp-wallet-button" onClick={() => void transactionsQuery.refetch()}>
                    <RefreshCw size={15} aria-hidden="true" /> Retry
                  </button>
                </div>
              </div>
            ) : visibleTransactions.length === 0 ? (
              <div className="rp-wallet-empty">
                <span className="rp-wallet-history-icon"><ReceiptText size={22} aria-hidden="true" /></span>
                <p>
                  {selectedType === 'credit'
                    ? 'No additions found'
                    : selectedType === 'debit'
                      ? 'No deductions found'
                      : selectedType === 'expired'
                        ? 'No expired transactions found'
                        : 'No transactions found'}
                </p>
              </div>
            ) : (
              visibleTransactions.map((transaction) => {
                const isCredit = transaction.transaction_type === 'credit';
                const expired = Number(transaction.is_expired) === 1;
                const coins = typeof transaction.coins === 'number' ? transaction.coins : Number(transaction.coins);
                const status = expired ? 'expired' : isCredit ? 'credit' : 'debit';
                const StatusIcon = expired ? Clock3 : isCredit ? ArrowDownLeft : ArrowUpRight;

                return (
                  <article key={transaction.transaction_id} className="rp-wallet-transaction" data-status={status}>
                    <span className="rp-wallet-transaction-icon"><StatusIcon size={19} aria-hidden="true" /></span>
                    <div className="rp-wallet-transaction-details">
                      <h3>{transaction.title || 'Wallet transaction'}</h3>
                      {transaction.description && <p>{transaction.description}</p>}
                    </div>
                    <div className="rp-wallet-transaction-meta">
                      <span>{formatDateTime(transaction.created_at)}</span>
                      {transaction.category && <span>{transaction.category}</span>}
                    </div>
                    <div className="rp-wallet-transaction-value">
                      <p>{isCredit ? '+' : '-'}{formatNumber(Number.isFinite(coins) ? coins : null)} <span>RP</span></p>
                      <span className="rp-wallet-transaction-status">{expired ? 'Expired' : isCredit ? 'Credit' : 'Debit'}</span>
                    </div>
                  </article>
                );
              })
            )}

            {!isInitialLoading && !transactionsQuery.isError && visibleTransactions.length > 0 && hasMore && (
              <div className="rp-wallet-pagination">
                <button
                  type="button"
                  className="rp-wallet-button"
                  disabled={transactionsQuery.isFetching}
                  onClick={() => setPage((current) => current + 1)}
                >
                  {transactionsQuery.isFetching ? <RefreshCw className="rp-wallet-spin" size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                  {transactionsQuery.isFetching ? 'Loading...' : 'Load more'}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
