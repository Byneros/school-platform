import { test } from "node:test";
import assert from "node:assert/strict";

import { curriculumImportFileSchema } from "../src/schemas/curriculum.js";

const syntheticImport = {
  formatVersion: 1,
  sources: [
    {
      area: "TEST_ONLY",
      title: "Synthetic test fixture",
      authority: "Test only",
      sourceUrl: "https://www.colombiaaprende.edu.co/test-only",
      sourceDocumentSha256: "a".repeat(64),
      verifiedBy: "Automated test fixture",
      edition: "fixture-v1",
      verifiedAt: "2026-01-01",
      attribution: "Test fixture only",
      rightsNote: "Synthetic test fixture; not a real usage-rights determination.",
      rights: [
        {
          code: "SYNTHETIC-1",
          subject: "Mathematics",
          gradeLevel: "PRIMERO",
          statement: "Test-only placeholder; not official curriculum content.",
          sourceLocator: "Automated test fixture",
        },
      ],
    },
  ],
};

test("DBA import schema accepts source metadata and a located synthetic record", () => {
  assert.equal(curriculumImportFileSchema.safeParse(syntheticImport).success, true);
});

test("DBA import schema rejects insecure URLs and records without source locators", () => {
  const insecureSource = {
    ...syntheticImport,
    sources: [
      {
        ...syntheticImport.sources[0],
        sourceUrl: "http://www.colombiaaprende.edu.co/test-only",
      },
    ],
  };
  const missingLocator = {
    ...syntheticImport,
    sources: [
      {
        ...syntheticImport.sources[0],
        rights: [{ ...syntheticImport.sources[0].rights[0], sourceLocator: "" }],
      },
    ],
  };
  const unsupportedGrade = {
    ...syntheticImport,
    sources: [
      {
        ...syntheticImport.sources[0],
        rights: [{ ...syntheticImport.sources[0].rights[0], gradeLevel: "PRE_JARDIN" }],
      },
    ],
  };
  const externalHost = {
    ...syntheticImport,
    sources: [
      {
        ...syntheticImport.sources[0],
        sourceUrl: "https://example.test/not-official",
      },
    ],
  };

  assert.equal(curriculumImportFileSchema.safeParse(insecureSource).success, false);
  assert.equal(curriculumImportFileSchema.safeParse(missingLocator).success, false);
  assert.equal(curriculumImportFileSchema.safeParse(unsupportedGrade).success, false);
  assert.equal(curriculumImportFileSchema.safeParse(externalHost).success, false);
});
