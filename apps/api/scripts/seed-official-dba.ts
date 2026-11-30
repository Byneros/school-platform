import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { prisma, runDbaImport } from "./import-dba.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const catalogPath = path.join(repoRoot, "docs", "curriculum", "dba-oficial-2016.json");

async function expectedRights() {
  const raw = await readFile(catalogPath, "utf8");
  const parsed = JSON.parse(raw) as { sources?: Array<{ rights?: unknown[] }> };
  if (!Array.isArray(parsed.sources)) return 0;
  return parsed.sources.reduce(
    (total, source) => total + (Array.isArray(source.rights) ? source.rights.length : 0),
    0
  );
}

async function main() {
  let expected = 0;
  try {
    expected = await expectedRights();
  } catch {
    console.warn(
      JSON.stringify({
        step: "dba-seed",
        status: "catalog-missing",
        message:
          "No se encontro el catalogo oficial DBA en el repositorio; el catalogo quedara vacio.",
        catalogPath,
      })
    );
    return;
  }

  const existing = await prisma.basicLearningRight.count({
    where: { sourceId: { not: null } },
  });
  if (expected > 0 && existing >= expected) {
    console.log(
      JSON.stringify({
        step: "dba-seed",
        status: "already-present",
        officialRights: existing,
        expectedRights: expected,
      })
    );
    return;
  }

  const { report, rejected } = await runDbaImport(catalogPath, true);
  console.log(
    JSON.stringify(
      {
        step: "dba-seed",
        status: rejected > 0 ? "rejected" : "applied",
        ...report,
      },
      null,
      2
    )
  );
  if (rejected > 0) {
    console.error(
      "El catalogo oficial DBA no se escribio porque el archivo tiene rechazos; revisa el informe anterior."
    );
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
