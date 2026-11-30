/**
 * Demo data: the coffee cart from the product spec ("קפה בשדרה") with 7 suppliers and past orders.
 * Run: npm run seed   (deletes and re-creates only the demo account)
 * Login: demo@fetch.co.il / demo1234
 */
import { addDays, israelNow, shekelsToAgorot, type SupplierOrderStatus, type UnitId } from "@fetch/shared";
import { randomUUID } from "node:crypto";
import { config } from "../config.ts";
import { connectDb, disconnectDb } from "../db.ts";
import { hashPassword } from "../lib/auth.ts";
import { Account } from "../models/account.ts";
import { Counter } from "../models/counter.ts";
import { Order } from "../models/order.ts";
import { Product } from "../models/product.ts";
import { Session } from "../models/session.ts";
import { Supplier } from "../models/supplier.ts";
import { User } from "../models/user.ts";
import { createOrder } from "../services/orders.ts";

const DEMO_EMAIL = "demo@fetch.co.il";

type P = [name: string, price: number, unit: UnitId, emoji: string, category: string, extra?: Partial<{ packSize: number; step: number; description: string; favorite: boolean; sku: string }>];

const SUPPLIERS: {
  name: string;
  category: string;
  contactName: string;
  whatsappPhone: string;
  minOrder: number;
  deliveryDays: number[];
  orderCutoffTime: string;
  deliveryFee?: number;
  paymentTerms: string;
  orderNotes?: string;
  products: P[];
}[] = [
  {
    name: "מחלבת הגבעה",
    category: "dairy",
    contactName: "יוסי כהן",
    whatsappPhone: "972500000101",
    minOrder: 300,
    deliveryDays: [0, 2, 4],
    orderCutoffTime: "14:00",
    paymentTerms: "שוטף + 30",
    products: [
      ["חלב 3%", 72, "case", "🥛", "חלב", { packSize: 12, description: "ארגז 12 קרטונים של 1 ליטר", favorite: true, sku: "10231" }],
      ["חלב שיבולת שועל ברִיסטה", 84, "case", "🌾", "חלב", { packSize: 6, description: "ארגז 6 יח׳ של 1 ליטר", sku: "10877" }],
      ["חלב סויה", 108, "case", "🫘", "חלב", { packSize: 12, sku: "10912" }],
      ["שמנת מתוקה 32%", 14, "unit", "🍶", "שמנת וחמאה", { description: "1 ליטר", favorite: true, sku: "20410" }],
      ["חמאה", 9.5, "unit", "🧈", "שמנת וחמאה", { description: "200 גרם" }],
      ["גבינה לבנה 5%", 26, "unit", "🧀", "גבינות", { description: "1 ק״ג" }],
      ["גבינת שמנת", 31, "unit", "🧀", "גבינות", { description: "1 ק״ג, למריחה" }],
      ["יוגורט יווני", 22, "unit", "🥣", "גבינות", { description: "1 ק״ג" }],
    ],
  },
  {
    name: "מאפיית השכונה",
    category: "bakery",
    contactName: "רונית לוי",
    whatsappPhone: "972500000102",
    minOrder: 200,
    deliveryDays: [0, 1, 2, 3, 4, 5],
    orderCutoffTime: "20:00",
    paymentTerms: "שוטף + 15",
    orderNotes: "אספקה עד 06:30",
    products: [
      ["קרואסון חמאה", 5.5, "unit", "🥐", "מאפים", { favorite: true }],
      ["קרואסון שקדים", 7, "unit", "🥐", "מאפים"],
      ["מאפה גבינה", 6, "unit", "🧀", "מאפים"],
      ["מאפין אוכמניות", 7.5, "unit", "🧁", "מאפים"],
      ["עוגיות שוקולד צ׳יפס", 45, "tray", "🍪", "מאפים", { packSize: 20, description: "מגש 20 עוגיות" }],
      ["כריך טונה", 9, "unit", "🥪", "כריכים", { favorite: true }],
      ["כריך מוצרלה ופסטו", 9, "unit", "🥪", "כריכים"],
      ["כריך חביתה", 8.5, "unit", "🥪", "כריכים"],
      ["בייגל ירושלמי", 4, "unit", "🥯", "לחמים"],
      ["לחם מחמצת", 18, "unit", "🍞", "לחמים"],
    ],
  },
  {
    name: "בית הקלייה",
    category: "coffee",
    contactName: "אבי מזרחי",
    whatsappPhone: "972500000103",
    minOrder: 500,
    deliveryDays: [1, 3],
    orderCutoffTime: "12:00",
    paymentTerms: "שוטף + 30",
    products: [
      ["פולי קפה – בלנד הבית", 95, "kg", "☕", "פולי קפה", { favorite: true, step: 1 }],
      ["פולי קפה – אספרסו חזק", 105, "kg", "☕", "פולי קפה", { step: 1 }],
      ["פולי קפה – נטול קפאין", 110, "kg", "☕", "פולי קפה", { step: 1 }],
      ["סירופ וניל", 32, "bottle", "🍯", "סירופים", { description: "750 מ״ל" }],
      ["סירופ קרמל", 32, "bottle", "🍯", "סירופים", { description: "750 מ״ל" }],
      ["אבקת שוקו", 38, "kg", "🍫", "אבקות", { step: 1 }],
      ["צ׳אי לאטה – אבקה", 79, "kg", "🫖", "אבקות", { step: 1 }],
      ["תה ירוק", 45, "pack", "🍵", "תה", { packSize: 100, description: "100 שקיקים" }],
    ],
  },
  {
    name: "משקאות המרכז",
    category: "drinks",
    contactName: "דני אברהם",
    whatsappPhone: "972500000104",
    minOrder: 400,
    deliveryDays: [0, 3],
    orderCutoffTime: "16:00",
    paymentTerms: "מזומן / העברה בנקאית",
    products: [
      ["קולה 330 מ״ל", 62, "pack", "🥤", "משקאות קלים", { packSize: 24 }],
      ["קולה זירו 330 מ״ל", 62, "pack", "🥤", "משקאות קלים", { packSize: 24 }],
      ["תה קר אפרסק", 70, "pack", "🍑", "משקאות קלים", { packSize: 24, description: "500 מ״ל" }],
      ["משקה אנרגיה", 140, "pack", "⚡", "משקאות קלים", { packSize: 24 }],
      ["מים מינרליים 500 מ״ל", 28, "pack", "💧", "מים וסודה", { packSize: 24, favorite: true }],
      ["סודה 1.5 ליטר", 24, "pack", "🫧", "מים וסודה", { packSize: 6 }],
      ["מיץ תפוזים סחוט", 16, "bottle", "🍊", "מיצים", { description: "1 ליטר" }],
      ["לימונענע", 14, "bottle", "🍋", "מיצים", { description: "1 ליטר" }],
    ],
  },
  {
    name: "משק לוי – ירקות ופירות",
    category: "produce",
    contactName: "משה לוי",
    whatsappPhone: "972500000105",
    minOrder: 150,
    deliveryDays: [0, 1, 2, 3, 4, 5],
    orderCutoffTime: "18:00",
    paymentTerms: "שוטף + 15",
    products: [
      ["עגבניות", 7.9, "kg", "🍅", "ירקות"],
      ["מלפפונים", 6.9, "kg", "🥒", "ירקות"],
      ["חסה ערבית", 5, "unit", "🥬", "ירקות"],
      ["בצל", 4.5, "kg", "🧅", "ירקות"],
      ["נענע", 4, "unit", "🌿", "עלים ותבלינים", { description: "צרור" }],
      ["לימונים", 9.9, "kg", "🍋", "פירות"],
      ["אבוקדו", 16, "kg", "🥑", "פירות"],
      ["תפוזים לסחיטה", 4.9, "kg", "🍊", "פירות", { step: 5 }],
      ["בננות", 8.9, "kg", "🍌", "פירות"],
    ],
  },
  {
    name: "אריזות פלוס",
    category: "packaging",
    contactName: "שירן דוד",
    whatsappPhone: "972500000106",
    minOrder: 250,
    deliveryDays: [2],
    orderCutoffTime: "12:00",
    deliveryFee: 30,
    paymentTerms: "שוטף + 30",
    products: [
      ["כוס נייר 8oz", 0.45, "unit", "☕", "כוסות ומכסים", { step: 50, favorite: true }],
      ["מכסה לכוס 8oz", 0.25, "unit", "🔘", "כוסות ומכסים", { step: 50 }],
      ["כוס נייר 12oz", 0.55, "unit", "☕", "כוסות ומכסים", { step: 50 }],
      ["מכסה לכוס 12oz", 0.3, "unit", "🔘", "כוסות ומכסים", { step: 50 }],
      ["מגש נשיאה ל-4 כוסות", 0.9, "unit", "🧺", "כוסות ומכסים", { step: 25 }],
      ["שקית נייר לכריך", 0.2, "unit", "🛍️", "שקיות", { step: 100 }],
      ["מפיות", 18, "pack", "🧻", "כלים ומפיות", { packSize: 500 }],
      ["כפיות עץ", 42, "pack", "🥄", "כלים ומפיות", { packSize: 1000 }],
      ["קשיות נייר", 35, "pack", "🥤", "כלים ומפיות", { packSize: 500 }],
    ],
  },
  {
    name: "נקי פרו",
    category: "cleaning",
    contactName: "עומר חדד",
    whatsappPhone: "972500000107",
    minOrder: 200,
    deliveryDays: [3],
    orderCutoffTime: "10:00",
    paymentTerms: "שוטף + 30",
    products: [
      ["נוזל כלים", 24, "unit", "🧴", "ניקוי", { description: "4 ליטר" }],
      ["אקונומיקה", 15, "unit", "🧴", "ניקוי", { description: "4 ליטר" }],
      ["ספריי חיטוי", 19, "unit", "🫧", "ניקוי", { description: "750 מ״ל" }],
      ["ספוגים", 12, "pack", "🧽", "ניקוי", { packSize: 10 }],
      ["מגבות נייר", 32, "pack", "🧻", "נייר ושקיות", { packSize: 6 }],
      ["שקיות אשפה 100 ליטר", 22, "pack", "🗑️", "נייר ושקיות", { packSize: 20 }],
      ["כפפות ניטריל", 29, "pack", "🧤", "כפפות", { packSize: 100 }],
    ],
  },
];

