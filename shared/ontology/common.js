// Constants and the error type shared by the ontology modules. Pure: no extension APIs, no DOM, no storage.

/** The fixed set of relation types. Anything else becomes `related-to`. */
export const RELATION_TYPES = Object.freeze(["is-a", "part-of", "causes", "uses", "requires", "contrasts-with", "related-to"]);

/** One short meaning per relation type, for the model. `contrasts-with` has no direction. */
export const RELATION_MEANINGS = Object.freeze({
  "is-a": "A is a kind of B",
  "part-of": "A is a part of B",
  causes: "A causes or leads to B",
  uses: "A uses B as a tool or means",
  requires: "A cannot work or be understood without B",
  "contrasts-with": "A and B are alternatives or opposites (no direction)",
  "related-to": "related in some other way",
});

/** Annotations: short general-knowledge details per topic, asked for on demand. */
export const ANNOTATION_LIMITS = Object.freeze({ maxPerTopic: 3, maxChars: 120 });

export const ONTOLOGY_LIMITS = Object.freeze({
  minTerms: 5,
  maxTerms: 10,
  maxCandidates: 30,
  maxRelations: 45,
  maxInputChars: 12000,
  maxLabelChars: 80,
  maxLabelWords: 6,
  maxDefinitionChars: 300,
  maxEvidenceChars: 300,
  maxKeyChars: 64,
});

/** A topic is kept when it occurs this many times (or is in the title or a heading, or is one of the model's first few). */
export const KEEP_RULE = Object.freeze({ minCount: 2, trustedRank: 5 });

/** An error with a fixed, user-readable message. It never carries a model reply or a key. */
export class OntologyError extends Error {
  constructor(message) {
    super(message);
    this.name = "OntologyError";
  }
}
