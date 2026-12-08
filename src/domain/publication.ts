import type { WeekPlan } from './weekPlan'

export type PublicationState = 'not-published' | 'published' | 'changes-pending'

type PublicationFields = Pick<WeekPlan, 'published' | 'changedSincePublication'>

/** Where the week stands: never published, published and unchanged, or published with changes the employees have not received. */
export function publicationState(plan: PublicationFields): PublicationState {
  if (!plan.published) return 'not-published'
  return plan.changedSincePublication ? 'changes-pending' : 'published'
}

export type RecipientReason = 'assigned' | 'changed' | 'removed'

export type PublishRecipient = { employeeId: string; employeeName: string; reason: RecipientReason }

/**
 * Who the next publication emails: every assignee on the first one; afterwards the assignees marked changed plus the
 * removed employees. UX preview only (the backend decides and answers `notifiedEmployeeIds`).
 */
export function publishRecipients(
  plan: Pick<WeekPlan, 'published' | 'assignments' | 'removedEmployees'>,
): PublishRecipient[] {
  if (!plan.published) {
    return plan.assignments.map((a) => ({ employeeId: a.employeeId, employeeName: a.employeeName, reason: 'assigned' }))
  }
  return [
    ...plan.assignments
      .filter((a) => a.changedSincePublication)
      .map((a): PublishRecipient => ({ employeeId: a.employeeId, employeeName: a.employeeName, reason: 'changed' })),
    ...plan.removedEmployees.map((e): PublishRecipient => ({ ...e, reason: 'removed' })),
  ]
}

/** The publish button label: "Publish" the first time, "Publish changes" afterwards. */
export function publishLabel(plan: Pick<WeekPlan, 'published'>): string {
  return plan.published ? 'Publish changes' : 'Publish'
}
