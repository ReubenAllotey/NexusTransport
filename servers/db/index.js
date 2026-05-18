import { createClient } from "@supabase/supabase-js";
import "../config/loadEnv.js";

const REQUIRED_TABLES = [
  "locations",
  "routes",
  "buses",
  "passengers",
  "bookings",
  "payment_transactions",
  "receipt_emails",
];

let supabase;
let schemaValidated = false;

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function shouldRetryFetch(error, method, attempt) {
  const normalizedMethod = String(method || "GET").toUpperCase();
  const isRetryableMethod = ["GET", "HEAD", "OPTIONS"].includes(normalizedMethod);
  const errorCode = error?.cause?.code || error?.code || "";
  const isAbortError =
    error?.name === "AbortError" ||
    errorCode === "ABORT_ERR";
  const isTransientNetworkError =
    error?.name === "TypeError" ||
    [
      "ECONNRESET",
      "ECONNREFUSED",
      "ETIMEDOUT",
      "ENETUNREACH",
      "EHOSTUNREACH",
      "EAI_AGAIN",
    ].includes(errorCode);

  return isRetryableMethod && !isAbortError && isTransientNetworkError && attempt < 2;
}

async function retryingFetch(input, init = {}) {
  const requestFetch = fetch.bind(globalThis);
  const method = init?.method || "GET";

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await requestFetch(input, init);
    } catch (error) {
      if (!shouldRetryFetch(error, method, attempt)) {
        throw error;
      }

      await sleep(300 * (attempt + 1));
    }
  }

  return requestFetch(input, init);
}

function getSupabaseConfig() {
  return {
    url: String(process.env.SUPABASE_URL ?? "").trim(),
    serviceRoleKey: String(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
  };
}

function validateSupabaseConfig() {
  const config = getSupabaseConfig();
  const missingKeys = [];

  if (!config.url) {
    missingKeys.push("SUPABASE_URL");
  }

  if (!config.serviceRoleKey) {
    missingKeys.push("SUPABASE_SERVICE_ROLE_KEY");
  }

  if (missingKeys.length) {
    throw new Error(
      `Supabase is not fully configured. Missing: ${missingKeys.join(", ")}.`,
    );
  }

  return config;
}

function getSupabase() {
  if (!supabase) {
    const { url, serviceRoleKey } = validateSupabaseConfig();
    supabase = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        fetch: retryingFetch,
      },
    });
  }

  return supabase;
}

async function assertTableAccessible(tableName) {
  const { error } = await getSupabase()
    .from(tableName)
    .select("*", { count: "exact", head: true });

  if (error) {
    throw new Error(
      `Supabase is reachable, but the "${tableName}" table is not ready. Run database/schema.sql in the Supabase SQL editor, then restart the app. Original error: ${error.message}`,
    );
  }
}

async function initializeDatabaseSchema() {
  if (schemaValidated) {
    return;
  }

  for (const tableName of REQUIRED_TABLES) {
    await assertTableAccessible(tableName);
  }

  schemaValidated = true;
}

async function testDatabaseConnection() {
  await initializeDatabaseSchema();

  const { url } = validateSupabaseConfig();
  return {
    database_name: new URL(url).host,
    connected_at: new Date().toISOString(),
  };
}

async function closeDatabase() {
  supabase = null;
  schemaValidated = false;
}

export {
  closeDatabase,
  getSupabase,
  initializeDatabaseSchema,
  testDatabaseConnection,
};
