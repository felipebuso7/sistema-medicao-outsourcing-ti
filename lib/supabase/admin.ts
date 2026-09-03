import "server-only";
import {createClient as createSupabaseClient} from "@supabase/supabase-js";
import {getPublicEnvironment,getSupabaseSecretKey} from "@/lib/env";
export function createAdminClient(){const env=getPublicEnvironment();return createSupabaseClient(env.NEXT_PUBLIC_SUPABASE_URL,getSupabaseSecretKey(),{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})}
