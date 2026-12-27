<script setup lang="ts">
//站点导航页面：分类陈列、检索与快捷跳转
//二期可直接注入后端导航数据源。

import { computed, ref, watch } from 'vue'
import { UiButton, UiCard, UiEmpty, UiInput, UiStatistic, UiText } from 'photstatt-ui'

import AppPage from '@/components/common/AppPage.vue'
import StateCharacterCard from '@/components/common/StateCharacterCard.vue'
import NavigationLinkCard from '@/components/navigation/NavigationLinkCard.vue'
import { NAVIGATION_CATEGORIES, NAVIGATION_LINKS } from '@/content/navigation/links'
import { useAuthStore } from '@/stores/auth'
import type { NavigationCategory, NavigationLinkItem } from '@/types/Navigation'
import {
  canAccessNavigationLink,
  filterNavigationLinks,
  getNavigationStats,
  groupNavigationLinks,
  hasActiveNavigationFilter,
  sortNavigationCategories,
} from '@/utils/navigation'

//支持外部或测试注入自定义导航分类与链接
const props = withDefaults(
  defineProps<{
    categories?: readonly NavigationCategory[]
    links?: readonly NavigationLinkItem[]
  }>(),
  {
    categories: () => NAVIGATION_CATEGORIES,
    links: () => NAVIGATION_LINKS,
  },
)
//默认读取集中配置文件，无需传参即可直接使用，单测时可直接注入轻量夹具

//初始化认证状态与筛选条件
const authStore = useAuthStore()
const searchKeyword = ref('')
const selectedCategoryId = ref<string | null>(null)

//计算当前角色可见的全部导航链接与统计
const accessibleLinks = computed(() =>
  props.links.filter((item) => canAccessNavigationLink(item, authStore.systemRole)),
)
const stats = computed(() => getNavigationStats(accessibleLinks.value))

//计算包含可见链接的有序分类及各项数量
const categoryCounts = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = {}
  for (const item of accessibleLinks.value) {
    counts[item.categoryId] = (counts[item.categoryId] ?? 0) + 1
  }
  return counts
})

const availableCategories = computed(() =>
  sortNavigationCategories(props.categories).filter(
    (category) => (categoryCounts.value[category.id] ?? 0) > 0,
  ),
)
//自动隐藏当前角色下无可见链接的分类标签，避免出现空白筛选按钮

//当前选中分类因切号或数据变更消失时自动重置，避免页面停留在无效分类筛选态
watch(availableCategories, (categories) => {
  if (selectedCategoryId.value === null) return
  if (!categories.some((category) => category.id === selectedCategoryId.value)) {
    selectedCategoryId.value = null
  }
})

watch(
  () => authStore.currentEmail,
  (nextEmail, prevEmail) => {
    if (nextEmail !== prevEmail) {
      clearFilters()
    }
  },
)

const categoryFilterOptions = computed(() => [
  { id: null as string | null, label: '全部', count: stats.value.totalCount },
  ...availableCategories.value.map((category) => ({
    id: category.id as string | null,
    label: category.label,
    count: categoryCounts.value[category.id] ?? 0,
  })),
])

//计算激活筛选态与匹配后的分组列表（复用 accessibleLinks 与已排序结果，避免重复过滤排序）
const isFiltering = computed(() =>
  hasActiveNavigationFilter({
    keyword: searchKeyword.value,
    categoryId: selectedCategoryId.value,
  }),
)

const filteredLinks = computed(() =>
  filterNavigationLinks(
    accessibleLinks.value,
    {
      keyword: searchKeyword.value,
      categoryId: selectedCategoryId.value,
    },
    authStore.systemRole,
  ),
)

const groupedLinks = computed(() =>
  groupNavigationLinks(availableCategories.value, filteredLinks.value, {
    linksAlreadySorted: true,
    categoriesAlreadySorted: true,
  }),
)

const isSearchEmpty = computed(
  () => accessibleLinks.value.length > 0 && filteredLinks.value.length === 0,
)

//切换分类筛选标签
function selectCategory(categoryId: string | null): void {
  selectedCategoryId.value = categoryId
}

//清空关键词与分类筛选条件
function clearFilters(): void {
  searchKeyword.value = ''
  selectedCategoryId.value = null
}
</script>

