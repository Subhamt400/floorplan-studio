/**
 * Loads the three Phase 1 rule books.
 * The JSON files are the bylaw tables. This module only checks that each file
 * declares the jurisdiction it is filed under.
 */

import hmcJson from "./hmc.json";
import kmcJson from "./kmc.json";
import wbJson from "./wb-municipal-2007.json";
import type { JurisdictionId, RuleBook } from "./types";

function asRuleBook(value: unknown, id: JurisdictionId): RuleBook {
  if (!value || typeof value !== "object") {
    throw new Error(`Rule book "${id}" is empty.`);
  }
  const book = value as RuleBook;
  if (book.id !== id) {
    throw new Error(`Rule book "${id}" is filed as "${book.id}".`);
  }
  if (!Array.isArray(book.setbacks) || !Array.isArray(book.far) || !Array.isArray(book.groundCoverage)) {
    throw new Error(`Rule book "${id}" is missing a lookup table.`);
  }
  return book;
}

const BOOKS: Record<JurisdictionId, RuleBook> = {
  kmc: asRuleBook(kmcJson, "kmc"),
  hmc: asRuleBook(hmcJson, "hmc"),
  "wb-municipal-2007": asRuleBook(wbJson, "wb-municipal-2007"),
};

export function getRuleBook(id: JurisdictionId): RuleBook {
  return BOOKS[id];
}
