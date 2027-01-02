import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent worktrees are linted in their own checkout.
    ".claude/worktrees/**",
  ]),
  // Every Claude call goes through lib/claude, so the monthly limit holds.
  {
    ignores: ["lib/claude/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@anthropic-ai/*"],
              message: "Call Claude through lib/claude.",
            },
          ],
        },
      ],
    },
  },
  // Must stay last: turns off stylistic rules that conflict with Prettier.
  prettier,
]);

export default eslintConfig;
