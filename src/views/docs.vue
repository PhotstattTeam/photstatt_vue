<script setup lang="ts">
//帮助文档中心：目录、列表、阅读与权限校验
//二期接入后端文档接口时仅替换默认仓储。

import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  UiBreadcrumb,
  UiButton,
  UiEmpty,
  UiPage,
  UiSpin,
  UiText,
  UiTitle,
  type BreadcrumbItemOption,
} from 'photstatt-ui'

import AccountMenu from '@/components/common/AccountMenu.vue'
import StateCharacterCard from '@/components/common/StateCharacterCard.vue'
import ThemeSwitcher from '@/components/common/ThemeSwitcher.vue'
import DocArticleReader from '@/components/docs/DocArticleReader.vue'
import DocCard from '@/components/docs/DocCard.vue'
import DocSidebar from '@/components/docs/DocSidebar.vue'
import DocToc from '@/components/docs/DocToc.vue'
import { DocsRepositoryError, type DocsRepository } from '@/repositories/docs-repository'
import { DOC_ASSETS, localDocsRepository } from '@/repositories/local-docs-repository'
import { useAuthStore } from '@/stores/auth'
import type { DocArticle, DocCategory, DocCategoryId } from '@/types/Docs'
import {
  filterDocArticlesByCategory,
  getAdjacentDocArticles,
  isDocCategoryId,
} from '@/utils/docs'
import { renderMarkdownWithToc, type RenderedMarkdownResult } from '@/utils/markdown'

//显式声明多词组件名以满足 lint 约束
defineOptions({
  name: 'DocsPage',
})

//支持测试或二期注入自定义文档仓储与图片资源映射
const props = withDefaults(
  defineProps<{
    repository?: DocsRepository
    assets?: Readonly<Record<string, string>>
  }>(),
  {
    repository: () => localDocsRepository,
    assets: undefined,
  },
)

//初始化路由与认证状态
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

//维护文档分类、文章列表与访问校验状态
const categories = ref<DocCategory[]>([])
const articles = ref<DocArticle[]>([])
const loading = ref(true)
const loadError = ref('')
const accessDenied = ref(false)
const accessDeniedMessage = ref('')
const checkingAccess = ref(false)
const expandedCategories = ref<DocCategoryId[]>([])
let accessCheckSeq = 0
//accessCheckSeq 用于作废过期的异步权限探查，避免切页后状态错乱

//解析路由文章标识与分类
const activeSlug = computed(() =>
  typeof route.params.slug === 'string' ? route.params.slug.trim() : '',
)

const activeCategoryId = computed<DocCategoryId | null>(() => {
  const raw = Array.isArray(route.query.category) ? route.query.category[0] : route.query.category
  return isDocCategoryId(raw) ? raw : null
})

//建立分类标识到分类元信息的快速映射
const categoryMap = computed<Record<string, DocCategory>>(() => {
  const map: Record<string, DocCategory> = {}
  for (const category of categories.value) {
    map[category.id] = category
  }
  return map
})

//计算当前打开的文档实体、预渲染结果与相邻篇信息
const activeArticle = computed<DocArticle | null>(() => {
  if (!activeSlug.value) return null
  return articles.value.find((item) => item.slug === activeSlug.value) ?? null
})

const renderedArticle = computed<RenderedMarkdownResult>(() => {
  if (!activeArticle.value) {
    return { html: '', headings: [] }
  }
  return renderMarkdownWithToc(activeArticle.value.content, {
    sourcePath: activeArticle.value.sourcePath,
    assets: props.assets ?? DOC_ASSETS,
  })
})

const showToc = computed(
  () =>
    !loading.value &&
    !loadError.value &&
    Boolean(activeSlug.value && activeArticle.value) &&
    renderedArticle.value.headings.length > 0,
)

const adjacentArticles = computed(() =>
  activeArticle.value
    ? getAdjacentDocArticles(articles.value, activeArticle.value.slug)
    : { prev: null, next: null },
)

//派生当前展示的文档卡片列表与头部文案
const visibleArticles = computed(() =>
  filterDocArticlesByCategory(articles.value, activeCategoryId.value),
)

const activeCategory = computed<DocCategory | null>(() =>
  activeCategoryId.value ? (categoryMap.value[activeCategoryId.value] ?? null) : null,
)

const listHeading = computed(() => activeCategory.value?.label ?? '帮助文档')
const listDescription = computed(
  () => activeCategory.value?.description ?? '查阅 Photstatt 常用功能的操作步骤与使用说明。',
)

