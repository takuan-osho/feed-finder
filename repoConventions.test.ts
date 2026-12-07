// @vitest-environment node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { FeedResultSchema } from "./src/lib/schemas";
import { buttonVariants } from "./src/lib/variants";
import viteConfig from "./vite.config";
import { SUPPORTED_FEED_TYPES } from "./worker/config";
import { extractFeedTypeTitle } from "./worker/discovery/html";

const rootDir = dirname(fileURLToPath(import.meta.url));

function collectFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectFiles(fullPath));
    } else {
      files.push(fullPath);
    }
  }

  return files;
}

function extractMinSizePx(classes: string, axis: "height" | "width"): number {
  const tokens = classes.split(/\s+/);
  const prefixes =
    axis === "height" ? ["h-", "min-h-", "size-"] : ["w-", "min-w-", "size-"];
  let maxMatchedPx = 0;

  for (const token of tokens) {
    const baseToken = token.includes(":")
      ? (token.split(":").pop() ?? "")
      : token;
    const prefix = prefixes.find((p) => baseToken.startsWith(p));
    if (!prefix) continue;

    const value = baseToken.slice(prefix.length);
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
      maxMatchedPx = Math.max(maxMatchedPx, numeric * 4);
      continue;
    }

    const pxMatch = /^\[(\d+(?:\.\d+)?)px\]$/.exec(value);
    if (pxMatch) {
      maxMatchedPx = Math.max(maxMatchedPx, Number(pxMatch[1]));
    }
  }

  return maxMatchedPx;
}

