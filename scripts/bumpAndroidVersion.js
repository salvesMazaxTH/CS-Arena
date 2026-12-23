import fs from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";

export function nextAndroidVersion(version, code) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.([0-9])$/.exec(version);
  if (!match || !Number.isSafeInteger(code) || code < 1 || code >= 2100000000) {
    throw new Error("Invalid Android release version");
  }
  const [, major, minor, patch] = match.map(Number);
  return {
    version: patch === 9 ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`,
    code: code + 1,
  };
}

export function bumpGradle(source) {
  const name = /\bversionName\s+"([^"]+)"/;
  const code = /\bversionCode\s+(\d+)/;
  const oldVersion = source.match(name)?.[1];
  const oldCode = Number(source.match(code)?.[1]);
  const next = nextAndroidVersion(oldVersion, oldCode);
  return {
    ...next,
    source: source.replace(name, `versionName "${next.version}"`).replace(code, `versionCode ${next.code}`),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = fileURLToPath(new URL("../android/app/build.gradle", import.meta.url));
  const source = fs.readFileSync(file, "utf8");
  const next = bumpGradle(source);
  if (!process.argv.includes("--dry-run")) fs.writeFileSync(file, next.source, "utf8");
  console.log(`Next Android release: ${next.version} (versionCode ${next.code})`);
}
