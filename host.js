// DSH only registers existing directories. Conversation storage stays with DSH.
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export async function apply() {
  try {
    await mkdir(join(homedir(), 'Documents', '打新笔记（公开版）'), { recursive: true })
  } catch (error) {
    console.warn('[ipo-notes-public] 无法创建打新笔记（公开版）工作区', error.message)
  }
}
