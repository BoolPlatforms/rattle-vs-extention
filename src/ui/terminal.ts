import * as v from "vscode";
import { execute, Invocation } from "../tools/process";
// Never send a workspace string to a shell, and strip terminal control sequences.
import { stripVTControlCharacters } from "node:util";
export function terminal(
    cmd: Invocation,
    ms: number,
    abort: AbortController,
    output: v.OutputChannel,
) {
    const write = new v.EventEmitter<string>(),
        close = new v.EventEmitter<number>();
    let finished = false;
    let send: (s: string) => void = () => {},
        buffer = "";
    const term = v.window.createTerminal({
        name: "Rattle · " + cmd.args[0],
        pty: {
            onDidWrite: write.event,
            onDidClose: close.event,
            open: () => write.fire("Rattle · " + cmd.args[0] + "\r\n"),
            close: () => {
                if (!finished) abort.abort();
            },
            handleInput: (s: string) => {
                for (const c of s) {
                    if (c === "\x03") {
                        abort.abort();
                        return;
                    }
                    if (c === "\r") {
                        send(buffer + "\n");
                        buffer = "";
                        write.fire("\r\n");
                    } else if (c === "\x7f" && buffer) {
                        buffer = buffer.slice(0, -1);
                        write.fire("\b \b");
                    } else if (c >= " " && buffer.length < 65536) {
                        buffer += c;
                        write.fire(c);
                    }
                }
            },
        },
    });
    term.show(true);
    let exit = 1;
    return execute(
        cmd,
        ms,
        abort.signal,
        (s) => {
            output.append(s);
            write.fire(
                stripVTControlCharacters(s)
                    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
                    .replace(/\n/g, "\r\n"),
            );
        },
        cmd.args[0] === "run"
            ? (fn) => {
                  send = fn;
              }
            : undefined,
    )
        .then((r) => {
            exit = r.code ?? 1;
            return r;
        })
        .finally(() => {
            finished = true;
            close.fire(abort.signal.aborted ? 130 : exit);
            write.dispose();
            close.dispose();
        });
}
