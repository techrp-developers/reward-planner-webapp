// src/utils/notificationRouting.ts
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import CardGiftcardOutlinedIcon from '@mui/icons-material/CardGiftcardOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import FitnessCenterOutlinedIcon from '@mui/icons-material/FitnessCenterOutlined';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import CakeOutlinedIcon from '@mui/icons-material/CakeOutlined';
import HeadsetMicOutlinedIcon from '@mui/icons-material/HeadsetMicOutlined';
import { AppNotification } from '../api/notificationApi';

export interface NotificationMeta {
  category: 'Orders' | 'Payments' | 'Rewards' | 'Reminders' | 'Updates';
  badgeLabel: string;
  to: string;
  actionLabel: string;
  IconComponent: any;
}

// Only allow known application destinations. Never pass a raw API URL to Link or navigate.
const destinations = new Set([
  '/cart', '/store', '/deals', '/services', '/services/cart', '/services/orders',
  '/services/mutual-funds', '/bbps', '/orders', '/orders/shopping', '/orders/bbps',
  '/chat', '/profile', '/rewards-wallet', '/step-counter', '/measurements', '/my-plan',
  '/games', '/games/quiz', '/games/sudoku', '/games/leaderboard', '/games/quiz/leaderboard',
  '/games/sudoku/leaderboard', '/customer-support', '/support', '/help', '/bus',
]);

function internalRoute(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  let path = value.trim().replace(/\/$/, '');
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  if (base && path.startsWith(base + '/')) path = path.slice(base.length);
  if (destinations.has(path)) return path;
  if (/^\/(?:chat|orders\/shopping|product|services\/(?:category|detail|bundle))\/[1-9]\d*$/.test(path)) return path;
  if (/^\/(?:orders\/bbps|services\/orders)\/[a-zA-Z0-9_-]+$/.test(path)) return path;
  if (path === '/rewards' || path === '/my-rewards') return '/store';
  if (path === '/wallet') return '/rewards-wallet';
  if (path === '/fitness') return '/step-counter';
  if (path === '/insurance') return '/services/category/2';
  const chat = /^\/chat\?(?:id|conversation_id)=([1-9]\d*)$/.exec(path);
  if (chat) return '/chat/' + chat[1];
}

function detail(base: string, id: unknown) {
  if (typeof id !== 'number' && typeof id !== 'string') return base;
  if (/^(none|null|undefined|0)$/i.test(String(id).trim())) return base;
  return internalRoute(base + '/' + String(id).trim()) || base;
}

const normalize = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';

