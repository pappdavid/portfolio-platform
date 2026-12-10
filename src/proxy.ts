import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest
} from 'next/server';

const isProtectedRoute = createRouteMatcher(['/dashboard(.*)']);

const usesClerk = createRouteMatcher(['/auth(.*)', '/(api|trpc)(.*)']);

// When the Clerk secret key is absent, export a pass-through middleware so
// clerkMiddleware never runs (avoids the keyless "claim your application"
// behavior). Adding the key re-enables route protection automatically.
function privacyResponse() {
  const response = NextResponse.next();
  response.cookies.delete('dp_ref');
  response.cookies.delete('active_theme');
  return response;
}

const clerkHandler = process.env.CLERK_SECRET_KEY
  ? clerkMiddleware(async (auth, req: NextRequest) => {
      if (isProtectedRoute(req)) await auth.protect();
      return privacyResponse();
    })
  : null;

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  // Clerk can redirect for session synchronization before auth.protect runs.
  if (clerkHandler && (isProtectedRoute(req) || usesClerk(req))) {
    return clerkHandler(req, event);
  }
  return privacyResponse();
}

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)'
  ]
};
