# selfonom-agent

Standalone agent dashboard template. `pnpm run build` writes `dist/public`, which [selfonom-api](https://github.com/selfonom/selfonom-api) copies into each user's repository when provisioning (keep this repo checked out next to selfonom-api, or set `AGENT_WORKSPACE_ASSET_DIR`).

React · Vite · Tailwind CSS · TypeScript. API types and hooks come from [@selfonom/api-client](https://github.com/selfonom/selfonom-api-client).

## Develop

```bash
pnpm install
pnpm run dev        # PORT and BASE_PATH are optional (see vite.config.ts)
pnpm run typecheck
pnpm run build
```

Requests go to `/api`; run [selfonom-api](https://github.com/selfonom/selfonom-api) alongside and proxy or serve both under one origin.

Docs: [selfonom-docs](https://github.com/selfonom/selfonom-docs).

## License

[MIT](LICENSE)
