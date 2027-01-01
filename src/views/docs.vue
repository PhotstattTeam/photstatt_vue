<script setup lang="ts">
//帮助文档中心：目录、列表、阅读与权限校验
//二期接入后端文档接口时仅替换默认仓储。

import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  UiBackTop,
  UiBreadcrumb,
  UiButton,
  UiEmpty,
  UiPage,
  UiSkeleton,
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
import type { SystemRole } from '@/types/Account'
import type { DocArticle, DocCategory, DocCategoryId } from '@/types/Docs'
import {
  filterDocArticlesByCategory,
  getAdjacentDocArticles,
  isDocCategoryId,
  sortDocArticles,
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

//维护文档分类、已排序文章列表与访问校验状态（大段 Markdown 内容采用 shallowRef）
const categories = shallowRef<DocCategory[]>([])
const articles = shallowRef<DocArticle[]>([])
const fallbackArticle = shallowRef<DocArticle | null>(null)
const docTocRef = ref<InstanceType<typeof DocToc> | null>(null)
const loading = ref(true)
const listLoadError = ref('')
const slugCheckError = ref('')
const accessDenied = ref(false)
const accessDeniedMessage = ref('')
const checkingAccess = ref(false)
const expandedCategories = ref<DocCategoryId[]>([])
const isWideViewport = ref(true)
let loadSeq = 0
let accessCheckSeq = 0
let loadedRole: SystemRole | null = null
let skipNextScrollReset = false
let popStateResetTimer: number | null = null
let skipNextHashScroll = false
let pendingHashScroll = false
let tocMediaQuery: MediaQueryList | null = null
//loadSeq 与 accessCheckSeq 分别作废过期的列表加载与权限探查，避免切页或切角色后状态错乱

const activeError = computed(() => listLoadError.value || slugCheckError.value)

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

//计算当前打开的文档实体（优先匹配已加载列表，次选按 slug 单独拉取的回退文章）
const activeArticle = computed<DocArticle | null>(() => {
  if (!activeSlug.value) return null
  const inList = articles.value.find((item) => item.slug === activeSlug.value)
  if (inList) return inList
  return fallbackArticle.value?.slug === activeSlug.value ? fallbackArticle.value : null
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
    !activeError.value &&
    Boolean(activeSlug.value && activeArticle.value) &&
    renderedArticle.value.headings.length > 0,
)

const adjacentArticles = computed(() =>
  activeArticle.value
    ? getAdjacentDocArticles(articles.value, activeArticle.value.slug, { alreadySorted: true })
    : { prev: null, next: null },
)

//派生当前展示的文档卡片列表与头部文案（articles 已在 loadDocs 中一次性排好序）
const visibleArticles = computed(() =>
  filterDocArticlesByCategory(articles.value, activeCategoryId.value, { alreadySorted: true }),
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

  if (activeSlug.value && !loading.value && !checkingAccess.value) {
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

//核验未命中可见列表的 slug 是无权访问、不存在、单独直达还是探查出错
async function verifyHiddenSlugAccess(): Promise<void> {
  const seq = ++accessCheckSeq
  const targetSlug = activeSlug.value
  accessDenied.value = false
  accessDeniedMessage.value = ''
  slugCheckError.value = ''

  if (!targetSlug || activeArticle.value || listLoadError.value) {
    checkingAccess.value = false
    return
  }

  checkingAccess.value = true
  try {
    const resolved = await props.repository.getArticleBySlug(targetSlug, {
      role: authStore.systemRole,
    })
    if (seq !== accessCheckSeq || targetSlug !== activeSlug.value) return
    if (resolved) {
      fallbackArticle.value = resolved
      ensureCategoryExpanded(resolved.categoryId)
    }
  } catch (error) {
    if (seq !== accessCheckSeq || targetSlug !== activeSlug.value) return
    if (error instanceof DocsRepositoryError && error.code === 'FORBIDDEN') {
      accessDenied.value = true
      accessDeniedMessage.value = error.message.trim()
      return
    }
    if (error instanceof DocsRepositoryError && error.code === 'NOT_FOUND') {
      return
    }
    slugCheckError.value =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : '校验文档访问权限失败，请稍后重试X_X'
  } finally {
    if (seq === accessCheckSeq && targetSlug === activeSlug.value) {
      checkingAccess.value = false
    }
  }
}
//优先展示仓储返回的具体拒绝原因；NOT_FOUND 保留 404，仅 LOAD_FAILED/未知异常写入 slugCheckError

//从文档仓储按当前用户角色加载分类与可见文章（角色变化时立即清空旧缓存，防止管理员文档泄漏给普通用户）
async function loadDocs(): Promise<void> {
  const seq = ++loadSeq
  const targetRole = authStore.systemRole
  accessCheckSeq += 1
  checkingAccess.value = false
  fallbackArticle.value = null
  if (loadedRole !== null && loadedRole !== targetRole) {
    articles.value = []
    loadedRole = targetRole
  }
  loading.value = true
  listLoadError.value = ''
  slugCheckError.value = ''
  accessDenied.value = false
  accessDeniedMessage.value = ''
  try {
    const [nextCategories, nextArticles] = await Promise.all([
      props.repository.listCategories(),
      props.repository.listArticles({ role: targetRole }),
    ])
    if (seq !== loadSeq) return
    categories.value = nextCategories
    articles.value = sortDocArticles(nextArticles)
    loadedRole = targetRole

    if (activeArticle.value) {
      ensureCategoryExpanded(activeArticle.value.categoryId)
    } else if (activeCategoryId.value) {
      ensureCategoryExpanded(activeCategoryId.value)
    }

    //列表数据就绪后立即结束列表 loading，避免后续单篇权限探查期间路由切换被 watch 跳过
    loading.value = false
    await verifyHiddenSlugAccess()
    if (seq !== loadSeq) return
    if (route.hash && activeArticle.value) {
      void syncDocsScrollPosition()
    }
  } catch (error) {
    if (seq !== loadSeq) return
    listLoadError.value =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : '加载帮助文档失败，请稍后重试X_X'
  } finally {
    if (seq === loadSeq) {
      loading.value = false
    }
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

function clearPopStateResetTimer(): void {
  if (popStateResetTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(popStateResetTimer)
    popStateResetTimer = null
  }
}

function handlePopState(): void {
  skipNextScrollReset = true
  clearPopStateResetTimer()
  if (typeof window !== 'undefined') {
    popStateResetTimer = window.setTimeout(() => {
      popStateResetTimer = null
      skipNextScrollReset = false
    }, 0)
  }
}

function handleTocMediaChange(event: MediaQueryListEvent): void {
  isWideViewport.value = event.matches
}

function scrollToRouteHash(): boolean {
  const rawHash = route.hash
  if (!rawHash || !rawHash.startsWith('#') || rawHash.length <= 1) return false
  try {
    const targetId = decodeURIComponent(rawHash.slice(1))
    const el = document.getElementById(targetId)
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'auto', block: 'start' })
      return true
    }
  } catch {
    //非法编码的 hash 忽略并回退顶部
  }
  return false
}

function handleTocSelectHeading(headingId: string): void {
  const nextHash = `#${headingId}`
  if (route.hash === nextHash) return
  skipNextHashScroll = true
  void router.replace({
    path: route.path,
    query: route.query,
    hash: nextHash,
  })
}

async function syncDocsScrollPosition(onlyHashChanged = false): Promise<void> {
  if (typeof window === 'undefined') return
  if (skipNextHashScroll && onlyHashChanged) {
    skipNextHashScroll = false
    return
  }
  skipNextHashScroll = false
  pendingHashScroll = false
  if (skipNextScrollReset) {
    skipNextScrollReset = false
    clearPopStateResetTimer()
    return
  }

  const hasHash = Boolean(route.hash && route.hash.startsWith('#') && route.hash.length > 1)
  if (hasHash) {
    await nextTick()
    if (scrollToRouteHash()) return
    //若正处于 Transition mode="out-in" 旧面板退场期间，先记下标记待 @after-enter 新文章挂载后补滚
    pendingHashScroll = true
    return
  }

  if (typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }
}

function handlePaneAfterEnter(): void {
  if (pendingHashScroll) {
    pendingHashScroll = false
    if (!scrollToRouteHash() && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }
  docTocRef.value?.refresh()
}

//随路由变化自动展开目录、复位滚动并复核访问权限（仅 slug 或匹配文章变化时复查，避免改 hash 重复请求）
watch(
  [activeArticle, activeCategoryId, activeSlug, () => route.hash],
  ([article, categoryId, nextSlug, nextHash], [prevArticle, prevCategoryId, prevSlug, prevHash]) => {
    const targetChanged = nextSlug !== prevSlug || article !== prevArticle
    if (nextSlug !== prevSlug) {
      slugCheckError.value = ''
      accessCheckSeq += 1
      checkingAccess.value = false
      fallbackArticle.value = null
    }
    if (article) {
      ensureCategoryExpanded(article.categoryId)
    } else if (categoryId) {
      ensureCategoryExpanded(categoryId)
    }
    if (nextSlug !== prevSlug || categoryId !== prevCategoryId || nextHash !== prevHash) {
      const onlyHashChanged =
        nextSlug === prevSlug && categoryId === prevCategoryId && nextHash !== prevHash
      void syncDocsScrollPosition(onlyHashChanged)
    }
    if (loading.value || !targetChanged) return
    void verifyHiddenSlugAccess()
  },
)

//系统角色切换时重新拉取可见文档列表
watch(
  () => authStore.systemRole,
  () => {
    void loadDocs()
  },
)

//挂载后拉取文档列表、监听宽屏断点与浏览器前进后退
onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', handlePopState)
    if (typeof window.matchMedia === 'function') {
      tocMediaQuery = window.matchMedia('(min-width: 1120px)')
      isWideViewport.value = tocMediaQuery.matches
      tocMediaQuery.addEventListener?.('change', handleTocMediaChange)
    }
  }
  void loadDocs()
})

onBeforeUnmount(() => {
  loadSeq += 1
  accessCheckSeq += 1
  pendingHashScroll = false
  clearPopStateResetTimer()
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', handlePopState)
  }
  tocMediaQuery?.removeEventListener?.('change', handleTocMediaChange)
  tocMediaQuery = null
})
</script>

