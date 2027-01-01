// On-device self-test. Built in only with VITE_SELFTEST=1: it then drives the real screens with pictures from public/selftest/
// and writes what happened to Documents/selftest.json. It exists because a phone on a cable cannot be tapped from the Mac.
// What it does comes from public/selftest/suite.json (not in Git):
//   { "paints": ["williamsburg titanium white", ...],                         typed into the search and added
//     "scans": [{ "file": "tubes-1.jpg", "expect": ["Ivory Black", ...] }],   photos of tubes, with the names a person read off them
//     "paintings": [{ "sample": "The Little Knitter", "source": "inventory" | "<palette name>", "tubes": 6, "adjust": true }],   opened from the bundled samples; adjust: also try the scales
//     "palette": { "name": "Studio four", "paints": ["williamsburg titanium white", ...] },   made under Palettes before the paintings, so a painting can use it
//     "quick": true }   leave out the closing steps
// Then it reopens and deletes a saved painting, removes a paint and undoes it, and tries two-finger zoom on the first result.
// A plan with "tour" walks a new user's path instead, pausing at each screen so it can be photographed from the Mac (the tutorial's
// pictures): { "tour": { "scan": "tubes.jpg", "paints": [...], "sample": "The Little Knitter", "name": "Knitter study" } }. Each pause
// is announced in the report as "shot".
// VITE_SELFTEST=1 runs suite.json; any other value names another plan in the same folder (VITE_SELFTEST=change runs change.json).
import { invoke } from "@tauri-apps/api/core";
import { native } from "./native";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms)), $ = (s: string) => document.querySelector(s) as HTMLElement | null, text = (s: string) => $(s)?.innerText.replace(/\n+/g, " | ") || "";
const until = async (ok: () => unknown, secs: number, what: string) => { for (let i = 0; i < secs * 5; i++) { if (ok()) return; await sleep(200); } throw new Error("timed out: " + what); };
const seen = (label: string) => [...document.querySelectorAll<HTMLElement>("button, [role=tab], .tap")].filter(e => e.offsetParent !== null).find(e => e.innerText.trim().includes(label));
const click = (label: string) => { const b = seen(label); if (!b) throw new Error("no button: " + label); b.click(); };
const pick = async (buttonLabel: string, url: string) => { const b = [...document.querySelectorAll<HTMLElement>("button")].find(e => e.offsetParent !== null && e.innerText.includes(buttonLabel)); const input = b?.nextElementSibling as HTMLInputElement | null; if (!input) throw new Error("no photo button: " + buttonLabel);
  const blob = await (await fetch(url)).blob(), dt = new DataTransfer(); dt.items.add(new File([blob], url.split("/").pop()!, { type: blob.type || "image/jpeg" })); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true })); };
const type = async (q: string) => { const i = $(".search input") as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, q); i.dispatchEvent(new Event("input", { bubbles: true })); await sleep(250); };
const secs = (t: number) => +((performance.now() - t) / 1000).toFixed(2), slim = (m: any) => m && { method: m.method, ms: Math.round(m.ms), tubes: m.tubes.length, difference: +m.difference.toFixed(3), screened: m.screened };
const name = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, " ").trim();

interface Suite { paints?: string[]; scans?: { file: string; expect: string[] }[]; paintings?: { sample: string; source: string; tubes: number; adjust?: boolean }[]; palette?: { name: string; paints: string[] }; quick?: boolean; tour?: { scan: string; paints: string[]; sample: string; name: string } }

