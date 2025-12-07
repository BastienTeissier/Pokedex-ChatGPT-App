# Building a ChatGPT App with MCP, Widgets & Skybridge (1h)

> Goal: Explain how a ChatGPT app works end-to-end using MCP, the Apps SDK, widgets, and Skybridge, with the Pokémon example as the running thread.

---

## 0. Plan

- Macro architecture and request/response flow
- MCP: tools, transports, and tool calling
- Apps SDK: resources and widgets
- Widget ↔ ChatGPT interactions (`window.openai`, follow-up messages)
- Skybridge vs raw Apps SDK
- Patterns and practical issues (HMR, assets, state, 3rd-party APIs)

---

## 1. Macro Architecture

### Goals

- Give a big-picture view before MCP and widgets.
- Show where ChatGPT, MCP, Skybridge, React widgets, SQLite, and PokeAPI fit.

### High-level architecture

- ChatGPT calls your MCP server over HTTP.
- Skybridge exposes tools and widget templates.
- Tool results include structured data plus a widget URI; ChatGPT renders the widget in an iframe and injects the tool output.
- The widget uses `window.openai` to talk back to ChatGPT to trigger more tools or send follow-ups.

### Diagram – components and data flow

```mermaid
flowchart LR
  subgraph ChatGPT["ChatGPT host + model"]
    U[User]
    M[Model\n(ChatGPT)]
    W[Widget iframe\n(React)]
  end

  subgraph Server["Your backend server"]
    E[Express\n/mcp endpoint]
    S[skybridge McpServer]
    DB[(SQLite)]
    Poke[PokeAPI client]
  end

  PokeAPI[(PokeAPI\n3rd-party)]

  U --> M
  M <-->|JSON-RPC MCP| E
  E --> S

  S -->|GraphQL fetch| PokeAPI
  PokeAPI --> S

  S -->|SQL queries| DB
  DB --> S

  S -->|tool result\n+ outputTemplate| M
  M -->|widget URI + data| W

  W -->|window.openai\n(call tool, follow-up)| M
  M -->|MCP tool calls| E
```

### Key messages

- ChatGPT is the MCP client; your server is the MCP server.
- Widgets are React apps running in an iframe, connected via `window.openai`.
- External calls go only to PokeAPI (data) and SQLite (persistence).

---

## 2. MCP: Tools, Transports, and Tool Calling (10 minutes)

### Goals

- Introduce MCP as the protocol behind the Apps SDK.
- Show how tools are registered and how tool calls flow over HTTP.

### What is MCP?

- Open specification connecting LLM clients (ChatGPT, Agents SDK, etc.) to external tools and resources.
- An MCP server exposes tools (actions with input schemas) and resources (data or templates).
- Clients talk to servers via JSON-RPC-style messages over transports (HTTP, stdio, WebSocket, and more).

### Transport in this project

- HTTP transport via Express: `POST /mcp` receives streaming MCP requests and connects to Skybridge’s `McpServer`.

```ts
// server/src/middleware.ts (simplified)
import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/http";
import { mcpServer } from "./server";

export const mcpRouter = express.Router();

mcpRouter.post("/mcp", async (req, res) => {
  const transport = new StreamableHTTPServerTransport({ req, res });
  await mcpServer.connect(transport); // hook the transport to the Skybridge MCP server
});
```

### Tool registration (conceptual MCP)

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const server = new McpServer(
  { name: "pokedex", version: "1.0.0" },
  { capabilities: { tools: {} } },
);

