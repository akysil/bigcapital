import type { BillPayment } from '../models/BillPayment';
import { BillPaymentAccrualGL } from './BillPaymentAccrualGL';

it.each([
  [1.4, 4, 0],
  [1.6, 0, 4],
])(
  'attributes the A/P exchange adjustment to the vendor at rate %s',
  /** Checks both payable entries for a partial payment against a EUR bill. */
  (exchangeRate, debit, credit) => {
    const payment = {
      vendorId: 7,
      currencyCode: 'EUR',
      exchangeRate,
      localAmount: 40 * exchangeRate,
      entries: [{ paymentAmount: 40, bill: { exchangeRate: 1.5 } }],
    } as BillPayment;
    const ledger = new BillPaymentAccrualGL(payment)
      .setAPAccountId(10)
      .setGainLossAccountId(20)
      .setBaseCurrency('USD')
      .getBillPaymentLedger();

    expect(ledger.whereContactId(payment.vendorId).getEntries()).toMatchObject([
      { accountId: 10, debit: payment.localAmount },
      { accountId: 10, debit, credit },
    ]);
  },
);
