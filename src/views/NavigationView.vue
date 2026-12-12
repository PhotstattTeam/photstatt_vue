<script setup lang="ts">
//站点导航页面：分类陈列、检索与快捷跳转
//二期可直接注入后端导航数据源。

import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { UiButton, UiCard, UiEmpty, UiInput, UiPage, UiText, UiTitle } from 'photstatt-ui'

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

//计算激活筛选态与匹配后的分组列表
const isFiltering = computed(() =>
  hasActiveNavigationFilter({
    keyword: searchKeyword.value,
    categoryId: selectedCategoryId.value,
  }),
)

const filteredLinks = computed(() =>
  filterNavigationLinks(
    props.links,
    {
      keyword: searchKeyword.value,
      categoryId: selectedCategoryId.value,
    },
    authStore.systemRole,
  ),
)

const groupedLinks = computed(() => groupNavigationLinks(props.categories, filteredLinks.value))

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
  <UiPage class="nav-page-root">
    <div class="nav-page">
      <header class="nav-header">
        <div class="nav-header__intro">
          <UiText level="meta" tag="p" class="nav-eyebrow">PHOTSTATT / SITE NAVIGATION</UiText>
          <UiTitle level="display" tag="h1" class="nav-title">导航页面</UiTitle>
          <UiText level="support" tag="p" class="nav-subtitle">
            汇总站内功能模块与常用外部资源入口，后续维护可直接在配置文件中增删或修改链接。
          </UiText>
        </div>

        <div class="nav-header__actions">
          <RouterLink class="nav-back ui-type-meta" to="/">← 返回个人计划</RouterLink>
        </div>
      </header>

      <section class="nav-stats" aria-label="导航入口统计">
        <div class="nav-stat">
          <UiText level="meta" tag="span" class="nav-stat__label">全部入口</UiText>
          <span class="ui-type-section nav-stat__value">{{ stats.totalCount }}</span>
        </div>
        <div class="nav-stat">
          <UiText level="meta" tag="span" class="nav-stat__label">站内页面</UiText>
          <span class="ui-type-section nav-stat__value">{{ stats.internalCount }}</span>
        </div>
        <div class="nav-stat">
          <UiText level="meta" tag="span" class="nav-stat__label">外部链接</UiText>
          <span class="ui-type-section nav-stat__value">{{ stats.externalCount }}</span>
        </div>
      </section>

      <UiCard
        v-if="accessibleLinks.length > 0"
        size="small"
        variant="subtle"
        class="nav-filter-card"
      >
        <div class="nav-toolbar" role="search" aria-label="导航链接检索">
          <div class="nav-toolbar__search">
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
            class="nav-toolbar__reset"
            @click="clearFilters"
          >
            清空筛选
          </UiButton>
        </div>

        <div class="nav-categories" role="tablist" aria-label="导航分类筛选">
          <button
            type="button"
            role="tab"
            class="nav-category-btn ui-type-support"
            :class="{ 'nav-category-btn--active': selectedCategoryId === null }"
            :aria-selected="selectedCategoryId === null"
            @click="selectCategory(null)"
          >
            <span>全部</span>
            <span class="nav-category-btn__count ui-type-meta">{{ stats.totalCount }}</span>
          </button>

          <button
            v-for="category in availableCategories"
            :key="category.id"
            type="button"
            role="tab"
            class="nav-category-btn ui-type-support"
            :class="{ 'nav-category-btn--active': selectedCategoryId === category.id }"
            :aria-selected="selectedCategoryId === category.id"
            @click="selectCategory(category.id)"
          >
            <span>{{ category.label }}</span>
            <span class="nav-category-btn__count ui-type-meta">
              {{ categoryCounts[category.id] ?? 0 }}
            </span>
          </button>
        </div>
      </UiCard>

      <UiCard v-if="accessibleLinks.length === 0" title="站点导航清单">
        <UiEmpty description="当前暂无可访问的导航入口，可在导航配置文件中添加链接。" />
      </UiCard>

      <UiCard v-else-if="isSearchEmpty" title="检索结果" :popout="true">
        <StateCharacterCard
          class="nav-search-empty"
          state="not_found"
          image-alt="未找到匹配导航入口"
        >
          <template #actions>
            <UiButton attr-type="button" secondary @click="clearFilters">清空筛选</UiButton>
          </template>
        </StateCharacterCard>
      </UiCard>

      <div v-else class="nav-groups">
        <UiCard
          v-for="group in groupedLinks"
          :key="group.category.id"
          :title="group.category.label"
          class="nav-group-card"
        >
          <template #header-extra>
            <UiText level="meta" tag="span" class="nav-group-meta">
              共 {{ group.links.length }} 项
            </UiText>
          </template>

          <UiText level="support" tag="p" class="nav-group-desc">
            {{ group.category.description }}
          </UiText>

          <div class="nav-card-grid">
            <NavigationLinkCard v-for="item in group.links" :key="item.id" :item="item" />
          </div>
        </UiCard>
      </div>
    </div>
  </UiPage>