//按当前层级构建顶部面包屑路径
const breadcrumbItems = computed<BreadcrumbItemOption[]>(() => {
  const items: BreadcrumbItemOption[] = [
    { key: 'home', label: '主页', href: '/' },
    { key: 'docs', label: '帮助文档', href: '/docs' },
  ]

  if (activeArticle.value) {
    const category = categoryMap.value[activeArticle.value.categoryId]
    if (category) {
      items.push({
        key: `cat-${category.id}`,
        label: category.label,
        href: `/docs?category=${category.id}`,
      })
    }
    items.push({
      key: `doc-${activeArticle.value.slug}`,
      label: activeArticle.value.title,
    })
    return items
  }

  if (activeSlug.value && !loading.value) {
    items.push({
      key: accessDenied.value ? 'access-denied' : 'not-found',
      label: accessDenied.value ? '暂无访问权限' : '文档不存在',
    })
    return items
  }

  if (activeCategory.value) {
    items.push({
      key: `cat-${activeCategory.value.id}`,
      label: activeCategory.value.label,
    })
  }

  return items
})

//确保目标分类在左侧目录树中处于展开态
function ensureCategoryExpanded(categoryId: DocCategoryId): void {
  if (!expandedCategories.value.includes(categoryId)) {
    expandedCategories.value = [...expandedCategories.value, categoryId]
  }
}

//核验未命中可见列表的 slug 是无权访问还是不存在
async function verifyHiddenSlugAccess(): Promise<void> {
  const seq = ++accessCheckSeq
  accessDenied.value = false
  accessDeniedMessage.value = ''

  if (!activeSlug.value || activeArticle.value || loadError.value) {
    checkingAccess.value = false
    return
  }

  checkingAccess.value = true
  try {
    await props.repository.getArticleBySlug(activeSlug.value, {
      role: authStore.systemRole,
    })
  } catch (error) {
    if (seq !== accessCheckSeq) return
    if (error instanceof DocsRepositoryError && error.code === 'FORBIDDEN') {
      accessDenied.value = true
      accessDeniedMessage.value = error.message.trim()
    }
  } finally {
    if (seq === accessCheckSeq) {
      checkingAccess.value = false
    }
  }
}
//优先展示仓储返回的具体拒绝原因，空串时回退页面默认文案

//从文档仓储按当前用户角色加载分类与可见文章
async function loadDocs(): Promise<void> {
  loading.value = true
  loadError.value = ''
  accessDenied.value = false
  accessDeniedMessage.value = ''
  try {
    const [nextCategories, nextArticles] = await Promise.all([
      props.repository.listCategories(),
      props.repository.listArticles({ role: authStore.systemRole }),
    ])
    categories.value = nextCategories
    articles.value = nextArticles

    if (activeArticle.value) {
      ensureCategoryExpanded(activeArticle.value.categoryId)
    } else if (activeCategoryId.value) {
      ensureCategoryExpanded(activeCategoryId.value)
    }

    await verifyHiddenSlugAccess()
  } catch (error) {
    loadError.value =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : '加载帮助文档失败，请稍后重试X_X'
  } finally {
    loading.value = false
  }
}

//根据分类标识获取对应中文名称
function getCategoryLabel(categoryId: DocCategoryId): string {
  return categoryMap.value[categoryId]?.label ?? categoryId
}

//点击“帮助文档”根项回到全部文档卡片视图
function handleSelectRoot(): void {
  void router.push('/docs')
}

//切换分类筛选与文件夹折叠
function handleSelectCategory(categoryId: DocCategoryId): void {
  const isSameListCategory = !activeSlug.value && activeCategoryId.value === categoryId
  if (isSameListCategory) {
    expandedCategories.value = expandedCategories.value.includes(categoryId)
      ? expandedCategories.value.filter((item) => item !== categoryId)
      : [...expandedCategories.value, categoryId]
    return
  }

  ensureCategoryExpanded(categoryId)
  void router.push({ path: '/docs', query: { category: categoryId } })
}
//避免处于文章详情页点击分类时无法返回卡片区，始终同步展开并跳转筛选列表

//从正文阅读态返回对应分类或全部文档列表
function handleBackToList(): void {
  if (activeArticle.value) {
    void router.push({ path: '/docs', query: { category: activeArticle.value.categoryId } })
    return
  }
  void router.push('/docs')
}

//随路由变化自动展开目录并复核访问权限
watch([activeArticle, activeCategoryId, activeSlug], ([article, categoryId]) => {
  if (article) {
    ensureCategoryExpanded(article.categoryId)
  } else if (categoryId) {
    ensureCategoryExpanded(categoryId)
  }
  void verifyHiddenSlugAccess()
})

//系统角色切换时重新拉取可见文档列表
watch(
  () => authStore.systemRole,
  () => {
    void loadDocs()
  },
)

//挂载后拉取文档列表
onMounted(() => {
  void loadDocs()
})
</script>

