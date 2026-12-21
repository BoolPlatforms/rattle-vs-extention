import {
    createConnection,
    TextDocuments,
    TextDocumentSyncKind,
    CompletionItemKind,
    SymbolKind,
    SemanticTokensBuilder,
    DiagnosticSeverity,
    ResponseError,
    ErrorCodes,
    Range,
    Position,
    Location,
    TextEdit,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
    parse,
    keywords,
    help,
    tokenAt,
    precedingToken,
    renameSites,
    Entry,
    Model,
} from "./language/parser";
const connection = createConnection(),
    documents = new TextDocuments(TextDocument);
type File = { doc: TextDocument; m: Model };
const files = new Map<string, File>();
const tokenTypes = [
    "function",
    "type",
    "namespace",
    "variable",
    "parameter",
    "keyword",
    "property",
];
connection.onInitialize(() => ({
    capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        hoverProvider: true,
        definitionProvider: true,
        referencesProvider: true,
        documentSymbolProvider: true,
        workspaceSymbolProvider: true,
        foldingRangeProvider: true,
        completionProvider: { triggerCharacters: [".", ":"] },
        signatureHelpProvider: { triggerCharacters: ["(", ","] },
        renameProvider: { prepareProvider: true },
        semanticTokensProvider: {
            legend: { tokenTypes, tokenModifiers: ["declaration"] },
            full: true,
        },
    },
}));
const pos = (f: File, i: number) => f.doc.positionAt(f.m.tokens[i].a);
const range = (f: File, i: number, j = i) =>
    Range.create(pos(f, i), f.doc.positionAt(f.m.tokens[j].b));
const loc = (f: File, i: number) => Location.create(f.doc.uri, range(f, i));
const type = (s: Entry) =>
    ["fn", "definition"].includes(s.kind)
        ? 0
        : ["struct", "enum", "trait", "type", "record", "data"].includes(s.kind)
          ? 1
          : s.kind === "mod"
            ? 2
            : s.kind === "parameter"
              ? 4
              : 3;
const kind = (s: Entry) =>
    [
        SymbolKind.Function,
        SymbolKind.Class,
        SymbolKind.Module,
        SymbolKind.Variable,
        SymbolKind.Variable,
    ][type(s)];
