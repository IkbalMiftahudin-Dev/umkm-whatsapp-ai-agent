---
name: next-best-practices
description: Next.js App Router best practices for building performant, secure, and maintainable dashboard applications with TypeScript, Server Components, Server Actions, Tailwind CSS, and shadcn/ui.
---

# Next.js App Router Best Practices

> **Note:** Upstream `vercel-labs/next-skills` has retired the standalone `next-best-practices` skill in favor of bundled Next.js docs (`next/dist/docs/`) and auto-generated `AGENTS.md` (Next.js 16.3+, or `npx @next/codemod@canary agents-md` on earlier versions). This file serves as a structured local fallback skill.

## 1. Server Components First

- Default to **React Server Components (RSC)** for layouts, pages, and data-fetching components.
- Add `'use client'` only at leaf interactive components (forms, modals, charts, stateful UI controls).
- Never import server-only secrets, database clients, or `tenant_id` resolution helpers into Client Components; use the `server-only` package where appropriate.

## 2. Data Fetching & Caching

- Fetch data directly in Server Components rather than bouncing through internal API routes unnecessarily.
- Parallelize independent fetches with `Promise.all` to avoid request waterfalls.
- Wrap slow async data sections in `<Suspense fallback={...}>` for streaming UI.
- Explicitly configure caching/revalidation (`revalidatePath`, `revalidateTag`, or dynamic rendering for tenant-scoped real-time dashboards) so tenant data is never leaked across requests.

## 3. Mutations & Validation (Server Actions & Route Handlers)

- Use **Server Actions** for form submissions and UI mutations, or **Route Handlers** (`app/api/**/route.ts`) for external webhooks/REST endpoints.
- Always validate inputs with **Zod** on the server before touching the database.
- Always verify authentication and derive `tenant_id` on the server from the verified session — never trust client-supplied `tenant_id`.
- Call `revalidatePath` / `revalidateTag` after successful mutations to keep UI state fresh.

## 4. Routing, Error Handling & Loading States

- Use App Router file conventions consistently: `layout.tsx`, `page.tsx`, `loading.tsx`, `error.tsx`, and `not-found.tsx`.
- Group authenticated dashboard routes vs public auth routes using Route Groups (e.g., `(dashboard)` and `(auth)`).
- Keep `middleware.ts` lightweight (auth/session checks and redirects only; avoid heavy DB queries in middleware).

## 5. UI, Styling & Performance

- Use **Tailwind CSS** utility classes and composable **shadcn/ui** primitives for consistent, accessible UI.
- Optimize images with `next/image` and fonts with `next/font`.
- Keep client bundles small: avoid importing large icon/chart/date libraries wholesale in `'use client'` files; dynamically import heavy client-only widgets with `next/dynamic` when needed.
