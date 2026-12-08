import { createBrowserRouter, type RouteObject } from 'react-router'
import { EmployeeDetailPage } from '../features/employees/EmployeeDetailPage'
import { EmployeesPage } from '../features/employees/EmployeesListPage'
import { WeekPlannerPage } from '../features/planner/WeekPlannerPage'
import { StoreDefaultHoursPage } from '../features/schedule/StoreDefaultHoursPage'
import { StoreDetailPage } from '../features/stores/StoreDetailPage'
import { StoresPage } from '../features/stores/StoresListPage'
import { ManagersPage, RoleGate, StoreAccessGate } from './access'
import { HomeRedirect, NotFoundPage } from './screens'

export const routes: RouteObject[] = [
  {
    element: <RoleGate />,
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: 'stores', element: <StoresPage /> },
      {
        path: 'stores/:storeId',
        element: <StoreAccessGate />,
        children: [
          { index: true, element: <StoreDetailPage /> },
          { path: 'hours', element: <StoreDefaultHoursPage /> },
        ],
      },
      { path: 'stores/:storeId/weeks/:year/:week', element: <WeekPlannerPage /> },
      { path: 'employees', element: <EmployeesPage /> },
      { path: 'employees/:employeeId', element: <EmployeeDetailPage /> },
      { path: 'managers', element: <ManagersPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const createAppRouter = () => createBrowserRouter(routes)
