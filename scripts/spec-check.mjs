import console from "node:console";
import process from "node:process";

const base = "https://raw.githubusercontent.com/buttondown/openapi";
const pinned = "5685b034e4a4988f671bf5a5e227280763124ace";

const operations = [
  ["GET", "/emails"],
  ["GET", "/emails/{id}"],
  ["GET", "/emails/{id}/analytics"],
  ["GET", "/subscribers"],
  ["GET", "/subscribers/{id_or_email}"],
  ["POST", "/emails"],
  ["POST", "/subscribers"],
];

async function getSpec(revision) {
  const url = `${base}/${revision}/openapi.json`;
  const response = await globalThis.fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

try {
  const [pinnedSpec, currentSpec] = await Promise.all([getSpec(pinned), getSpec("main")]);
  let changed = false;

  for (const [method, path] of operations) {
    const before = pinnedSpec.paths?.[path]?.[method.toLowerCase()];
    const after = currentSpec.paths?.[path]?.[method.toLowerCase()];
    const operationChanged =
      before === undefined || JSON.stringify(before) !== JSON.stringify(after);
    console.log(`${method} ${path}: ${operationChanged ? "changed" : "unchanged"}`);
    changed ||= operationChanged;
  }

  const oldDefault = pinnedSpec.components?.schemas?.EmailInput?.properties?.status?.default;
  const currentDefault = currentSpec.components?.schemas?.EmailInput?.properties?.status?.default;
  const defaultChanged = oldDefault !== "about_to_send" || currentDefault !== "about_to_send";
  console.log(
    `EmailInput.status default: ${JSON.stringify(currentDefault)} (${defaultChanged ? "changed" : "still about_to_send"})`,
  );
  changed ||= defaultChanged;

  process.exitCode = changed ? 1 : 0;
} catch (error) {
  console.error(`Spec fetch failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