<template>
  <UiPage class="docs-page-root">
    <div class="docs-page" :class="{ 'docs-page--with-toc': showToc }">
      <header class="docs-topbar">
        <div class="docs-topbar__left">
          <UiBreadcrumb :items="breadcrumbItems" separator=">">
            <template #item="{ item, last }">
              <RouterLink
                v-if="!last && item.href"
                :to="item.href"
                class="docs-breadcrumb__link ui-type-support"
              >
                {{ item.label }}
              </RouterLink>
              <span v-else class="docs-breadcrumb__current ui-type-support">
                {{ item.label }}
              </span>
            </template>
          </UiBreadcrumb>
        </div>

        <div class="docs-topbar__right">
          <RouterLink to="/" class="docs-topbar__back ui-type-support"> 返回应用 </RouterLink>
          <ThemeSwitcher />
          <AccountMenu compact />
        </div>
      </header>

      <div class="docs-workspace" :class="{ 'docs-workspace--with-toc': showToc }">
        <DocSidebar
          :categories="categories"
          :articles="articles"
          :active-category-id="activeCategoryId"
          :active-slug="activeSlug"
          :expanded-categories="expandedCategories"
          @select-root="handleSelectRoot"
          @select-category="handleSelectCategory"
        />

        <section class="docs-content" aria-label="帮助文档内容区">
          <UiSpin :show="loading">
            <div v-if="loadError" class="docs-error-panel">
              <StateCharacterCard
                state="internal_server_error"
                eyebrow="LOAD ERROR"
                title="文档加载失败QAQ"
                :description="loadError"
              >
                <template #actions>
                  <UiButton attr-type="button" type="primary" @click="loadDocs">
                    重新加载
                  </UiButton>
                </template>
              </StateCharacterCard>
            </div>

            <Transition v-else name="docs-pane" mode="out-in">
              <div v-if="activeSlug && activeArticle" :key="`doc-${activeArticle.slug}`">
                <DocArticleReader
                  :article="activeArticle"
                  :category-label="getCategoryLabel(activeArticle.categoryId)"
                  :adjacent="adjacentArticles"
                  :rendered-html="renderedArticle.html"
                  :assets="props.assets"
                  @back="handleBackToList"
                />
              </div>

              <div
                v-else-if="activeSlug && !loading && !checkingAccess && accessDenied"
                key="doc-access-denied"
                class="docs-access-denied"
              >
                <StateCharacterCard
                  state="illegal_action"
                  eyebrow="403 / ACCESS DENIED"
                  title="暂无访问权限呢喵"
                  :description="
                    accessDeniedMessage ||
                    '该文档仅限管理员查看，如果你认为自己需要访问，请联系管理员。'
                  "
                >
                  <template #actions>
                    <UiButton attr-type="button" type="primary" @click="handleSelectRoot">
                      返回帮助文档
                    </UiButton>
                  </template>
                </StateCharacterCard>
              </div>

              <div
                v-else-if="activeSlug && !loading && !checkingAccess"
                key="doc-not-found"
                class="docs-not-found"
              >
                <StateCharacterCard
                  state="not_found"
                  eyebrow="404 / NOT FOUND"
                  title="未找到该文档>_<"
                  description="貌似并没有与之相匹配的项目呢，请返回帮助文档目录继续查阅=_="
                >
                  <template #actions>
                    <UiButton attr-type="button" type="primary" @click="handleSelectRoot">
                      返回帮助文档
                    </UiButton>
                  </template>
                </StateCharacterCard>
              </div>

              <div v-else :key="`list-${activeCategoryId ?? 'all'}`" class="docs-list-view">
                <header class="docs-list-header">
                  <div class="docs-list-header__intro">
                    <UiText level="meta" tag="p" class="docs-list-header__eyebrow">
                      PHOTSTATT / DOCUMENTATION
                    </UiText>
                    <UiTitle level="page" tag="h1" class="docs-list-header__title">
                      {{ listHeading }}
                    </UiTitle>
                    <UiText level="support" tag="p" class="docs-list-header__desc">
                      {{ listDescription }}
                    </UiText>
                  </div>

                  <UiText level="meta" tag="p" class="docs-list-header__count">
                    共 {{ visibleArticles.length }} 篇文档
                  </UiText>
                </header>

                <div v-if="visibleArticles.length > 0" class="docs-card-grid">
                  <DocCard
                    v-for="article in visibleArticles"
                    :key="article.slug"
                    :article="article"
                    :category-label="getCategoryLabel(article.categoryId)"
                  />
                </div>

                <div v-else class="docs-empty-panel">
                  <UiEmpty
                    :description="
                      activeCategoryId ? '当前分类下暂无可查阅的文档' : '当前暂无可查阅的帮助文档'
                    "
                  >
                    <template v-if="activeCategoryId" #extra>
                      <UiButton attr-type="button" secondary @click="handleSelectRoot">
                        查看全部文档
                      </UiButton>
                    </template>
                  </UiEmpty>
                </div>
              </div>
            </Transition>
          </UiSpin>
        </section>

        <DocToc v-if="showToc" :headings="renderedArticle.headings" />
      </div>
    </div>
  </UiPage>
