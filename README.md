This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

Use the pnpm version specified in `package.json` to install dependencies and run the tests.

```bash
pnpm install --frozen-lockfile
pnpm test
```

Set `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, and `STRIPE_CUSTOMER_ID` in `.env.local` using the same Stripe test environment. Then start the development server.

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## API

Next.js forwards requests through `src/app/api/[[...route]]/route.ts` to the Hono app in `src/server/index.ts`. Better Auth handles `/api/auth/*` separately.

Each endpoint group in `src/server/routes/` keeps its Hono handlers in `route.ts`, its request schemas in `schema.ts`, and its business logic and database access in `service.ts`. Shared Stripe operations live in `src/server/modules/stripe/`. Protected routes use `src/server/middleware/auth.ts` to get the signed-in user's ID.

| Endpoint | Request | Response |
| --- | --- | --- |
| `GET /api/products` | Optional `after` or `before` product ID | Up to 10 products with prices and pagination cursors |
| `POST /api/payment-intents` | JSON body `{"priceId":"price_..."}` | PaymentIntent and CustomerSession client secrets |
| `GET /api/me/list` | Optional `before` listing ID | Up to 20 of the seller's active and paused listings, plus the next cursor |
| `POST /api/me/list` | Multipart form with `title`, `description`, `price` in yen and a `thumbnail` file | Created listing with HTTP 201 |
| `GET /api/me/list/:id/thumbnail` | Listing ID | Private WebP thumbnail |
| `PATCH /api/me/list/:id` | JSON body `{"status":"paused"}` | Stops sales and retains the listing, HTTP 204 |
| `DELETE /api/me/list/:id` | Listing ID | Archives the Stripe product and deletes the listing and thumbnail, HTTP 204 |

For seller routes, configure PostgreSQL, Better Auth and Google OAuth using `.env_example` and run `pnpm db:migrate`. Each request uses the Stripe Customer linked to the signed-in user. Upload a JPEG, PNG or WebP file up to 4 MiB and 25 megapixels.

Use the typed RPC client in `src/lib/api-client.ts`. The server-rendered home page uses `app.request` to call the same routes in process.

The payment endpoint uses the shared demo customer configured by `STRIPE_CUSTOMER_ID`. Use test data only. All visitors share that customer's saved payment methods.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
