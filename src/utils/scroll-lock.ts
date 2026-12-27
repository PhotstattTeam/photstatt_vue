//视口滚动锁定工具：以引用计数同步锁定并还原 html 与 body 的 overflow
//注意：photstatt-ui 内部弹层（UiDrawer/UiDialog）维护独立的未导出计数器，本工具仅协调本应用自定义弹层（如 ChallengeSheet）

let activeLockCount = 0
let savedHtmlOverflow = ''
let savedBodyOverflow = ''
let savedBodyPaddingRight = ''
let appliedPaddingCompensation = false

//获取一次视口滚动锁（仅在 0 -> 1 转换时保存原始行内样式、补齐滚动条宽度并写入 hidden）
export function acquireScrollLock(): void {
  if (typeof document === 'undefined') return
  if (activeLockCount === 0) {
    const currentHtmlOverflow = document.documentElement.style.overflow
    const currentBodyOverflow = document.body.style.overflow
    savedHtmlOverflow = currentHtmlOverflow === 'hidden' ? '' : currentHtmlOverflow
    savedBodyOverflow = currentBodyOverflow === 'hidden' ? '' : currentBodyOverflow
    appliedPaddingCompensation = false

    if (typeof window !== 'undefined') {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
      if (scrollbarWidth > 0) {
        savedBodyPaddingRight = document.body.style.paddingRight
        const computedPadding =
          Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0
        document.body.style.paddingRight = `${computedPadding + scrollbarWidth}px`
        appliedPaddingCompensation = true
      }
    }

    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
  }
  activeLockCount += 1
}

//释放一次视口滚动锁（仅在 1 -> 0 转换时还原原始行内样式，防止计数下溢）
export function releaseScrollLock(): void {
  if (typeof document === 'undefined' || activeLockCount <= 0) return
  activeLockCount -= 1
  if (activeLockCount === 0) {
    document.documentElement.style.overflow = savedHtmlOverflow
    document.body.style.overflow = savedBodyOverflow
    if (appliedPaddingCompensation) {
      document.body.style.paddingRight = savedBodyPaddingRight
      appliedPaddingCompensation = false
    }
  }
}
