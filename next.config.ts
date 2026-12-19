import type { NextConfig } from "next";

const testDir = process.env.QUIZ_TEST_DIST_DIR;
const nextConfig: NextConfig = {
  distDir: process.env.NODE_ENV === "development"
    ? (testDir === ".next-test-verify" ? testDir : ".next-dev")
    : ".next",
  typescript: testDir === ".next-test-verify" ? { tsconfigPath: "tsconfig.verify.json" } : undefined
};
export default nextConfig;
