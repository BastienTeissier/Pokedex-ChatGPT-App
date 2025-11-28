import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Database file path
const DB_PATH = path.join(__dirname, "../../data/caught-pokemon.json");

export type CaughtPokemon = {
  id: number;
  name: string;
  caughtAt: string; // ISO timestamp
  userId: string; // From ChatGPT user context
  imageUrl: string;
  types: string[];
};

type Database = {
  caughtPokemon: CaughtPokemon[];
};

// Initialize database
async function initDb(): Promise<void> {
  try {
    await fs.access(DB_PATH);
  } catch {
    // Create data directory if it doesn't exist
    await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
    // Initialize empty database
    await fs.writeFile(DB_PATH, JSON.stringify({ caughtPokemon: [] }, null, 2));
  }
}

// Read database
async function readDb(): Promise<Database> {
  await initDb();
  const data = await fs.readFile(DB_PATH, "utf-8");
  return JSON.parse(data);
}

// Write database
async function writeDb(db: Database): Promise<void> {
  await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2));
}

// Add caught Pokemon
export async function catchPokemon(pokemon: Omit<CaughtPokemon, "caughtAt">): Promise<CaughtPokemon> {
  const db = await readDb();

  // Check if already caught
  const alreadyCaught = db.caughtPokemon.find((p) => p.id === pokemon.id && p.userId === pokemon.userId);

  if (alreadyCaught) {
    throw new Error(`You've already caught ${pokemon.name}!`);
  }

  const caughtPokemon: CaughtPokemon = {
    ...pokemon,
    caughtAt: new Date().toISOString(),
  };

  db.caughtPokemon.push(caughtPokemon);
  await writeDb(db);

  return caughtPokemon;
}

// Get caught Pokemon for a user
export async function getCaughtPokemon(userId: string): Promise<CaughtPokemon[]> {
  const db = await readDb();
  return db.caughtPokemon.filter((p) => p.userId === userId);
}

// Release a Pokemon
export async function releasePokemon(userId: string, pokemonId: number): Promise<void> {
  const db = await readDb();
  db.caughtPokemon = db.caughtPokemon.filter((p) => !(p.userId === userId && p.id === pokemonId));
  await writeDb(db);
}
