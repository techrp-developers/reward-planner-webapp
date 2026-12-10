import { isServicePaymentVerified, servicePaymentStatus } from '../../api/servicePaymentStatus';
import type { ServiceOrder } from '../../api/serviceOrdersApi';

type PaymentRecord = Parameters<typeof servicePaymentStatus>[0];

export function serviceOrderItems(order: ServiceOrder) {
  return ([order.items, order.orders, order.services, order.service_orders].find((items) => Array.isArray(items) && items.length > 0) ??
    (order.service_id || order.service_name ? [order] : [])).filter(Boolean);
}

export function orderPaymentState(order: ServiceOrder, response?: PaymentRecord) {
  const items = serviceOrderItems(order);
  const paid = (status?: string) => isServicePaymentVerified({ payment_status: status });
  const childPaid = items.some((item) => paid(item.payment_status));
  const orderPaid = paid(order.payment_status);
  const orderPayment = servicePaymentStatus({ payment_status: order.payment_status });
  const verified = isServicePaymentVerified(response);
  const reported = servicePaymentStatus(response);
  const paymentStatus = (paid(reported) && !verified ? '' : reported) || orderPayment;
  const terminalPayment = (status?: string) => ['cancelled', 'canceled', 'failed', 'refunded'].includes(servicePaymentStatus({ payment_status: status }));
  const terminal = terminalPayment(paymentStatus);
  const isPaid = !terminal && (verified || orderPaid || (childPaid && items.every((item) => paid(item.payment_status))));
  const pending = ['pending', 'pending_payment'].includes(reported);
  const rejected = response?.success === false || response?.data?.success === false;
  const orderClosed = ['cancelled', 'canceled', 'rejected', 'completed', 'failed', 'refunded'].includes(String(order.status ?? '').trim().toLowerCase());
  return {
    isPaid,
    status: isPaid ? (verified && reported ? reported : 'paid') : paymentStatus,
    canResume: pending && !rejected && !verified && !orderPaid && !childPaid && !orderClosed && !terminalPayment(orderPayment),
    childCanUpload: (status?: string) => !terminal && !terminalPayment(status) && (isPaid || paid(status)),
  };
}
