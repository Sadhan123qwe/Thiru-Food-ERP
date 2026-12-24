/** Reference data only. Materials, recipes, products and stock are entered by the owner. */
import "dotenv/config";
import { createPrismaClient } from "@/lib/db";

const UNITS = [
  { code: "g", name: "Gram", dimension: "MASS", conversionFactorToBase: "1" },
  { code: "kg", name: "Kilogram", dimension: "MASS", conversionFactorToBase: "1000" },
  { code: "ml", name: "Millilitre", dimension: "VOLUME", conversionFactorToBase: "1" },
  { code: "L", name: "Litre", dimension: "VOLUME", conversionFactorToBase: "1000" },
  { code: "pc", name: "Piece", dimension: "COUNT", conversionFactorToBase: "1" },
] as const;

export async function seed(databaseUrl: string): Promise<void> {
  const client = createPrismaClient(databaseUrl);
  try {
    for (const unit of UNITS) {
      await client.measurementUnit.upsert({ where: { code: unit.code }, create: { ...unit }, update: {} });
    }
    await client.appSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  } finally {
    await client.$disconnect();
  }
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("prisma/seed.ts")) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  await seed(process.env.DATABASE_URL);
  console.log("Measurement units and settings are in place.");
}
