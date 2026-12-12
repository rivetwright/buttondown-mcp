import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sourceDirectory = fileURLToPath(new URL("../src/", import.meta.url));
const forbidden = [
  "DELETE",
  "PATCH",
  "PUT",
  "send-draft",
  "/publish",
  "about_to_send",
  "scheduled",
];

function tsFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : tsFiles(path);
    return entry.isFile() && entry.name.endsWith(".ts") ? [path] : [];
  });
}

describe("source safety", () => {
  it("contains no send, publish, or modifying paths", () => {
    for (const file of tsFiles(sourceDirectory)) {
      const source = readFileSync(file, "utf8");
      const name = relative(sourceDirectory, file).split(sep).join("/");
      for (const word of forbidden) {
        // Read tools permit these status values only as list filters.
        if (name === "tools/read.ts" && ["about_to_send", "scheduled"].includes(word)) continue;
        expect(source, `${name} contains ${word}`).not.toContain(word);
      }
    }
  });
});
