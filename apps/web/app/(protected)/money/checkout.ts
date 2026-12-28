import { financeRequest } from '../finance-ui';

type CheckoutResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type Order = {
  paymentId: string;
  orderId: string;
  keyId: string;
  amountMinor: number;
  currency: 'INR';
  name: string;
  description: string;
  checkoutMode: 'test' | 'live' | 'mock';
  mockConfirmation?: { razorpayPaymentId: string; razorpaySignature: string };
};

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      amount: number;
      currency: 'INR';
      order_id: string;
      name: string;
      description: string;
      handler: (result: CheckoutResponse) => void;
      modal: { ondismiss: () => void };
      theme: { color: string };
    }) => { open: () => void };
  }
}

let loading: Promise<void> | undefined;

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(fail, 12_000);
    function fail() {
      window.clearTimeout(timer);
      script.remove();
      loading = undefined;
      reject(new Error('Razorpay Checkout could not load. Check your connection and try again.'));
    }
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      if (!window.Razorpay) return fail();
      window.clearTimeout(timer);
      resolve();
    };
    document.head.appendChild(script);
  });
  return loading;
}

export async function openCheckout(tenantId: string, mode: 'live' | 'test' | 'mock', selection:
  | { kind: 'client'; subscriptionId: string; installmentNumber: number; amount: string }
  | { kind: 'organization'; organizationId: string; amount: string },
  onSubmitted: (paymentId: string) => void,
) {
  if (mode !== 'mock') await loadCheckout();
  const order = await financeRequest<Order>('/api/money/razorpay/order', {
    method: 'POST', body: { tenantId, ...selection },
  });
  let result: CheckoutResponse | null;

  if (order.checkoutMode === 'mock' && order.mockConfirmation) {
    result = {
      razorpay_order_id: order.orderId,
      razorpay_payment_id: order.mockConfirmation.razorpayPaymentId,
      razorpay_signature: order.mockConfirmation.razorpaySignature,
    };
  } else {
    const Razorpay = window.Razorpay;
    if (!Razorpay) throw new Error('Checkout settings changed. Refresh Payments to try again.');
    result = await new Promise<CheckoutResponse | null>((resolve) => {
      new Razorpay({
        key: order.keyId, amount: order.amountMinor, currency: order.currency,
        name: order.name, description: order.description, order_id: order.orderId,
        handler: resolve, modal: { ondismiss: () => resolve(null) }, theme: { color: '#0066cc' },
      }).open();
    });
  }

  if (!result) return { state: 'closed' as const, paymentId: order.paymentId };
  onSubmitted(order.paymentId);
  try {
    const confirmation = await financeRequest<{ status: string }>('/api/money/razorpay/confirm', {
      method: 'POST',
      body: {
        tenantId, paymentId: order.paymentId, razorpayOrderId: result.razorpay_order_id,
        razorpayPaymentId: result.razorpay_payment_id, razorpaySignature: result.razorpay_signature,
      },
    });
    return { state: confirmation.status === 'confirmed' ? 'confirmed' as const : 'pending' as const, paymentId: order.paymentId };
  } catch {
    return { state: 'pending' as const, paymentId: order.paymentId };
  }
}
