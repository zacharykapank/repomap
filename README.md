# Repomap

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Generate interactive architecture diagrams from any GitHub repository.

![Repomap Demo](react.gif)

## Features

- **Interactive D3 graph** — pan, zoom, and click through your codebase visually
- **Real-time progress** — live status updates while the engine analyzes your repo
- **Rust-powered engine** — fast, parallel source code analysis with tree-sitter
- **Module clustering** — automatically groups related files into logical clusters
- **Multi-language support** — JavaScript and TypeScript out of the box

## Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Frontend | React 19, D3.js, Tailwind CSS     |
| Backend  | Hono, Bun                         |
| Engine   | Rust, tree-sitter, petgraph, rayon |
| Build    | Turborepo, Vite, Cargo             |

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) (v20+)
- [Bun](https://bun.sh/)
- [Rust](https://rustup.rs/)

### Setup

```bash
git clone git@github.com:zacharykapank/repomap.git
cd repomap

# Install JS dependencies
npm install

# Build the Rust engine
cd engine && cargo build --release && cd ..

# Start dev servers (API + web)
npm run dev
```

The web app runs at `http://localhost:5173` and the API at `http://localhost:3001`.

## Project Structure

```
repomap/
├── apps/
│   ├── api/          # Hono API server (Bun)
│   └── web/          # React + Vite frontend
├── engine/           # Rust analysis engine
├── packages/
│   └── graph-format/ # Shared TypeScript types
├── turbo.json
└── package.json
```

## API Endpoints

| Method | Endpoint             | Description                          |
|--------|----------------------|--------------------------------------|
| POST   | `/api/analyze`       | Start analyzing a repository         |
| GET    | `/api/status/:jobId` | Check analysis job status            |
| GET    | `/api/graph/:jobId`  | Get the generated graph data         |
| GET    | `/api/snapshot/:id`  | Get a saved graph snapshot           |
| GET    | `/api/health`        | Health check                         |

## License

[MIT](./LICENSE)
