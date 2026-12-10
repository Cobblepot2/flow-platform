export interface NoticeMessage {
  title: string
  body: string
  url: string
  itemKey: string
}

export interface NotificationSender {
  sendDirectMessage(target: { openId: string }, payload: NoticeMessage, idempotencyKey: string): Promise<{ messageId: string }>
}
