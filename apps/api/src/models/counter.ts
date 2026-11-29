import { Schema, model } from "mongoose";

/** Atomic counters, for example the order number of each account. */
const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export const Counter = model("Counter", counterSchema);

/** Order numbers start at 1001 for each account. */
export async function nextOrderNumber(accountId: string): Promise<number> {
  const counter = await Counter.findOneAndUpdate(
    { _id: `order:${accountId}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  return 1000 + (counter?.seq ?? 1);
}
