import { expect, it } from "vitest";
import { mergeHistory, openHistory, projectKey } from "./uraiProject";
const script = { name: "Second Draft", fileName: "second.fountain", id: "two" };
it("migrates a script once and keeps identical names in other projects separate", async () => {
  localStorage.clear();
  const old = "rewrite-v1::actone_ai_chat::/one/book.actone::second.fountain";
  localStorage.setItem(
    old,
    JSON.stringify([{ id: "a", title: "Compass", turns: [{ role: "user", content: "Where?", id: 1 }] }]),
  );
  const load = () => openHistory("/one/book.actone", "1", [script], script.fileName, undefined);
  await load();
  const { store } = await load();
  expect(store.sessions.map((s) => s.id)).toEqual(["a"]);
  expect(localStorage.getItem(old)).toContain("Compass");
  expect(
    (await openHistory("/two/book.actone", "2", [script], script.fileName, undefined)).store.sessions[0].turns,
  ).toEqual([]);
  expect(projectKey("C:\\draft.fountain", "1")).toBe(projectKey("c:/draft.fountain", "2"));
  const left = structuredClone(store);
  const right = structuredClone(store);
  left.sessions[0].title = "L";
  right.sessions[0].title = "R";
  expect(mergeHistory(store, left, right).sessions).toHaveLength(2);
});
it("keeps the anchor after a rename and leaves an unavailable history after deletion", async () => {
  localStorage.clear();
  const load = (fileName: string, id: string) =>
    openHistory(null, "temp", [{ ...script, id, fileName }], fileName, undefined);
  const first = await load("a", "1");
  const renamed = await load("b", "1");
  expect(renamed.store.sessions[0].id).toEqual(first.store.sessions[0].id);
  const replaced = await load("b", "2");
  expect(replaced.anchor).not.toBe(first.anchor);
  expect(replaced.store.sessions).toHaveLength(2);
});
