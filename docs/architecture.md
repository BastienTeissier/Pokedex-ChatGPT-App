# ChatGPT App Architecture

## Overview
- ChatGPT talks to the app through MCP over HTTP at `/mcp`, handled by Express middleware.
- The skybridge `McpServer` binds tools and widgets: it exposes tool RPCs and serves the widget HTML template (`ui://widgets/<name>.html`) that ChatGPT renders inline.
- The backend fetches Pokémon data from PokeAPI and persists catches in SQLite.
- React widgets (served by Vite + skybridge) hydrate from `structuredContent` and use `window.openai` to trigger follow-up tools.

## Flow: show a Pokémon
```mermaid
sequenceDiagram
  autonumber
  participant User
  participant ChatGPT
  participant MCP as MCP / Express
  participant Server as skybridge McpServer
  participant PokeAPI
  participant Widget as pokemon widget (iframe)

  User->>ChatGPT: "Show me Pikachu"
  ChatGPT->>MCP: JSON-RPC tool call "pokemon" {name,userId}
  MCP->>Server: server.widget("pokemon") handler
  Server->>PokeAPI: GraphQL fetch(name, language="en")
  PokeAPI-->>Server: Pokémon stats, sprites, description
  Server-->>ChatGPT: tool result with structuredContent {_meta:{id}, pokemon data}<br/>+ outputTemplate ui://widgets/pokemon.html
  ChatGPT->>Widget: load widget HTML from server<br/>inject tool output into iframe
  Widget-->>User: Rendered card, types, stats, evolutions
```

## Flow: catch & release
```mermaid
sequenceDiagram
  autonumber
  participant User
  participant Widget as pokemon / collection widget
  participant ChatGPT
  participant MCP as MCP / Express
  participant Server as skybridge McpServer
  participant DB as SQLite (data/pokemon.db)

  User->>Widget: Click "Catch" or "Release"
  Widget->>ChatGPT: window.openai.callTool("catch_pokemon"|"release_pokemon")
  ChatGPT->>MCP: tool invocation
  MCP->>Server: tool callback (catchPokemon|releasePokemon)
  Server->>DB: insert/delete caught_pokemon row
  DB-->>Server: persisted state
  Server-->>ChatGPT: success/failure text content
  ChatGPT-->>Widget: callTool promise resolves with result
  Widget-->>User: Status banner; local state updated
  Widget->>ChatGPT: (release flow) sendFollowUpMessage "I released X"
```

## How the pieces map to code
- Server entry: `server/src/index.ts` wires Express, attaches MCP middleware, and mounts the Vite widgets dev server in non-production.
- MCP transport: `server/src/middleware.ts` handles POST `/mcp` with `StreamableHTTPServerTransport` and connects the skybridge server.
- App contract: `server/src/server.ts` registers widgets and tools:
  - `widget("pokemon")` calls PokeAPI (`pokedex.ts`) and returns `_meta` (id) + `structuredContent` (userId, pokemon data).
  - `tool("catch_pokemon")` / `tool("release_pokemon")` mutate SQLite via `db.ts`; `tool("collection")` returns caught rows for the collection widget.
  - `openai/outputTemplate` is set automatically to `ui://widgets/<name>.html`, so ChatGPT knows which widget to load.
- Data sources:
  - `server/src/pokedex.ts` performs the GraphQL fetch against PokeAPI.
  - `server/src/db.ts` manages a local SQLite file (`data/pokemon.db`) for catch/release state.
- Widgets:
  - `web/src/widgets/pokemon.tsx` hydrates from `useToolOutput()`, renders the card, and calls `callTool("catch_pokemon")`.
  - `web/src/widgets/collection.tsx` hydrates the grid, uses `callTool("release_pokemon")`, and sends a follow-up message after a release.
  - `skybridge/web` provides `mountWidget` and `useToolOutput`, and the Vite plugin (`web/vite.config.ts`) serves/ builds widget assets.

