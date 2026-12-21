// A tolerant outline of open buffers. This has no role in deciding proof status.
export const clauses =
    "requires ensures ghost spec prove total_if panics_only_if always canceled".split(" ");
export const keywords = {
    rattle: (
        "as break continue else false fn if let loop mut pub return true use while Self async await const crate do dyn enum extern for impl in match mod move ref self static struct super trait type unsafe where " +
        clauses.join(" ")
    ).split(" "),
    antt: "data record where module mutual deriving use from mod pub package unfoldable abbrev axiom unfold open unfolding ruleset let in do elim as infix infixl infixr Type λ".split(
        " ",
    ),
};
export type Language = keyof typeof keywords;
export const help: Record<string, string> = {
    requires: "Precondition. A verified caller must establish this AnTT proposition.",
    ensures:
        "Postcondition. The proposition must hold on return. Use result for the returned value.",
    ghost: "Proof-only information, including imports and mathematical models.",
    spec: "An AnTT specification limiting what this function can do.",
    total: "No panic and termination subject to upstream scheduling and resource assumptions.",
    never_panics: "Rules out panics without requiring termination.",
    unconfined: "Allows IO and process exit.",
    total_if: "Conditional termination guarantee.",
    panics_only_if: "Necessary condition for a panic.",
    canceled: "Postcondition for dropping a pending future.",
    result: "Returned value in an ensures clause.",
    specs: "Definitions exported by this crate’s specifications.",
    axiom: "An assumption requiring explicit authorization in the project.",
    abbrev: "A definition that can be unfolded automatically.",
    unfolding: "Expose named definitions while checking this proof.",
    refl: "Reflexivity of a path. Requires the appropriate import.",
    ruleset: "Named collection of rules for automation.",
    elim: "Eliminate a value by cases.",
    always: "An IO invariant after each system call.",
};
export type Token = {
    s: string;
    a: number;
    b: number;
    proof: boolean;
    pair?: number;
};
export type Entry = {
    name: string;
    kind: string;
    i: number;
    end: number;
    label: string;
    doc: string;
    params: string[];
    body?: number;
    owner?: number;
    scopeEnd?: number;
};
export type Issue = { a: number; b: number; message: string };
const rt =
    /\s+|\/\/[^\n]*|\/\*|(?:[bc]?r)#*"|[bc]?"|b?'(?:\\(?:x[\da-fA-F]{2}|u\{[\da-fA-F_]+\}|.)|[^'\\\n])'|'\w+|(?:r#)?[\p{L}_][\p{L}\p{N}_]*|\d[\w]*|::|->|=>|./uy;
const an = /\s+|--[^\n]*|\{-|"|«[^»\n]*»|[^\s"(),.;@{}⦃⦄]+|./uy;
const openers = "({[⦃",
    closers = ")}]⦄";