server.registerTool(
  "pokemon",
  {
    description: "Get Pokédex data by name.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" }, userId: { type: "string" } },
      required: ["name", "userId"],
    },
  },
  async ({ name, userId }) => {
    const pokemon = await getPokemonFromPokeAPI(name);
    return {
      content: [{ type: "text", text: `Found ${pokemon.name}` }],
      structuredContent: { userId, pokemon },
    };
  },
);
```

- In this repo, Skybridge wraps this with `server.widget(...)`, which registers both the tool and its widget template.

### Tool calling flow (“Show me Pikachu”)

```mermaid
sequenceDiagram
  autonumber
  participant User
  participant ChatGPT
  participant MCP as MCP / Express / HTTP
  participant Server as skybridge McpServer
  participant PokeAPI

  User->>ChatGPT: "Show me Pikachu"
  ChatGPT->>MCP: tool call "pokemon" { name, userId }
  MCP->>Server: JSON-RPC request
  Server->>PokeAPI: fetchPokemon(name)
  PokeAPI-->>Server: stats, sprites, description
  Server-->>ChatGPT: structuredContent + outputTemplate
  ChatGPT-->>User: answer + embedded widget
```

- Tools are pure functions: inputs → content + structuredContent + metadata.
- The Apps SDK uses MCP metadata to attach widget templates and render them inline.

---

## 3. Apps SDK: Resources and Widget Serving (10 minutes)

### Goals

- Show how the Apps SDK uses MCP resources to serve widget HTML and assets.
- Map the conceptual model to the Vite + React widget setup.

### Tools vs resources

- Tool results: structured data plus optional HTML templates (widgets).
- Resources: referenced via URIs like `ui://widgets/pokemon.html` that contain HTML and assets.
- Tool metadata includes `openai/outputTemplate`, which points ChatGPT to the widget resource.

### How Skybridge wires this

- `server.widget("pokemon", ...)`:
  - Registers the MCP tool.
  - Associates a widget resource at `ui://widgets/pokemon.html`.
  - Sets `openai/outputTemplate` automatically.

```ts
// server/src/server.ts
import { McpServer } from "skybridge/server";
import { z } from "zod";
import { getPokemon } from "./pokedex";

export const mcpServer = new McpServer(
  { name: "pokedex", version: "1.0.0" },
  { capabilities: {} },
);

mcpServer.widget(
  "pokemon",
  { description: "Pokédex entry for a Pokémon" }, // widget description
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

### Widget asset serving (Vite + Skybridge)

- Development: Vite dev server serves the widget bundle with HMR; Skybridge points `ui://widgets/<name>.html` to `http://localhost:<vite-port>/src/widgets/<name>.tsx`.
- Production: build widgets to `web/dist`; Skybridge serves a static HTML file that loads the built JS and CSS bundle.

---

## 4. Interactions with ChatGPT from Widgets (10 minutes)

### Goals

- Explain `window.openai`, the bridge between React widgets and the ChatGPT host.
- Show how you call tools and send follow-up messages from the widget UI.

### Hydrating widgets with tool output

```ts
// web/src/widgets/pokemon.tsx
import { useToolOutput } from "skybridge/web";

export function PokemonWidget() {
  const { structuredContent, toolResponseMetadata } = useToolOutput<{
    userId: string;
    pokemon: { name: string; id: number; types: string[] };
  }>();

  const { pokemon } = structuredContent;

  return (
    <div className="pokemon-card">
      <h2>{pokemon.name}</h2>
      <p>ID: {pokemon.id}</p>
      <p>Types: {pokemon.types.join(", ")}</p>
    </div>
  );
}
```

- `useToolOutput()` reads injected `structuredContent` and `_meta` from the tool result using `window.openai`.

### Triggering tools from widgets (`callTool`)

```ts
import { useToolOutput, useCallTool } from "skybridge/web";

export function PokemonWidget() {
  const { structuredContent } = useToolOutput<{ userId: string; pokemon: any }>();
  const callTool = useCallTool();

  const onCatch = async () => {
    const result = await callTool("catch_pokemon", {
      userId: structuredContent.userId,
      pokemonId: structuredContent.pokemon.id,
    });
    // update local state, show toast, etc.
  };

  return <button onClick={onCatch}>Catch</button>;
}
```

