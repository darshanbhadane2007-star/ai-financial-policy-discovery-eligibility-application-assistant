import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const apikey = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = url && apikey ? createClient(url, apikey) : null;
const unavailable = new Error('Account services are unavailable. You can browse schemes as a guest.');

export async function enabledProviders() {
  if (!supabase) return [];
  const response = await fetch(url + '/auth/v1/settings', { headers: { apikey } });
  if (!response.ok) return [];
  const {external} = await response.json();
  return (['github','google'] as const).filter(name => external?.[name] === true);
}

export async function oauth(provider:'github'|'google') {
  if (!supabase) return {error:unavailable};
  return supabase.auth.signInWithOAuth({provider, options:{redirectTo:window.location.origin + '/'}});
}

export async function signInWithEmail(email:string,password:string) {
  if (!supabase) return {user:null,error:unavailable};
  const {data,error} = await supabase.auth.signInWithPassword({email,password});
  return {user:data.user,error};
}

export async function signUpWithEmail(email:string,password:string) {
  if (!supabase) return {user:null,error:unavailable};
  const {data,error} = await supabase.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin + '/'}});
  return {user:data.user,error};
}

export async function signOutUser() {
  if (!supabase) return {error:unavailable};
  return supabase.auth.signOut();
}
