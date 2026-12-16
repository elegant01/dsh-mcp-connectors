// 统一从 src 生成可发布的 lib：Host 端不打包（保持 node 模块），客户端打包成 CJS 并套 DSH ModuleLoader。
// 先在同级暂存目录完成两端构建，成功后再替换，避免失败时破坏可安装产物。

import { access, readFile, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve, join } from "node:path";
import { build } from "esbuild";

const outputDirectory = resolve("lib");
const stagingDirectory = resolve(`.dsh-mcp-connectors-build-${randomUUID()}`);
const backupDirectory = resolve(`.dsh-mcp-connectors-build-backup-${randomUUID()}`);
const { version } = JSON.parse(await readFile(resolve("package.json"), "utf8"));
let previousOutputMoved = false;
let published = false;

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

try {
  await build({
    entryPoints: ["src/types.ts", "src/sources.ts", "src/toml.ts", "src/cordis.ts", "src/catalog-data.ts", "src/registry.ts", "src/mcpso.ts", "src/workbuddy.ts", "src/qoder.ts", "src/trae.ts", "src/reachability.ts", "src/state.ts", "src/discover.ts", "src/core.ts", "src/index.ts", "src/board-css.ts", "src/agent-icons.ts"],
    outdir: stagingDirectory,
    outbase: "src",
    bundle: false,
    format: "esm",
    platform: "node",
    target: "node20",
  });

  await build({
    entryPoints: ["src/client.ts"],
    outfile: join(stagingDirectory, "client.js"),
    bundle: true,
    format: "cjs",
    platform: "browser",
    target: "es2022",
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/client", "@deepseek-ai/dsh-client-ui-primitives", "@deepseek-ai/dsh-client-ui-primitives/client"],
    minify: true,
    define: { "process.env.NODE_ENV": "\"production\"", __DMM_VERSION__: JSON.stringify(version) },
    banner: {
      js: "window.__ModuleLoader__.load({ id: \"dsh-mcp-connectors\", factory: (require) => {\nvar module = { exports: {} };\nvar exports = module.exports;",
    },
    footer: { js: "return module.exports;\n} });" },
  });

  if (await exists(outputDirectory)) {
    await rename(outputDirectory, backupDirectory);
    previousOutputMoved = true;
  }

  try {
    await rename(stagingDirectory, outputDirectory);
    published = true;
  } catch (error) {
    if (previousOutputMoved) await rename(backupDirectory, outputDirectory);
    throw error;
  }

  if (published && previousOutputMoved) await rm(backupDirectory, { recursive: true, force: true });
} finally {
  await rm(stagingDirectory, { recursive: true, force: true });
  if (published && previousOutputMoved && (await exists(backupDirectory))) {
    await rm(backupDirectory, { recursive: true, force: true });
  }
}

console.log("[dsh-mcp-connectors] 已从 src 生成 Host 与客户端发布产物");
