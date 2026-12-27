import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
const folder = path.resolve(process.argv[4] || "node_modules/startup-benchmark/profile");
fs.mkdirSync(folder, { recursive: true });
const portFile = path.join(folder, "EBWebView", "DevToolsActivePort");
async function wait(fn) {
  const deadline = performance.now() + 15000;
  while (performance.now() < deadline) {
    try {
      const result = await fn();
      if (result) return result;
    } catch {}
    await sleep(8);
  }
  throw Error("Timeout " + fn);
}
async function page(port, part) {
  const target = await wait(async () =>
    (await (await fetch("http://127.0.0.1:" + port + "/json/list")).json()).find(
      (t) => t.type === "page" && t.url.includes(part),
    ),
  );
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    pending.get(msg.id)?.(msg.result);
  };
  function call(method, params) {
    return new Promise((resolve) => {
      pending.set(++id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception.description);
    return result.result.value;
  }
  async function click(selector) {
    const point = await wait(() =>
      evaluate(
        "(()=>{const b=" +
          selector +
          ";if(!b||b.disabled)return false;const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()",
      ),
    );
    for (const type of ["mousePressed", "mouseReleased"])
      await call("Input.dispatchMouseEvent", { type, x: point[0], y: point[1], button: "left", clickCount: 1 });
  }
  return { evaluate, call, click, ws };
}
const resources =
  "performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.js')).map(e=>[e.name.split('/').pop(),e.decodedBodySize])";
for (let i = 0; i < Number(process.argv[2] || 1); i++) {
  const previous = fs.existsSync(portFile) ? fs.readFileSync(portFile, "utf8") : "";
  const start = performance.now();
  const app = spawn(process.argv[3] || "node_modules/.desktop-app/actone.exe", [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: folder,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=0",
    },
    stdio: "ignore",
  });
  try {
    const port = await wait(() => {
      const data = fs.readFileSync(portFile, "utf8");
      return data !== previous && data.split("\n")[0].trim();
    });
    const welcome = await page(port, "tauri.localhost");
    await wait(() =>
      welcome.evaluate(
        "(()=>{const b=document.querySelector('.welcome-action-primary');if(!b||b.disabled)return false;const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()",
      ),
    );
    const launch = performance.now() - start;
    const files = await welcome.evaluate(resources);
    const click = performance.now();
    await welcome.click("document.querySelector('.welcome-action-primary')");
    const editor = await page(port, "action=new");
    await editor.click("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('New Screenplay'))");
    await wait(() =>
      editor.evaluate("document.activeElement.tagName==='INPUT' && document.activeElement.value==='Untitled'"),
    );
    for (const type of ["keyDown", "keyUp"])
      await editor.call("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await wait(() => editor.evaluate("!!document.querySelector('.cm-content[contenteditable=true]')"));
    await editor.evaluate("document.querySelector('.cm-content[contenteditable=true]').focus()");
    await editor.call("Input.insertText", { text: "x" });
    await wait(() => editor.evaluate("document.querySelector('.cm-content').innerText.toLowerCase().includes('x')"));
    await editor.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))");
    await wait(() => editor.evaluate("window.__TAURI_INTERNALS__.invoke('plugin:window|is_visible',{label:'main'})"));
    const end = performance.now();
    const row = { launch, newToEdit: end - click, total: end - start, files, editor: await editor.evaluate(resources) };
    console.log(JSON.stringify([i, row.launch, row.newToEdit, row.total]));
    fs.appendFileSync(path.join(folder, "measurements.jsonl"), JSON.stringify(row) + "\n");
    editor.ws.close();
    welcome.ws.close();
  } finally {
    app.kill();
    await sleep(1200);
  }
}
