// ESLint: typescript-eslint with type information from both tsconfigs (the Node side and the mods),
// the layer rule (AGENTS.md "Layers") as import boundaries, and eslint-config-prettier last so
// formatting is left to Prettier. `npm run lint` runs this and `prettier --check`.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import importX from "eslint-plugin-import-x";
import prettier from "eslint-config-prettier";

/** Folders under src/ that aren't `exceptFor`, as no-restricted-paths `from` entries. */
const LAYERS = ["domain", "shared", "storage", "herdr-core", "cli", "mods"];
const src = (dir) => `./src/${dir}`;
const allBut = (...keep) => LAYERS.filter((l) => !keep.includes(l)).map(src);

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "types/"] },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.json", "./src/mods/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { "import-x": importX },
    rules: {
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      // The layers (AGENTS.md): lower layers never import upper ones; nothing imports a mod.
      "import-x/no-restricted-paths": [
        "error",
        {
          zones: [
            { target: src("domain"), from: allBut("domain"), message: "domain/ is pure and imports only domain/." },
            { target: src("shared"), from: allBut("shared", "domain"), message: "shared/ is pure and imports only shared/ and domain/." },
            { target: [src("storage"), src("herdr-core")], from: [src("cli"), src("mods")], message: "storage/ and herdr-core/ never import cli/ or mods/." },
            { target: [...allBut("mods"), "./scripts"], from: src("mods"), message: "Nothing imports a mod (shared code goes in shared/)." },
            {
              target: src("mods"),
              from: [src("storage"), src("herdr-core"), src("cli"), "./scripts"],
              message: "Mods import only domain/ and shared/ (they run in gpui-shell).",
            },
            { target: src("mods/taskboard"), from: src("mods/taskboard-toggle"), message: "One mod never imports another." },
            { target: src("mods/taskboard-toggle"), from: src("mods/taskboard"), message: "One mod never imports another." },
          ],
        },
      ],
    },
  },
  {
    // domain/ and shared/ also run inside the mods: no Node.
    files: ["src/domain/**", "src/shared/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^node:", message: "domain/ and shared/ are pure: no Node." }] }] },
  },
  {
    // node:test: test() and describe() return promises the runner tracks; tests parse JSON they wrote
    // and use `!` on lookups whose failure would fail the test anyway.
    files: ["test/**"],
    rules: {
      "@typescript-eslint/no-floating-promises": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/require-await": "off",
    },
  },
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
  prettier,
);
