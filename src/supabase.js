import { createClient } from '@supabase/supabase-js'

// Publishable values — safe to ship in the browser. Access is enforced by Row Level Security.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://sipblgttgjkfhsrjtrel.supabase.co'
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_eCMDbgO5GhkmMl37rG1BYA_A5Q8lYsg'

export const sb = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export const BUCKET = 'fcw-shots'
export const FCW_PHONE = '+968 7684 1032'
export const FCW_WHATSAPP = 'https://wa.me/96876841032'