- Internally similar to `window.openai.callTool?.("catch_pokemon", { args: { ... } })`.

### Sending follow-up messages (`sendFollowUpMessage`)

```ts
// web/src/widgets/collection.tsx
async function onRelease(pokemonName: string) {
  await callTool("release_pokemon", { name: pokemonName });

  await window.openai.sendFollowUpMessage?.({
    role: "user",
    content: [{ type: "text", text: `I released ${pokemonName} from my collection.` }],
  });
}
```

- Best-effort; do not block the widget UI on it.

### Diagram – catch and release loop

```mermaid
sequenceDiagram
  autonumber
  participant User
  participant Widget as Widget iframe
  participant ChatGPT
  participant MCP as MCP / Express
  participant Server as skybridge McpServer
  participant DB as SQLite

  User->>Widget: Click "Catch" / "Release"
  Widget->>ChatGPT: window.openai.callTool(...)
  ChatGPT->>MCP: MCP tool invocation
  MCP->>Server: catchPokemon / releasePokemon
  Server->>DB: INSERT/DELETE row
  DB-->>Server: OK
  Server-->>ChatGPT: tool result (success/failure)
  ChatGPT-->>Widget: callTool promise resolves
  Widget-->>User: Update local state and UI
  Widget->>ChatGPT: sendFollowUpMessage("I released X")
```

---

## 5. Skybridge vs Raw Apps SDK (10 minutes)

### Goals

- Explain why Skybridge is used.
- Contrast Skybridge ergonomics with a direct Apps SDK and MCP implementation.

### What Skybridge gives you

- Convenience API: `server.widget` registers tool, resource, and output template in one call.
- Widget dev server: Vite middleware and HMR with the correct iframe bootstrap.
- React helpers: `useToolOutput`, `useCallTool`, `mountWidget`, and more.

### Example: Skybridge version

```ts
// server/src/server.ts
import { McpServer } from "skybridge/server";

const server = new McpServer({ name: "pokedex" }, { capabilities: {} });

server.widget(
  "pokemon",
  { description: "Pokédex entry" },
  {
    description: "Get Pokémon data.",
    inputSchema: { name: z.string(), userId: z.string() },
  },
  async ({ name, userId }) => {
    const { id, ...pokemon } = await getPokemon(name);
    return {
      _meta: { id },
      structuredContent: { userId, pokemon },
      content: [],
      isError: false,
    };
  },
);
```

### Example: raw Apps SDK version (hand-rolled)

```ts
// server/src/server-raw.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { promises as fs } from "node:fs";
import path from "node:path";

const TEMPLATE_URI = "ui://widgets/pokemon.html";

const server = new McpServer(
  { name: "pokedex", version: "1.0.0" },
  { capabilities: { tools: {}, resources: {} } },
);

server.registerResource(TEMPLATE_URI, async () => ({
  contents: [
    {
      uri: TEMPLATE_URI,
      mimeType: "text/html+skybridge",
      text: await fs.readFile(path.join(process.cwd(), "web/dist/pokemon.html"), "utf-8"),
    },
  ],
}));

server.registerTool(
  "pokemon",
  {
    description: "Get Pokémon data.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" }, userId: { type: "string" } },
      required: ["name", "userId"],
    },
    _meta: { "openai/outputTemplate": TEMPLATE_URI },
  },
  async ({ name, userId }) => {
    const { id, ...pokemon } = await getPokemon(name);
    return {
      _meta: { id },
      structuredContent: { userId, pokemon },
      content: [],
    };
  },
);
```

- Without Skybridge you must serve static assets, map tools to widget URIs, and build your own dev and HMR setup.

### When to use which

- Skybridge: fastest path with React widgets and integrated dev experience.
- Raw Apps SDK: minimal dependencies or very custom resource behavior.

---

## 6. Architecture Patterns and Practical Issues (10–12 minutes)

### 6.1 Local development with HMR

