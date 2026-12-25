import { faker } from '@faker-js/faker';
import { InventoryTransaction } from '@/modules/InventoryCost/models/InventoryTransaction';
import { Item } from '@/modules/Items/models/Item';
import { ItemEntry } from '@/modules/TransactionItemEntry/models/ItemEntry';
import { authHeaders } from './_utils/gl';
import { getTenantDb } from './_utils/reconciliation';
import request = require('supertest');
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Financial Statements (e2e)', () => {
  const baseQuery = {
    fromDate: '2023-01-01',
    toDate: '2023-12-31',
  };

  it('/reports/balance-sheet (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/balance-sheet')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/profit-loss-sheet (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/profit-loss-sheet')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/trial-balance-sheet (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/trial-balance-sheet')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/general-ledger (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/general-ledger')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/journal (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/journal')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/cashflow-statement (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/cashflow-statement')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/receivable-aging-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/receivable-aging-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/payable-aging-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/payable-aging-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/customer-balance-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/customer-balance-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/vendor-balance-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/vendor-balance-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it.each(['SaleInvoice', 'SaleReceipt', 'Bill'])(
    'by-items reports exclude embedded tax from %s amounts and weighted averages',
    /** Seed stored lines directly because receipts have no tax mode switch. */
    async (transactionType) => {
      const db = await getTenantDb();
      const purchase = transactionType === 'Bill';
      const cost = purchase ? 'purchase_cost' : 'sold_cost';
      const average = purchase ? 'average_cost_price' : 'average_sell_price';

      /** Creates an isolated inventory item for the report filter. */
      const createItem = () =>
        Item.query(db).insert({ name: faker.string.uuid(), type: 'inventory' });
      const inclusive = await createItem();
      const exclusive = await createItem();

      /** Records the entered rate on both the source line and its movement. */
      const record = async (
        itemId: number,
        quantity: number,
        rate: number,
        isInclusiveTax: number,
        taxRate: number,
      ) => {
        const transactionId = faker.number.int({ min: 100000, max: 999999 });
        const line = { itemId, quantity, rate };
        const entry = await ItemEntry.query(db).insert({
          ...line,
          referenceType: transactionType,
          referenceId: String(transactionId),
          isInclusiveTax,
          taxRate,
        });
        await InventoryTransaction.query(db).insert({
          ...line,
          transactionType,
          transactionId,
          entryId: entry.id,
          date: baseQuery.fromDate,
          direction: purchase ? 'IN' : 'OUT',
        });
      };

      /** Reads the two test items from the corresponding report. */
      const report = async () => {
        const res = await request(app.getHttpServer())
          .get(
            purchase
              ? '/reports/purchases-by-items'
              : '/reports/sales-by-items',
          )
          .query({ ...baseQuery, 'items_ids[]': [inclusive.id, exclusive.id] })
          .set(authHeaders())
          .expect(200);
        return res.body.data;
      };

      await record(inclusive.id, 1, 120, 1, 20);
      await record(exclusive.id, 1, 100, 0, 20);
      const pair = await report();
      await record(inclusive.id, 2, 40, 0, 20);
      await record(exclusive.id, 2, 40, 1, 0);
      const mixed = await report();

      expect({ pair, mixed }).toMatchObject({
        pair: {
          items: [
            { [cost]: 100, [average]: 100 },
            { [cost]: 100, [average]: 100 },
          ],
          total: { [cost]: 200 },
        },
        mixed: {
          items: [
            { [cost]: 180, [average]: 60 },
            { [cost]: 180, [average]: 60 },
          ],
        },
      });
    },
  );

  it('/reports/sales-by-items (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/sales-by-items')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/purchases-by-items (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/purchases-by-items')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/inventory-valuation (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/inventory-valuation')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/inventory-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/inventory-summary')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/inventory-item-details (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/inventory-item-details')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/sales-tax-liability-summary (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/sales-tax-liability-summary')
      .query({ ...baseQuery, basis: 'accrual' })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/transactions-by-customers (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/transactions-by-customers')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/transactions-by-vendors (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/transactions-by-vendors')
      .query(baseQuery)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/reports/transactions-by-reference (GET)', () => {
    return request(app.getHttpServer())
      .get('/reports/transactions-by-reference')
      .query({
        ...baseQuery,
        referenceId: '1',
        referenceType: 'SaleInvoice',
      })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  describe('comparison percentage change', () => {
    it('/reports/balance-sheet (GET) enables amount change and previous periods', () => {
      return request(app.getHttpServer())
        .get('/reports/balance-sheet')
        .query({
          ...baseQuery,
          previousPeriodPercentageChange: true,
          previousYearPercentageChange: true,
        })
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .expect(200)
        .expect((res) => {
          expect(res.body.query.previous_period_amount_change).toBe(true);
          expect(res.body.query.previous_period).toBe(true);
          expect(res.body.query.previous_year_amount_change).toBe(true);
          expect(res.body.query.previous_year).toBe(true);
        });
    });

    it('/reports/profit-loss-sheet (GET) enables amount change and previous periods', () => {
      return request(app.getHttpServer())
        .get('/reports/profit-loss-sheet')
        .query({
          ...baseQuery,
          previousPeriodPercentageChange: true,
          previousYearPercentageChange: true,
        })
        .set('organization-id', orgainzationId)
        .set('Authorization', AuthorizationHeader)
        .expect(200)
        .expect((res) => {
          expect(res.body.query.previous_period_amount_change).toBe(true);
          expect(res.body.query.previous_period).toBe(true);
          expect(res.body.query.previous_year_amount_change).toBe(true);
          expect(res.body.query.previous_year).toBe(true);
        });
    });
  });
});
