//全局外观主题状态管理：三态切换与持久化
//二期对接云端偏好时在此替换读写，组件不动

import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  DEFAULT_THEME_MODE,
  isThemeMode,
  readThemeMode,
  writeThemeMode,
  type ThemeMode,
} from '@/utils/theme'

//支持测试注入自定义 Storage 的依赖配置
export interface ThemeStoreDependencies {
  storage?: Storage
}

//主题 Store 工厂：隔离状态并支持注入
export function createThemeStore(storeId = 'theme', deps: ThemeStoreDependencies = {}) {
  return defineStore(storeId, () => {
    //初始化时读取本地偏好，缺失或损坏回退系统
    const mode = ref<ThemeMode>(readThemeMode(deps.storage))

    //切换主题模式并尝试持久化到本地
    function setTheme(nextMode: ThemeMode): boolean {
      const safeMode = isThemeMode(nextMode) ? nextMode : DEFAULT_THEME_MODE
      mode.value = safeMode
      return writeThemeMode(safeMode, deps.storage)
    }
    //即使隐私模式写入失败，仍先更新内存状态保证当次切换生效

    //从本地存储重新同步主题偏好
    function restoreTheme(): ThemeMode {
      mode.value = readThemeMode(deps.storage)
      return mode.value
    }

    return {
      mode,
      setTheme,
      restoreTheme,
    }
  })
}

//导出默认主题 Store 实例供壳层与控件调用
export const useThemeStore = createThemeStore()