</template>

<style scoped>
.nav-page-root {
  max-width: none;
  margin: 0;
  padding: 0;
}

.nav-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-6);
  width: min(64rem, 100%);
  margin: 0 auto;
  padding: var(--ui-space-6) var(--ui-space-5) var(--ui-space-8);
}

.nav-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ui-space-4);
}

.nav-header__intro {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  min-width: 0;
}

.nav-eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.nav-title {
  margin: 0;
}

.nav-subtitle {
  margin: 0;
  color: var(--ui-color-muted);
}

.nav-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
}

.nav-back {
  display: inline-flex;
  align-items: center;
  padding: var(--ui-space-2) var(--ui-space-3);
  color: var(--ui-color-accent);
  text-decoration: none;
  border: var(--ui-border-width) solid var(--ui-color-line);
  background: var(--ui-surface-subtle);
  transition:
    border-color var(--ui-motion-base) var(--ui-ease-standard),
    background-color var(--ui-motion-base) var(--ui-ease-standard);
}

.nav-back:hover,
.nav-back:focus-visible {
  border-color: var(--ui-color-accent);
  background: var(--ui-surface-hover);
  text-decoration: underline;
}

.nav-back:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.nav-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-space-3);
}

.nav-stat {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-1);
  padding: var(--ui-space-4);
  background: var(--ui-surface-panel);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

.nav-stat__label {
  color: var(--ui-color-muted);
}

.nav-stat__value {
  color: var(--ui-color-text-on-light);
}

.nav-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
}

.nav-toolbar__search {
  flex: 1 1 16rem;
  min-width: 0;
}

.nav-toolbar__reset {
  flex: none;
}

.nav-categories {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-2);
  margin-top: var(--ui-space-4);
  padding-top: var(--ui-space-3);
  border-top: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.nav-category-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--ui-space-2);
  padding: var(--ui-space-2) var(--ui-space-3);
  color: var(--ui-color-muted-strong);
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
  cursor: pointer;
  transition:
    color var(--ui-motion-fast) var(--ui-ease-standard),
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.nav-category-btn:hover {
  color: var(--ui-color-text-on-light);
  border-color: var(--ui-color-line-strong);
  background: var(--ui-surface-hover);
}

.nav-category-btn--active {
  color: var(--ui-color-text-on-light);
  border-color: var(--ui-color-accent);
  background: color-mix(in srgb, var(--ui-color-accent) 12%, var(--ui-color-paper));
}

:global([data-ui-theme='dark']) .nav-category-btn--active {
  background: color-mix(in srgb, var(--ui-color-accent) 20%, var(--ui-color-paper));
}

.nav-category-btn:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.nav-category-btn__count {
  color: var(--ui-color-muted);
}

.nav-category-btn--active .nav-category-btn__count {
  color: var(--ui-color-accent);
}

.nav-groups {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-5);
}

.nav-group-meta {
  color: var(--ui-color-muted);
}

.nav-group-desc {
  margin: 0 0 var(--ui-space-4);
  color: var(--ui-color-muted);
}

.nav-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
  gap: var(--ui-space-4);
}

.nav-search-empty {
  margin-top: var(--ui-space-2);
}

@media (max-width: 640px) {
  .nav-page {
    padding: var(--ui-space-5) var(--ui-space-4) var(--ui-space-7);
  }

  .nav-stats {
    grid-template-columns: 1fr;
  }

  .nav-toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .nav-toolbar__search,
  .nav-toolbar__reset {
    flex: none;
    width: 100%;
  }

  .nav-card-grid {
    grid-template-columns: 1fr;
  }
}
</style>
