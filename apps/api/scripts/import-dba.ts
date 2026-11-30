import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

import { curriculumImportFileSchema } from "../src/schemas/curriculum.js";

export const prisma = new PrismaClient();

function parseArgs(args: string[]) {
  let input: string | undefined;
  let apply = false;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--input" && args[index + 1]) {
      input = args[index + 1];
      index += 1;
    } else if (args[index] === "--apply") {
      apply = true;
    } else {
      throw new Error(`Argumento desconocido o incompleto: ${args[index]}`);
    }
  }
  if (!input) throw new Error("Uso: npm run dba:import -- --input <archivo.json> [--apply]");
  return { input, apply };
}

export async function runDbaImport(inputPath: string, apply: boolean) {
  const raw = await readFile(inputPath, "utf8");
  const inputHash = createHash("sha256").update(raw).digest("hex");
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (error) {
    throw new Error(`El archivo no contiene JSON valido: ${String(error)}`);
  }

  const parsed = curriculumImportFileSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      rejected: parsed.error.issues.length,
      report: {
        mode: apply ? "apply" : "dry-run",
        input: path.basename(inputPath),
        inputHash,
        valid: 0,
        skipped: 0,
        rejected: parsed.error.issues.length,
        applied: 0,
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
  }

  const sourceKeys = new Set<string>();
  const unusableSourceKeys = new Set<string>();
  const rightKeys = new Set<string>();
  const candidates: Array<{
    source: (typeof parsed.data.sources)[number];
    right: (typeof parsed.data.sources)[number]["rights"][number];
  }> = [];
  const issues: Array<{ path: string; message: string }> = [];

  parsed.data.sources.forEach((source, sourceIndex) => {
    const sourceKey = `${source.area}\u0000${source.edition}`;
    if (sourceKeys.has(sourceKey)) {
      unusableSourceKeys.add(sourceKey);
      issues.push({
        path: `sources.${sourceIndex}`,
        message: "La misma area y edicion aparece mas de una vez.",
      });
      return;
    }
    sourceKeys.add(sourceKey);

    source.rights.forEach((right, rightIndex) => {
      const rightKey = `${sourceKey}\u0000${right.gradeLevel}\u0000${right.code}`;
      if (rightKeys.has(rightKey)) {
        issues.push({
          path: `sources.${sourceIndex}.rights.${rightIndex}`,
          message: "El codigo DBA se repite para la misma area, edicion y grado.",
        });
        return;
      }
      rightKeys.add(rightKey);
      candidates.push({ source, right });
    });
  });

  const sourceRows = new Map<
    string,
    { id: string; source: (typeof parsed.data.sources)[number] }
  >();
  const accepted: typeof candidates = [];
  let skipped = 0;

  for (const source of parsed.data.sources) {
    const existing = await prisma.curriculumSource.findUnique({
      where: { area_edition: { area: source.area, edition: source.edition } },
    });
    if (!existing) continue;
    const metadataMatches =
      existing.title === source.title &&
      existing.authority === source.authority &&
      existing.sourceUrl === source.sourceUrl &&
      existing.sourceDocumentSha256 === source.sourceDocumentSha256.toLowerCase() &&
      existing.verifiedBy === source.verifiedBy &&
      (existing.publishedAt?.toISOString().slice(0, 10) || null) === (source.publishedAt || null) &&
      existing.verifiedAt.toISOString().slice(0, 10) === source.verifiedAt &&
      existing.attribution === source.attribution &&
      existing.termsUrl === (source.termsUrl || null) &&
      existing.rightsNote === (source.rightsNote || null);
    if (!metadataMatches) {
      unusableSourceKeys.add(`${source.area}\u0000${source.edition}`);
      issues.push({
        path: `sources[${source.area}/${source.edition}]`,
        message:
          "La fuente ya existe con metadatos diferentes; no se sobrescribe una version publicada.",
      });
      continue;
    }
    sourceRows.set(`${source.area}\u0000${source.edition}`, { id: existing.id, source });
  }

  for (const candidate of candidates) {
    const key = `${candidate.source.area}\u0000${candidate.source.edition}`;
    if (unusableSourceKeys.has(key)) continue;
    const sourceRow = sourceRows.get(key);
    if (!sourceRow) {
      accepted.push(candidate);
      continue;
    }

    const existing = await prisma.basicLearningRight.findUnique({
      where: {
        sourceId_gradeLevel_code: {
          sourceId: sourceRow.id,
          gradeLevel: candidate.right.gradeLevel,
          code: candidate.right.code,
        },
      },
    });
    if (!existing) {
      accepted.push(candidate);
    } else if (
      existing.statement === candidate.right.statement &&
      existing.subject === candidate.right.subject &&
      existing.sourceLocator === candidate.right.sourceLocator &&
      existing.contentOrigin === "OFFICIAL" &&
      existing.status === "APPROVED"
    ) {
      skipped += 1;
    } else {
      issues.push({
        path: `rights[${candidate.right.gradeLevel}/${candidate.right.code}]`,
        message: "Este derecho ya existe con contenido diferente; no se sobrescribe.",
      });
    }
  }

  const rejected = issues.length;
  const valid = accepted.length;
  if (apply && rejected === 0) {
    await prisma.$transaction(async (tx) => {
      const createdSourceIds = new Map(sourceRows);
      for (const source of parsed.data.sources) {
        const key = `${source.area}\u0000${source.edition}`;
        if (createdSourceIds.has(key)) continue;
        const created = await tx.curriculumSource.create({
          data: {
            area: source.area,
            title: source.title,
            authority: source.authority,
            sourceUrl: source.sourceUrl,
            sourceDocumentSha256: source.sourceDocumentSha256.toLowerCase(),
            verifiedBy: source.verifiedBy,
            edition: source.edition,
            publishedAt: source.publishedAt
              ? new Date(`${source.publishedAt}T00:00:00.000Z`)
              : null,
            verifiedAt: new Date(`${source.verifiedAt}T00:00:00.000Z`),
            attribution: source.attribution,
            termsUrl: source.termsUrl || null,
            rightsNote: source.rightsNote || null,
          },
        });
        createdSourceIds.set(key, { id: created.id, source });
      }
      const rightsBySource = new Map<string, typeof accepted>();
      for (const candidate of accepted) {
        const key = `${candidate.source.area}\u0000${candidate.source.edition}`;
        rightsBySource.set(key, [...(rightsBySource.get(key) || []), candidate]);
      }
      for (const [key, sourceCandidates] of rightsBySource) {
        const sourceRow = createdSourceIds.get(key);
        if (!sourceRow) throw new Error("No se pudo resolver la fuente del derecho DBA.");
        await tx.basicLearningRight.createMany({
          data: sourceCandidates.map(({ source, right }) => ({
            sourceId: sourceRow.id,
            area: source.area,
            subject: right.subject,
            code: right.code,
            gradeLevel: right.gradeLevel,
            statement: right.statement,
            sourceLocator: right.sourceLocator,
            contentOrigin: "OFFICIAL",
            status: "APPROVED",
          })),
        });
      }
    });
  }

  const report = {
    mode: apply ? "apply" : "dry-run",
    input: path.basename(inputPath),
    inputHash,
    valid,
    skipped,
    rejected,
    applied: apply && rejected === 0 ? valid : 0,
    issues,
  };
  return { report, rejected };
}

async function main() {
  const { input, apply } = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(process.cwd(), input);
  const { report, rejected } = await runDbaImport(inputPath, apply);
  console.log(JSON.stringify(report, null, 2));
  if (rejected > 0) process.exitCode = 1;
}

const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main()
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
