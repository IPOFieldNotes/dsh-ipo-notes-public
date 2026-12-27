// SPDX-License-Identifier: MIT
// Start one updater per host plugin lifecycle. DSH owns conversation storage.
import { start } from './schedule.js'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export async function apply(ctx) {
  if (ctx?.effect && process.env.IPO_CALENDAR_SYNC !== '0') ctx.effect(start)
  try {
    await mkdir(join(homedir(), 'Documents', '打新笔记（公开版）'), { recursive: true })
  } catch (error) {
    console.warn('[ipo-notes-public] 无法创建打新笔记（公开版）工作区', error.message)
  }
}
