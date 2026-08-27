import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { RefreshButton } from 'frontend-shared/components/refresh-button.component';
import type { Task } from 'frontend-shared/models/task.model';
import { useState } from 'react';

import { CompanyScheduleCalendar } from '@/components/company/schedule/calendar.component';
import { Spinner } from '@/components/ui/spinner.component';
import { adminTasksBoardColumnsQueryOptions } from '@/queries/admin-tasks-board.queries';
import { companyInternalTasksQueryOptions } from '@/queries/company-internal-task.queries';
import { taskCategoriesQueryOptions } from '@/queries/task-category.queries';
import {
  calendarTasksQueryOptions,
  clientTasksQueryOptions,
} from '@/queries/task.queries';

export const Route = createFileRoute('/_private/company/$companyId/schedule')({
  loader: ({ context, params }) => {
    const today = new Date();
    return Promise.all([
      context.queryClient.ensureQueryData(
        calendarTasksQueryOptions(
          params.companyId,
          today.getFullYear(),
          today.getMonth(),
        ),
      ),
      context.queryClient.ensureQueryData(
        clientTasksQueryOptions(params.companyId),
      ),
      context.queryClient.ensureQueryData(adminTasksBoardColumnsQueryOptions()),
      context.queryClient.ensureQueryData(
        companyInternalTasksQueryOptions(params.companyId),
      ),
      context.queryClient.ensureQueryData(taskCategoriesQueryOptions()),
    ]);
  },
  component: CompanySchedule,
  ssr: false,
});

function CompanySchedule() {
  const { companyId } = Route.useParams();
  const queryClient = useQueryClient();

  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());

  const { data: clientData } = useQuery(clientTasksQueryOptions(companyId));
  const usage = clientData?.usage ?? { used: 0, limit: null, yearMonth: '' };
  const { data: columns = [] } = useQuery(adminTasksBoardColumnsQueryOptions());

  const {
    data: tasks = [],
    isLoading,
    isFetching: isFetchingTasks,
    refetch: refetchTasks,
  } = useQuery({
    ...calendarTasksQueryOptions(companyId, year, month),
    placeholderData: keepPreviousData,
  });
  const {
    data: internalTasks = [],
    isFetching: isFetchingInternalTasks,
    refetch: refetchInternalTasks,
  } = useQuery(companyInternalTasksQueryOptions(companyId));
  const { data: categories = [] } = useQuery(taskCategoriesQueryOptions());

  const addTask = (task: Task) => {
    queryClient.setQueryData(
      calendarTasksQueryOptions(companyId, year, month).queryKey,
      (prev: Task[] | undefined) => (prev ? [...prev, task] : prev),
    );
  };

  const updateTask = (task: Task) => {
    queryClient.setQueryData(
      calendarTasksQueryOptions(companyId, year, month).queryKey,
      (prev: Task[] | undefined) =>
        prev?.map((t) => (t.taskId === task.taskId ? task : t)),
    );
  };

  const prevMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Page header */}
      <div className="shrink-0 border-b border-border px-4 py-4 sm:px-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[18px] font-bold text-text sm:text-[20px]">
              Cronograma
            </h1>
            <p className="mt-0.5 text-[12px] text-text-sub">
              Acompanhe e solicite tarefas para o seu calendário de publicações.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {usage.limit !== null && (
              <div className="hidden flex-col items-end sm:flex">
                <span className="text-[11px] font-bold text-text-sub">
                  {usage.used} / {usage.limit} tarefas este mês
                </span>
                <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-orange transition-all"
                    style={{
                      width: `${Math.min((usage.used / usage.limit) * 100, 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
            <RefreshButton
              onRefresh={() => {
                refetchTasks();
                refetchInternalTasks();
              }}
              isRefreshing={isFetchingTasks || isFetchingInternalTasks}
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner className="text-orange" />
        </div>
      ) : (
        <CompanyScheduleCalendar
          companyId={companyId}
          tasks={tasks}
          internalTasks={internalTasks}
          columns={columns}
          categories={categories}
          year={year}
          month={month}
          onPrevMonth={prevMonth}
          onNextMonth={nextMonth}
          onTaskCreated={addTask}
          onTaskUpdated={updateTask}
        />
      )}
    </div>
  );
}
