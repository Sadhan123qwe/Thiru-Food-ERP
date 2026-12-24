import "dotenv/config";
import { PORT, isRunning, start, stop } from "./lib/local-postgres";

const command = process.argv[2];
if (command === "start") {
  await start();
  console.log(`Local database is running on port ${PORT}.`);
} else if (command === "stop") {
  await stop();
  console.log("Local database is stopped.");
} else {
  console.log((await isRunning()) ? `Running on port ${PORT}.` : "Stopped.");
}
