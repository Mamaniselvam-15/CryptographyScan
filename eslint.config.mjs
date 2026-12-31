import js from "@eslint/js";
import tseslint from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/generated/**", "**/artifacts/**", "**/cache/**", "**/typechain-types/**", "**/next-env.d.ts", "packages/shared/abi/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["**/*.{js,mjs,cjs}"], languageOptions: { globals: { process: "readonly", console: "readonly", require: "readonly", __dirname: "readonly", module: "writable", fetch: "readonly", setTimeout: "readonly", Buffer: "readonly", URL: "readonly", window: "readonly", document: "readonly" } } },
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  { files: ["apps/web/**/*.{ts,tsx}"], ...hooks.configs.flat.recommended },
  { files: ["packages/contracts/test/**"], rules: { "@typescript-eslint/no-unused-expressions": "off" } },
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }] } },
);
