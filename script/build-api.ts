// Bundles the server into api/index.mjs, the single file Vercel runs for every /api request.
import { build } from "esbuild";

await build({
  entryPoints: ["server/vercel.ts"],
  outfile: "api/index.mjs",
  platform: "node",
  format: "esm",
  bundle: true,
  minify: true,
  external: ["pg-native"],
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: 'import { createRequire } from "module"; const require = createRequire(import.meta.url);' },
  logLevel: "info",
});