describe("repository conventions", () => {
  describe("TailwindCSS v4 only", () => {
    it("uses @import 'tailwindcss' in src/index.css without legacy directives", () => {
      const indexCss = readFileSync(resolve(rootDir, "src/index.css"), "utf8");
      expect(indexCss).toContain('@import "tailwindcss";');

      const cssFiles = collectFiles(resolve(rootDir, "src")).filter((file) =>
        file.endsWith(".css"),
      );
      for (const file of cssFiles) {
        const content = readFileSync(file, "utf8");
        expect(content).not.toMatch(/@tailwind\s+(base|components|utilities)/);
      }
    });

    it("does not have legacy tailwind.config.* files and uses @tailwindcss/vite", () => {
      const legacyConfigs = [
        "tailwind.config.js",
        "tailwind.config.cjs",
        "tailwind.config.mjs",
        "tailwind.config.ts",
      ];
      for (const configFile of legacyConfigs) {
        expect(existsSync(resolve(rootDir, configFile))).toBe(false);
      }

      const viteConfigSource = readFileSync(
        resolve(rootDir, "vite.config.ts"),
        "utf8",
      );
      expect(viteConfigSource).toContain("@tailwindcss/vite");
    });
  });

  describe("file naming and module conventions", () => {
    it("uses PascalCase.tsx for components outside src/components/ui", () => {
      const componentsDir = resolve(rootDir, "src/components");
      const directTsxFiles = readdirSync(componentsDir).filter((name) => {
        const fullPath = join(componentsDir, name);
        return statSync(fullPath).isFile() && name.endsWith(".tsx");
      });

      expect(directTsxFiles.length).toBeGreaterThan(0);
      for (const file of directTsxFiles) {
        expect(file).toMatch(/^[A-Z][A-Za-z0-9]*(?:\.(?:test|spec))?\.tsx$/);
      }
    });

    it("uses camelCase.ts for utilities in src/lib", () => {
      const libDir = resolve(rootDir, "src/lib");
      const tsFiles = readdirSync(libDir).filter((name) => {
        const fullPath = join(libDir, name);
        return statSync(fullPath).isFile() && name.endsWith(".ts");
      });

      expect(tsFiles.length).toBeGreaterThan(0);
      for (const file of tsFiles) {
        expect(file).toMatch(/^[a-z][A-Za-z0-9]*(?:\.(?:test|spec))?\.ts$/);
      }
    });

    it("uses ESM TypeScript only (no .js or .cjs files in src/ or worker/)", () => {
      const sourceFiles = [
        ...collectFiles(resolve(rootDir, "src")),
        ...collectFiles(resolve(rootDir, "worker")),
      ];
      const legacyJsFiles = sourceFiles.filter((file) =>
        /\.(?:js|cjs|mjs)$/.test(file),
      );
      expect(legacyJsFiles).toEqual([]);
    });
  });

  describe("client security and lint rules", () => {
    it("forbids process.env and import.meta.env in non-test client code", () => {
      const clientFiles = collectFiles(resolve(rootDir, "src")).filter(
        (file) =>
          /\.(?:ts|tsx)$/.test(file) &&
          !/\.(?:test|spec)\.(?:ts|tsx)$/.test(file),
      );

      for (const file of clientFiles) {
        const content = readFileSync(file, "utf8");
        expect(content).not.toMatch(/\bprocess\.env\b/);
        expect(content).not.toMatch(/\bimport\.meta\.env\b/);
        expect(content).not.toMatch(
          /\bVITE_[A-Z0-9_]*(?:SECRET|TOKEN|KEY|PASSWORD)\b/,
        );
      }
    });

    it("enables react/no-danger and import/no-commonjs in vite.config.ts", () => {
      const rules = viteConfig.lint?.rules;
      expect(rules?.["react/no-danger"]).toBe("error");
      expect(rules?.["import/no-commonjs"]).toBe("error");
    });
  });

  describe("Cloudflare cf CLI conventions", () => {
    it("uses cloudflare.config.ts and cf CLI without wrangler config or dependency", () => {
      expect(existsSync(resolve(rootDir, "cloudflare.config.ts"))).toBe(true);
      for (const legacyFile of [
        "wrangler.toml",
        "wrangler.json",
        "wrangler.jsonc",
      ]) {
        expect(existsSync(resolve(rootDir, legacyFile))).toBe(false);
      }

      const pkg = JSON.parse(
        readFileSync(resolve(rootDir, "package.json"), "utf8"),
      ) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };

      expect(pkg.devDependencies?.["cf"]).toBeDefined();
      expect(pkg.dependencies?.["wrangler"]).toBeUndefined();
      expect(pkg.devDependencies?.["wrangler"]).toBeUndefined();

      for (const scriptName of ["dev", "build", "deploy", "cf-typegen"]) {
        const script = pkg.scripts?.[scriptName] ?? "";
        expect(script).toContain("cf");
        expect(script).not.toContain("wrangler");
      }
    });
  });

  describe("WCAG 2.2 Button touch target size", () => {
    it("ensures every Button size variant is at least 24px tall (and 24x24px for icon)", () => {
      const sizes = ["default", "sm", "lg", "icon"] as const;

      for (const size of sizes) {
        const classes = buttonVariants({ size });
        const heightPx = extractMinSizePx(classes, "height");
        expect(heightPx).toBeGreaterThanOrEqual(24);

        if (size === "icon") {
          const widthPx = extractMinSizePx(classes, "width");
          expect(widthPx).toBeGreaterThanOrEqual(24);
        }
      }
    });
  });

  describe("feed-type classification and test parity", () => {
    it("strips MIME parameters before classifying feed types", () => {
      expect(extractFeedTypeTitle("application/atom+xml; profile=rss")).toBe(
        "Atom",
      );
      expect(extractFeedTypeTitle("application/rss+xml; profile=atom")).toBe(
        "RSS",
      );
    });

    it("centralizes feed-type classification without inline atom/rss ternaries", () => {
      const htmlSrc = readFileSync(
        resolve(rootDir, "worker/discovery/html.ts"),
        "utf8",
      );
      const commonPathsSrc = readFileSync(
        resolve(rootDir, "worker/discovery/commonPaths.ts"),
        "utf8",
      );

      expect(htmlSrc).not.toMatch(/\.includes\(["']atom["']\)\s*\?/);
      expect(commonPathsSrc).not.toMatch(/\.includes\(["']atom["']\)\s*\?/);

      const allowedTypes = new Set<string>(FeedResultSchema.shape.type.options);
      for (const mimeType of SUPPORTED_FEED_TYPES) {
        expect(allowedTypes.has(extractFeedTypeTitle(mimeType))).toBe(true);
      }
    });

    it("covers every FeedResult type option in worker/types.test.ts", () => {
      const typesTestSrc = readFileSync(
        resolve(rootDir, "worker/types.test.ts"),
        "utf8",
      );
      for (const feedType of FeedResultSchema.shape.type.options) {
        expect(typesTestSrc).toContain(`"${feedType}"`);
      }
    });
  });
});
