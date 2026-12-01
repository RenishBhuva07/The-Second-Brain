import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';

// Simple .env reader to load VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
function loadEnv() {
  const envFiles = ['.env', '.env.local'];
  for (const file of envFiles) {
    const fullPath = path.resolve(process.cwd(), file);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf-8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
          if (!process.env[key]) {
            process.env[key] = val;
          }
        }
      }
    }
  }
}

loadEnv();

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('\n[Error] Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  console.error('Please verify your .env or .env.local file has both variables defined.\n');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function promptMasked(promptText: string): Promise<string> {
  return new Promise((resolve) => {
    let input = '';
    process.stdout.write(promptText);

    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question('', (ans) => {
        rl.close();
        resolve(ans.trim());
      });
      return;
    }

    process.stdin.setRawMode(true);
    process.stdin.resume();

    const onData = (chunk: Buffer) => {
      const str = chunk.toString();
      for (const char of str) {
        if (char === '\n' || char === '\r' || char === '\u0004') {
          process.stdin.removeListener('data', onData);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write('\n');
          resolve(input);
          return;
        } else if (char === '\u0008' || char === '\x7f') {
          if (input.length > 0) {
            input = input.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else if (char === '\u0003') {
          process.stdout.write('\nCancelled.\n');
          process.exit(1);
        } else if (char.charCodeAt(0) >= 32) {
          input += char;
          process.stdout.write('*');
        }
      }
    };

    process.stdin.on('data', onData);
  });
}

async function main() {
  console.log('\n================================================================');
  console.log(' The Second Brain — One-Time Owner PIN Initialization');
  console.log('================================================================\n');

  // 1. Fetch current owner security configuration
  const { data: config, error: fetchErr } = await supabase
    .from('owner_security_config')
    .select('id, user_id, owner_email, pin_hash')
    .limit(1)
    .maybeSingle();

  if (fetchErr) {
    console.error('[Error] Failed to connect to Supabase database:', fetchErr.message);
    process.exit(1);
  }

  if (!config) {
    console.error('[Error] owner_security_config record not found in Supabase.');
    console.error('Please run the Phase 1.1 SQL migration before initializing your PIN.');
    process.exit(1);
  }

  // 2. Prevent accidental overwrites
  if (config.pin_hash) {
    console.log(`[Notice] Owner PIN is already initialized for ${config.owner_email}.`);
    console.log('To change your PIN:');
    console.log('  - Log in to your workspace and open Settings > Security & Authentication, or');
    console.log('  - Use the "Forgot PIN?" recovery link on the unlock screen.\n');
    process.exit(0);
  }

  console.log(`Owner account: ${config.owner_email}`);
  console.log('Choose a secure 6-digit numeric PIN.\n');

  // 3. Prompt for PIN with masked input
  const pin1 = await promptMasked('Enter new 6-digit PIN: ');

  if (!/^\d{6}$/.test(pin1)) {
    console.error('\n[Error] PIN must be exactly 6 numeric digits (0-9). Aborted.');
    process.exit(1);
  }

  const pin2 = await promptMasked('Confirm 6-digit PIN:   ');

  if (pin1 !== pin2) {
    console.error('\n[Error] PINs do not match. Aborted.');
    process.exit(1);
  }

  // 4. Hash PIN using bcrypt (12 rounds)
  console.log('\nHashing and storing PIN in Supabase...');
  const salt = bcrypt.genSaltSync(12);
  const pinHash = bcrypt.hashSync(pin1, salt);
  const nowIso = new Date().toISOString();

  // 5. Update owner_security_config in Supabase
  const { error: updateErr } = await supabase
    .from('owner_security_config')
    .update({
      pin_hash: pinHash,
      failed_attempts: 0,
      locked_until: null,
      recovery_in_progress: false,
      recovery_requested_at: null,
      updated_at: nowIso,
    })
    .eq('id', config.id);

  if (updateErr) {
    console.error('\n[Error] Failed to persist PIN to Supabase:', updateErr.message);
    process.exit(1);
  }

  console.log('\n✓ Owner PIN initialized successfully!');
  console.log('You can now launch the app (npm run dev) and unlock your workspace directly.\n');
}

main().catch((err) => {
  console.error('\n[Unhandled Exception]:', err instanceof Error ? err.message : err);
  process.exit(1);
});