export async function run() {
  const log: Record<string, any> = { agent: navigator.userAgent, native: native.available, started: new Date().toISOString(), scans: [], paintings: [] }, t0 = performance.now();
  const save = () => native.available ? invoke("write_report", { text: JSON.stringify(log, null, 1) }).catch(() => {}) : console.log("selftest", JSON.stringify(log));
  const step = async (what: string, f: () => Promise<void>) => { try { await f(); } catch (e: any) { (log.errors ||= []).push(`${what}: ${e?.message || e}`); $('.flow [aria-label="Close"]')?.click(); await sleep(700); seen("Discard")?.click(); await sleep(700); } await save(); };
  await save();   // also keeps the screen awake from here on
  const plan = import.meta.env.VITE_SELFTEST === "1" ? "suite" : import.meta.env.VITE_SELFTEST, suite: Suite = await fetch(`/selftest/${plan}.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  await until(() => $(".tabs"), 30, "app start"); await sleep(1200);
  const field = (i: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); };
  if (suite.tour) { const T = suite.tour, shot = async (name: string) => { await sleep(900); log.shot = name; await save(); await sleep(3200); }, ready = () => until(() => $(".scale") && !$(".scale.busy"), 120, "scale ready");
    await step("tour", async () => {
      await shot("start"); click("Paints"); await sleep(600); await shot("paints-empty");
      if (native.available) { await pick("From a photo", "/selftest/" + T.scan); await until(() => $(".found") || $(".scan .empty"), 120, "tubes found"); await until(() => !document.querySelector(".found .pulse"), 400, "labels read"); await sleep(1200); await shot("scan");
        if (/Add \d/.test(text(".dock"))) { click("Add "); await sleep(1200); } $('.scan [aria-label="Close"]')?.click(); await sleep(700); }
      for (const q of T.paints) { await type(q); try { click("Add"); } catch { /* owned already */ } await sleep(120); } await type(""); await sleep(400); await shot("paints");
      click("Paintings"); await sleep(600); $(`[aria-label="Sample: ${T.sample}"]`)!.click(); await until(() => text(".panel").includes("Continue"), 120, "focus ready"); await sleep(800); await shot("focus");
      click("Continue"); await sleep(700); click("My paints"); await sleep(500); await shot("choose");
      click("Mix colors"); await sleep(300); await until(() => $(".panel.result") && !$(".veil"), 600, "mix done"); await ready(); await sleep(800); await shot("result");
      const strip = document.querySelectorAll<HTMLElement>(".colors button"); strip[Math.floor(strip.length * 0.6)].click(); await sleep(700); await ready(); await shot("recipe");
      $('[aria-label="Close the recipe"]')!.click(); await sleep(500); await ready(); field($(".scale input") as HTMLInputElement, "2"); await sleep(700); await shot("adjust");
      click("Warmth"); await sleep(300); await ready(); field($(".scale input") as HTMLInputElement, "1"); await sleep(700); await shot("adjust-warm");
      document.querySelectorAll<HTMLElement>(".colors button")[Math.floor(strip.length * 0.6)].click(); await sleep(700); await ready(); for (const [tab, to] of [["Warmth", "2"], ["Light", "-2"], ["Light", "2"]]) { click(tab); await sleep(300); await ready(); field($(".scale input") as HTMLInputElement, to); await sleep(500); if (+($(".scale input") as HTMLInputElement).value) break; } await sleep(300); await shot("adjust-one");   // the first setting this color can follow
      $('[aria-label="Close the recipe"]')!.click(); await sleep(500); const n = $(".bar .title") as HTMLInputElement; n.focus(); field(n, T.name); n.blur(); await sleep(500); click("Save"); await sleep(1800); await shot("saved");
      click("Palettes"); await sleep(700); await shot("palettes"); });
    log.shot = "done"; log.ok = !log.errors; log.finished_s = secs(t0); return save(); }

  await step("typing paints", async () => { click("Paints"); await sleep(600);
    for (const q of suite.paints || []) { await type(q); try { click("Add"); } catch { /* already owned, or no match */ } await sleep(120); }
    await type(""); log.typed = text(".bar"); });

  for (const s of native.available ? suite.scans || [] : []) await step("scan " + s.file, async () => { click("Paints"); await sleep(500);
    const t = performance.now(); await pick("From a photo", "/selftest/" + s.file); await until(() => $(".found") || $(".scan .empty") || $(".scan > p.pad:not(.pulse):not(.quiet)"), 90, "tubes found"); const found = secs(t);
    await until(() => !document.querySelector(".found .pulse"), 400, "labels read"); await sleep(1500); const status = text(".scan > p.pad"); $(".found.more")?.click(); await sleep(400);
    const rows = [...document.querySelectorAll<HTMLElement>(".found:not(.more)")].map(e => ({ said: e.querySelector("b")?.innerText.trim() || "", note: e.querySelector("small")?.innerText.trim() || "", read: e.dataset.read || "" }));
    const said = rows.map(r => name(r.said)), hit = s.expect.filter(x => said.includes(name(x)));
    log.scans.push({ file: s.file, status, tubes_outlined: rows.length, found_s: found, read_s: secs(t), expected: s.expect.length, proposed_right: hit.length, missed: s.expect.filter(x => !hit.includes(x)), not_recognized: rows.filter(r => r.said === "Not recognized").length, flagged: rows.filter(r => r.note.includes("please check")).length, rows });
    if (/Add \d/.test(text(".dock"))) { click("Add "); await sleep(1200); } $('.scan [aria-label="Close"]')?.click(); await sleep(700); });

  // A palette of the user's own, made in place under Palettes: New, a name, paints added by typing.
  if (suite.palette) await step("my palette", async () => { const want = suite.palette!; click("Palettes"); await sleep(600); const before = document.querySelectorAll(".palcard").length; click("New"); await sleep(500);
    for (const q of want.paints) { field($(".editor .search input") as HTMLInputElement, q); await sleep(350); click("Add"); await sleep(150); } field($(".editor .search input") as HTMLInputElement, ""); await sleep(200);
    const n = $(".editor .name") as HTMLInputElement; n.focus(); field(n, want.name); n.blur(); await sleep(500);
    log.palette = { before, after: document.querySelectorAll(".palcard").length, first: text(".palcard .head b"), tubes: document.querySelectorAll(".editor .chip:not(.add)").length }; });

  let first = true;
  for (const p of suite.paintings || []) await step("painting " + p.sample, async () => { click("Paintings"); await sleep(500);
    const t = performance.now(), r: Record<string, any> = { sample: p.sample, source: p.source, tubes: p.tubes }; $(`[aria-label="Sample: ${p.sample}"]`)!.click(); await until(() => text(".panel").includes("Continue") || $('.veil[role="alert"]'), 90, "focus ready"); r.focus_s = secs(t); r.focus = text(".panel p");
    click("Continue"); await sleep(700); click(p.source === "inventory" ? "My paints" : "A palette"); await sleep(300); if (p.source !== "inventory") { click(p.source); await sleep(300); }
    for (let i = 0; i < 8; i++) { const cur = +(document.querySelectorAll<HTMLElement>(".stepper output")[1]?.innerText || 0); if (cur === p.tubes) break; $(`[aria-label="${cur < p.tubes ? "More" : "Fewer"} tubes"]`)?.click(); await sleep(120); }
    const t2 = performance.now(); click("Mix colors"); await sleep(300); await until(() => $(".panel.result") && !$(".veil"), 300, "mix done"); r.mix_s = secs(t2); r.result = text(".panel.result p"); r.palette = text(".tubes"); r.mix = slim((window as any).__mix); await sleep(1200);
    const c = $(".picture canvas")!.getBoundingClientRect(), el = $(".picture")!, finger = (kind: string, id: number, x: number, y: number) => el.dispatchEvent(new PointerEvent(kind, { bubbles: true, pointerId: id, clientX: c.left + c.width * x, clientY: c.top + c.height * y, pointerType: "touch", isPrimary: id === 1 }));
    if (first) { first = false;   // two fingers spread, one finger drags, a double tap returns
      finger("pointerdown", 1, 0.45, 0.5); finger("pointerdown", 2, 0.55, 0.5); for (let i = 1; i <= 6; i++) { finger("pointermove", 1, 0.45 - 0.05 * i, 0.5); finger("pointermove", 2, 0.55 + 0.05 * i, 0.5); await sleep(30); } finger("pointerup", 1, 0.15, 0.5); finger("pointerup", 2, 0.85, 0.5); await sleep(500); r.pinch = $(".picture-inner")!.style.transform;
      finger("pointerdown", 1, 0.5, 0.5); for (let i = 1; i <= 5; i++) { finger("pointermove", 1, 0.5 + 0.06 * i, 0.5 + 0.04 * i); await sleep(30); } finger("pointerup", 1, 0.8, 0.7); await sleep(500); r.pan = $(".picture-inner")!.style.transform;
      finger("pointerdown", 1, 0.5, 0.5); finger("pointerup", 1, 0.5, 0.5); await sleep(80); finger("pointerdown", 1, 0.5, 0.5); finger("pointerup", 1, 0.5, 0.5); await sleep(700); r.double_tap = $(".picture-inner")!.style.transform; }
    finger("pointerdown", 1, 0.5, 0.4); finger("pointerup", 1, 0.5, 0.4); await sleep(1200); r.recipe = text(".recipe"); $('[aria-label="Close the recipe"]')?.click(); await sleep(400);
    $(".colors button")?.click(); await sleep(500); r.recipe_from_strip = !!$(".recipe"); $('[aria-label="Close the recipe"]')?.click(); await sleep(400);
    r.background_hidden = !!document.querySelector("main[inert]") && !!document.querySelector("nav[inert]");
    if (p.adjust) {   // the scales: how long the stops take, what sliding does to the whole painting and to one color, and Reset
      const slider = () => $(".scale input") as HTMLInputElement, ready = () => until(() => $(".scale") && !$(".scale.busy"), 120, "scale ready"), look = () => ({ at: +slider().value, title: text(".panel.result p b"), note: text(".adjust .note small"), colors: [...document.querySelectorAll<HTMLElement>(".colors button")].slice(0, 4).map(b => b.getAttribute("aria-label")!.slice(6, 13)).join(" ") });
      const slide = async (v: number) => { const t = performance.now(); field(slider(), String(v)); await sleep(60); const ms = Math.round(performance.now() - t); await sleep(500); return { asked: v, slide_ms: ms, ...look() }; }, a: Record<string, any> = r.adjust = {};
      let t3 = performance.now(); await ready(); a.light_ready_s = secs(t3); a.before = look(); a.lighter = await slide(2); a.darker = await slide(-4);
      click("Warmth"); t3 = performance.now(); await sleep(100); await ready(); a.warm_ready_s = secs(t3); a.warmer = await slide(3);
      $(".colors button")!.click(); await sleep(400); t3 = performance.now(); await ready(); a.color_ready_s = secs(t3); const one = await slide(2); a.one_color = { ...one, title: undefined, colors: undefined, recipe: text(".recipe .parts") }; if (seen("Reset")) { click("Reset"); await sleep(900); a.one_color_reset = text(".adjust .note small"); }
      $('[aria-label="Close the recipe"]')?.click(); await sleep(400); await ready(); a.kept = look(); }
    click("Save"); await sleep(1800); r.saved = !!$(".cards"); log.paintings.push(r); });

  if (!suite.quick) await step("reopen and delete", async () => { click("Paintings"); await sleep(500); const before = document.querySelectorAll(".card").length; ($(".card") as HTMLElement).click(); await until(() => $(".panel.result"), 60, "saved painting opens"); await sleep(1200);
    log.reopened = text(".panel.result p"); $('[aria-label="Delete this painting"]')?.click(); await sleep(1200); const after = document.querySelectorAll(".card").length; click("Undo"); await sleep(1500);
    log.delete = { before, after, after_undo: document.querySelectorAll(".card").length }; });
  if (!suite.quick) await step("remove a paint and undo", async () => { click("Paints"); await sleep(600); const count = () => +($(".bar .count")?.innerText || 0), before = count(); $('[aria-label^="Remove "]')?.click(); await sleep(700); const after = count(); click("Undo"); await sleep(900); log.remove = { before, after, after_undo: count() }; });

  log.ok = !log.errors; log.finished_s = secs(t0); await save();
}
