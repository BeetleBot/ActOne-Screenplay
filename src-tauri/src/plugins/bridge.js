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
    }
  })

  function readSnapshot() {
    if (typeof globalThis.__host_script_snapshot !== "function") return null
    const raw = globalThis.__host_script_snapshot()
    return raw ? JSON.parse(raw) : null
  }

  return id => {
    const handler = commands.get(id)
    if (!handler || [...commands.values()].includes(null)) throw Error("Missing handler")
    running = true
    return () => {
      const done = (async () => await handler())()
      return [done, () => {
        const resolve = resume
        resume = null
        return resolve
      }]
    }
  }
})
