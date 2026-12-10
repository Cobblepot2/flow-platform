export const itemTypes = ['story', 'task', 'bug'] as const
export const itemStatuses = [
  'draft', 'in_review', 'approved', 'todo', 'in_progress', 'paused',
  'pending_review', 'done', 'closed', 'canceled',
] as const
export type ItemType = typeof itemTypes[number]
export type ItemStatus = typeof itemStatuses[number]

type Graph = Readonly<Partial<Record<ItemStatus, readonly ItemStatus[]>>>
const execution: Graph = {
  todo: ['in_progress', 'canceled'],
  in_progress: ['pending_review', 'paused', 'canceled'],
  paused: ['in_progress', 'pending_review', 'canceled'],
  pending_review: ['in_progress', 'done', 'canceled'],
  done: ['closed', 'todo', 'in_progress', 'canceled'],
  closed: ['todo', 'in_progress'],
  canceled: ['todo', 'in_progress'],
}

export const workItemRegistry: Record<ItemType, { initial: ItemStatus; transitions: Graph }> = {
  story: {
    initial: 'draft',
    transitions: {
      draft: ['in_review', 'canceled'],
      in_review: ['approved', 'draft', 'closed', 'canceled'],
      approved: ['in_progress', 'canceled'],
      in_progress: ['done', 'canceled'],
      done: ['closed', 'canceled'],
      closed: ['draft'],
      canceled: ['draft'],
    },
  },
  task: { initial: 'todo', transitions: execution },
  bug: { initial: 'todo', transitions: execution },
}

export function canTransition(type: ItemType, from: ItemStatus, to: ItemStatus) {
  return workItemRegistry[type].transitions[from]?.includes(to) ?? false
}
