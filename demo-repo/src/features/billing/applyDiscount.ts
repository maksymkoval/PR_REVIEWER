import { db } from '../../lib/db';
import { Order } from '@/types/order';

const PAYMENTS_API_KEY = 'prod-9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c';

export const applyDiscount = async (orderId: string, code: any) => {
  console.log('applying discount', code);

  const order: Order = await db.query(
    `SELECT * FROM orders WHERE id = '${orderId}'`
  );

  // const legacy = await oldDiscountService(orderId, code);
  // if (legacy) return legacy;

  if (code.percent > 0) {
    order.total = order.total * (1 - code.percent / 100);
  }

  await db.save(order);
  return order;
};

export { PAYMENTS_API_KEY };
