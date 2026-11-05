/**
 * pawaPay mobile money deposits (v2 API). Used by Smart Pay when
 * PAWAPAY_API_TOKEN is set: once the patient approves the prompt on the
 * phone simulator, the payment is sent to pawaPay and Smart Pay waits for
 * pawaPay's final status (COMPLETED / FAILED) before marking it paid.
 *
 * Sandbox test numbers (no real money): MTN 0763456789 and Airtel
 * 0973456789 always complete; other numbers in pawaPay's testing guide
 * fail on purpose (e.g. MTN 0763456039 = not approved).
 * Docs: https://docs.pawapay.io/v2/api-reference/deposits/initiate-deposit
 */
import { env } from '../../config/env';

export type Network = 'AIRTEL_MONEY' | 'MTN_MONEY';

const PROVIDERS: Record<Network, string> = {
  AIRTEL_MONEY: 'AIRTEL_OAPI_ZMB',
  MTN_MONEY: 'MTN_MOMO_ZMB',
};

export function pawapayEnabled(): boolean {
  return Boolean(env.PAWAPAY_API_TOKEN);
}

function headers() {
  return { Authorization: `Bearer ${env.PAWAPAY_API_TOKEN}`, 'Content-Type': 'application/json' };
}

// pawaPay wants e.g. "600" or "15.5": at most 2 decimals, no trailing zeros.
function amountString(amount: number): string {
  return String(Number(amount.toFixed(2)));
}

export interface DepositResult {
  status: 'ACCEPTED' | 'REJECTED' | 'DUPLICATE_IGNORED' | 'PROCESSING' | 'IN_RECONCILIATION' | 'COMPLETED' | 'FAILED' | 'NOT_FOUND' | string;
  failureMessage?: string;
  providerTransactionId?: string;
}

export async function initiateDeposit(input: {
  depositId: string;
  amount: number;
  phone9: string; // last 9 digits, e.g. 763456789
  network: Network;
  reference: string;
}): Promise<DepositResult> {
  const res = await fetch(`${env.PAWAPAY_BASE_URL}/v2/deposits`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      depositId: input.depositId,
      payer: { type: 'MMO', accountDetails: { phoneNumber: `260${input.phone9}`, provider: PROVIDERS[input.network] } },
      amount: amountString(input.amount),
      currency: 'ZMW',
      clientReferenceId: input.reference,
      customerMessage: 'Smart Mobile Hospital',
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    failureReason?: { failureMessage?: string };
  };
  return { status: body.status ?? (res.ok ? 'ACCEPTED' : 'REJECTED'), failureMessage: body.failureReason?.failureMessage };
}

export async function checkDeposit(depositId: string): Promise<DepositResult> {
  const res = await fetch(`${env.PAWAPAY_BASE_URL}/v2/deposits/${depositId}`, { headers: headers() });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    data?: { status?: string; providerTransactionId?: string; failureReason?: { failureMessage?: string } };
  };
  if (body.status !== 'FOUND' || !body.data) return { status: 'NOT_FOUND' };
  return {
    status: body.data.status ?? 'PROCESSING',
    providerTransactionId: body.data.providerTransactionId,
    failureMessage: body.data.failureReason?.failureMessage,
  };
}
