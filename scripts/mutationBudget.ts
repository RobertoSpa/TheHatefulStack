import { readText } from './io.ts'
import { checkTimeouts, type Report } from './mutation/timeouts.ts'

const REPORT_PATH = 'reports/mutation/mutation.json'

const verdict = checkTimeouts(JSON.parse(readText(REPORT_PATH)) as Report)

console.log(verdict.lines.join('\n'))

process.exitCode = verdict.ok ? 0 : 1
