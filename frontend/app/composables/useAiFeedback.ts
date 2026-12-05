import { toast } from 'vue-sonner'
import { i18n } from './i18n'
import { taskAPI } from './useApi'
import { mapError } from './useToast'

export function startAiFeedback(action: string, params: Record<string, string | number> = {}) {
  const t = i18n.global.t
  const label = t('aiFeedback.actions.' + action, params)
  const title = (state: string) => t('aiFeedback.' + state, { action: label })
  const id = toast.loading(title('running'))
  return {
    success: () => toast.success(title('success'), { id, duration: 4500 }),
    failure: (error?: unknown, detail?: string) => toast.error(title('failure'), {
      id, duration: 9000, description: detail || (error ? mapError(error) : undefined),
    }),
    warning: () => toast.warning(title('unknown'), { id, duration: 9000, description: t('aiFeedback.checkTasks') }),
    cancelled: () => toast.info(title('cancelled'), { id, duration: 4500 }),
    dismiss: () => toast.dismiss(id),
  }
}

export async function waitForAiTask(id: number) {
  if (!id) return
  for (let attempt = 0; attempt < 120; attempt++) {
    const task = await taskAPI.get(id).catch(() => undefined)
    if (task?.status === 'completed' || task?.status === 'failed' || task?.status === 'cancelled') return task
    await new Promise(resolve => setTimeout(resolve, 4000))
  }
}

export function reportAiTask(task: Awaited<ReturnType<typeof waitForAiTask>>, feedback: ReturnType<typeof startAiFeedback>) {
  if (task?.status === 'completed') feedback.success()
  else if (task?.status === 'failed') feedback.failure(task.error_msg || task.errorMsg)
  else if (task?.status === 'cancelled') feedback.cancelled()
  else feedback.warning()
}