<template>
  <UiPage class="m-0! max-w-none! p-0!">
    <div
      class="mx-auto flex w-full flex-col gap-5 px-5 pt-5 pb-8 max-[768px]:px-4 max-[768px]:pt-4 max-[768px]:pb-7"
      :class="showToc ? 'max-w-[90rem]' : 'max-w-[76rem]'"
    >
      <header
        class="docs-topbar sticky top-0 z-[var(--ui-z-header)] flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-ui border border-line px-4 py-3 backdrop-blur-[8px] max-[768px]:static"
      >
        <div class="min-w-0 flex-[1_1_16rem]">
          <UiBreadcrumb :items="breadcrumbItems" separator=">">
            <template #item="{ item, last }">
              <RouterLink
                v-if="!last && item.href"
                :to="item.href"
                class="ui-type-support text-muted-strong! no-underline transition-colors duration-120 hover:text-accent! hover:underline focus-visible:text-accent! focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {{ item.label }}
              </RouterLink>
              <span
                v-else
                class="ui-type-support font-semibold text-ink!"
                :aria-current="last ? 'page' : undefined"
              >
                {{ item.label }}
              </span>
            </template>
          </UiBreadcrumb>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <RouterLink
            to="/"
            class="ui-type-meta inline-flex items-center border border-line bg-subtle px-3 py-2 text-accent! no-underline transition-[border-color,background-color] duration-180 hover:border-accent hover:bg-hover hover:underline focus-visible:border-accent focus-visible:bg-hover focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            返回个人计划
          </RouterLink>
          <ThemeSwitcher />
          <AccountMenu compact />
        </div>
      </header>

      <div
        class="grid items-start gap-6 max-[960px]:grid-cols-[14.5rem_minmax(0,1fr)] max-[960px]:gap-4 max-[768px]:grid-cols-1 max-[768px]:gap-4"
        :class="
          showToc
            ? 'docs-workspace--with-toc grid-cols-[16rem_minmax(0,1fr)_15.5rem] max-[1120px]:grid-cols-[16rem_minmax(0,1fr)]'
            : 'grid-cols-[16.5rem_minmax(0,1fr)]'
        "
      >
        <DocSidebar
          :categories="categories"
          :articles="articles"
          articles-sorted
          :active-category-id="activeCategoryId"
          :active-slug="activeSlug"
          :expanded-categories="expandedCategories"
          @select-root="handleSelectRoot"
          @select-category="handleSelectCategory"
        />

        <section class="min-w-0" aria-label="帮助文档内容区">
          <UiSpin :show="loading || checkingAccess">
            <div v-if="activeError" class="bg-paper">
              <StateCharacterCard
                state="internal_server_error"
                eyebrow="LOAD ERROR"
                title="文档加载失败QAQ"
                title-tag="h1"
                :description="activeError"
              >
                <template #actions>
                  <UiButton attr-type="button" type="primary" @click="loadDocs">
                    重新加载
                  </UiButton>
                </template>
              </StateCharacterCard>
            </div>

            <Transition v-else name="docs-pane" mode="out-in" @after-enter="handlePaneAfterEnter">
              <div v-if="activeSlug && activeArticle" :key="`doc-${activeArticle.slug}`">
                <DocArticleReader
                  :article="activeArticle"
                  :category-label="getCategoryLabel(activeArticle.categoryId)"
                  :adjacent="adjacentArticles"
                  :rendered-html="renderedArticle.html"
                  trusted-html
                  @back="handleBackToList"
                />
              </div>

              <div
                v-else-if="activeSlug && (loading || checkingAccess)"
                key="doc-loading-placeholder"
                class="rounded-ui border border-line bg-paper p-6"
                aria-busy="true"
              >
                <UiSkeleton :rows="6" animated title />
              </div>

              <div
                v-else-if="activeSlug && accessDenied"
                key="doc-access-denied"
                class="docs-access-denied bg-paper"
              >
                <StateCharacterCard
                  state="illegal_action"
                  eyebrow="403 / ACCESS DENIED"
                  title="暂无访问权限呢喵"
                  title-tag="h1"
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
                v-else-if="activeSlug"
                key="doc-not-found"
                class="docs-not-found bg-paper"
              >
                <StateCharacterCard
                  state="not_found"
                  eyebrow="404 / NOT FOUND"
                  title="未找到该文档>_<"
                  title-tag="h1"
                  description="貌似并没有与之相匹配的项目呢，请返回帮助文档目录继续查阅=_="
                >
                  <template #actions>
                    <UiButton attr-type="button" type="primary" @click="handleSelectRoot">
                      返回帮助文档
                    </UiButton>
                  </template>
                </StateCharacterCard>
              </div>

              <div
                v-else-if="loading && articles.length === 0"
                key="list-loading-placeholder"
                class="rounded-ui border border-line bg-paper p-6"
                aria-busy="true"
              >
                <UiSkeleton :rows="6" animated title />
              </div>

              <div v-else :key="`list-${activeCategoryId ?? 'all'}`" class="flex flex-col gap-5">
                <header
                  class="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4"
                >
                  <div class="flex min-w-0 flex-col gap-2">
                    <UiText level="meta" tag="p" class="m-0 text-accent!">
                      PHOTSTATT / DOCUMENTATION
                    </UiText>
                    <UiTitle level="page" tag="h1" class="m-0">
                      {{ listHeading }}
                    </UiTitle>
                    <UiText level="support" tag="p" class="m-0 text-muted!">
                      {{ listDescription }}
                    </UiText>
                  </div>

                  <UiText level="meta" tag="p" class="m-0 text-muted!">
                    共 {{ visibleArticles.length }} 篇文档
                  </UiText>
                </header>

                <div
                  v-if="visibleArticles.length > 0"
                  class="grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-5 max-[768px]:grid-cols-1"
                >
                  <DocCard
                    v-for="article in visibleArticles"
                    :key="article.slug"
                    :article="article"
                    :category-label="getCategoryLabel(article.categoryId)"
                  />
                </div>

                <div
                  v-else
                  class="docs-empty-panel rounded-ui border border-line bg-paper px-4 py-7"
                >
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

        <DocToc
          v-if="showToc && isWideViewport"
          ref="docTocRef"
          :headings="renderedArticle.headings"
          @select-heading="handleTocSelectHeading"
        />
      </div>
      <UiBackTop label="返回顶部" />
    </div>
  </UiPage>
</template>

<style scoped>
/*仅保留半透明顶栏背景、切页过渡与窄屏隐藏目录穿透规则*/
.docs-topbar {
  background: color-mix(in srgb, var(--ui-surface-canvas) 92%, transparent);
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

@media (max-width: 1119.98px) {
  .docs-workspace--with-toc :deep(.docs-toc) {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .docs-pane-enter-active,
  .docs-pane-leave-active {
    transition-duration: 1ms;
  }
}
</style>
