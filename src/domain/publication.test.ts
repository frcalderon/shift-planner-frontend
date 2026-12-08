import { describe, expect, it } from 'vitest'
import { publicationState, publishLabel, publishRecipients } from './publication'
import type { PlannerAssignment } from './weekPlan'

const assignment = (id: string, changed = false): PlannerAssignment => ({
  id,
  employeeId: `e-${id}`,
  employeeName: `Name ${id}`,
  contractedHours: 40,
  version: 0,
  changedSincePublication: changed,
  server: { planned: 0, contracted: 40, difference: -40, daysWorked: 0, daysOff: 7 },
})

describe('publicationState', () => {
  it.each([
    [{ published: false, changedSincePublication: false }, 'not-published'],
    [{ published: true, changedSincePublication: false }, 'published'],
    [{ published: true, changedSincePublication: true }, 'changes-pending'],
  ] as const)('%j is %s', (plan, state) => {
    expect(publicationState(plan)).toBe(state)
  })
})

describe('publishRecipients', () => {
  it('lists every assignee on the first publication, ignoring change marks', () => {
    const recipients = publishRecipients({
      published: false,
      assignments: [assignment('a'), assignment('b', true)],
      removedEmployees: [],
    })
    expect(recipients).toEqual([
      { employeeId: 'e-a', employeeName: 'Name a', reason: 'assigned' },
      { employeeId: 'e-b', employeeName: 'Name b', reason: 'assigned' },
    ])
  })

  it('lists the changed assignees and the removed employees afterwards', () => {
    const recipients = publishRecipients({
      published: true,
      assignments: [assignment('a'), assignment('b', true)],
      removedEmployees: [{ employeeId: 'e9', employeeName: 'Gone Person' }],
    })
    expect(recipients).toEqual([
      { employeeId: 'e-b', employeeName: 'Name b', reason: 'changed' },
      { employeeId: 'e9', employeeName: 'Gone Person', reason: 'removed' },
    ])
  })

  it('is empty when a published week has nothing pending', () => {
    expect(publishRecipients({ published: true, assignments: [assignment('a')], removedEmployees: [] })).toEqual([])
  })
})

describe('publishLabel', () => {
  it('says Publish the first time and Publish changes afterwards', () => {
    expect(publishLabel({ published: false })).toBe('Publish')
    expect(publishLabel({ published: true })).toBe('Publish changes')
  })
})
