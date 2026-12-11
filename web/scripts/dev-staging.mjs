// `npm run dev:staging`: o Next com o banco de teste do .env.staging.
// `node --env-file=... next dev` não sobe: o Next repassa a opção ao processo filho por NODE_OPTIONS, que a recusa.
import { spawn } from "node:child_process";

process.loadEnvFile(".env.staging");
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], { stdio: "inherit" }).on(
  "exit",
  (codigo) => process.exit(codigo ?? 1),
);
