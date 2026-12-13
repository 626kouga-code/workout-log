import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Prettier と重なる書式のルールを切る（書式は Prettier に任せる）
  prettier,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
    // AWS CDK（infra/ は型チェックとテストで確かめる。docs/09_ci-cd.md）
    "infra/cdk.out/**",
  ]),
]);

export default eslintConfig;
