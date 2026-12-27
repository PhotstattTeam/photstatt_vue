<script setup lang="ts">
//带柔光氛围与破框效果的透明人物状态容器
//二期新增带背景图时，可传 spriteMode="framed" 切换。

import { computed } from 'vue'
import { UiText, UiTitle } from 'photstatt-ui'

import {
  getStateArtwork,
  type StateArtworkKey,
  type StateArtworkTone,
} from '@/utils/state-artwork'

//定义人物展示形态类型
export type CharacterSpriteMode = 'framed' | 'cutout'
//framed 适合带背景方形图，cutout 面向透明底 PNG 破框立绘

//声明人物状态容器入参
const props = withDefaults(
  defineProps<{
    state: StateArtworkKey
    title?: string
    titleTag?: 'h1' | 'h2' | 'h3'
    description?: string
    eyebrow?: string
    imageSrc?: string
    imageAlt?: string
    tone?: StateArtworkTone
    spriteMode?: CharacterSpriteMode
  }>(),
  {
    title: undefined,
    titleTag: 'h2',
    description: undefined,
    eyebrow: undefined,
    imageSrc: undefined,
    imageAlt: undefined,
    tone: undefined,
    spriteMode: 'cutout',
  },
)

//解析状态默认配置并合并外部覆盖文案（title 传空字符串可显式隐藏标题，缺省时回退 defaultTitle）
const artwork = computed(() => getStateArtwork(props.state))
const resolvedSrc = computed(() => props.imageSrc ?? artwork.value.src)
const resolvedAlt = computed(() => props.imageAlt ?? artwork.value.alt)
const resolvedTone = computed<StateArtworkTone>(() => props.tone ?? artwork.value.tone)
const resolvedTitle = computed(() => props.title ?? artwork.value.defaultTitle)
const resolvedDescription = computed(() => props.description ?? artwork.value.defaultDescription)
const isCutout = computed(() => props.spriteMode === 'cutout')
</script>

<template>
  <div
    class="state-character group relative flex justify-center rounded-none border border-line bg-subtle"
    :class="[
      `state-character--tone-${resolvedTone}`,
      isCutout
        ? 'state-character--cutout mt-[2.75rem] overflow-visible px-5 pt-4 pb-6'
        : 'state-character--framed overflow-hidden px-4 py-7',
    ]"
    role="status"
  >
    <div
      class="state-character__glow pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    />

    <div class="relative z-[1] flex max-w-[28rem] flex-col items-center gap-4 text-center">
      <div
        class="state-character__media relative flex items-center justify-center"
        :class="
          isCutout
            ? '-mt-[3.75rem] flex-col'
            : 'rounded-tag border border-line bg-paper p-[6px] shadow-[0_10px_24px_rgb(0_0_0/0.08)] dark:shadow-[0_12px_28px_rgb(0_0_0/0.38)]'
        "
      >
        <img
          class="state-character__image block"
          :class="
            isCutout
              ? 'h-auto max-h-[11.5rem] w-[11.5rem] object-contain object-bottom transition-transform duration-180 group-hover:-translate-y-0.5 motion-reduce:group-hover:translate-y-0'
              : 'size-[8.75rem] rounded-ui object-cover'
          "
          :src="resolvedSrc"
          :alt="resolvedAlt"
          loading="lazy"
          decoding="async"
        />
      </div>

      <div class="flex flex-col items-center gap-2">
        <UiText v-if="eyebrow" level="meta" tag="p" class="state-character__eyebrow m-0">
          {{ eyebrow }}
        </UiText>

        <UiTitle v-if="resolvedTitle" level="section" :tag="titleTag" class="m-0 text-ink!">
          {{ resolvedTitle }}
        </UiTitle>

        <UiText level="body" tag="p" class="m-0 text-muted-strong!">
          {{ resolvedDescription }}
        </UiText>

        <div v-if="$slots.actions" class="mt-2 flex flex-wrap justify-center gap-2">
          <slot name="actions" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/*仅保留主题柔光变量、径向氛围渐变、破框底线伪元素与立绘投影*/
.state-character {
  --state-glow-color: var(--ui-color-accent);
}

.state-character--tone-accent {
  --state-glow-color: var(--ui-color-accent);
}

.state-character--tone-warning {
  --state-glow-color: var(--ui-color-warning);
}

.state-character--tone-danger {
  --state-glow-color: var(--ui-color-danger);
}

.state-character__glow {
  background: radial-gradient(
    ellipse 62% 58% at 50% 24%,
    color-mix(in srgb, var(--state-glow-color) 13%, transparent) 0%,
    color-mix(in srgb, var(--state-glow-color) 4%, transparent) 48%,
    transparent 76%
  );
}

:global([data-ui-theme='dark']) .state-character__glow {
  background: radial-gradient(
    ellipse 62% 58% at 50% 24%,
    color-mix(in srgb, var(--state-glow-color) 20%, transparent) 0%,
    color-mix(in srgb, var(--state-glow-color) 7%, transparent) 50%,
    transparent 78%
  );
}

.state-character--cutout .state-character__media::after {
  content: '';
  display: block;
  width: min(14rem, 78vw);
  height: 1px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--ui-color-line-strong) 22%,
    var(--ui-color-line-strong) 78%,
    transparent 100%
  );
}

.state-character--cutout .state-character__image {
  filter: drop-shadow(0 10px 18px color-mix(in srgb, var(--ui-color-ink) 18%, transparent));
}

:global([data-ui-theme='dark']) .state-character--cutout .state-character__image {
  filter: drop-shadow(0 12px 24px color-mix(in srgb, var(--ui-color-ink) 48%, transparent));
}

.state-character__eyebrow {
  color: var(--state-glow-color) !important;
}
</style>
