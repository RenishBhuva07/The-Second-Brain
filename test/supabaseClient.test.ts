import test from 'node:test';
import assert from 'node:assert/strict';
import { getSupabaseConfig, isSupabaseConfigured, getSupabaseClient } from '../src/lib/supabase/client.ts';

test('Supabase client: throws descriptive error when VITE_SUPABASE_URL is missing', () => {
  const origUrl = process.env.VITE_SUPABASE_URL;
  const origKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  assert.throws(
    () => getSupabaseConfig(),
    /Missing Supabase URL: VITE_SUPABASE_URL is not set in environment/
  );

  assert.equal(isSupabaseConfigured(), false);

  if (origUrl) process.env.VITE_SUPABASE_URL = origUrl;
  if (origKey) process.env.VITE_SUPABASE_PUBLISHABLE_KEY = origKey;
});

test('Supabase client: throws descriptive error when VITE_SUPABASE_PUBLISHABLE_KEY is missing', () => {
  const origUrl = process.env.VITE_SUPABASE_URL;
  const origKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  process.env.VITE_SUPABASE_URL = 'https://xyzcompany.supabase.co';
  delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.VITE_SUPABASE_ANON_KEY;

  assert.throws(
    () => getSupabaseConfig(),
    /Missing Supabase key: VITE_SUPABASE_PUBLISHABLE_KEY is not set in environment/
  );

  if (origUrl) process.env.VITE_SUPABASE_URL = origUrl;
  if (origKey) process.env.VITE_SUPABASE_PUBLISHABLE_KEY = origKey;
});

test('Supabase client: instantiates successfully when valid credentials provided', () => {
  process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_token_123456';

  const config = getSupabaseConfig();
  assert.equal(config.supabaseUrl, 'https://example.supabase.co');
  assert.equal(config.supabaseKey, 'sb_publishable_test_token_123456');
  assert.equal(isSupabaseConfigured(), true);

  const client = getSupabaseClient();
  assert.ok(client);
  assert.ok(client.from);
  assert.ok(client.auth);
});
