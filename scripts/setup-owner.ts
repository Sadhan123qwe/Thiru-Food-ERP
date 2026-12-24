/**
 * Creates the owner account, or with --reset sets a new password for it.
 * Asks for the details, or reads OWNER_* from the environment.
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { db } from "@/lib/db";
import { createOwner, hasOwner, ownerInput, resetOwnerPassword } from "@/modules/auth/service";

const reset = process.argv.includes("--reset");

async function ask(): Promise<{ name: string; username: string; password: string }> {
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  const name = reset ? "" : (await prompt.question("Owner name [Thiru]: ")) || "Thiru";
  const username = reset ? "" : (await prompt.question("Username [thiru]: ")) || "thiru";
  process.stdout.write(`${reset ? "New password" : "Password"} (at least 8 characters, not shown): `);
  hidden = true;
  const password = await prompt.question("");
  process.stdout.write("\nRepeat password: ");
  const repeated = await prompt.question("");
  hidden = false;
  process.stdout.write("\n");
  prompt.close();
  if (password !== repeated) throw new Error("The passwords do not match.");
  return { name, username, password };
}

try {
  if (!reset && (await hasOwner())) {
    console.log("✓ An owner account already exists. Forgot the password? Run: npm run owner:password");
  } else {
    const { OWNER_NAME, OWNER_USERNAME, OWNER_PASSWORD } = process.env;
    if (!OWNER_PASSWORD && !process.stdin.isTTY) {
      throw new Error("Run this in a terminal, or set OWNER_USERNAME and OWNER_PASSWORD.");
    }
    const answers = OWNER_PASSWORD
      ? { name: OWNER_NAME || "Thiru", username: OWNER_USERNAME || "thiru", password: OWNER_PASSWORD }
      : await ask();
    const parsed = (reset ? ownerInput.pick({ password: true }) : ownerInput).safeParse(answers);
    if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join("\n"));
    const owner = reset ? await resetOwnerPassword(answers.password) : await createOwner(ownerInput.parse(answers));
    console.log(`✓ ${reset ? "New password saved" : "Owner account created"}. Sign in as "${owner.username}".`);
  }
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
