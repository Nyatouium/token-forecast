import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { analyzeBenchmarkEvidence } from '../analysis.js'
const file = process.argv[2]
if (!file) {
  console.error('Usage: npm run benchmark:analyze -- <benchmark-storage.json>')
  process.exitCode = 2
} else {
  try {
    const payload = JSON.parse(readFileSync(resolve(file), 'utf8'))
    const report = analyzeBenchmarkEvidence(payload.samples ?? [])
    console.log(JSON.stringify(report, null, 2))
  } catch (error) {
    console.error(`Benchmark analysis failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
