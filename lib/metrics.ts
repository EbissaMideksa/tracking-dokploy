import { collectDefaultMetrics, Registry, Gauge } from "prom-client"

export const registry = new Registry()

collectDefaultMetrics({ register: registry })

new Gauge({
  name: "app_info",
  help: "Application build info",
  registers: [registry],
  labelNames: ["version"],
}).set({ version: process.env.npm_package_version || "0.1.0" }, 1)
