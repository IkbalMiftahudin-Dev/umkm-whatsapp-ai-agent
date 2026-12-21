import { getVercelHandler } from '@/lib/hono-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handler = getVercelHandler();

export const GET = handler;
export const POST = handler;
export const OPTIONS = handler;