documents.onDidChangeContent(({ document: doc }) => {
    const text = doc.getText();
    if (text.length > 1_000_000) {
        files.delete(doc.uri);
        connection.sendDiagnostics({
            uri: doc.uri,
            diagnostics: [
                {
                    range: Range.create(0, 0, 0, 1),
                    severity: DiagnosticSeverity.Information,
                    message: "Rattle outline disabled for buffers over one million characters.",
                },
            ],
        });
        return;
    }
    const m = parse(text, doc.languageId === "antt" ? "antt" : "rattle");
    files.set(doc.uri, { doc, m });
    connection.sendDiagnostics({
        uri: doc.uri,
        version: doc.version,
        diagnostics: m.issues.map((x) => ({
            range: Range.create(doc.positionAt(x.a), doc.positionAt(x.b)),
            message: x.message,
            source: "Rattle outline",
            severity: DiagnosticSeverity.Warning,
        })),
    });
});
documents.onDidClose(({ document }) => {
    files.delete(document.uri);
    connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
});
type Request = { textDocument: { uri: string }; position: Position };
const here = ({ textDocument, position }: Request) => {
    const f = files.get(textDocument.uri);
    if (!f) return;
    const offset = f.doc.offsetAt(position),
        i = tokenAt(f.m, offset);
    return { f, i, offset, name: f.m.tokens[i]?.s };
};
function definitions(f: File, i: number) {
    const name = f.m.tokens[i]?.s;
    if (!name) return [];
    const preferSpec = f.m.tokens[i - 1]?.s === "." && f.m.tokens[i - 2]?.s === "specs";
    const entries = [...files.values()].flatMap((g) =>
        g.m.symbols
            .filter(
                (s) =>
                    s.name === name &&
                    (!preferSpec || g.doc.uri.includes("/specs/")) &&
                    (s.kind !== "parameter" || (g === f && i >= s.i && i <= s.end)) &&
                    (s.kind !== "let" || (g === f && s.i <= i && i <= (s.scopeEnd ?? s.end))),
            )
            .map((s) => ({ g, s })),
    );
    const local = entries.filter((x) => x.g === f);
    const bindings = local.filter((x) => x.s.kind === "parameter" || x.s.kind === "let");
    return bindings.length ? [bindings.at(-1)!] : local.length ? local : entries;
}
connection.onDefinition((p) => {
    const h = here(p);
    return h ? definitions(h.f, h.i).map(({ g, s }) => loc(g, s.i)) : [];
});
connection.onReferences((p) => {
    const h = here(p);
    if (!h?.name || !/^([\p{L}_]|r#)/u.test(h.name)) return [];
    const sites = renameSites(h.f.m, h.i);
    if (sites) return sites.slice(p.context.includeDeclaration ? 0 : 1).map((i) => loc(h.f, i));
    return [...files.values()]
        .flatMap((g) => {
            const declarations = new Set(g.m.symbols.map((s) => s.i));
            return g.m.tokens.flatMap((t, i) =>
                t.s === h.name && (p.context.includeDeclaration || !declarations.has(i))
                    ? [loc(g, i)]
                    : [],
            );
        })
        .slice(0, 3000);
});
connection.onHover((p) => {
    const h = here(p);
    if (!h?.name) return null;
    const info = Object.hasOwn(help, h.name)
        ? help[h.name]
        : definitions(h.f, h.i)
              .slice(0, 4)
              .map(({ s }) => [s.label, s.doc].filter(Boolean).join("\n"))
              .join("\n\n");
    return info ? { range: range(h.f, h.i), contents: { kind: "plaintext", value: info } } : null;
});
connection.onCompletion((p) => {
    const h = here(p);
    if (!h) return [];
    const { m } = h.f;
    if (m.trivia.some((x) => x.a < h.offset && h.offset < x.b)) return [];
    const index = precedingToken(m, h.offset),
        prev = m.tokens[index];
    const proof =
            (prev?.proof &&
                !(prev.s === "}" && prev.pair !== undefined && !m.tokens[prev.pair - 1]?.proof)) ||
            m.language === "antt",
        specs = /\bspecs\.\w*$/.test(m.text.slice(Math.max(0, h.offset - 100), h.offset));
    const words = specs
        ? []
        : keywords[proof ? "antt" : "rattle"].map((label) => ({
              label,
              kind: CompletionItemKind.Keyword,
              detail: Object.hasOwn(help, label) ? help[label] : undefined,
          }));
    const entries = [...files.values()].flatMap((g) =>
        g.m.symbols
            .filter((s) =>
                specs
                    ? g.m.language === "antt" && g.doc.uri.includes("/specs/")
                    : (g === h.f &&
                          (s.kind === "parameter"
                              ? s.i <= index && index <= s.end
                              : s.kind === "let"
                                ? !proof && s.i <= index && index <= (s.scopeEnd ?? s.end)
                                : !proof || g.m.language === "antt")) ||
                      (g.m.language === (proof ? "antt" : "rattle") &&
                          !["parameter", "let"].includes(s.kind)),
            )
            .map((s) => ({
                label: s.name,
                kind:
                    type(s) === 0
                        ? CompletionItemKind.Function
                        : type(s) === 1
                          ? CompletionItemKind.Class
                          : CompletionItemKind.Variable,
                detail: s.label,
            })),
    );
    return [...new Map([...words, ...entries].map((x) => [x.label, x])).values()].slice(0, 2000);
});
connection.onDocumentSymbol((p) => {
    const f = files.get(p.textDocument.uri);
    return (
        f?.m.symbols.map((s) => ({
            name: s.name,
            kind: kind(s),
            detail: s.kind,
            range: range(f, s.i, s.end),
            selectionRange: range(f, s.i),
        })) ?? []
    );
});
connection.onWorkspaceSymbol((p) =>
    [...files.values()]
        .flatMap((f) =>
            f.m.symbols
                .filter((s) => s.name.toLowerCase().includes(p.query.toLowerCase()))
                .map((s) => ({ name: s.name, kind: kind(s), location: loc(f, s.i) })),
        )
        .slice(0, 1000),
);
connection.onFoldingRanges((p) => {
    const f = files.get(p.textDocument.uri);
    if (!f) return [];
    return f.m.tokens.flatMap((t, i) => {
        if (!t.pair || t.pair <= i) return [];
        const startLine = pos(f, i).line,
            endLine = pos(f, t.pair).line - 1;
        return endLine > startLine ? [{ startLine, endLine }] : [];
    });
});
connection.onSignatureHelp((p) => {
    const h = here(p);
    if (!h) return null;
    const ts = h.f.m.tokens;
    if (h.f.m.trivia.some((x) => x.a < h.offset && h.offset < x.b)) return null;
    let arg = 0;
    for (let i = precedingToken(h.f.m, h.offset); i > 0; i--) {
        if (ts[i].a >= h.offset) continue;
        if ((ts[i].pair ?? i) < i) {
            i = ts[i].pair!;
            continue;
        }
        if (ts[i].s === ";" || ts[i].s === "{") return null;
        if (ts[i].s === ",") arg++;
        if (ts[i].s === "(") {
            const signatures = definitions(h.f, i - 1)
                .filter((x) => x.s.kind === "fn")
                .map(({ s }) => ({
                    label: s.label,
                    parameters: s.params.map((label) => ({ label })),
                    documentation: { kind: "plaintext" as const, value: s.doc },
                }));
            return signatures.length
                ? { activeSignature: 0, activeParameter: arg, signatures }
                : null;
        }
    }
    return null;
});
connection.languages.semanticTokens.on((p) => {
    const b = new SemanticTokensBuilder(),
        f = files.get(p.textDocument.uri);
    if (f) {
        const entries = new Map(f.m.symbols.map((s) => [s.i, s]));
        f.m.tokens.forEach((t, i) => {
            const s = entries.get(i),
                k = s
                    ? type(s)
                    : t.proof && ["result", "old", "new", "now", "specs"].includes(t.s)
                      ? 6
                      : undefined;
            if (k !== undefined) {
                const at = pos(f, i);
                b.push(at.line, at.character, t.b - t.a, k, s ? 1 : 0);
            }
        });
    }
    return b.build();
});
connection.onPrepareRename((p) => {
    const h = here(p);
    return h && renameSites(h.f.m, h.i) ? range(h.f, h.i) : null;
});
connection.onRenameRequest((p) => {
    const h = here(p),
        sites = h && renameSites(h.f.m, h.i, p.newName);
    if (!h || !sites || !p.newName)
        throw new ResponseError(
            ErrorCodes.InvalidParams,
            "Rename requires a simple non-shadowed parameter and a fresh lowercase name.",
        );
    return {
        documentChanges: [
            {
                textDocument: { uri: h.f.doc.uri, version: h.f.doc.version },
                edits: sites.map((i) => TextEdit.replace(range(h.f, i), p.newName)),
            },
        ],
    };
});
documents.listen(connection);
connection.listen();
