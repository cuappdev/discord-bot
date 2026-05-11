import { dbConnect } from "./database";
import { startDiscordBot } from "./discordbot";
import { logWithTime } from "./utils/timeUtils";

export const startServer = async () => {
  await dbConnect();
  logWithTime("✅ Connected to MongoDB");
  await startDiscordBot();
  logWithTime("✅ Discord bot startup complete");
};

startServer().catch((err) => {
  logWithTime(`Error starting server: ${err}`);
  process.exit(1);
});

process.on("SIGINT", () => {
  logWithTime("Shutting down gracefully...");
  process.exit(0);
});

process.on("SIGTERM", () => {
  logWithTime("Shutting down gracefully...");
  process.exit(0);
});
