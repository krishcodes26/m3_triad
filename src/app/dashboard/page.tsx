'use client';

/**
 * The dashboard screen has been removed — it was an unstructured placeholder.
 *
 * The `/dashboard` route is kept (the sidebar keeps its Dashboard item and
 * login/register/onboarding link here) but it no longer renders a screen. It
 * simply forwards the user to the Character sheet.
 */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';

export default function DashboardRedirect() {
  const router = useRouter();
  const { session, loading } = useAuth();

  useEffect(() => {
    if (!loading) {
      router.replace(session ? '/character' : '/auth/login');
    }
  }, [session, loading, router]);

  return null;
}