- Run Express and MCP (port 3000) plus the Vite dev server for widgets.
- Skybridge proxies `ui://widgets/<name>.html` to the dev server with the right bootstrapping.
- Tip: mock `window.openai` in a browser to debug widgets outside ChatGPT.

### 6.2 Serving assets (Vite plugin)

- Vite bundles an HTML entry plus JS and CSS chunks per widget.
- Skybridge or your middleware maps `ui://widgets/<name>.html` to the correct template.
- In production, serve static assets from `web/dist`.

### 6.3 Structuring widgets (components and state)

- One widget per React entry file under `web/src/widgets/<name>.tsx`.
- Use small components; keep global state minimal.
- Prefer `useToolOutput` for initial data and local React state for UI-only concerns.

### 6.4 Persisting state (SQLite)

```ts
// server/src/db.ts
import Database from "better-sqlite3";

const db = new Database("data/pokemon.db");

db.exec(`
CREATE TABLE IF NOT EXISTS caught_pokemon (
  user_id TEXT NOT NULL,
  pokemon_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, pokemon_id)
);
`);

export function catchPokemon(userId: string, pokemonId: number) {
  db.prepare(
    "INSERT OR IGNORE INTO caught_pokemon (user_id, pokemon_id) VALUES (?, ?)",
  ).run(userId, pokemonId);
}

export function releasePokemon(userId: string, pokemonId: number) {
  db.prepare(
    "DELETE FROM caught_pokemon WHERE user_id = ? AND pokemon_id = ?",
  ).run(userId, pokemonId);
}

export function getCollection(userId: string) {
  return db
    .prepare("SELECT pokemon_id FROM caught_pokemon WHERE user_id = ?")
    .all(userId);
}
```

- Tools wrap these functions: `catch_pokemon`, `release_pokemon`, `collection`.

### 6.5 Calling a 3rd-party API (PokeAPI)

```ts
// server/src/pokedex.ts
import { request, gql } from "graphql-request";

const POKEAPI_GRAPHQL_ENDPOINT = "https://beta.pokeapi.co/graphql/v1beta";

const GET_POKEMON = gql`
  query GetPokemon($name: String!) {
    pokemon_v2_pokemon(where: { name: { _eq: $name } }) {
      id
      name
      height
      weight
      pokemon_v2_pokemontypes {
        pokemon_v2_type {
          name
        }
      }
      pokemon_v2_pokemonsprites(limit: 1) {
        sprites
      }
    }
  }
`;

export async function getPokemon(name: string) {
  const data = await request(POKEAPI_GRAPHQL_ENDPOINT, GET_POKEMON, {
    name: name.toLowerCase(),
  });

  const p = data.pokemon_v2_pokemon[0];
  return {
    id: p.id,
    name: p.name,
    height: p.height,
    weight: p.weight,
    types: p.pokemon_v2_pokemontypes.map((t: any) => t.pokemon_v2_type.name),
    sprites: JSON.parse(p.pokemon_v2_pokemonsprites[0].sprites),
  };
}
```

- The server proxies PokeAPI so ChatGPT never calls external APIs directly.

---

## 7. Closing and Q&A (3–5 minutes)

### Recap

- Macro architecture: ChatGPT ⇄ MCP ⇄ Skybridge server ⇄ PokeAPI/SQLite, with widgets in iframes.
- MCP: standardized protocol for tools and resources; the Apps SDK builds on it.
- Apps SDK and widgets: tool results plus widget templates turn structured data into UI.
- `window.openai`: bridge between widgets and ChatGPT (completions, follow-ups, state).
- Skybridge vs raw Apps SDK: convenience versus control.
- Patterns: HMR, asset serving, widget structure, SQLite persistence, and 3rd-party API proxying.

### Suggested next steps

- Point teammates to:
  - Official Apps SDK docs and examples.
  - MCP documentation and spec.
  - Skybridge repo and starter templates.
