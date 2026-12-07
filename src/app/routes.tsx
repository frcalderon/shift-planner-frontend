import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from './AppShell'
import {
  EmployeeDetailPage,
  EmployeesPage,
  HomeRedirect,
  NotFoundPage,
  StoreDetailPage,
  StoresPage,
  WeekPlannerPage,
} from './screens'

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: 'stores', element: <StoresPage /> },
      { path: 'stores/:storeId', element: <StoreDetailPage /> },
      { path: 'stores/:storeId/weeks/:year/:week', element: <WeekPlannerPage /> },
      { path: 'employees', element: <EmployeesPage /> },
      { path: 'employees/:employeeId', element: <EmployeeDetailPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const createAppRouter = () => createBrowserRouter(routes)
