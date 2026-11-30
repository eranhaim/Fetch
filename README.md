# Fetch

**כל הספקים שלך. כל המוצרים שלך. כל המחירים שלך. הזמנה אחת.**

Fetch is a Hebrew, mobile-first ordering platform for small businesses (cafés, bars, restaurants, coffee carts).
A business orders from all of its existing suppliers in one cart. At checkout the cart splits by supplier,
and each supplier gets a WhatsApp message with only its own products, quantities, personal prices and delivery details.
Suppliers do not need an account or an app.

## Features

- Wolt-style catalog with real product photos (found on the web automatically, checked by Claude), dense product lists for fast ordering, search across all suppliers
- Prices shown including VAT; the order summary shows the amount with and without VAT
- One central cart, minimum-order warnings, delivery fees; the nearest delivery day of each supplier is set automatically
- Orders split by supplier and sent by **one Fetch WhatsApp bot** (QR-linked number); suppliers approve by replying `מאושר`, and the status updates by itself
- Owners can lower quantities, remove products or cancel a supplier / the whole order; the supplier gets an update message
- **Price list upload:** any Excel / CSV layout; Claude reads it, the owner reviews new products, price changes and missing products, then applies
- **החשבוניות שלי:** photograph invoices, file them by supplier and month, send one PDF to the accountant (phone share menu)
- **Spending trend:** 1 / 3 / 6 / 12 months, by supplier, compared with the previous period
- Admin panel at `/admin`: businesses, create a business and set its password, enter a business account (team mode: edit suppliers and details), photo search, WhatsApp bot (QR, queue, failures), admins, action log

Business owners order and manage products and prices; suppliers and business details are managed by the Fetch team.

## Stack

| Part | Technology |
|---|---|
| Web | React 19, Vite 8, TypeScript, Tailwind CSS 4, TanStack Query, Zustand, Motion |
| API | Node.js 24 (runs TypeScript directly), Fastify 5, Mongoose 9, Zod 4 |
| Database | MongoDB |
| Shared | `packages/shared`: validation rules, money and VAT math, dates, WhatsApp message text |
| AI | Claude API (price-list reading, web photo search and photo check) |
| WhatsApp bot | Python service (`apps/whatsapp`, neonize / whatsmeow), one linked number |
| Deploy | Docker Compose behind Caddy |

```
apps/api        Fastify API (also serves the built web app in production)
apps/web        React app (business app + /admin)
apps/whatsapp   WhatsApp bot service (Python)
packages/shared Code that both apps use
```

## Local development

Requirements: Node.js 24+, Docker.

```sh
npm install
npm run db:up                         # MongoDB in Docker on 127.0.0.1:27019
cp apps/api/.env.example apps/api/.env
npm run seed                          # demo account: demo@fetch.co.il / demo1234
npm run dev                           # API on :4310, web on http://127.0.0.1:5180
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

- Object storage for images
- Saved order lists, notifications, budgets, subscriptions