## Skybridge vs direct Apps SDK
- Skybridge conveniences
  - `server.widget(...)` registers both the tool and its widget output template, auto-injecting `openai/outputTemplate`.
  - Serves widget HTML (development and production templates) without manually crafting resources.
  - Bundles a Vite middleware for local widget HMR and React helpers (`useToolOutput`, `mountWidget`).
- What raw Apps SDK would require
  - Direct `@modelcontextprotocol/sdk` server setup plus hand-rolled widget HTML resources and output template wiring.
  - Custom static hosting or middleware to serve built widget assets and map tool names to iframes.
  - Manual glue for passing structured tool outputs into the widget runtime.
- Why this project uses skybridge: less boilerplate for widget wiring, faster local dev (HMR), and a thinner surface area to map tool outputs to React components.

### Code: skybridge (what this repo does)
```ts
// server/src/server.ts
import { McpServer } from "skybridge/server";
import { z } from "zod";
import { getPokemon } from "./pokedex";

const server = new McpServer({ name: "pokedex" }, { capabilities: {} });

server.widget(
  "pokemon",
  { description: "Pokedex entry for a pokemon" },
  {
    description: "Use this tool to get Pokémon data.",
    inputSchema: { name: z.string(), userId: z.string() },
  },
  async ({ name, userId }) => {
    const { id, ...pokemon } = await getPokemon(name);
    return {
      _meta: { id }, // becomes window.openai.toolResponseMetadata
      structuredContent: { userId, pokemon },
      content: [],
      isError: false,
    };
  },
);
```
Notes:
- `widget()` registers the tool and associates `ui://widgets/pokemon.html` automatically.
- The HTML is served for you (dev template + Vite HMR, prod built assets).
- `structuredContent` is injected into the iframe and consumed by `useToolOutput()` in `web/src/widgets/pokemon.tsx`.

### Code: direct Apps SDK (without skybridge)
```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { promises as fs } from "node:fs";
import path from "node:path";

const server = new McpServer({ name: "pokedex" }, { capabilities: {} });
const widgetUri = "ui://widgets/pokemon.html";

// Manually serve widget HTML (built beforehand under web/dist)
server.resource(
  "pokemon-widget",
  widgetUri,
  { description: "Pokemon widget iframe" },
  async () => ({
    contents: [
      {
        uri: widgetUri,
        mimeType: "text/html+skybridge",
        text: await fs.readFile(path.join(process.cwd(), "web/dist/pokemon.html"), "utf-8"),
      },
    ],
  }),
);

// Manually wire the tool to the widget output template
server.registerTool(
  "pokemon",
  {
    description: "Use this tool to get Pokémon data.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" }, userId: { type: "string" } },
      required: ["name", "userId"],
    },
    _meta: { "openai/outputTemplate": widgetUri },
  },
  async ({ name, userId }) => {
    /* same business logic as before, returning {content, structuredContent, _meta} */
  },
);

// You would also need to:
// - Add Express (or other) middleware to serve the built widget JS/CSS assets.
// - Handle dev-time HMR manually or run Vite separately.
```
Key differences:
- With skybridge, `widget()` wraps `resource` + `registerTool` + HTML template injection; raw SDK makes you write that glue.
- Asset serving/HMR is built-in with skybridge’s `widgetsDevServer`; raw SDK needs custom static hosting + dev tooling.
- The React widget code stays the same, but without skybridge you must guarantee the iframe HTML loads your bundle and exposes `window.openai` correctly.

## Runtime & environment
- Dev: `pnpm dev` runs Express + MCP on `:3000` and injects the Vite dev server for widgets; expose via `ngrok http 3000` and register the connector at `https://<ngrok>/mcp`.
- Prod: build widgets (`web/dist`) and server (`server/dist`); skybridge serves `ui://widgets/<name>.html` with built assets.
- User identity: ChatGPT provides `userId`; it is forwarded in tool inputs and stored with catches to keep per-user collections.
