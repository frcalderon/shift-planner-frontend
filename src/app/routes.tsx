import { createBrowserRouter, type RouteObject } from 'react-router'
import { StoreDetailPage } from '../features/stores/StoreDetailPage'
import { StoresPage } from '../features/stores/StoresListPage'
import { AppShell } from './AppShell'
import {
  EmployeeDetailPage,
  EmployeesPage,
  HomeRedirect,
  NotFoundPage,
  StoreHoursPage,
  WeekPlannerPage,
} from './screens'

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: 'stores', element: <StoresPage /> },
      { path: 'stores/:storeId', element: <StoreDetailPage /> },
      { path: 'stores/:storeId/hours', element: <StoreHoursPage /> },
      { path: 'stores/:storeId/weeks/:year/:week', element: <WeekPlannerPage /> },
      { path: 'employees', element: <EmployeesPage /> },
      { path: 'employees/:employeeId', element: <EmployeeDetailPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const createAppRouter = () => createBrowserRouter(routes)
