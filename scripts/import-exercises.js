/**
 * Import the exercise catalog into the Supabase `exercises` table.
 *
 * The app ships with the catalog bundled, so the workout screen works without
 * this step. Run it when you want the library available to other clients or
 * when querying `exercises` from SQL.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-exercises.js
 *
 * The key is required because default exercises are written with
 * `user_id = NULL` and the RLS policies only allow authenticated users to
 * insert rows that they own.
 *
 * Source: yuhonas/free-exercise-db (public domain / Unlicense).
 */

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const CATALOG_PATH = path.join(__dirname, '..', 'src', 'lib', 'workouts', 'exercise-catalog.json');

async function main() {
  if (!SUPABASE_URL) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL in .env.local');
    process.exit(1);
  }
  if (!SERVICE_ROLE_KEY) {
    console.error(
      'Missing SUPABASE_SERVICE_ROLE_KEY.\n' +
      'Add it to .env.local (Supabase → Project Settings → API) and rerun.\n' +
      'The app bundles the catalog, so this import is optional for the UI.',
    );
    process.exit(1);
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: existing, error: readError } = await admin
    .from('exercises')
    .select('name')
    .is('user_id', null);
  if (readError) {
    console.error('Could not read existing exercises:', readError.message);
    process.exit(1);
  }

  const known = new Set((existing ?? []).map(row => row.name.toLowerCase()));
  const rows = catalog
    .filter(exercise => !known.has(exercise.name.toLowerCase()))
    .map(exercise => ({
      user_id: null,
      name: exercise.name,
      movement_category: exercise.category,
      equipment: exercise.equipment,
      muscle_group: exercise.primary[0] ?? null,
      is_custom: false,
    }));

  console.log(`Catalog: ${catalog.length} · already imported: ${known.size} · to insert: ${rows.length}`);

  let inserted = 0;
  for (let index = 0; index < rows.length; index += 100) {
    const batch = rows.slice(index, index + 100);
    const { error } = await admin.from('exercises').insert(batch);
    if (error) {
      console.error(`Batch ${index / 100 + 1} failed:`, error.message);
      process.exit(1);
    }
    inserted += batch.length;
    process.stdout.write(`\rInserted ${inserted}/${rows.length}`);
  }

  console.log(`\nDone. ${inserted} exercises imported.`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
