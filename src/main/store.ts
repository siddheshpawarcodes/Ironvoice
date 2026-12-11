import fs from 'node:fs'
import path from 'node:path'
import type { AppData } from '../shared/types'
import { defaultData, normalizeData } from '../shared/defaults'

export { defaultData, defaultSettings } from '../shared/defaults'

/**
 * A tiny JSON-file database. All of a candidate's data fits in a few hundred KB, so one file with atomic
 * writes (temp file + rename) and a rolling backup is simpler and more robust than a native SQLite module.
 */
export class Store {
  private data: AppData
  private timer: NodeJS.Timeout | null = null
  constructor(private file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    this.data = this.load()
  }

  private load(): AppData {
    for (const f of [this.file, this.file + '.bak']) {
      try {
        return normalizeData(JSON.parse(fs.readFileSync(f, 'utf8')) as Partial<AppData>)
      } catch {
        /* try next */
      }
    }
    return defaultData()
  }

  get(): AppData {
    return this.data
  }

  update(mutator: (d: AppData) => void): AppData {
    mutator(this.data)
    this.schedule()
    return this.data
  }

  replace(d: AppData): void {
    this.data = d
    this.schedule()
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 250)
  }

  flush() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const tmp = this.file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    if (fs.existsSync(this.file)) {
      try {
        fs.copyFileSync(this.file, this.file + '.bak')
      } catch {
        /* ignore */
      }
    }
    fs.renameSync(tmp, this.file)
  }
}
