type PaymentResponse = {
  success?: boolean;
  verified?: boolean;
  payment_status?: string;
  status?: string;
  data?: PaymentResponse;
};

export function servicePaymentStatus(response: PaymentResponse | undefined): string {
  const payment = response?.data?.payment_status ?? response?.payment_status;
  const status = String(payment ?? response?.data?.status ?? response?.status ?? '').trim().toLowerCase();
  return payment == null && status === 'success' ? '' : status;
}

export function isServicePaymentVerified(response: PaymentResponse | undefined): boolean {
  if (response?.success === false || response?.verified === false ||
    response?.data?.success === false || response?.data?.verified === false) return false;
  const status = servicePaymentStatus(response);
  if (status) return ['paid', 'captured', 'verified', 'success'].includes(status);
  return response?.verified === true || response?.data?.verified === true;
}
