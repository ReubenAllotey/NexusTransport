import app from "./app.js";
import {
  initializeDatabaseSchema,
  testDatabaseConnection,
} from "./db/index.js";

const port = Number(process.env.PORT) || 5000;

async function startServer() {
  const connection = await testDatabaseConnection();
  console.log(`Supabase connected: ${connection.database_name}`);

  await initializeDatabaseSchema();
  console.log("Supabase schema is ready.");

  app.listen(port, () => {
    console.log(`campus Transport is live at http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error("Unable to start the server.");
  console.error(error?.message || error);
  process.exit(1);
});
