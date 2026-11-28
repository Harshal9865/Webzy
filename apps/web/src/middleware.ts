import type { NextRequest } from 'next/server';
import { updateSupabaseSession } from '../../../infra/supabase/middleware';

export async function middleware(request: NextRequest) {
  return updateSupabaseSession(request);
}

// Run session refresh only on auth-protected pages; payment/order APIs authenticate directly to avoid double Supabase round-trips
export const config = {
  matcher: [
    '/account/:path*',
    '/orders/:path*',
    '/profile/:path*',
    '/admin/:path*',
    '/login',
    '/auth/callback',
    '/checkout',
    '/mock-pay/:path*',
    '/success/:path*',
    '/edit/:path*',
    '/api/profile/:path*',
    '/api/privacy/:path*',
    '/api/orders/:path*',
    '/api/sites/:path*',
    '/api/uploads/:path*',
    '/api/drafts/:path*',
    '/api/requests',
    '/api/custom-requests',
    '/api/takedown',
  ],
};
