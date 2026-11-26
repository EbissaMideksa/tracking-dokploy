import { PrismaClient } from "./app/generated/prisma/client";

const p = new PrismaClient();

async function main() {
  await p.$connect();
  console.log("Connected ok");
  await p.$disconnect();
  console.log("Disconnected ok");
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