<template>
  <AppPage
    eyebrow="PHOTSTATT / SITE NAVIGATION"
    title="导航页面"
    description="汇总站内功能模块与常用外部资源入口，后续维护可直接在配置文件中增删或修改链接。"
    back-to="/"
  >
    <section
      class="grid gap-3 max-[640px]:grid-cols-1"
      :class="stats.placeholderCount > 0 ? 'grid-cols-4 max-[900px]:grid-cols-2' : 'grid-cols-3'"
      aria-label="导航入口统计"
    >
      <div class="rounded-ui border border-line bg-panel p-4">
        <UiStatistic label="全部入口" :value="stats.totalCount" size="small" />
      </div>
      <div class="rounded-ui border border-line bg-panel p-4">
        <UiStatistic label="站内页面" :value="stats.internalCount" size="small" />
      </div>
      <div class="rounded-ui border border-line bg-panel p-4">
        <UiStatistic label="外部链接" :value="stats.externalCount" size="small" />
      </div>
      <div
        v-if="stats.placeholderCount > 0"
        class="rounded-ui border border-line bg-panel p-4"
      >
        <UiStatistic label="筹备中" :value="stats.placeholderCount" size="small" />
      </div>
    </section>

      <UiCard
        v-if="accessibleLinks.length > 0"
        size="small"
        variant="subtle"
        class="nav-filter-card"
      >
        <div
          class="flex flex-wrap items-center gap-3 max-[640px]:flex-col max-[640px]:items-stretch"
          role="search"
          aria-label="导航链接检索"
        >
          <div class="min-w-0 flex-[1_1_16rem] max-[640px]:w-full max-[640px]:flex-none">
            <UiInput
              v-model="searchKeyword"
              type="search"
              clearable
              placeholder="按名称、简介或关键词检索导航..."
              :input-props="{ 'aria-label': '按名称、简介或关键词检索导航' }"
            />
          </div>

          <UiButton
            v-if="isFiltering"
            attr-type="button"
            secondary
            class="flex-none max-[640px]:w-full"
            @click="clearFilters"
          >
            清空筛选
          </UiButton>
        </div>

        <div
          class="mt-4 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3"
          role="group"
          aria-label="导航分类筛选"
        >
          <button
            v-for="option in categoryFilterOptions"
            :key="option.id ?? '__all__'"
            type="button"
            class="ui-type-support inline-flex cursor-pointer items-center gap-2 rounded-ui border border-line bg-paper px-3 py-2 text-muted-strong transition-[color,border-color,background-color] duration-120 hover:border-line-strong hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            :class="{
              'nav-category-btn--active border-accent! text-ink!': selectedCategoryId === option.id,
            }"
            :aria-pressed="selectedCategoryId === option.id"
            @click="selectCategory(option.id)"
          >
            <span>{{ option.label }}</span>
            <span
              class="ui-type-meta"
              :class="selectedCategoryId === option.id ? 'text-accent' : 'text-muted'"
            >
              {{ option.count }}
            </span>
          </button>
        </div>
      </UiCard>

      <UiCard v-if="accessibleLinks.length === 0" title="站点导航清单">
        <UiEmpty description="当前暂无可访问的导航入口，可在导航配置文件中添加链接。" />
      </UiCard>

      <UiCard v-else-if="isSearchEmpty" title="检索结果" :popout="true">
        <StateCharacterCard
          class="nav-search-empty mt-2"
          state="not_found"
          image-alt="未找到匹配导航入口"
        >
          <template #actions>
            <UiButton attr-type="button" secondary @click="clearFilters">清空筛选</UiButton>
          </template>
        </StateCharacterCard>
      </UiCard>

      <div v-else class="nav-groups flex flex-col gap-5">
        <UiCard
          v-for="group in groupedLinks"
          :key="group.category.id"
          :title="group.category.label"
        >
          <template #header-extra>
            <UiText level="meta" tag="span" class="text-muted!">
              共 {{ group.links.length }} 项
            </UiText>
          </template>

          <UiText level="support" tag="p" class="mt-0 mb-4 text-muted!">
            {{ group.category.description }}
          </UiText>

          <div
            class="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-4 max-[640px]:grid-cols-1"
          >
            <NavigationLinkCard v-for="item in group.links" :key="item.id" :item="item" />
          </div>
        </UiCard>
      </div>
  </AppPage>
</template>

<style scoped>
.nav-category-btn--active {
  background: color-mix(in srgb, var(--ui-color-accent) 12%, var(--ui-color-paper));
}

:global([data-ui-theme='dark']) .nav-category-btn--active {
  background: color-mix(in srgb, var(--ui-color-accent) 20%, var(--ui-color-paper));
}
</style>
