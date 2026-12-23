import { Model } from 'objection';
import { castArray, groupBy } from 'lodash';
import { bignumber, BigNumber } from 'mathjs';
import * as moment from 'moment';
import { ItemEntry } from '@/modules/TransactionItemEntry/models/ItemEntry';
import { getTransactionTypeLabel } from '@/modules/BankingTransactions/utils';
import { TInventoryTransactionDirection } from '../types/InventoryCost.types';
import { TenantBaseModel } from '@/modules/System/models/TenantBaseModel';
import { InventoryTransactionMeta } from './InventoryTransactionMeta';

/** Combines equal-price groups into one tax-exclusive total per item. */
function sumItemTotals(
  rows: (InventoryTransaction & { taxRate: number | null })[],
) {
  return Object.values(groupBy(rows, 'itemId')).map(
    /** Weights each base-currency price by its movement quantity. */
    (groups: typeof rows) => {
      let quantity: BigNumber | null = null;
      let cost: BigNumber | null = null;
      for (const { quantity: units, rate, taxRate } of groups) {
        if (units == null) continue;
        quantity = (quantity ?? bignumber(0)).plus(units);
        if (rate == null) continue;
        const amount = bignumber(rate).times(units);
        cost = (cost ?? bignumber(0)).plus(
          taxRate
            ? amount.times(100).dividedBy(bignumber(100).plus(taxRate))
            : amount,
        );
      }
      return {
        itemId: groups[0].itemId,
        quantity: quantity?.toNumber() ?? null,
        cost: cost?.toNumber() ?? null,
      };
    },
  );
}

export class InventoryTransaction extends TenantBaseModel {
  date!: Date | string;
  direction!: TInventoryTransactionDirection;
  itemId!: number;
  quantity!: number | null;
  rate!: number;
  transactionType!: string;
  transactionId!: number;
  costAccountId?: number;
  entryId!: number;

  createdAt?: Date;
  updatedAt?: Date;

  warehouseId?: number;
  batchId?: number;
  meta?: InventoryTransactionMeta;

  /**
   * Table name
   */
  static get tableName() {
    return 'inventory_transactions';
  }

  /**
   * Model timestamps.
   */
  static get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Retrieve formatted reference type.
   * @return {string}
   */
  get transcationTypeFormatted(): string {
    return getTransactionTypeLabel(this.transactionType);
  }

  /**
   * Model modifiers.
   */
  static get modifiers() {
    return {
      filterDateRange(
        query,
        startDate,
        endDate,
        type: moment.unitOfTime.StartOf = 'day',
      ) {
        const dateFormat = 'YYYY-MM-DD';
        const fromDate = moment(startDate).startOf(type).format(dateFormat);
        const toDate = moment(endDate).endOf(type).format(dateFormat);

        if (startDate) {
          query.where('date', '>=', fromDate);
        }
        if (endDate) {
          query.where('date', '<=', toDate);
        }
      },

      /** Groups movements by price and embedded tax for both item reports. */
      itemsTotals(builder) {
        const inclusiveEntries = ItemEntry.query()
          .select('id', 'referenceType', 'referenceId', 'taxRate')
          .where('isInclusiveTax', true)
          .as('entry');

        builder.leftJoin(inclusiveEntries, {
          'entry.id': 'inventory_transactions.entryId',
          'entry.referenceType': 'inventory_transactions.transactionType',
          'entry.referenceId': 'inventory_transactions.transactionId',
        });
        builder.select('itemId', 'rate', 'entry.taxRate');
        builder.sum('quantity as quantity');
        builder.groupBy('itemId', 'rate', 'entry.taxRate');
        builder.runAfter(sumItemTotals);
      },

      INDirection(builder) {
        builder.where('direction', 'IN');
      },

      OUTDirection(builder) {
        builder.where('direction', 'OUT');
      },

      /**
       * Filters transactions by the given branches.
       */
      filterByBranches(query, branchesIds) {
        const formattedBranchesIds = castArray(branchesIds);

        query.whereIn('branch_id', formattedBranchesIds);
      },

      /**
       * Filters transactions by the given warehosues.
       */
      filterByWarehouses(query, warehousesIds) {
        const formattedWarehousesIds = castArray(warehousesIds);

        query.whereIn('warehouse_id', formattedWarehousesIds);
      },
    };
  }

  /**
   * Relationship mapping.
   */
  static get relationMappings() {
    const { Item } = require('../../Items/models/Item');
    const {
      ItemEntry,
    } = require('../../TransactionItemEntry/models/ItemEntry');
    const { InventoryTransactionMeta } = require('./InventoryTransactionMeta');
    const { InventoryCostLotTracker } = require('./InventoryCostLotTracker');
    const { Batch } = require('../../EE/Batches/models/Batch');

    return {
      // Transaction meta.
      meta: {
        relation: Model.HasOneRelation,
        modelClass: InventoryTransactionMeta,
        join: {
          from: 'inventory_transactions.id',
          to: 'inventory_transaction_meta.inventoryTransactionId',
        },
      },
      // Item cost aggregated.
      itemCostAggregated: {
        relation: Model.HasOneRelation,
        modelClass: InventoryCostLotTracker,
        join: {
          from: 'inventory_transactions.itemId',
          to: 'inventory_cost_lot_tracker.itemId',
        },
        filter(query) {
          query.select('itemId');
          query.sum('cost as cost');
          query.sum('quantity as quantity');
          query.groupBy('itemId');
        },
      },
      costLotAggregated: {
        relation: Model.HasOneRelation,
        modelClass: InventoryCostLotTracker,
        join: {
          from: 'inventory_transactions.id',
          to: 'inventory_cost_lot_tracker.inventoryTransactionId',
        },
        filter(query) {
          query.sum('cost as cost');
          query.sum('quantity as quantity');
          query.groupBy('inventoryTransactionId');
        },
      },
      item: {
        relation: Model.BelongsToOneRelation,
        modelClass: Item,
        join: {
          from: 'inventory_transactions.itemId',
          to: 'items.id',
        },
      },
      itemEntry: {
        relation: Model.BelongsToOneRelation,
        modelClass: ItemEntry,
        join: {
          from: 'inventory_transactions.entryId',
          to: 'items_entries.id',
        },
      },

      batch: {
        relation: Model.BelongsToOneRelation,
        modelClass: Batch,
        join: {
          from: 'inventory_transactions.batchId',
          to: 'batches.id',
        },
      },
    };
  }
}
