-- Migration 032: Add eighth_package_price column to public.products so custom 1/8 carton / lot-of-6 prices persist cleanly in Supabase.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS eighth_package_price NUMERIC DEFAULT 0;
