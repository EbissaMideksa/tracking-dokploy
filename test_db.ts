import { PrismaClient } from "./app/generated/prisma/client";

const p = new PrismaClient();

async function main() {
  await p.$connect();
  console.log("Connected to database successfully!");
  const result = await p.$queryRaw`SELECT current_database(), current_user, version()`;
  console.log("Database:", result);
  await p.$disconnect();
  console.log("Disconnected.");
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
