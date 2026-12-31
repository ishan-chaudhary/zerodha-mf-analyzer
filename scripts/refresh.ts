// Runs the same refresh as the "Refresh now" button, without the app: pnpm refresh
import { closeDb, getDb } from "@/db/client";
import { refresh } from "@/services/refresh";

async function main() {
  const { problems } = await refresh({ db: await getDb() });
  console.log(problems.length === 0 ? "Everything is up to date." : `Done, with ${problems.length} problem(s).`);
  if (problems.length > 0) process.exitCode = 1; // so a scheduler can tell
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
