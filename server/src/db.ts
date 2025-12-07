import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

export type CaughtPokemon = {
  id: number;
  name: string;
  caughtAt: string; // ISO timestamp
  userId: string; // From ChatGPT user context
  imageUrl: string;
  types: string[];
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, "../../data/pokemon.db");

function ensureDataDir(): void {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
}

ensureDataDir();

const sqlite = new DatabaseSync(DB_PATH);
sqlite.exec("PRAGMA journal_mode = WAL");
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS caught_pokemon (
    pokemon_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    user_id TEXT NOT NULL,
    image_url TEXT NOT NULL,
    types_json TEXT NOT NULL,
    caught_at TEXT NOT NULL,
    UNIQUE(user_id, pokemon_id)
  )
`);

const insertStmt = sqlite.prepare(
  `
    INSERT INTO caught_pokemon (pokemon_id, name, user_id, image_url, types_json, caught_at)
    VALUES (@pokemonId, @name, @userId, @imageUrl, @typesJson, @caughtAt)
  `,
);

const getByUserStmt = sqlite.prepare(
  `
    SELECT pokemon_id as id, name, user_id as userId, image_url as imageUrl, types_json as typesJson, caught_at as caughtAt
    FROM caught_pokemon
    WHERE user_id = ?
    ORDER BY datetime(caught_at) DESC
  `,
);

const deleteStmt = sqlite.prepare(
  `
    DELETE FROM caught_pokemon
    WHERE user_id = ? AND pokemon_id = ?
  `,
);

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string" &&
    (error as { code: string }).code.includes("SQLITE_CONSTRAINT")
  );
}

function closeDatabase(): void {
  try {
    sqlite.close();
  } catch {
    /* ignore close errors */
  }
}

process.on("exit", closeDatabase);
process.on("SIGINT", closeDatabase);
process.on("SIGTERM", closeDatabase);

export async function catchPokemon(pokemon: Omit<CaughtPokemon, "caughtAt">): Promise<CaughtPokemon> {
  const caughtAt = new Date().toISOString();

  try {
    insertStmt.run({
      pokemonId: pokemon.id,
      name: pokemon.name,
      userId: pokemon.userId,
      imageUrl: pokemon.imageUrl,
      typesJson: JSON.stringify(pokemon.types),
      caughtAt,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new Error(`You've already caught ${pokemon.name}!`);
    }
    throw error;
  }

  return { ...pokemon, caughtAt };
}

export async function getCaughtPokemon(userId: string): Promise<CaughtPokemon[]> {
  const rows = getByUserStmt.all(userId) as {
    id: number;
    name: string;
    userId: string;
    imageUrl: string;
    typesJson: string;
    caughtAt: string;
  }[];

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    userId: row.userId,
    imageUrl: row.imageUrl,
    types: JSON.parse(row.typesJson),
    caughtAt: row.caughtAt,
  }));
}

export async function releasePokemon(userId: string, pokemonId: number): Promise<void> {
  deleteStmt.run(userId, pokemonId);
}
