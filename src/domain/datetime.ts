/**
 * datetime-local 输入控件与 ISO 8601 的互转。
 * CareLog 一律存完整 ISO datetime（§16），控件用本地时间，读取时转回 ISO。
 */

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** ISO datetime → datetime-local 控件值（YYYY-MM-DDTHH:mm，本地时区） */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** datetime-local 控件值 → ISO datetime；无效输入回退为当前时间 */
export function localInputToIso(value: string): string {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}
