import {
  closeDatabase,
  initializeDatabaseSchema,
  testDatabaseConnection,
} from "../servers/db/index.js";

async function main() {
  const connection = await testDatabaseConnection();
  console.log(`Supabase connected: ${connection.database_name}`);
  await initializeDatabaseSchema();
  console.log(
    "Supabase schema is reachable. If tables are missing, run database/schema.sql in the Supabase SQL editor.",
  );
  await closeDatabase();
}

main().catch(async (error) => {
  console.error("Database initialization failed.");
  console.error(error?.message || error);
  await closeDatabase().catch(() => {});
  process.exit(1);
});
