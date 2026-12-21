import { basename } from "node:path";
import type { Result } from "../tools/evidence";

export type Snapshot = {
    result: Result;
    scope: string;
    tool: string;
    code: number | null;
    report?: string;
};
const safe = (value: unknown, n = 76) => {
    const text = Array.from(
        String(value ?? "").replace(/[\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]/g, " "),
    );
    const visible = text.length > n ? text.slice(0, n - 1).join("") + "…" : text.join("");
    return visible
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
};
// This vector is the view itself. No network requests, fonts, images or scripts are loaded.
export function reportSvg(s: Snapshot) {
    const { result, scope, tool, code } = s;
    let data;
    try {
        if (s.report) data = JSON.parse(s.report);
    } catch {
        /* An unreadable report has no checker metrics. */
    }
    const accent = {
        Verified: "#6ae2bf",
        Failed: "#ffad86",
        Pending: "#8ac7ff",
        Unverified: "#c5cdd8",
    }[result.state];
    const goals = result.items.filter((x) => x.kind === "goal"),
        errors = result.items.filter((x) => x.kind === "error");
    const priority =
        errors[0] ??
        goals[0] ??
        result.items.find((x) => x.kind === "assumption" && !x.message.startsWith("trust ·")) ??
        result.items.find((x) => x.kind === "note");
    const name = scope.startsWith("//") ? scope : basename(scope);
    const isAnTT = tool === "AnTT";
    const count = Array.isArray(data?.declarations)
        ? data.declarations.length
        : data?.sums?.admitted;
    const stats = [
        [
            isAnTT ? "Declarations" : "Proof actions",
            isAnTT ? (count ?? "—") : result.items.filter((x) => x.kind === "note").length,
        ],
        ["Reported goals", goals.length],
        ["Reported errors", errors.length],
        ["Exit code", code ?? "—"],
    ];
    const detail =
        priority?.message ??
        (isAnTT && result.state === "Verified"
            ? "Kernel checks passed for this scope."
            : result.summary);
    const label = priority
        ? priority.kind.toUpperCase() +
          (priority.line
              ? "    /    LINE " + priority.line + "    COL " + (priority.column ?? 1)
              : "")
        : "CHECKER RESULT";
    const id = typeof data?.antt?.kernel_build === "string" ? data.antt.kernel_build : "";
    const title = isAnTT ? (data?.project ? "Project report" : "File report") : "Target report";
    const trust =
        data?.trust?.clean === true
            ? "Clean trust report"
            : data?.trust?.clean === false
              ? "Additional trust reported"
              : "See raw output for assumptions";
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="544" viewBox="0 0 1120 544" role="img" aria-label="' +
        safe(title + " · " + name + " · " + result.state) +
        '">' +
        '<rect width="1120" height="544" rx="22" fill="#101b2b"/>' +
        '<g font-family="DejaVu Sans, sans-serif" fill="#eaf1f9">' +
        '<g transform="translate(42 30) scale(2)"><path fill="#fb590e" fill-rule="evenodd" d="M9.7 3 12.9 2.8 17.3 5.2 16.5 6.7 11.3 7.2 10 6.2C3.5 8.5 16 9.4 16 14.4Q16 18 7.8 17C20 14.7 4.5 13 4.5 7.8Q4.5 5 9.7 3ZM12.4 4.2 13.7 5.6 15.2 5.1Z M7.4 12.1 10.5 14C2 14.7 6.1 17.8 11 17.8 15 17.8 18.2 16 16 12.6L18.3 13.9Q19.1 13.1 19.3 12H21Q21.4 14.3 19.7 16C20.4 20.7 14.8 21.6 10.5 21.6 6.3 21.6 2 20 2 16.4Q2 13.1 7.4 12.1Z"/><path fill="#fbae13" d="M19.1 8 19.6 6.9H20.9L21.4 8Z"/><path fill="#fbae13" d="M18.7 9.6 19.1 8.5H21.4L21.8 9.6Z"/><path fill="#fbae13" d="M18.3 11.4 18.8 10.1H21.7L22.2 11.4Z"/></g>' +
        '<text x="103" y="66" font-size="22" font-weight="bold">Rattle Language</text>' +
        '<text x="1072" y="65" font-size="18" text-anchor="end" fill="#b1c1d3">' +
        safe(tool) +
        "    /    " +
        safe(title) +
        "</text>" +
        '<text x="48" y="149" font-size="40" font-weight="bold">' +
        safe(name, 27) +
        "</text>" +
        '<rect x="841" y="106" width="231" height="55" rx="27" fill="#1d3044"/><circle cx="871" cy="133" r="6" fill="' +
        accent +
        '"/>' +
        '<text x="893" y="141" font-size="23" font-weight="bold" fill="' +
        accent +
        '">' +
        result.state +
        "</text>" +
        '<path d="M48 191H1072" stroke="#304254"/>' +
        stats
            .map(
                ([k, v], i) =>
                    '<g transform="translate(' +
                    (48 + i * 262) +
                    ' 0)"><text y="235" fill="#adc0d3" font-size="18">' +
                    k +
                    '</text><text y="282" font-size="32" font-weight="bold">' +
                    safe(v, 10) +
                    "</text></g>",
            )
            .join("") +
        '<rect x="48" y="318" width="1024" height="119" rx="13" fill="#192a3e"/>' +
        '<text x="74" y="356" font-size="16" letter-spacing="1.3" fill="' +
        accent +
        '">' +
        safe(label) +
        "</text>" +
        '<text x="74" y="401" font-family="DejaVu Sans Mono,monospace" font-size="20">' +
        safe(detail, 78) +
        "</text>" +
        '<text x="48" y="495" fill="#a5b9ce" font-size="17">' +
        safe(trust) +
        "</text>" +
        '<text x="1072" y="495" text-anchor="end" font-family="DejaVu Sans Mono,monospace" font-size="16" fill="#a5b9ce">' +
        safe(id ? "kernel  " + id.slice(0, 20) : "last invocation") +
        "</text></g></svg>"
    );
}
export function reportHtml(s?: Snapshot) {
    const body = s
        ? reportSvg(s)
        : "<p>No current result. Save and verify the file or project.</p>";
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>body{max-width:1120px;margin:2rem auto;padding:0 1rem}svg{width:100%;height:auto}p{line-height:1.6;overflow-wrap:anywhere}a{margin-right:2rem}</style></head><body>' +
        body +
        (s
            ? "<p>Last check · " +
              safe(s.scope, 300) +
              "</p><p>" +
              safe(s.result.summary, 300) +
              "</p>"
            : "") +
        '<p><a href="command:rattle.dashboard">Open findings</a><a href="command:rattle.inspect">Inspect raw result</a></p></body></html>'
    );
}
