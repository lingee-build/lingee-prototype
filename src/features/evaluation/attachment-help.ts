import { tSync } from "@/i18n"

/** 取当前语言；切换语言后在下次渲染时求值，不要在模块顶层固化。 */
export const sessionAttachmentTip = () => tSync("proto.evalUi.attachment.sessionTip")
export const turnAttachmentTip = () => tSync("proto.evalUi.attachment.turnTip")
