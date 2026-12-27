//个人工作日历与个人甘特图共享的周期视图导航 Composable
//统一管理月/周/日模式切换、锚点翻页、回到今天与标题格式化，消除两视图重复样板。

import { computed, ref } from 'vue'

import {
  formatScheduleHeading,
  shiftScheduleAnchor,
  type ScheduleViewMode,
} from '@/utils/plan-schedule-layout'
import { getLocalDayStart } from '@/utils/time'

export interface UseScheduleNavigationOptions {
  initialMode: ScheduleViewMode
  getNow: () => number
}

export function useScheduleNavigation(options: UseScheduleNavigationOptions) {
  const mode = ref<ScheduleViewMode>(options.initialMode)
  const anchor = ref<number>(getLocalDayStart(options.getNow()))

  const heading = computed(() => formatScheduleHeading(anchor.value, mode.value))

  function handleModeChange(value: string | number | boolean): void {
    if (value === 'month' || value === 'week' || value === 'day') {
      mode.value = value
    }
  }

  function goPrev(): void {
    anchor.value = shiftScheduleAnchor(anchor.value, mode.value, -1)
  }

  function goNext(): void {
    anchor.value = shiftScheduleAnchor(anchor.value, mode.value, 1)
  }

  function goToday(): void {
    anchor.value = getLocalDayStart(options.getNow())
  }

  return {
    mode,
    anchor,
    heading,
    handleModeChange,
    goPrev,
    goNext,
    goToday,
  }
}
