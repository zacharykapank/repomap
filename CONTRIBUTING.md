# Contributing to Repomap

Thanks for your interest in contributing! Here's how to get started.

## Development Setup

1. Fork and clone the repo
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the Rust engine:
   ```bash
   cd engine && cargo build --release
   ```
4. Start the dev servers:
   ```bash
   npm run dev
   ```

This starts both the Vite dev server (port 5173) and the Hono API server (port 3001).

## Pull Request Workflow

1. Create a branch from `main`
2. Make your changes
3. Ensure linting passes:
   - **Web app:** `npm run lint -w apps/web`
   - **Engine:** `cargo fmt --check` and `cargo clippy`
4. Open a PR against `main` with a clear description of the change

## Code Style

- **TypeScript/React** — follow the existing ESLint config in `apps/web`
- **Rust** — run `cargo fmt` before committing

## Reporting Issues

When filing an issue, please include:

- A clear description of the problem
- Steps to reproduce
- Expected vs actual behavior
- Your OS and relevant tool versions (Node, Bun, Rust)
