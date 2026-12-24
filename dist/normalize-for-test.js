"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.plainText = exports.quoted = exports.unreadSentence = exports.sectionOf = exports.headingReadFor = exports.SECTION_ALIASES = exports.contentOf = exports.isLabel = exports.itemText = exports.isListItem = exports.isThematicBreak = void 0;
exports.headingOf = headingOf;
exports.endsItem = endsItem;
exports.opensFence = opensFence;
exports.closesFence = closesFence;
exports.stripFences = stripFences;
exports.stripComments = stripComments;
exports.splitSections = splitSections;
exports.titleOf = titleOf;
exports.itemsOf = itemsOf;
exports.textOutsideItems = textOutsideItems;
exports.unreadTextIn = unreadTextIn;
exports.splitEdgeCase = splitEdgeCase;
exports.scopeOf = scopeOf;
exports.scopeWarnings = scopeWarnings;
exports.splitFrontmatter = splitFrontmatter;
exports.normalizeIntentMd = normalizeIntentMd;
// ── What a line is ──────────────────────────────────────────────────────────
// String operations where a regex would backtrack: these run on files nobody has checked.
/** A heading of any level, with or without text. */
function headingOf(line) {
    const marks = line.match(/^#{1,6}(?=\s|$)/);
    return marks ? { level: marks[0].length, text: line.slice(marks[0].length).trim() } : null;
}
/** `---`, `***` or `___`, three or more, with or without spaces between them. */
const isThematicBreak = (line) => /^(?:-{3,}|\*{3,}|_{3,})$/.test(line.replace(/\s+/g, ''));
exports.isThematicBreak = isThematicBreak;
/** `-` or `*`, followed by whitespace or nothing. */
const isListItem = (line) => /^\s*[-*](?:\s|$)/.test(line) && !(0, exports.isThematicBreak)(line);
exports.isListItem = isListItem;
/** The text of an item's first line, without its marker and checkbox. */
const itemText = (line) => line.trim().slice(1).trim().replace(/^\[.\](?:\s+|$)/, '');
exports.itemText = itemText;
/** A line that is only bold text, with an optional colon: `**Fastest check**:`. */
const isLabel = (line) => /^\*\*[^*]+\*\*\s*:?$/.test(line.trim());
exports.isLabel = isLabel;
/**
 * Whether a line cannot belong to the item above it. Besides blank lines, items and headings, these
 * are what interrupts a paragraph in CommonMark (a thematic break, a quote, another kind of list),
 * and labels. Outside Scope and Verification an indented label is still the item's own text.
 */
function endsItem(line, labelled = false) {
    const text = line.trim();
    return !text || (0, exports.isListItem)(line) || (0, exports.isThematicBreak)(line) || headingOf(text) !== null
        || /^(?:>|\+\s|1[.)]\s)/.test(text)
        || ((0, exports.isLabel)(line) && (labelled || !/^\s/.test(line)));
}
/** A line that opens a fenced block. Inline code such as ```` ```npm test``` ```` does not. */
function opensFence(line) {
    const marks = line.match(/^\s*(`{3,}|~{3,})/);
    if (!marks || (marks[1][0] === '`' && line.slice(marks[0].length).includes('`')))
        return null;
    return { char: marks[1][0], length: marks[1].length };
}
/** Only the fence itself closes a block: text after the marker opens one. */
function closesFence(line, fence) {
    const text = line.trim();
    return text.length >= fence.length && [...text].every(char => char === fence.char);
}
// ── What a body says ────────────────────────────────────────────────────────
function stripFences(body) {
    const out = [];
    let fence = null;
    for (const line of body.split('\n')) {
        if (fence) {
            if (closesFence(line, fence))
                fence = null;
            continue;
        }
        fence = opensFence(line);
        if (!fence)
            out.push(line);
    }
    return out.join('\n');
}
/** A comment that is never closed runs to the end of the document. */
function stripComments(body) {
    let out = '';
    let from = 0;
    for (;;) {
        const open = body.indexOf('<!--', from);
        if (open === -1)
            return out + body.slice(from);
        out += body.slice(from, open);
        const close = body.indexOf('-->', open + 4);
        if (close === -1)
            return out;
        from = close + 3;
    }
}
/**
 * A body without its fenced blocks and comments, which are examples and instructions rather than the
 * author's spec. A YAML list or a ` * @brief` line in a fence once became an outcome, and an untouched
 * template passed on the strength of a comment explaining what an objective is.
 *
 * Fences go first: a `<!--` inside one must not open a comment that eats prose.
 */
const contentOf = (body) => stripComments(stripFences(body));
exports.contentOf = contentOf;
/** `##` opens a section, and `#` or a `##` without text ends one. The last of two equal headings counts. */
function splitSections(body) {
    const sections = new Map();
    let current = null;
    for (const line of body.split('\n')) {
        const heading = headingOf(line);
        if (!heading || heading.level > 2) {
            current?.push(line);
            continue;
        }
        current = heading.level === 2 && heading.text ? [] : null;
        if (current)
            sections.set(heading.text, current);
    }
    return sections;
}
function titleOf(body) {
    for (const line of body.split('\n')) {
        const heading = headingOf(line);
        if (heading?.level === 1 && heading.text)
            return heading.text;
    }
    return undefined;
}
/**
 * Headings that stand in for a canonical one when it is absent, in precedence order (SPEC.md 5).
 * The first heading present is the section, even when it is empty, so a canonical heading always
 * beats its aliases and an alias never merges with it. `Problem` and `Proposed outcome` are Claude
 * Academy's proto-spec vocabulary, and `Why` is the What/Why shape built on it. `What` usually states
 * the solution, so it is no alias for outcomes (standInHeadings.ts).
 */
exports.SECTION_ALIASES = {
    Objective: ['Problem', 'Why'],
    Outcomes: ['Proposed outcome'],
};
/** The heading a field is read from: its own when present, else its first alias present. */
const headingReadFor = (sections, heading) => [heading, ...(exports.SECTION_ALIASES[heading] ?? [])].find(candidate => sections.has(candidate));
exports.headingReadFor = headingReadFor;
const sectionOf = (sections, heading) => sections.get((0, exports.headingReadFor)(sections, heading) ?? '') ?? [];
exports.sectionOf = sectionOf;
/**
 * The list items in some lines, each read over all the lines it wraps to. Reading only the first
 * line turned "Never charge a card / unless the customer confirms" into its opposite. A marker with
 * no text beside it is not an item, and ends the one above.
 */
function itemsOf(lines, labelled = false) {
    const items = [];
    let open = null;
    for (const line of lines) {
        if ((0, exports.isListItem)(line)) {
            const text = (0, exports.itemText)(line);
            open = text ? [text] : null;
            if (open)
                items.push(open);
        }
        else if (endsItem(line, labelled))
            open = null;
        else
            open?.push(line.trim());
    }
    return items.map(parts => parts.join(' '));
}
/** The sections read as list items (SPEC.md 5). In a labelled one, a bold line groups the items below it. */
const LIST_SECTIONS = [
    { field: 'outcomes', heading: 'Outcomes', labelled: false },
    { field: 'constraints', heading: 'Constraints', labelled: false },
    { field: 'edgeCases', heading: 'Edge Cases', labelled: false },
    { field: 'healthMetrics', heading: 'Health Metrics', labelled: false },
    { field: 'scope', heading: 'Scope', labelled: true },
    { field: 'verification', heading: 'Verification', labelled: true },
];
const isOtherListItem = (line) => /^\s*(?:\+|•|\d{1,9}[.)])\s+\S/.test(line);
/**
 * The text in a list section that is not part of an item: a paragraph, or one line of another kind of
 * list. It counts for nothing, so a reader has to be able to name it. Headings are structure, and so
 * is a label above items. A label in a section without items can only be what the author meant.
 */
function textOutsideItems(lines, labelled = false) {
    const hasItems = itemsOf(lines, labelled).length > 0;
    const found = [];
    let open = null;
    for (const line of lines) {
        const text = line.trim();
        if ((0, exports.isListItem)(line)) {
            open = (0, exports.itemText)(line) ? 'item' : null;
            continue;
        }
        if (open === 'item' && !endsItem(line, labelled))
            continue;
        if (!text || headingOf(text) || (0, exports.isThematicBreak)(line) || ((0, exports.isLabel)(line) && (labelled || hasItems))) {
            open = null;
            continue;
        }
        if (open === null || open === 'item' || isOtherListItem(line))
            found.push(open = [text]);
        else
            open.push(text);
    }
    return found.map(parts => parts.join(' ').replace(/\s+/g, ' '));
}
/** Everything in the list sections that is not an item, in section order. `ignored`: lines a writer adds. */
function unreadTextIn(sections, ignored = () => false) {
    return LIST_SECTIONS.flatMap(({ field, heading: canonical, labelled }) => {
        const heading = (0, exports.headingReadFor)(sections, canonical);
        if (heading === undefined)
            return [];
        // `**In scope:** Checkout` opens a group too, and the text on that line is not an item.
        const lines = (0, exports.sectionOf)(sections, canonical).map(line => (ignored(line) ? '' : line))
            .flatMap(line => (field === 'scope' && scopeField(line) ? ['', line] : [line]));
        const text = textOutsideItems(lines, labelled);
        return text.length ? [{ field, heading, text, besideItems: itemsOf(lines, labelled).length > 0 }] : [];
    });
}
/** One sentence naming text that was not read. */
const unreadSentence = ({ heading, text }) => `Not read in "## ${heading}", where a list item starts with "-" or "*": ${(0, exports.quoted)(text)}`;
exports.unreadSentence = unreadSentence;
/**
 * For a validator: another kind of list, the text of a section that has no item at all, and an edge
 * case that says only half. A paragraph beside items is context, as SPEC.md section 5 says, and so is
 * a line in italics.
 */
function unreadWarnings(sections) {
    const incomplete = itemsOf((0, exports.sectionOf)(sections, 'Edge Cases')).filter(item => !splitEdgeCase(item));
    return [
        ...unreadTextIn(sections).flatMap(({ heading, text, besideItems }) => {
            const meant = text.filter(said => (besideItems ? isOtherListItem(said) : !/^([*_])(?!\1).*\1$/.test(said)));
            return meant.length ? [(0, exports.unreadSentence)({ heading, text: meant })] : [];
        }),
        ...(incomplete.length ? [`Not read in "## Edge Cases", where an item is a scenario and its expected behavior, with ":" or "->" between them: ${(0, exports.quoted)(incomplete)}`] : []),
    ];
}
/** The first few of some items, short enough for a message. */
const quoted = (items) => items.slice(0, 3)
    .map(item => JSON.stringify(item.length > 80 ? `${item.slice(0, 80)}…` : item)).join(', ')
    + (items.length > 3 ? ` and ${items.length - 3} more` : '');
exports.quoted = quoted;
const SEPARATOR = /->|→|:/;
/**
 * An edge case as its two halves, or null when it states no expected behavior. Bold text at the start
 * is the scenario, with the colon inside or outside it. Otherwise the first separator splits the item.
 */
function splitEdgeCase(item) {
    const close = item.startsWith('**') ? item.indexOf('**', 3) : -1;
    if (close !== -1) {
        const bold = item.slice(2, close).trim();
        const rest = item.slice(close + 2).trim();
        const separator = bold.endsWith(':') ? '' : rest.match(/^(?:->|→|:)/)?.[0];
        if (separator !== undefined) {
            const scenario = bold.replace(/:$/, '').trim();
            const expectedBehavior = rest.slice(separator.length).trim();
            return scenario && expectedBehavior ? { scenario, expectedBehavior } : null;
        }
    }
    const separator = item.slice(1).match(SEPARATOR);
    if (!separator)
        return null;
    const at = separator.index + 1;
    const expectedBehavior = item.slice(at + separator[0].length).trim();
    return expectedBehavior ? { scenario: item.slice(0, at).trim(), expectedBehavior } : null;
}
const scopeField = (line) => /^\s*\*\*in scope\b/i.test(line) ? 'inScope'
    : /^\s*\*\*out of scope\b/i.test(line) ? 'outOfScope' : undefined;
/**
 * Scope items belong to the label above them. Under any other label, or none, they are ignored: a
 * note must not become a limit, or a permission. They are returned, so a reader can say so.
 */
function scopeOf(lines) {
    const groups = [{ label: '', lines: [] }];
    for (const line of lines) {
        const text = line.trim();
        const field = scopeField(line);
        if (field || (0, exports.isLabel)(line))
            groups.push({ label: text.replace(/[*:]/g, '').trim(), field, lines: [] });
        else
            groups[groups.length - 1].lines.push(line);
    }
    const reading = { scope: {}, ignored: [] };
    for (const { label, field, lines: grouped } of groups) {
        const items = itemsOf(grouped, true);
        if (!items.length)
            continue;
        if (field)
            reading.scope[field] = [...(reading.scope[field] ?? []), ...items];
        else
            reading.ignored.push({ label, items });
    }
    return reading;
}
function ignoredScopeWarnings(ignored) {
    return ignored.map(({ label, items }) => `Not in effect in "## Scope": ${(0, exports.quoted)(items)}. `
        + `${items.length === 1 ? 'It stands' : 'They stand'} under ${label ? `the label ${JSON.stringify(label.slice(0, 80))}` : 'no label'}, `
        + 'and only items directly under "In scope" or "Out of scope" count.');
}
/** True when a frontmatter scope is missing or lists nothing. A malformed one is left for the schema. */
function listsNothing(scope) {
    if (scope == null)
        return true;
    if (typeof scope !== 'object' || Array.isArray(scope))
        return false;
    const { inScope, outOfScope } = scope;
    return [inScope, outOfScope].every(list => list == null || (Array.isArray(list) && list.length === 0));
}
/** Shallow on purpose: YAML aliases can make a few lines expand to millions of values, or to a circle. */
const scopeKey = (scope) => {
    const { inScope, outOfScope } = scope;
    return JSON.stringify([inScope, outOfScope].map(list => (Array.isArray(list) ? list : list == null ? [] : [list])
        .map(item => (typeof item === 'string' ? item.trim() : null))));
};
/** What a Scope section says that is not in effect, one sentence each, so no limit vanishes without a word. */
function scopeWarnings(declared, { scope, ignored }) {
    const differ = Object.keys(scope).length > 0 && !listsNothing(declared) && scopeKey(declared) !== scopeKey(scope);
    return [
        ...(differ ? ['The frontmatter scope and the "## Scope" section differ. The frontmatter is the one in effect.'] : []),
        ...ignoredScopeWarnings(ignored),
    ];
}
/** The same file must read the same on Windows, so a byte order mark and line endings go first. */
const plainText = (content) => content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
exports.plainText = plainText;
const isDelimiter = (line) => line.trimEnd() === '---';
/** The YAML text, or null when the document has no frontmatter, and the body. `closed` is false when a block never ends. */
function splitFrontmatter(content) {
    const lines = (0, exports.plainText)(content).split('\n');
    if (!isDelimiter(lines[0]))
        return { yaml: null, body: lines.join('\n'), closed: true };
    const end = lines.findIndex((line, i) => i > 0 && isDelimiter(line));
    return end === -1
        ? { yaml: lines.slice(1).join('\n'), body: '', closed: false }
        : { yaml: lines.slice(1, end).join('\n'), body: lines.slice(end + 1).join('\n'), closed: true };
}
/** Parse a markdown IntentSpec into the model. `parseYaml` turns the frontmatter text into a value. */
function normalizeIntentMd(content, parseYaml) {
    const { yaml, body, closed } = splitFrontmatter(content);
    // Malformed frontmatter fails the whole document; never fall back to the body (SPEC.md 5).
    if (!closed)
        return { ok: false, error: 'frontmatter is not closed by a --- delimiter' };
    let frontmatter = {};
    if (yaml !== null) {
        let parsed;
        try {
            parsed = parseYaml(yaml);
        }
        catch (e) {
            return { ok: false, error: `frontmatter is not valid YAML: ${e.message}` };
        }
        if (parsed != null && (typeof parsed !== 'object' || Array.isArray(parsed))) {
            return { ok: false, error: 'frontmatter is not a set of fields such as "id: my-intent"' };
        }
        frontmatter = (parsed ?? {});
    }
    const clean = (0, exports.contentOf)(body);
    const sections = splitSections(clean);
    const doc = { ...frontmatter };
    const title = frontmatter.title ?? frontmatter.userGoal ?? titleOf(clean);
    if (title)
        doc.title = title;
    // Scalars: frontmatter wins. Lists: a non-empty section wins.
    const sectionObjective = (0, exports.sectionOf)(sections, 'Objective').join('\n').trim();
    if (!doc.objective && sectionObjective)
        doc.objective = sectionObjective;
    for (const [field, heading] of [
        ['outcomes', 'Outcomes'],
        ['constraints', 'Constraints'],
        ['healthMetrics', 'Health Metrics'],
    ]) {
        const fromSection = itemsOf((0, exports.sectionOf)(sections, heading));
        if (fromSection.length)
            doc[field] = fromSection;
    }
    // An item with no expected behavior is not an edge case; it is dropped (SPEC.md 5).
    const edgeCases = itemsOf((0, exports.sectionOf)(sections, 'Edge Cases')).map(splitEdgeCase).filter(Boolean);
    if (edgeCases.length)
        doc.edgeCases = edgeCases;
    // Verification flattens to an array of strings: labels are readability, not model (SPEC.md 5).
    const verification = itemsOf((0, exports.sectionOf)(sections, 'Verification'), true);
    if (verification.length)
        doc.verification = verification;
    // Scope follows the scalar rule: v1.2 defined it only in the frontmatter.
    const scope = scopeOf((0, exports.sectionOf)(sections, 'Scope'));
    const warnings = [...scopeWarnings(doc.scope, scope), ...unreadWarnings(sections)];
    if (Object.keys(scope.scope).length && listsNothing(doc.scope))
        doc.scope = scope.scope;
    return { ok: true, doc, warnings };
}
