# Fetch

**כל הספקים שלך. כל המוצרים שלך. כל המחירים שלך. הזמנה אחת.**

Fetch is a Hebrew, mobile-first ordering platform for small businesses (cafés, bars, restaurants, coffee carts).
A business orders from all of its existing suppliers in one cart. At checkout the cart splits by supplier,
and each supplier gets a WhatsApp message with only its own products, quantities, personal prices and delivery details.
Suppliers do not need an account or an app.

## Features

- Wolt-style catalog: supplier cards, category circles, product grid with `+ / −` controls, product sheet, search across all suppliers
- Personal prices per business (before or including VAT), favorites, hidden products, custom "+" steps (for example 50 cups)
- One central cart, minimum-order warnings, delivery fees, VAT (18%, stored per order)
- Checkout with a delivery date and notes per supplier; an idempotency key prevents double orders
- Orders split by supplier, with a WhatsApp message per supplier and a status per supplier
- Order history with filters, one-tap reorder (today's prices, with price-change alerts), monthly spending
- Supplier management, image upload (WebP), Excel / CSV import with column mapping
- Admin panel at `/admin`: businesses, create a business and set its password, enter a business account, admins, action log

## Stack

| Part | Technology |
|---|---|
| Web | React 19, Vite 8, TypeScript, Tailwind CSS 4, TanStack Query, Zustand, Motion |
| API | Node.js 24 (runs TypeScript directly), Fastify 5, Mongoose 9, Zod 4 |
| Database | MongoDB |
| Shared | `packages/shared`: validation rules, money and VAT math, dates, WhatsApp message text |
| Deploy | Docker Compose behind Caddy |

```
apps/api        Fastify API (also serves the built web app in production)
apps/web        React app (business app + /admin)
packages/shared Code that both apps use
```

## Local development

Requirements: Node.js 24+, Docker.

```sh
npm install
npm run db:up                         # MongoDB in Docker on 127.0.0.1:27019
cp apps/api/.env.example apps/api/.env
npm run seed                          # demo account: demo@fetch.co.il / demo1234
npm run dev                           # API on :4000, web on http://127.0.0.1:5180
```

Admin panel: http://127.0.0.1:5180/admin. Leave the email empty and use `ADMIN_PASSWORD` from `apps/api/.env`.

Checks: `npm run typecheck`.

## Production

```sh
cp apps/api/.env.example .env   # set NODE_ENV=production, MONGODB_URI, ADMIN_PASSWORD
docker compose up -d --build    # app on 127.0.0.1:${APP_PORT:-8097}
```

Without `MONGODB_URI`, the app uses the `mongo` service in `compose.yaml`.

## Roadmap

- Automatic WhatsApp sending from the owner's own number (QR-linked device, Python service)
- Object storage for images
- Saved order lists, notifications, budgets, subscriptions
