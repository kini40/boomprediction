'use client';
import useSWR from 'swr';
import { useAuth } from '@/components/AuthProvider';
import { fetcher } from './api';
import type { Preferences } from './types';

/** The signed-in person's display and notification choices. */
export function usePreferences() {
  const { user } = useAuth();
  return useSWR<Preferences>(user ? '/me/preferences' : null, fetcher, { revalidateOnFocus: false });
}