export const word = (s: string) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(s);
export function parse(text: string, language: Language) {
    const tokens: Token[] = [],
        issues: Issue[] = [],
        symbols: Entry[] = [],
        stack: number[] = [];
    const trivia: { a: number; b: number }[] = [];
    const markers: { i: number; kind: string }[] = [];
    let pos = 0,
        depth = 0;
    const issue = (a: number, b: number, message: string) => {
        if (issues.length < 40) issues.push({ a, b, message });
    };
    while (pos < text.length) {
        const proof = language === "antt" || depth > 0,
            re = proof ? an : rt;
        re.lastIndex = pos;
        const a = pos,
            s = re.exec(text)![0];
        pos = re.lastIndex;
        if (/^\s/.test(s)) continue;
        if (s.startsWith(proof ? "--" : "//")) {
            trivia.push({ a, b: pos + 1 });
            continue;
        }
        if (s === (proof ? "{-" : "/*")) {
            const end = proof ? "-}" : "*/";
            let n = 1;
            while (pos < text.length && n) {
                if (text.startsWith(s, pos)) {
                    n++;
                    pos += 2;
                } else if (text.startsWith(end, pos)) {
                    n--;
                    pos += 2;
                } else pos++;
            }
            trivia.push({ a, b: pos + Number(n > 0) });
            if (n) issue(a, a + 2, "Unclosed block comment");
            continue;
        }
        if (s.endsWith('"')) {
            if (s.includes("r")) {
                const last = '"' + s.slice(s.indexOf("r") + 1, -1),
                    j = text.indexOf(last, pos);
                if (j < 0) {
                    issue(a, pos, "Unclosed raw string");
                    pos = text.length;
                } else pos = j + last.length;
            } else {
                let done = false;
                while (pos < text.length) {
                    const c = text[pos++];
                    if (c === "\\") pos = Math.min(text.length, pos + 1);
                    else if (c === '"') {
                        done = true;
                        break;
                    }
                }
                if (!done) issue(a, a + 1, "Unclosed string");
            }
            trivia.push({ a, b: pos });
            tokens.push({ s: '""', a, b: pos, proof });
            continue;
        }
        const i = tokens.length,
            t: Token = { s, a, b: pos, proof };
        tokens.push(t);
        if (!proof && clauses.includes(s)) markers.push({ i, kind: s });
        if (proof && /^\?[^?]*$/.test(s)) markers.push({ i, kind: "hole" });
        if (proof && s === "axiom") markers.push({ i, kind: "assumption" });
        if (s.length !== 1) continue;
        if (openers.includes(s)) {
            if (s === "{" && !proof) {
                const prev = tokens
                    .slice(Math.max(0, i - 4), i)
                    .map((x) => x.s)
                    .join(" ");
                if (
                    /\b(?:requires|ensures|ghost|spec|prove|always|total_if|canceled|panics_only_if)(?: \*)?(?: \w+)?(?: [:=])?$/.test(
                        prev,
                    )
                )
                    t.proof = true;
            }
            if (t.proof) depth++;
            stack.push(i);
        } else if (closers.includes(s)) {
            const j = stack.at(-1);
            if (j === undefined || tokens[j].s !== openers[closers.indexOf(s)])
                issue(a, pos, "Unexpected " + s);
            else {
                stack.pop();
                t.pair = j;
                tokens[j].pair = i;
                if (tokens[j].proof) depth--;
            }
        }
    }
    for (const i of stack.slice(-30))
        issue(tokens[i].a, tokens[i].b, "Missing " + closers[openers.indexOf(tokens[i].s)]);
    const at = (i: number) => tokens[i]?.s;
    function add(
        i: number,
        kind: string,
        first: number,
        last: number,
        end = last,
        params: string[] = [],
    ) {
        const start = tokens[first].a;
        const doc =
            text
                .slice(Math.max(0, start - 1400), start)
                .match(/(?:(?:\/\/\/|--)[^\n]*\n[ \t]*)+(?:pub\s+)?$/)?.[0]
                ?.replace(/(?:\/\/\/|--)\s?/g, "")
                .replace(/\bpub\s*$/, "")
                .trim() ?? "";
        const entry: Entry = {
            name: at(i),
            i,
            kind,
            end,
            label: text.slice(start, Math.min(start + 500, tokens[last].b)).replace(/\s+/g, " "),
            doc,
            params,
        };
        symbols.push(entry);
        return entry;
    }
    const scopes: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t.s === "{") scopes.push(t.pair ?? tokens.length - 1);
        if (t.s === "}") scopes.pop();
        if (t.proof) {
            if (language === "antt" && /^[\p{L}_]/u.test(t.s)) {
                const type = ["data", "record", "mod", "ruleset"].includes(at(i - 1));
                const next = at(i + 1) === "{" ? (tokens[i + 1].pair ?? i) + 1 : i + 1;
                const prefix = text
                    .slice(t.a > 160 ? t.a - 160 : 0, t.a)
                    .split("\n")
                    .pop()!;
                if (
                    type ||
                    (at(next) === ":" &&
                        /^(?:\s*(?:pub|abbrev|axiom|unfoldable|instance)\s+)*\s*$/.test(prefix))
                ) {
                    let last = i;
                    while (
                        last + 1 < tokens.length &&
                        last - i < 100 &&
                        !text.slice(tokens[last].b, tokens[last + 1].a).includes("\n")
                    )
                        last++;
                    add(i, type ? at(i - 1) : "definition", type ? i - 1 : i, last);
                }
            }
            continue;
        }
        if (
            !["fn", "struct", "enum", "trait", "mod", "type", "const", "static", "let"].includes(
                t.s,
            )
        )
            continue;
        const name = i + 1 + Number(at(i + 1) === "mut");
        if (!word(at(name) ?? "") || keywords.rattle.includes(at(name))) continue;
        if (t.s !== "fn") {
            const entry = add(name, t.s, i, name);
            if (t.s === "let") entry.scopeEnd = scopes.at(-1) ?? tokens.length - 1;
            continue;
        }
        let p = name + 1;
        while (p < tokens.length && p - name < 200 && !["(", ";", "{"].includes(at(p))) p++;
        if (at(p) !== "(" || tokens[p].pair === undefined) continue;
        const close = tokens[p].pair!,
            params: string[] = [],
            indices: number[] = [];
        let angle = 0,
            start = p + 1;
        for (let j = start; j <= close; j++) {
            if (at(j) === "<") angle++;
            if (at(j) === ">") angle = Math.max(0, angle - 1);
            if (j === close || (at(j) === "," && !angle)) {
                if (start < j) {
                    params.push(text.slice(tokens[start].a, tokens[j - 1].b));
                    const k = start + Number(at(start) === "mut");
                    if (at(k + 1) === ":" && word(at(k))) indices.push(k);
                }
                start = j + 1;
            } else if ((tokens[j].pair ?? 0) > j) j = tokens[j].pair!;
        }
        let tail = close + 1;
        while (
            tail < tokens.length &&
            tail - close < 300 &&
            ![";", "{", "fn"].includes(at(tail)) &&
            !clauses.includes(at(tail))
        )
            tail++;
        let body = tail;
        while (
            body < tokens.length &&
            body - tail < 1000 &&
            at(body) !== ";" &&
            at(body) !== "fn" &&
            !(at(body) === "{" && !tokens[body].proof)
        )
            body = (tokens[body].pair ?? 0) > body ? tokens[body].pair! + 1 : body + 1;
        const end = at(body) === "{" ? (tokens[body].pair ?? close) : close;
        const fn = add(name, "fn", i, tail - 1, end, params);
        if (end > close) fn.body = body;
        for (const k of indices) add(k, "parameter", k, k, end).owner = name;
    }
    return { text, tokens, symbols, markers, issues, language, trivia };
}
export type Model = ReturnType<typeof parse>;
export function precedingToken(m: Model, offset: number) {
    let lo = 0,
        hi = m.tokens.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (m.tokens[mid].a < offset) lo = mid + 1;
        else hi = mid;
    }
    return lo - 1;
}
export function tokenAt(m: Model, offset: number) {
    let lo = 0,
        hi = m.tokens.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (m.tokens[mid].b <= offset) lo = mid + 1;
        else hi = mid;
    }
    return (m.tokens[lo]?.a ?? Infinity) <= offset
        ? lo
        : m.tokens[lo - 1]?.b === offset
          ? lo - 1
          : -1;
}
// Only primitive, single-parameter leaf functions with a deliberately small expression grammar.
export function renameSites(m: Model, i: number, newName?: string) {
    if (m.language !== "rattle" || m.issues.length) return;
    const ts = m.tokens;
    const p = m.symbols.find(
        (x) => x.kind === "parameter" && x.name === ts[i]?.s && x.i <= i && x.end >= i,
    );
    const fn = p && m.symbols.find((x) => x.i === p.owner);
    if (
        !p ||
        !fn?.body ||
        fn.params.length !== 1 ||
        p.name === "_" ||
        !/^fn \w+\([a-z][a-z0-9_]*:\s*(?:[iu](?:8|16|32|64|128|size)|bool)\)\s*->\s*\w+$/.test(
            fn.label,
        )
    )
        return;
    if (
        newName &&
        (!/^[a-z][a-z0-9_]*$/.test(newName) ||
            keywords.rattle.includes(newName) ||
            /^(abstract|become|box|final|gen|macro|override|priv|try|typeof|unsized|virtual|yield|union|raw|safe|macro_rules)$/.test(
                newName,
            ) ||
            ts.some((t) => t.s === newName))
    )
        return;
    // Exclude nested definitions, macros, and items with unknown attributes.
    const before = fn.i - (ts[fn.i - 2]?.s === "pub" ? 3 : 2);
    if (before >= 0 && ![";", "}"].includes(ts[before].s)) return;
    if (ts.slice(0, fn.i).some((t, k) => t.s === "{" && (t.pair ?? k) > fn.i)) return;
    const sites = [p.i];
    for (let j = fn.body + 1; j < fn.end; j++) {
        const t = ts[j];
        if (t.s === p.name) sites.push(j);
        else if (!/^(?:\d+|true|false|[-+*/%<>()&|^])$/.test(t.s)) return;
    }
    if (!sites.includes(i) || ts.slice(p.i, fn.body).some((t) => t.proof)) return;
    return sites;
}