</template>

<style scoped>
.docs-page-root {
  max-width: none;
  margin: 0;
  padding: 0;
}

.docs-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-5);
  width: min(76rem, 100%);
  margin: 0 auto;
  padding: var(--ui-space-5) var(--ui-space-5) var(--ui-space-8);
}

.docs-page--with-toc {
  width: min(90rem, 100%);
}

.docs-topbar {
  position: sticky;
  top: 0;
  z-index: var(--ui-z-header);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ui-space-3) var(--ui-space-4);
  padding: var(--ui-space-3) var(--ui-space-4);
  background: color-mix(in srgb, var(--ui-surface-canvas) 92%, transparent);
  backdrop-filter: blur(8px);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

.docs-topbar__left {
  min-width: 0;
  flex: 1 1 16rem;
}

.docs-breadcrumb__link {
  color: var(--ui-color-muted-strong);
  text-decoration: none;
  transition: color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-breadcrumb__link:hover,
.docs-breadcrumb__link:focus-visible {
  color: var(--ui-color-accent);
  text-decoration: underline;
}

.docs-breadcrumb__current {
  color: var(--ui-color-text-on-light);
  font-weight: 600;
}

.docs-topbar__right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--ui-space-3);
}

.docs-topbar__back {
  display: inline-flex;
  align-items: center;
  padding: var(--ui-space-1) var(--ui-space-3);
  color: var(--ui-color-accent);
  text-decoration: none;
  background: var(--ui-surface-subtle);
  border: var(--ui-border-width) solid var(--ui-color-line);
  transition:
    border-color var(--ui-motion-fast) var(--ui-ease-standard),
    background-color var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-topbar__back:hover,
.docs-topbar__back:focus-visible {
  border-color: var(--ui-color-accent);
  background: var(--ui-surface-hover);
}

.docs-topbar__back:focus-visible,
.docs-breadcrumb__link:focus-visible {
  outline: var(--ui-focus-ring-width) solid var(--ui-focus-ring);
  outline-offset: var(--ui-focus-ring-offset);
}

.docs-workspace {
  display: grid;
  grid-template-columns: 16.5rem minmax(0, 1fr);
  gap: var(--ui-space-6);
  align-items: start;
}

.docs-workspace--with-toc {
  grid-template-columns: 16rem minmax(0, 1fr) 15.5rem;
}

.docs-content {
  min-width: 0;
}

.docs-list-view {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-5);
}

.docs-list-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--ui-space-3);
  padding-bottom: var(--ui-space-4);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line);
}

.docs-list-header__intro {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-2);
  min-width: 0;
}

.docs-list-header__eyebrow {
  margin: 0;
  color: var(--ui-color-accent);
}

.docs-list-header__title {
  margin: 0;
}

.docs-list-header__desc,
.docs-list-header__count {
  margin: 0;
  color: var(--ui-color-muted);
}

.docs-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17.5rem, 1fr));
  gap: var(--ui-space-5);
}

.docs-empty-panel {
  padding: var(--ui-space-7) var(--ui-space-4);
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

.docs-not-found,
.docs-access-denied,
.docs-error-panel {
  background: var(--ui-color-paper);
}

.docs-pane-enter-active,
.docs-pane-leave-active {
  transition:
    opacity var(--ui-motion-fast) var(--ui-ease-standard),
    transform var(--ui-motion-fast) var(--ui-ease-standard);
}

.docs-pane-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.docs-pane-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 1120px) {
  .docs-workspace--with-toc {
    grid-template-columns: 16rem minmax(0, 1fr);
  }

  .docs-workspace--with-toc :deep(.docs-toc) {
    display: none;
  }
}

@media (max-width: 960px) {
  .docs-workspace,
  .docs-workspace--with-toc {
    grid-template-columns: 14.5rem minmax(0, 1fr);
    gap: var(--ui-space-4);
  }
}

@media (max-width: 768px) {
  .docs-page {
    padding: var(--ui-space-4) var(--ui-space-4) var(--ui-space-7);
  }

  .docs-topbar {
    position: static;
  }

  .docs-workspace,
  .docs-workspace--with-toc {
    grid-template-columns: 1fr;
    gap: var(--ui-space-4);
  }

  .docs-card-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .docs-pane-enter-active,
  .docs-pane-leave-active {
    transition-duration: 1ms;
  }
}
</style>
