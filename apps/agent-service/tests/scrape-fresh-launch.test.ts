import { describe, expect, test } from "bun:test";
import { openAddress, type ScrapeIo, type ScrapeScreen } from "../src/scrape.js";

const app = "com.example.demo";

async function launch(stopError: string | undefined, freshLaunch = true) {
  const calls: string[] = [];
  const screen: ScrapeScreen = {
    app, title: "Home", size: { width: 400, height: 800 },
    els: [{ type: "text", label: "Home", desc: "", value: "", frame: [0, 0, 100, 40] }],
  };
  const unexpected = async (): Promise<never> => { throw new Error("unexpected interaction"); };
  const io: ScrapeIo = {
    platform: "ios",
    async stopApp(id) {
      calls.push(`stop ${id}`);
      return { ok: !stopError, text: stopError ?? "" };
    },
    async openApp(id) {
      calls.push(`open ${id}`);
      return { ok: true, text: "" };
    },
    async read() { calls.push("read"); return screen; },
    topTap: () => null,
    async move(dir) { calls.push(`move ${dir}`); return { moved: false, text: "" }; },
    tap: unexpected, names: unexpected, screenshot: unexpected, json: unexpected,
  };
  await openAddress({ app, path: [] }, io, [], undefined, undefined, { freshLaunch });
  return calls;
}

describe("iOS fresh launch", () => {
  test("skips navigation for a stopped app even when the runner found it already inactive", async () => {
    const cold = [`stop ${app}`, `open ${app}`, "read"];
    expect(await launch(undefined)).toEqual(cold);
    expect(await launch(`app_not_running: ${app}`)).toEqual(cold);
  });

  test("retains normal navigation for a refused stop, another bundle, or a regular launch", async () => {
    const warm = [`open ${app}`, "read", "move up"];
    expect(await launch("denied_by_policy: protected bundle")).toEqual([`stop ${app}`, ...warm]);
    expect(await launch("app_not_running: com.example.other")).toEqual([`stop ${app}`, ...warm]);
    expect(await launch(undefined, false)).toEqual(warm);
  });
});
