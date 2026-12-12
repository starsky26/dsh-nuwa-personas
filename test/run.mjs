/**
 * 测试入口：在**同一个进程**里依次加载各测试文件。
 *
 * 为什么不直接 `node --test test/`：`node --test` 发现多文件时会为每个文件
 * spawn 子进程并用管道收输出，而 DSH 的 Windows 沙箱禁止程序打开命名管道，
 * 于是报 `Error: spawn EPERM`。同进程加载既绕开这个限制，跑得也更快。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const files = fs
  .readdirSync(here)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()

if (files.length === 0) {
  console.error('没有找到测试文件（test/*.test.mjs）')
  process.exit(1)
}

for (const name of files) {
  await import(pathToFileURL(path.join(here, name)).href)
}