export function resolveNotificationMeta(item: AppNotification): NotificationMeta {
  const metadata = item.metadata;
  const ref = normalize(item.reference_type);
  const screen = normalize(metadata?.screen);
  const action = normalize(item.action);
  const tokens = new Set([item.module, item.type, item.category, ref, screen, /^[\w-]+$/.test(action) ? action : '']
    .flatMap(value => normalize(value).split(/[_\s-]+/)));
  const has = (...names: string[]) => names.some(name => tokens.has(name));
  const explicit = [item.action_url, item.redirectUrl, item.to, item.action]
    .map(internalRoute).find(Boolean);
  const reference = (...types: string[]) => types.includes(ref) ? item.reference_id ?? item.targetId : undefined;

  function meta(category: NotificationMeta['category'], badgeLabel: string, to: string,
    actionLabel: string, IconComponent: NotificationMeta['IconComponent']): NotificationMeta {
    return { category, badgeLabel, to, actionLabel, IconComponent };
  }

  // Prefer specific web links. Older order notifications point at the generic profile page.
  if (explicit) {
    if (explicit.startsWith('/chat/')) return meta('Updates', 'Chat', explicit, 'Open Chat', ChatBubbleOutlineRoundedIcon);
    if (explicit.startsWith('/orders/shopping/')) return meta('Orders', 'Order', explicit, 'View Order', ShoppingBagOutlinedIcon);
    if (explicit.startsWith('/services/orders/')) return meta('Orders', 'Service', explicit, 'View Order', AssignmentOutlinedIcon);
    if (explicit.startsWith('/orders/bbps/')) return meta('Payments', 'BBPS', explicit, 'View Payment', ReceiptLongOutlinedIcon);
  }

  const result = classify();
  if (!explicit || result.to === explicit || result.to.startsWith(explicit + '/') ||
      (explicit === '/profile' && result.category === 'Orders') ||
      (explicit === '/bbps' && result.to.startsWith('/orders/bbps')) ||
      (explicit === '/store' && result.to === '/rewards-wallet')) return result;
  return { ...result, to: explicit, actionLabel: 'View Details' };

  function classify(): NotificationMeta {
    if (has('chat', 'conversation') || item.icon === 'message-circle' || metadata?.conversation_id) {
      const id = metadata?.conversation_id ?? reference('conversation') ?? (!ref ? item.targetId : undefined);
      return meta('Updates', 'Chat', detail('/chat', id), 'Open Chat', ChatBubbleOutlineRoundedIcon);
    }
    if (has('cart') || (has('ecommerce') && (has('abandon') || normalize(item.type).includes('price_drop')))) {
      return meta('Orders', 'Cart', has('service') ? '/services/cart' : '/cart', 'View Cart', ShoppingCartOutlinedIcon);
    }
    if (has('bbps', 'bill', 'recharge', 'electricity')) {
      const id = metadata?.transaction_id ?? reference('transaction', 'bbps_transaction', 'bbps_order');
      if (id || has('order', 'transaction') || explicit === '/orders/bbps') {
        return meta('Payments', 'BBPS', detail('/orders/bbps', id), 'View Payment', ReceiptLongOutlinedIcon);
      }
      return meta('Payments', 'BBPS', '/bbps', 'Pay Bill', ReceiptLongOutlinedIcon);
    }
    if (has('service', 'services', 'servicehome', 'insurance') || metadata?.insurance_type) {
      if (has('order') || metadata?.parent_order_id) {
        const id = metadata?.parent_order_id ?? reference('parent_order', 'service_parent_order');
        return meta('Orders', 'Service', detail('/services/orders', id), 'View Order', AssignmentOutlinedIcon);
      }
      if (has('insurance') || metadata?.insurance_type) {
        return meta('Orders', 'Insurance', '/services/category/2', 'View Insurance', AssignmentOutlinedIcon);
      }
      return meta('Orders', 'Service', '/services', 'View Service', AssignmentOutlinedIcon);
    }
    if (has('order', 'delivery', 'dispatched', 'ecommerce')) {
      const id = metadata?.order_id ?? reference('order', 'shopping_order') ?? (!ref ? item.targetId : undefined);
      return meta('Orders', 'Order', detail('/orders/shopping', id), 'View Order', ShoppingBagOutlinedIcon);
    }
    if (has('wallet')) return meta('Rewards', 'Wallet', '/rewards-wallet', 'View Wallet', AccountBalanceWalletOutlinedIcon);
    if (has('reward', 'rewards', 'coin', 'coins', 'point', 'points', 'cashback')) {
      return meta('Rewards', 'Reward', '/store', 'Explore Rewards', CardGiftcardOutlinedIcon);
    }
    if (has('birthday')) return meta('Updates', 'Birthday', '/chat', 'Wish in Chat', CakeOutlinedIcon);
    if (has('wellness', 'fitness', 'step', 'steps', 'walk', 'streak')) {
      return meta('Reminders', 'Health', '/step-counter', 'Wellness', FitnessCenterOutlinedIcon);
    }
    if (has('todo', 'todolist', 'task')) return meta('Reminders', 'Reminder', '/', 'View Task', NotificationsActiveOutlinedIcon);
    if (has('support', 'ticket')) return meta('Updates', 'Support', '/customer-support', 'View Ticket', HeadsetMicOutlinedIcon);
    if (has('profile')) return meta('Updates', 'Profile', '/profile', 'View Profile', AssignmentOutlinedIcon);
    if (has('game', 'games', 'quiz', 'sudoku')) {
      const game = has('quiz') ? '/quiz' : has('sudoku') ? '/sudoku' : '';
      return meta('Updates', 'Games', '/games' + game + (has('leaderboard') ? '/leaderboard' : ''), 'View Game', CardGiftcardOutlinedIcon);
    }
    if (has('orders')) return meta('Orders', 'Orders', '/orders', 'View Orders', ShoppingBagOutlinedIcon);
    return meta('Updates', typeof item.category === 'string' && item.category || 'Update', '/notifications', 'View Notifications', NotificationsOutlinedIcon);
  }
}