/** Past orders: [days ago, status, [product name, quantity][]] */
const PAST_ORDERS: [number, SupplierOrderStatus, [string, number][]][] = [
  [33, "supplied", [["חלב 3%", 3], ["שמנת מתוקה 32%", 5], ["קרואסון חמאה", 20], ["כריך טונה", 10], ["כוס נייר 8oz", 200], ["מכסה לכוס 8oz", 200]]],
  [26, "supplied", [["חלב 3%", 2], ["חלב שיבולת שועל ברִיסטה", 2], ["פולי קפה – בלנד הבית", 5], ["סירופ וניל", 2], ["מים מינרליים 500 מ״ל", 3]]],
  [19, "supplied", [["חלב 3%", 3], ["קרואסון חמאה", 24], ["קרואסון שקדים", 12], ["כריך טונה", 12], ["עגבניות", 4], ["מלפפונים", 3], ["לימונים", 2]]],
  [12, "supplied", [["פולי קפה – בלנד הבית", 6], ["פולי קפה – אספרסו חזק", 2], ["כוס נייר 8oz", 300], ["מכסה לכוס 8oz", 300], ["מפיות", 2], ["נוזל כלים", 2], ["מגבות נייר", 3]]],
  [5, "supplied", [["חלב 3%", 3], ["שמנת מתוקה 32%", 4], ["קרואסון חמאה", 20], ["כריך טונה", 10], ["כריך מוצרלה ופסטו", 8], ["מים מינרליים 500 מ״ל", 2], ["קולה 330 מ״ל", 1]]],
  [1, "confirmed", [["חלב 3%", 2], ["חלב שיבולת שועל ברִיסטה", 1], ["קרואסון חמאה", 18], ["עגבניות", 3], ["אבוקדו", 2]]],
];

