(metadata => {
  let resume = null
  let remaining = 16
  const commands = new Map(JSON.parse(metadata).map(({ id }) => [id, null]))
  let running = false

  function callerLocation() {
    try {
      const lines = (new Error().stack || "").split("\n")
      for (const raw of lines.slice(2)) {
        const match = raw.match(/(?:at\s+.*?\(|at\s+)([^():\s]+):(\d+)/)
        if (match) return [match[1], Number(match[2]) || 0]
      }
    } catch {}
    return ["plugin", 0]
  }

  function formatArgs(args) {
    return args
      .map(v => {
        if (typeof v === "string") return v
        try {
          return JSON.stringify(v)
        } catch {
          return String(v)
        }
      })
      .join(" ")
  }

  function log(level, args) {
    const [file, line] = callerLocation()
    if (typeof globalThis.__host_log === "function") {
      globalThis.__host_log(level, file, line, formatArgs(args))
    }
  }

  globalThis.console = Object.freeze({
    log: (...args) => log("info", args),
    warn: (...args) => log("warn", args),
    error: (...args) => log("error", args),
  })

  function ask(op,options={}) {
    const reply=JSON.parse(globalThis.__host_ui(op,JSON.stringify(options)))
    if(reply.error)throw Error(reply.error)
    return reply.value
  }
  const request = op => async options => ask(op,typeof options==="string"?{message:options}:options)
  function editorRequest(op, snap, payload) {
    if (!running) throw Error("Editor operations require a command")
    if (!snap) return {ok:false,code:"inactive",error:"Open a screenplay first."}
    return ask(op, {...payload, scriptId:snap.scriptId, generation:snap.generation,
      expectedActivation:snap.metadata?.activation, revision:snap.revision}) ??
      {ok:false,code:"unavailable",error:"Editor request expired or was denied."}
  }
  globalThis.ActOne = Object.freeze({
    command(id, handler) {
      if (running || commands.get(id) !== null || typeof handler !== "function")
        throw Error("Invalid command registration")
      commands.set(id, handler)
    },
    project: Object.freeze({
      extractSavedBundle(...args) {
        if (!running || args.length || resume || remaining === 0) throw Error("Invalid request")
        remaining--
        return new Promise(resolve => { resume = resolve })
      }
    }),
    preferences: Object.freeze({
      get(key) {
        if (typeof key !== "string" || !key) throw Error("Invalid preference key")
        const raw = globalThis.__host_pref_get(key)
        return raw === null || raw === undefined ? null : JSON.parse(raw)
      },
      set(key, value) {
        if (typeof key !== "string" || !key) throw Error("Invalid preference key")
        const json = JSON.stringify(value)
        if (json === undefined) throw Error("Preference value must be JSON-serializable")
        globalThis.__host_pref_set(key, json)
      },
      delete(key) {
        if (typeof key !== "string" || !key) throw Error("Invalid preference key")
        globalThis.__host_pref_delete(key)
      }
    }),
    storage: Object.freeze({
      get(key) {
        if (typeof key !== "string" || !key) throw Error("Invalid storage key")
        return globalThis.__host_storage_get(key) ?? null
      },
      set(key, value) {
        if (typeof key !== "string" || !key) throw Error("Invalid storage key")
        if (typeof value !== "string") throw Error("Storage value must be a string")
        globalThis.__host_storage_set(key, value)
      },
      remove(key) {
        if (typeof key !== "string" || !key) throw Error("Invalid storage key")
        globalThis.__host_storage_remove(key)
      },
      clear() {
        globalThis.__host_storage_clear()
      }
    }),
    lines() {
      const snap = readSnapshot()
      return snap ? snap.lines : []
    },
    lineById(id) {
      if (typeof id !== "string" || !id) return null
      const snap = readSnapshot()
      return snap ? (snap.lines.find(l => l.id === id) ?? null) : null
    },
    scenes() {
      const snap = readSnapshot()
      return snap ? snap.scenes : []
    },
    outline() {
      const snap = readSnapshot()
      return snap ? { sections: snap.sections, scenes: snap.scenes } : { sections: [], scenes: [] }
    },
    sections() {
      const snap = readSnapshot()
      return snap ? snap.sections : []
    },
    synopses() {
      const snap = readSnapshot()
      return snap ? snap.synopses : []
    },
    characters() {
      const snap = readSnapshot()
      return snap ? snap.characters : []
    },
    dialogues() {
      const snap = readSnapshot()
      return snap ? snap.dialogues : []
    },
    currentLine() {
      const snap = readSnapshot()
      if (!snap || !snap.currentLineId) return null
      return snap.lines.find(l => l.id === snap.currentLineId) ?? null
    },
    currentScene() {
      const snap = readSnapshot()
      if (!snap || !snap.currentSceneId) return null
      return snap.scenes.find(s => s.id === snap.currentSceneId) ?? null
    },
    selection() {
      const snap = readSnapshot()
      return snap ? snap.selection : { from: 0, to: 0, lineIds: [] }
    },
    revision() {
      return readSnapshot()?.revision ?? null
    },
    scriptId() {
      const snap = readSnapshot()
      return snap ? snap.scriptId : null
    },
    scriptName() {
      const snap = readSnapshot()
      return snap && typeof snap.scriptName === "string" && snap.scriptName ? snap.scriptName : null
    },
    on(eventName, handler) {
      if (typeof eventName !== "string" || typeof handler !== "function") {
        throw Error("Invalid subscription")
      }
      if (!listeners.has(eventName)) listeners.set(eventName, new Set())
      listeners.get(eventName).add(handler)
      return Object.freeze({
        dispose() {
          listeners.get(eventName)?.delete(handler)
        }
      })
    },
    line(id) {
      const snap = readSnapshot()
      const line = snap?.lines.find(item => item.id === id)
      if (!line) return null
      const target = {lineId:id}
      return Object.freeze({
        id,
        select: () => editorRequest("selectLine",snap,target),
        scrollIntoView: () => editorRequest("scrollLine",snap,target),
        replace: text => editorRequest("editRanges",snap,{edits:[{lineId:id,text}]})
      })
    },
    replaceSelection(text) {
      const snap=readSnapshot()
      return editorRequest("editRanges",snap,{edits:[{selection:true,from:snap?.selection.from,to:snap?.selection.to,text}]})
    },
    edit(edits, options={}) {
      return editorRequest("editRanges",readSnapshot(),{edits,preview:options.preview===true})
    },
    replaceScript(text) {
      if (!running || typeof text !== "string" || text.length > 1048576) throw Error("Invalid script edit")
      const snap = readSnapshot()
      if (!snap) return { ok: false, error: "No active screenplay." }
      return ask("replaceScript", { text, scriptId: snap.scriptId, revision: snap.revision })
    },
    createScript(name, text) {
      if (!running || typeof name !== "string" || !name.trim() || name.length > 120 || typeof text !== "string" || text.length > 1048576) {
        throw Error("Invalid new script")
      }
      return ask("createScript", { name: name.trim(), text })
    },
    theme:Object.freeze({current:()=>ask("theme")}),
    settings:Object.freeze({
      get:key=>ask("settings",{key}),
      set:async(key,value)=>ask("settings",{key,value})
    }),
    commands:Object.freeze({update:(id,state)=>ask("commandState",{...state,id})}),
    ui: Object.freeze({
      alert:request("alert"),confirm:request("confirm"),prompt:request("prompt"),dialog:request("dialog"),
      form:request("form"),select:request("select"),multiSelect:request("multiSelect"),notify:request("notify"),
      openSettings:request("openSettings"),openFile:request("openFile"),chooseFolder:request("chooseFolder"),saveFile:request("saveFile"),
      openWindow:request("openWindow"),openPanel:request("openPanel"),popover:request("popover"),
      send:(id,data)=>ask("send",{id,data}),surface:(id,action,options={})=>ask("surface",{id,action,...options}),
      toolbar:request("toolbar"),suggestions:request("suggestions"),reset:request("reset"),
      async progress(options={}){
        const id=options.id||"task"
        const change=(action,extra={})=>ask("progress",{...options,...extra,id,action})
        change("start")
        return Object.freeze({
          update:(value,message)=>change("update",{value,message:message||options.title}),
          complete:message=>change("complete",{message}),close:()=>change("close"),
          cancelled:()=>change("check")
        })
      },
      statusBar: Object.freeze({
        set(item) {
          if (!item || typeof item.id !== "string" || typeof item.text !== "string") {
            throw Error("Invalid status bar item")
          }
          if (typeof globalThis.__host_status_bar_set === "function") {
            globalThis.__host_status_bar_set(
              item.id,
              item.text,
              typeof item.tooltip === "string" ? item.tooltip : "",
              typeof item.command === "string" ? item.command : ""
            )
          }
        },
        remove(id) {
          if (typeof id !== "string" || !id) throw Error("Invalid status bar id")
          if (typeof globalThis.__host_status_bar_remove === "function") {
            globalThis.__host_status_bar_remove(id)
          }
        }
      }),
      decorations: Object.freeze({
        set(revision, ranges) {
          if (typeof revision !== "number" || !Array.isArray(ranges)) {
            throw Error("Invalid decorations")
          }
          if (typeof globalThis.__host_decorations_set === "function") {
            globalThis.__host_decorations_set(revision, JSON.stringify(ranges))
          }
        },
        clear() {
          if (typeof globalThis.__host_decorations_clear === "function") {
            globalThis.__host_decorations_clear()
          }
        }
      })
    })
  })

  const listeners = new Map()
  let lastSequence = 0
  globalThis.__host_dispatch_event = async names => {
    for (const name of names.split(",")) await dispatch(name)
  }
  async function dispatch(eventName) {
    const set = listeners.get(eventName)
    if (!set) return
    let snapshot = null
    try { snapshot = readSnapshot() } catch { // UI-only subscribers have no script.read grant
    }
    const meta = snapshot?.metadata
    const event = Object.freeze({ type: eventName, revision: snapshot?.revision, scriptId: snapshot?.scriptId,
      origin: eventName==="textChange" && meta?.cursor?.pluginId ? "plugin" : "editor", pluginId:eventName==="textChange"?meta?.cursor?.pluginId:undefined, activation: meta?.activation, sequence: meta?.sequence,
      resync: !!meta && (meta.resync || meta.sequence > lastSequence + 1) })
    if (meta) lastSequence = meta.sequence
    for (const fn of [...set]) {
      await fn(event)
    }
  }

  // Reuse the immutable document for each cursor-only update. Release the old
  // tree before decoding the next body so the runtime can reclaim its heap.
  let cachedBody, bodySequence
  function freezeTree(value) {
    if (value && typeof value === "object") {
      for (const key of Object.keys(value)) freezeTree(value[key])
      Object.freeze(value)
    }
    return value
  }
  function readSnapshot() {
    const header = globalThis.__host_snapshot_header()
    if (!header) {
      const raw = globalThis.__host_script_snapshot()
      return raw ? JSON.parse(raw) : null
    }
    const metadata = JSON.parse(header)
    if (!cachedBody || metadata.bodySequence !== bodySequence) {
      cachedBody = undefined
      const raw = globalThis.__host_script_snapshot()
      cachedBody = freezeTree(JSON.parse(raw.slice(raw.indexOf("\n")+1)))
      bodySequence = metadata.bodySequence
    }
    return Object.assign({}, cachedBody, metadata.cursor, {metadata})
  }

  return id => {
    const handler = commands.get(id)
    if (!handler || [...commands.values()].includes(null)) throw Error("Missing handler")
    running = true
    return () => {
      const done = (async () => await handler(globalThis.__actoneInput))()
      return [done, () => {
        const resolve = resume
        resume = null
        return resolve
      }]
    }
  }
})
