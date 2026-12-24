/**
 * Markdown IntentSpec -> the model a validator checks, per SPEC.md section 5.
 *
 * A copy of packages/intentspec-format/normalize.ts in the Pathmode repository, which `pathmode
 * validate` and the checker on intentspec.org use too. It is a port of the reference implementation,
 * https://github.com/pathmodeio/intentspec/blob/main/conformance/normalize.mjs. Edit it there first.
 * test/run.js runs the published normalization corpus against this file.
 *
 * Until v1.2.0 this Action validated only the YAML frontmatter, so it rejected a valid sectioned
 * intent.md. The spec calls that a defect in the validator.
 */

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n)?([\s\S]*)$/;

/** Fences first, then comments: a `<!--` inside a fence must not open a comment that eats prose. */
function stripNonContent(body: string): string {
    const out: string[] = [];
    let fence: { char: string; len: number } | null = null;
    for (const line of body.split('\n')) {
        const marker = line.match(/^\s*(`{3,}|~{3,})/);
        if (marker) {
            const char = marker[1][0];
            const len = marker[1].length;
            if (!fence) fence = { char, len };
            // Text after the marker opens a block, it does not close one.
            else if (char === fence.char && len >= fence.len && !line.trim().slice(len)) fence = null;
            continue;
        }
        if (!fence) out.push(line);
    }
    const withoutFences = out.join('\n');
    const withoutComments = withoutFences.replace(/<!--[\s\S]*?-->/g, '');
    const dangling = withoutComments.indexOf('<!--');
    return dangling === -1 ? withoutComments : withoutComments.slice(0, dangling);
}

type Sections = Map<string, string[]>;

/** String operations rather than one regex, which takes quadratic time on a long run of spaces. */
function headingText(line: string): string | null {
    return /^##\s/.test(line) && line.slice(2).trim() ? line.slice(2).trim() : null;
}

function splitSections(body: string): Sections {
    const sections: Sections = new Map();
    let current: string[] | null = null;
    for (const line of body.split('\n')) {
        const heading = headingText(line);
        if (heading) { current = []; sections.set(heading, current); continue; }
        if (/^#\s+/.test(line)) { current = null; continue; }
        if (current) current.push(line);
    }
    return sections;
}

const isListItem = (l: string) => /^\s*[-*]\s/.test(l);
const stripMarker = (l: string) => l.replace(/^\s*[-*]\s+(\[.\]\s+)?/, '').trim();

/**
 * Headings that stand in for a canonical one when it is absent, in precedence order (SPEC.md 5).
 * The first heading present is the section, even when it is empty, so a canonical heading always
 * beats its aliases and an alias never merges with it.
 */
const HEADING_ALIASES: Readonly<Record<string, readonly string[]>> = {
    Objective: ['Problem', 'Why'],
    Outcomes: ['Proposed outcome'],
};

function sectionOf(sections: Sections, heading: string): string[] {
    for (const candidate of [heading, ...(HEADING_ALIASES[heading] ?? [])]) {
        const lines = sections.get(candidate);
        if (lines) return lines;
    }
    return [];
}

const isHeading = (l: string) => /^#{1,6}\s/.test(l.trim());
/** A line that is only bold text, with an optional colon: `**Fastest check**:`. */
const isLabel = (l: string) => /^\*\*[^*]+\*\*\s*:?$/.test(l.trim());
const oneSpace = (text: string) => text.replace(/\s+/g, ' ');

/**
 * The list items in some lines. An item runs over the lines that follow it until a blank line,
 * another item, a heading, or a label where the section has them (SPEC.md 5). Reading only the
 * first line turned "Never charge a card / unless the customer confirms" into its opposite.
 */
function itemsOf(lines: string[], { labels = false } = {}): string[] {
    const items: string[][] = [];
    let open = false;
    for (const line of lines) {
        if (isListItem(line)) {
            const text = stripMarker(line);
            if (text) items.push([text]);
            open = Boolean(text);
        } else if (!line.trim() || isHeading(line) || (labels && isLabel(line))) {
            open = false;
        } else if (open) {
            items[items.length - 1].push(line.trim());
        }
    }
    return items.map(parts => (parts.length === 1 ? parts[0] : parts.map(oneSpace).join(' ')));
}

const listOf = (sections: Sections, heading: string) => itemsOf(sectionOf(sections, heading));

function edgeCasesOf(sections: Sections): { scenario: string; expectedBehavior: string }[] {
    const out: { scenario: string; expectedBehavior: string }[] = [];
    for (const raw of listOf(sections, 'Edge Cases')) {
        const bold = raw.match(/^\*\*(.+?)\*\*:\s*(.+)$/);
        if (bold) { out.push({ scenario: bold[1].trim(), expectedBehavior: bold[2].trim() }); continue; }
        // `:` is accepted too: the shipped Pathmode parsers have always taken it, and the corpus
        // caught this reference disagreeing with them on 2026-08-30.
        const arrow = raw.match(/^(.+?)\s*(?:->|→|:)\s*(.+)$/);
        if (arrow) out.push({ scenario: arrow[1].trim(), expectedBehavior: arrow[2].trim() });
        // An item with no expected behavior is not an edge case; it is dropped (SPEC.md 5).
    }
    return out;
}

/** Verification flattens to an array of strings: labels are readability, not model (SPEC.md 5). */
const verificationOf = (sections: Sections) => itemsOf(sectionOf(sections, 'Verification'), { labels: true });

/** Scope items belong to the label above them. Under any other label, or none, they are ignored. */
function scopeOf(sections: Sections): { inScope?: string[]; outOfScope?: string[] } {
    const groups: { inScope: string[]; outOfScope: string[] } = { inScope: [], outOfScope: [] };
    let group: 'inScope' | 'outOfScope' | null = null;
    for (const line of sectionOf(sections, 'Scope')) {
        const text = line.trim();
        if (/^\*\*in scope\b/i.test(text)) group = 'inScope';
        else if (/^\*\*out of scope\b/i.test(text)) group = 'outOfScope';
        else if (isLabel(line)) group = null;
        else if (group) groups[group].push(line);
    }
    return Object.fromEntries(Object.entries(groups)
        .map(([field, lines]) => [field, itemsOf(lines)])
        .filter(([, items]) => items.length));
}

/** True when a frontmatter scope is missing or lists nothing. A malformed one is left for the schema. */
function listsNothing(scope: unknown): boolean {
    if (scope == null) return true;
    if (typeof scope !== 'object' || Array.isArray(scope)) return false;
    const { inScope, outOfScope } = scope as Record<string, unknown>;
    return [inScope, outOfScope].every(list => list == null || (Array.isArray(list) && list.length === 0));
}

const scopeKey = (scope: unknown) => {
    const { inScope, outOfScope } = (scope ?? {}) as Record<string, unknown>;
    return JSON.stringify([inScope ?? [], outOfScope ?? []]);
};

export type NormalizeResult =
    | { ok: true; doc: Record<string, unknown>; warnings: string[] }
    | { ok: false; error: string };

/** Parse a markdown IntentSpec into the model. `parseYaml` turns the frontmatter text into a value. */
export function normalizeIntentMd(content: string, parseYaml: (yaml: string) => unknown): NormalizeResult {
    const text = content.replace(/^\uFEFF/, '');
    let frontmatter: Record<string, unknown> = {};
    let body = text;

    if (/^---\r?\n/.test(text)) {
        const match = text.match(FRONTMATTER_RE);
        // Malformed frontmatter fails the whole document; never fall back to the body (SPEC.md 5).
        if (!match) return { ok: false, error: 'frontmatter is not closed by a --- delimiter' };
        try {
            const parsed = parseYaml(match[1]);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                frontmatter = parsed as Record<string, unknown>;
            }
        } catch (e) {
            return { ok: false, error: `frontmatter is not valid YAML: ${(e as Error).message}` };
        }
        body = match[2] ?? '';
    }

    const clean = stripNonContent(body);
    const sections = splitSections(clean);
    const doc: Record<string, unknown> = { ...frontmatter };

    const h1 = clean.match(/^#\s+(.+)$/m);
    const title = frontmatter.title ?? frontmatter.userGoal ?? (h1 ? h1[1].trim() : undefined);
    if (title) doc.title = title;

    // Scalars: frontmatter wins. Lists: a non-empty section wins.
    const sectionObjective = sectionOf(sections, 'Objective').join('\n').trim();
    if (!doc.objective && sectionObjective) doc.objective = sectionObjective;

    for (const [field, heading] of [
        ['outcomes', 'Outcomes'],
        ['constraints', 'Constraints'],
        ['healthMetrics', 'Health Metrics'],
    ]) {
        const fromSection = listOf(sections, heading);
        if (fromSection.length) doc[field] = fromSection;
    }

    const edgeCases = edgeCasesOf(sections);
    if (edgeCases.length) doc.edgeCases = edgeCases;

    const verification = verificationOf(sections);
    if (verification.length) doc.verification = verification;

    // Scope follows the scalar rule: v1.2 defined it only in the frontmatter.
    const warnings: string[] = [];
    const sectionScope = scopeOf(sections);
    if (Object.keys(sectionScope).length) {
        if (listsNothing(doc.scope)) doc.scope = sectionScope;
        else if (scopeKey(doc.scope) !== scopeKey(sectionScope)) {
            warnings.push('The frontmatter scope and the "## Scope" section differ. The frontmatter is the one in effect.');
        }
    }

    return { ok: true, doc, warnings };
}