async function seed() {
  await connectDb(config.MONGODB_URI);

  const old = await Account.findOne({ email: DEMO_EMAIL }).lean();
  if (old) {
    await Promise.all([
      User.deleteMany({ accountId: old._id }),
      Session.deleteMany({ accountId: old._id }),
      Supplier.deleteMany({ accountId: old._id }),
      Product.deleteMany({ accountId: old._id }),
      Order.deleteMany({ accountId: old._id }),
      Counter.deleteOne({ _id: `order:${old._id}` }),
      Account.deleteOne({ _id: old._id }),
    ]);
  }

  const account = await Account.create({
    businessName: "קפה בשדרה",
    ownerName: "נועה ישראלי",
    businessType: "coffee_cart",
    phone: "972500000100",
    email: DEMO_EMAIL,
    deliveryAddress: "הרצל 10, פתח תקווה",
    taxId: "512345678",
  });
  const user = await User.create({
    accountId: account._id,
    name: "נועה ישראלי",
    email: DEMO_EMAIL,
    phone: "972500000100",
    passwordHash: await hashPassword("demo1234"),
    role: "owner",
  });

  const productIdByName = new Map<string, string>();
  for (const s of SUPPLIERS) {
    const supplier = await Supplier.create({
      accountId: account._id,
      name: s.name,
      category: s.category,
      contactName: s.contactName,
      whatsappPhone: s.whatsappPhone,
      minOrder: shekelsToAgorot(s.minOrder),
      deliveryDays: s.deliveryDays,
      orderCutoffTime: s.orderCutoffTime,
      deliveryFee: shekelsToAgorot(s.deliveryFee ?? 0),
      paymentTerms: s.paymentTerms,
      orderNotes: s.orderNotes ?? "",
    });
    const products = await Product.insertMany(
      s.products.map(([name, price, unit, emoji, category, extra]) => ({
        accountId: account._id,
        supplierId: supplier._id,
        name,
        price: shekelsToAgorot(price),
        unit,
        emoji,
        category,
        packSize: extra?.packSize ?? 1,
        step: extra?.step ?? 1,
        description: extra?.description ?? "",
        favorite: extra?.favorite ?? false,
        sku: extra?.sku ?? "",
      })),
    );
    for (const p of products) productIdByName.set(p.name, p._id.toString());
  }

  const ctx = { userId: user._id, accountId: account._id, role: "owner" as const, managedBy: null };
  const today = israelNow().iso;
  for (const [daysAgo, status, lines] of PAST_ORDERS) {
    const when = new Date(`${addDays(today, -daysAgo)}T07:30:00+02:00`);
    const { order } = await createOrder(
      ctx,
      {
        idempotencyKey: randomUUID(),
        deliveryAddress: account.deliveryAddress,
        items: lines.map(([name, quantity]) => ({ productId: productIdByName.get(name)!, quantity })),
      },
      when,
    );
    const history = [
      { status: "pending_send", at: when },
      { status: "sent", at: new Date(when.getTime() + 60_000) },
      { status, at: new Date(when.getTime() + 3 * 60 * 60_000) },
    ];
    await Order.collection.updateOne(
      { _id: order._id },
      {
        $set: {
          createdAt: when,
          updatedAt: when,
          "supplierOrders.$[].status": status,
          "supplierOrders.$[].statusHistory": history,
          "supplierOrders.$[].sentAt": new Date(when.getTime() + 60_000),
        },
      },
    );
  }

  console.log(`Demo account ready: ${DEMO_EMAIL} / demo1234`);
  await disconnectDb();
}

await seed();
