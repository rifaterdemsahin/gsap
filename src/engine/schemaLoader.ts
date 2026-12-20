import yaml from 'js-yaml';
import {
  PresentationSchema,
  type PresentationDeck,
} from '../schema/presentationSchema';

export interface SchemaLoadResult {
  deck: PresentationDeck;
  format: 'yaml' | 'json';
  rawSource: string;
}

export class SchemaValidationError extends Error {
  public readonly issues: string[];

  constructor(message: string, issues: string[]) {
    super(message);
    this.name = 'SchemaValidationError';
    this.issues = issues;
  }
}

/**
 * Parses and validates an external YAML or JSON presentation schema string.
 */
export function parsePresentationSource(
  rawSource: string,
  hintFormat?: 'yaml' | 'json',
): SchemaLoadResult {
  const trimmed = rawSource.trim();
  const format: 'yaml' | 'json' =
    hintFormat ?? (trimmed.startsWith('{') ? 'json' : 'yaml');

  let parsed: unknown;
  try {
    parsed = format === 'json' ? JSON.parse(rawSource) : yaml.load(rawSource);
  } catch (err) {
    throw new SchemaValidationError(
      `Failed to parse ${format.toUpperCase()} presentation source`,
      [err instanceof Error ? err.message : String(err)],
    );
  }

  const validated = PresentationSchema.safeParse(parsed);
  if (!validated.success) {
    const issues = validated.error.issues.map(
      (issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`,
    );
    throw new SchemaValidationError(
      `Presentation schema validation failed with ${issues.length} issue(s).`,
      issues,
    );
  }

  // Referential integrity check: every reveal targetId must reference an existing block id on that slide.
  const refIssues: string[] = [];
  for (const slide of validated.data.slides) {
    const blockIds = new Set(slide.blocks.map((b) => b.id));
    for (const reveal of slide.reveals) {
      for (const targetId of reveal.targetIds) {
        if (!blockIds.has(targetId)) {
          refIssues.push(
            `Slide "${slide.id}" reveal "${reveal.id}" references unknown block "${targetId}"`,
          );
        }
      }
    }
  }
  if (refIssues.length > 0) {
    throw new SchemaValidationError(
      'Presentation schema referential integrity check failed.',
      refIssues,
    );
  }

  return {
    deck: validated.data,
    format,
    rawSource,
  };
}

/**
 * Serializes a PresentationDeck back to YAML or JSON (used after bulk pacing patches).
 */
export function serializePresentationDeck(
  deck: PresentationDeck,
  format: 'yaml' | 'json' = 'yaml',
): string {
  if (format === 'json') {
    return JSON.stringify(deck, null, 2);
  }
  return yaml.dump(deck, {
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}

/**
 * Fetches an external presentation schema file from `/presentations/...` and validates it.
 */
export async function loadPresentationFromUrl(
  url: string,
): Promise<SchemaLoadResult> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Unable to load presentation schema from "${url}" (HTTP ${response.status})`,
    );
  }
  const rawSource = await response.text();
  const hintFormat = url.endsWith('.json') ? 'json' : 'yaml';
  return parsePresentationSource(rawSource, hintFormat);
}

export interface LoadErrorSummary {
  /** Repo-relative file that failed, e.g. public/presentations/session-02.yaml */
  file: string;
  message: string;
  /** First Zod / integrity issue (path + message), when available. */
  firstIssue: string | null;
}

/** Turns a deck load failure into something a presenter can act on. */
export function describeLoadError(url: string, err: unknown): LoadErrorSummary {
  const file = url.replace(/^\.\//, 'public/').replace(/^\//, 'public/');
  const message = err instanceof Error ? err.message : String(err);
  const issues =
    err instanceof SchemaValidationError ? err.issues : [];
  return { file, message, firstIssue: issues[0] ?? null };
}
