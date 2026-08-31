/**
 * 领域错误：Service 层抛出的业务错误统一携带可读 code，
 * 渲染层据此展示文案（code 不是给用户看的文案，不做 i18n key）。
 */
export class DomainError extends Error {
  constructor(public readonly code: string) {
    super(code)
    this.name = 'DomainError'
  }
}
