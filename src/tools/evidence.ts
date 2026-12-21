import { resolve, join, basename } from "node:path";
import type { Outcome } from "./process";
export type Finding = {
    file?: string;
    line?: number;
    column?: number;
    endColumn?: number;
    endLine?: number;
    message: string;
    kind: "error" | "goal" | "assumption" | "note";
};
export type State = "Verified" | "Failed" | "Pending" | "Unverified";
export type Result = { state: State; summary: string; items: Finding[] };
export const unknown = (summary: string, items: Finding[] = []): Result => ({
    state: "Unverified",
    summary,
    items,
});
export function rattleFindings(text: string): Finding[] {
    const items: Finding[] = [];
    let message = "",
        last: Partial<Finding> = {};
    for (const line of text.split(/\r?\n/)) {
        const error = /^\s*error:\s*(.+)/i.exec(line);
        if (error) {
            message = error[1];
            last = {};
            continue;
        }
        const m = /^\s*(?:-->\s*)?(.+?\.(?:rt|antt)):(\d+):(\d+)(?::\s*(.+))?\s*$/.exec(line);
        if (m) {
            last = { file: m[1], line: Number(m[2]), column: Number(m[3]) };
            items.push({
                ...last,
                kind: "error",
                message: m[4] || message || "Compiler diagnostic. See Rattle output.",
            });
        }
        if (/^\s*goal\s+\S+/.test(line))
            items.push({ ...last, kind: "goal", message: line.trim() });
        if (/^\s*(?:axiom|assuming|assumption)\b/i.test(line))
            items.push({ kind: "assumption", message: line.trim() });
        if (items.length >= 500) break;
    }
    return items;
}
const array = (x: unknown): any[] => (Array.isArray(x) ? x : []);
export function anttResult(r: Outcome, subject: string, project: boolean): Result {
    if (r.stopped) return unknown(r.stopped);
    let d;
    try {
        d = JSON.parse(r.out);
    } catch {
        return unknown("No complete AnTT report. See output for tool errors.");
    }
    const file = project ? d?.project : d?.file;
    if (
        typeof file !== "string" ||
        resolve(file) !== resolve(project ? join(subject, "antt-project.json") : subject) ||
        typeof d?.antt?.kernel_build !== "string" ||
        !d.antt.kernel_build ||
        !Array.isArray(d.caught) ||
        !Array.isArray(d.modules)
    )
        return unknown("Missing checker identity or mismatched scope");
    const items: Finding[] = [];
    function add(x: any, kind: Finding["kind"], message: string) {
        const span = x?.span ?? x?.at;
        items.push({
            kind,
            message,
            file: span?.file,
            line: span?.start?.[0],
            column: span?.start?.[1],
            endLine: span?.end?.[0],
            endColumn: span?.end?.[1],
        });
    }
    const seen = new Set<string>();
    for (const block of [d, ...d.modules]) {
        if (!block || typeof block !== "object") return unknown("Malformed module report");
        for (const x of [
            block,
            ...array(block?.declarations),
            ...array(block?.declaration_reports),
        ]) {
            if (x?.goal_count > 0)
                add(
                    x,
                    "goal",
                    x.name + " · " + x.goal_count + " unresolved goal(s). Verify file for context.",
                );
            for (const e of array(x?.errors)) {
                const k = JSON.stringify(e);
                if (!seen.has(k)) {
                    add(e, "error", String(e?.message ?? e?.kind ?? k));
                    seen.add(k);
                }
            }
            for (const g of array(x?.goals)) {
                const context = array(g?.context)
                    .map((v) => v?.name + " : " + (v?.type?.glued ?? "?"))
                    .join(", ");
                add(
                    g,
                    "goal",
                    (g?.name ?? x.name ?? "Hole") +
                        " · " +
                        context +
                        " ⊢ " +
                        (g?.goal?.glued ?? g?.goal?.normal ?? "Inspect report"),
                );
            }
            for (const o of array(x?.obligations))
                add(o, "note", "Obligation · " + (o?.kind ?? JSON.stringify(o)));
        }
    }
    for (const name of [
        "axioms",
        "axioms_reached",
        "axioms_not_accepted",
        "axioms_only_in_dependencies",
        "trust",
    ]) {
        if (d[name] != null && JSON.stringify(d[name]) !== "[]")
            items.push({
                kind: "assumption",
                message: name + " · " + JSON.stringify(d[name]),
            });
    }
    const verdict = String(d.verdict);
    if (verdict === "rejected:user" || verdict === "accepted:with-holes")
        return { state: "Failed", summary: verdict, items };
    if (
        r.code !== 0 ||
        verdict !== "accepted" ||
        d.modules.some((m: any) => m?.verdict !== "accepted" || m?.kernel_checked !== true) ||
        items.some((x) => x.kind === "goal" || x.kind === "error") ||
        array(d.caught).length ||
        array(d.axioms).length ||
        array(d.axioms_not_accepted).length
    )
        return unknown("AnTT · " + verdict, items);
    const ok =
        d.trust?.clean === true &&
        [
            "assumed",
            "native_extensions",
            "on_trust",
            "on_trust_by_module",
            "interfaces",
            "from_cache",
        ].every(
            (k) =>
                d.trust[k] === undefined || (Array.isArray(d.trust[k]) && d.trust[k].length === 0),
        ) &&
        !d.trust.on_trust_elsewhere &&
        !d.modules.some(
            (m: any) =>
                m.holes?.goals || m.holes?.declarations || m.reused_declarations || m.stopped,
        ) &&
        (project
            ? Number.isInteger(d.sums?.admitted) &&
              d.sums.admitted > 0 &&
              d.sums.not_admitted === 0 &&
              d.sums.files_that_are_no_modules === 0 &&
              d.sums.libraries_unchecked === 0 &&
              d.sums.modules_with_errors === 0 &&
              d.sums.modules_stopped_early === 0 &&
              d.sums.modules_at_a_limit === 0 &&
              d.modules.length > 0 &&
              d.modules.every((m: any) => m.verdict === "accepted" && m.kernel_checked === true)
            : d.elaborated_this_run === true &&
              d.reused_declarations === 0 &&
              d.holes?.goals === 0 &&
              d.holes?.declarations === 0 &&
              Array.isArray(d.declarations) &&
              d.declarations.length > 0 &&
              d.declarations.every(
                  (x: any) =>
                      x?.kernel_checked === true &&
                      x.assumed === false &&
                      !x.reused &&
                      !x.clauses_unconfirmed &&
                      !array(x.depends_on_holes).length &&
                      !array(x.depends_on_unadmitted).length &&
                      x.status === "admitted" &&
                      Array.isArray(x.goals) &&
                      !x.goals.length &&
                      Array.isArray(x.errors) &&
                      !x.errors.length,
              ));
    return ok
        ? {
              state: "Verified",
              summary:
                  "AnTT accepted · " + (project ? "project" : "file") + " · " + d.antt.kernel_build,
              items,
          }
        : unknown("Accepted with incomplete evidence or additional trust. Inspect report.", items);
}
// Require completed proof actions for this label and configuration. A cached build can lack these.
export function bazelResult(r: Outcome, label: string, bep: string, verify: boolean): Result {
    const items = rattleFindings(r.err + "\n" + r.out);
    if (r.stopped) return unknown(r.stopped, items);
    if (r.code !== 0)
        return {
            state: "Failed",
            summary: "Bazel exited " + r.code + " · see tool output",
            items,
        };
    if (!verify) return unknown("Command succeeded without a verification verdict", items);
    const actions = new Map<string, Map<string, string[]>>();
    let target = "",
        finished = false;
    try {
        for (const line of bep.split("\n")) {
            if (!line.trim()) continue;
            const e = JSON.parse(line),
                id = e.id?.actionCompleted,
                done = e.id?.targetCompleted;
            if (done?.label === label && e.completed?.success === true && !done.aspect)
                target = done.configuration?.id;
            if (e.finished) {
                if (
                    finished ||
                    e.finished.exitCode?.name !== "SUCCESS" ||
                    e.finished.exitCode?.code
                )
                    return unknown("Inconsistent Bazel finish", items);
                finished = true;
            }
            if (done?.label === label && !done.aspect && e.completed?.success !== true)
                return unknown("Unsuccessful target event", items);
            if (id?.label === label && e.action?.success !== true)
                return unknown("Unsuccessful target action", items);
            if (id?.label !== label || e.action?.success !== true || !id.configuration?.id)
                continue;
            const a = e.action,
                args = array(a.commandLine);
            if (!["RattleTheorem", "RattleTyping", "RattleVerdict"].includes(a.type)) continue;
            const output = args.indexOf("--output"),
                crate = args.indexOf("--crate-name");
            if (
                !id.primaryOutput ||
                output < 0 ||
                args[output + 1] !== id.primaryOutput ||
                crate < 0 ||
                !args[crate + 1] ||
                basename(args[0]) !== "rattle" ||
                args[1] !== a.type.slice(6).toLowerCase() ||
                a.exitCode ||
                args.some(
                    (x) =>
                        typeof x !== "string" ||
                        /^(@|--(?:axiom|only|trial|unproved|sliced|if-io-tests|image))/.test(x),
                )
            )
                return unknown("Partial, conditional or opaque proof action", items);
            const group = actions.get(id.configuration.id) ?? new Map<string, string[]>();
            if (group.has(a.type)) return unknown("Ambiguous proof actions", items);
            group.set(a.type, args);
            actions.set(id.configuration.id, group);
            items.push({
                kind: "note",
                message: a.type + " · " + String(id.primaryOutput),
            });
        }
    } catch {
        return unknown("Incomplete Bazel event stream", items);
    }
    const proof = actions.get(target);
    const theorem = proof?.get("RattleTheorem"),
        final = proof?.get("RattleVerdict") ?? proof?.get("RattleTyping");
    if (
        !target ||
        !finished ||
        (proof?.has("RattleTyping") && proof.has("RattleVerdict")) ||
        !theorem ||
        !final ||
        !final.includes(theorem[theorem.indexOf("--output") + 1]) ||
        theorem[theorem.indexOf("--crate-name") + 1] !== final[final.indexOf("--crate-name") + 1] ||
        items.some((x) => x.kind !== "note")
    )
        return unknown("Build succeeded · insufficient fresh target proof evidence", items);
    return {
        state: "Verified",
        summary: "Bazel proof actions · target only · " + label,
        items,
    };
}
