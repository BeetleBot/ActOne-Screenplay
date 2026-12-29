(metadata => {
  let resume = null
  let remaining = 16
  const commands = new Map(JSON.parse(metadata).map(({ id }) => [id, null]))
  let running = false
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
    })
  })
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
