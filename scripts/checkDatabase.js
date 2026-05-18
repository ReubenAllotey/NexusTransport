import { closeDatabase, testDatabaseConnection } from "../servers/db/index.js";

async function main() {
  const connection = await testDatabaseConnection();
  console.log(`Supabase connected: ${connection.database_name}`);
  console.log(`Connected at: ${connection.connected_at}`);
  await closeDatabase();
}

main().catch(async (error) => {
  console.error("Database connection failed.");
  console.error(error?.message || error);
  await closeDatabase().catch(() => {});
  process.exit(1);
});
