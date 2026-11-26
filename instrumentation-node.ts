import logger from "@/lib/logger"
import "@/lib/metrics"

type Level = "info" | "warn" | "error" | "debug"

const origLog = console.log
const origInfo = console.info
const origWarn = console.warn
const origError = console.error
const origDebug = console.debug

const pino = {
  info: logger.info.bind(logger),
  warn: logger.warn.bind(logger),
  error: logger.error.bind(logger),
  debug: logger.debug.bind(logger),
}

function bridge(level: Level, orig: (...a: unknown[]) => void) {
  return (...args: unknown[]) => {
    let msg = ""
    const extra: Record<string, unknown> = {}
    for (const a of args) {
      if (a instanceof Error) {
        extra.err = { name: a.name, message: a.message, stack: a.stack }
      } else if (typeof a === "string") {
        msg += (msg ? " " : "") + a
      } else if (a !== null && typeof a === "object") {
        Object.assign(extra, a)
      } else if (a !== undefined) {
        msg += (msg ? " " : "") + String(a)
      }
    }
    try {
      if (Object.keys(extra).length) pino[level](extra, msg || undefined)
      else pino[level](msg || "")
    } catch {
      orig(...args)
    }
  }
}

console.log = bridge("info", origLog)
console.info = bridge("info", origInfo)
console.warn = bridge("warn", origWarn)
console.debug = bridge("debug", origDebug)

logger.info({ node: process.version }, "instrumentation: structured logging + prometheus metrics enabled")
