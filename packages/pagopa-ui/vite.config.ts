/// <reference types="vitest/config" />
import path from "node:path"
import fs from "node:fs"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { fileURLToPath } from "node:url"
import manifest from "./package.json" with { type: "json" }
import { prefixedCandidates } from "./build/prefixed-candidates.ts"
import { resolvedPrimitives } from "./build/resolved-primitives.ts"

const dirname = path.dirname(fileURLToPath(import.meta.url))
const externalPackages = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies })

// The library build and the unit project. The stories and their browser
// projects live in apps/storybook, which documents this package.
export default defineConfig(({ command }) => ({
  base: "./",
  root: command === "build" ? path.resolve(dirname, ".generated") : dirname,
  envDir: false,
  optimizeDeps: { include: ["@base-ui/react/combobox"] },
  plugins: [
    prefixedCandidates({
      base: dirname,
      entry: path.resolve(dirname, "src/scan.css"),
      mirror: path.resolve(dirname, ".generated/prefixed-candidates.txt"),
    }),
    react(),
    tailwindcss(),
    resolvedPrimitives(),
    {
      name: "bundled-font-licenses",
      apply: "build",
      buildStart() {
        for (const [fileName, source] of [
          ["licenses/titillio.txt", "src/assets/fonts/titillio/LICENSE.txt"],
          ["licenses/artwork.txt", "src/assets/artwork-provenance.txt"],
          // The public token block on its own, for a consumer that renders
          // beside the library without loading the component stylesheet.
          ["tokens.css", "../tokens/src/tokens.generated.css"],
          // The same contract in DTCG format, for the tools that read it.
          ["tokens.dtcg.json", "../tokens/src/tokens.dtcg.generated.json"],
        ] as const) {
          this.emitFile({
            type: "asset",
            fileName,
            source: fs.readFileSync(path.join(dirname, source), "utf8"),
          })
        }
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
  build: {
    outDir: path.resolve(dirname, "dist"),
    emptyOutDir: true,
    assetsDir: "",
    // The build entry adds CSS; declarations come from the CSS-free public entry.
    lib: {
      entry: {
        "library-entry": path.resolve(dirname, "src/library-entry.ts"),
        icons: path.resolve(dirname, "src/icons.ts"),
        pictograms: path.resolve(dirname, "src/pictograms.ts"),
        tokens: path.resolve(dirname, "src/tokens.ts"),
      },
      formats: ["es"],
      fileName: (_, entryName) => `${entryName}.js`,
      cssFileName: "styles",
    },
    sourcemap: true,
    rollupOptions: {
      external: (id) => externalPackages.some((name) => id === name || id.startsWith(`${name}/`)),
      output: {
        // One ES module per source module: a consumer bundler keeps the client
        // boundary of each module instead of pulling one large file.
        preserveModules: true,
        preserveModulesRoot: "src",
        entryFileNames: (chunk) => {
          if (chunk.name === "library-entry") return "pagopa-ui.js"
          // The pictogram modules are generated in the artwork package, which is
          // bundled here. The public `./pictograms/*` subpath publishes them
          // under their own directory, so the export map does not leak where the
          // dependency's sources sat.
          const pictogram = chunk.name.match(
            /artwork\/src\/components\/icons\/pictograms\/([\w.-]+)$/,
          )
          if (pictogram?.[1]) return `pictograms/${pictogram[1]}.js`
          return "[name].js"
        },
      },
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.unit.test.ts", "src/**/*.unit.test.tsx", "build/**/*.unit.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          // A field's reaction to its form's reset is a listener on the
          // document, which a static render never registers: the test that
          // mounts the field needs the document a `unit` project does not have.
          name: "unit-dom",
          include: ["src/**/*.dom.test.tsx"],
          environment: "jsdom",
        },
      },
    ],
  },
}))
