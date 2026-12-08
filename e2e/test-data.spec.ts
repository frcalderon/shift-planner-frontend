import { expect, test } from '@playwright/test'
import { TestApi } from './support/api'

// Checks the API test-data helpers that the planner flows will rely on.
test.describe('API test-data helpers', () => {
  let api: TestApi

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('creates a store, an employee and an assignment with unique names', async () => {
    const store = await api.createStore()
    const employee = await api.createEmployee()
    const assignment = await api.createAssignment(store.id, employee.id, 2030, 10)

    expect(store.name).toMatch(/^e2e-\d+-\d+-store-\d+$/)
    expect(employee.name).toMatch(/^e2e-\d+-\d+-employee-\d+$/)
    expect(assignment).toMatchObject({ storeId: store.id, employeeId: employee.id })
  })
})
