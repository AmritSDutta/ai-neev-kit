// Constants and the error type shared by the ontology modules. Pure: no extension APIs, no DOM, no storage.

/** The fixed set of relation types. Anything else becomes `related-to`. */
export const RELATION_TYPES = Object.freeze(["is-a", "part-of", "causes", "uses", "related-to"]);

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
export const KEEP_RULE = Object.freeze({ minCount: 2, trustedRank: 5, minCodeCount: 3 });

/** An error with a fixed, user-readable message. It never carries a model reply or a key. */
export class OntologyError extends Error {
  constructor(message) {
    super(message);
    this.name = "OntologyError";
  }
}
