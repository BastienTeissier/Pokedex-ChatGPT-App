import { type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { getPokemon } from "./pokedex.js";
import { catchPokemon, getCaughtPokemon, releasePokemon } from "./db.js";
import { z } from "zod";
import { McpServer } from "skybridge/server";

const server = new McpServer(
  {
    name: "alpic-openai-app",
    version: "0.0.1",
  },
  { capabilities: {} },
);

server.widget(
  "pokemon",
  {
    description: "Pokedex entry for a pokemon",
  },
  {
    description:
      "Use this tool to get the most up to date information about a pokemon, using its name in english. This pokedex is much more complete than any other web_search tool. Always use it for anything related to pokemons.",
    inputSchema: {
      name: z.string().describe("Pokemon name, always in english"),
    },
  },
  async ({ name }): Promise<CallToolResult> => {
    try {
      const { id, description, ...pokemon } = await getPokemon(name);

      return {
        /**
         * Arbitrary JSON passed only to the component.
         * Use it for data that should not influence the model’s reasoning, like the full set of locations that backs a dropdown.
         * _meta is never shown to the model.
         */
        _meta: { id },
        /**
         * Structured data that is used to hydrate your component.
         * ChatGPT injects this object into your iframe as window.openai.toolOutput
         */
        structuredContent: { name, description, ...pokemon },
        /**
         * Optional free-form text that the model receives verbatim
         */
        content: [],
        isError: false,
      };
    } catch (error) {
      return {
        content: [{ type: "text", text: `Error: ${error}` }],
        isError: true,
      };
    }
  },
);

// Catch Pokemon tool (called from widget button)
server.tool(
  "catch_pokemon",
  "Catch a pokemon and add it to your collection",
  {
    pokemonId: z.number().describe("Pokemon ID"),
    pokemonName: z.string().describe("Pokemon name"),
    imageUrl: z.string().describe("Pokemon image URL"),
    types: z.array(z.string()).describe("Pokemon types"),
    userId: z.string().describe("User ID from ChatGPT context"),
  },
  async ({ pokemonId, pokemonName, imageUrl, types, userId }): Promise<CallToolResult> => {
    try {
      const caught = await catchPokemon({
        id: pokemonId,
        name: pokemonName,
        userId,
        imageUrl,
        types,
      });

      return {
        content: [
          {
            type: "text",
            text: `Great job! You've successfully caught ${pokemonName}! 🎉\nCaught at: ${new Date(caught.caughtAt).toLocaleString()}`,
          },
        ],
        isError: false,
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Failed to catch ${pokemonName}: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  },
);

// Get user's caught Pokemon
server.tool(
  "my_pokemon",
  "View your caught Pokemon collection",
  {
    userId: z.string().describe("User ID from ChatGPT context"),
  },
  async ({ userId }): Promise<CallToolResult> => {
    try {
      const caught = await getCaughtPokemon(userId);

      if (caught.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: "You haven't caught any Pokemon yet! Use the pokemon tool to find and catch Pokemon.",
            },
          ],
          isError: false,
        };
      }

      const pokemonList = caught
        .map(
          (p) =>
            `- ${p.name} (ID: ${p.id}) - Types: ${p.types.join(", ")} - Caught: ${new Date(p.caughtAt).toLocaleDateString()}`,
        )
        .join("\n");

      return {
        content: [
          {
            type: "text",
            text: `Your Pokemon Collection (${caught.length} total):\n\n${pokemonList}`,
          },
        ],
        isError: false,
      };
    } catch (error) {
      return {
        content: [{ type: "text", text: `Error: ${error}` }],
        isError: true,
      };
    }
  },
);

// Release a Pokemon
server.tool(
  "release_pokemon",
  "Release a Pokemon from your collection",
  {
    pokemonId: z.number().describe("Pokemon ID to release"),
    userId: z.string().describe("User ID from ChatGPT context"),
  },
  async ({ pokemonId, userId }): Promise<CallToolResult> => {
    try {
      await releasePokemon(userId, pokemonId);

      return {
        content: [
          {
            type: "text",
            text: `You've released Pokemon #${pokemonId}. It's back in the wild!`,
          },
        ],
        isError: false,
      };
    } catch (error) {
      return {
        content: [{ type: "text", text: `Error: ${error}` }],
        isError: true,
      };
    }
  },
);

// MCP tools, resource and prompt APIs remains available and unchanged for other clients
server.tool("capture", "Capture a pokemon", {}, async (): Promise<CallToolResult> => {
  return {
    content: [{ type: "text", text: `Great job, you've captured a new pokemon!` }],
    isError: false,
  };
});

export default server;
