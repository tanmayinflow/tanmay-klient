import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
const app = source("../src/App.tsx");
const trainingSeeds = source("../src/training/clientTrainingSeeds.js");

test("client source starts without example accounts or personal writing", () => {
  for (const name of ["FLOW", "DETAILS", "JOURNAL_FULL", "NOTEBOOK_FULL", "BOOKS_FULL"]) {
    assert.ok(new RegExp("^const " + name + "\\s*=\\s*\\[\\s*\\]\\s*;", "m").test(app), name);
  }
  for (const text of [app, trainingSeeds]) {
    const hasMailbox = /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i.test(text);
    const hasPersonalPhone = /\+(?:420|421)(?:[\s-]*\d){9}\b/.test(text);
    const hasPersonalRecord = /\b(?:email|phone|phoneNumber|givenName|firstName|surname|lastName|streetAddress|postalCode|client)\s*:\s*["'][^"'\n]+["']/i.test(text);
    assert.equal(hasMailbox, false, "Personal mailbox embedded in client source");
    assert.equal(hasPersonalPhone, false, "Phone number embedded in client source");
    assert.equal(hasPersonalRecord, false, "Populated contact record embedded in client source");
  }
});
