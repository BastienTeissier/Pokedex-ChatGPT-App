# Demo Pokedex ChatGPT App

This project was started from the [Alpic Apps SDK Template](https://github.com/alpic-ai/apps-sdk-template).

## Overview

This ChatGPT App demonstrates a Pokedex application using the OpenAI Apps SDK and Model Context Protocol (MCP). It features:
- A backend MCP server implemented with Express, handling widget API requests
- A React frontend with Vite, providing interactive widgets for displaying Pokémon details and capturing Pokémon

For architecture details, request/response flow diagrams, and notes on skybridge vs the direct Apps SDK, see `docs/architecture.md`.

## Getting Started

### Prerequisites

- Node.js 24+ (see `.nvmrc` for exact version)
- pnpm (install with `npm install -g pnpm`)
- Ngrok

#### 1. Clone and Install

```bash
git clone <repository-url>
pnpm install
```

#### 2. Start the Development Server

Run the development server from the root directory:

```bash
pnpm dev
```

This command starts an express server on port 3000. This server packages:

- an MCP endpoint on `/mcp` - aka as the ChatGPT App Backend
- a React application on Vite HMR dev server - aka as the ChatGPT App Frontend

#### 3. Expose Your Local Server

In a separate terminal, expose your local server using ngrok:

```bash
ngrok http 3000
```

Copy the forwarding URL from ngrok output:

```bash
Forwarding     https://3785c5ddc4b6.ngrok-free.app -> http://localhost:3000
```

#### 4. Connect to ChatGPT

- Toggle **Settings → Connectors → Advanced → Developer mode** in the ChatGPT client
- Navigate to **Settings → Connectors → Create**
- Enter your ngrok URL with the `/mcp` path (e.g., `https://3785c5ddc4b6.ngrok-free.app/mcp`)
- Click **Create**

#### 5. Test Your Integration

- Start a new conversation in ChatGPT
- Select your newly created connector using **+ → Plus → Your connector**
- Try prompting the model (e.g., "Show me pikachu details")

## Project Structure

```
.
├── server/
│   ├── app.ts          # OpenAI App extension class with widget API implementation
│   ├── server.ts       # MCP server with tool/resource/prompt registration
│   └── index.ts        # Express server definition
└── web/
    └── src/
        └── widgets/    # React widget components (must match endpoint names)
```
