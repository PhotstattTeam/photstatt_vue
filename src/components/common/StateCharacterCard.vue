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
    description?: string
    eyebrow?: string
    imageSrc?: string
    imageAlt?: string
    tone?: StateArtworkTone
    spriteMode?: CharacterSpriteMode
  }>(),
  {
    title: undefined,
    description: undefined,
    eyebrow: undefined,
    imageSrc: undefined,
    imageAlt: undefined,
    tone: undefined,
    spriteMode: 'cutout',
  },
)

//解析状态默认配置并合并外部覆盖文案
const artwork = computed(() => getStateArtwork(props.state))
const resolvedSrc = computed(() => props.imageSrc ?? artwork.value.src)
const resolvedAlt = computed(() => props.imageAlt ?? artwork.value.alt)
const resolvedTone = computed<StateArtworkTone>(() => props.tone ?? artwork.value.tone)
const resolvedDescription = computed(() => props.description ?? artwork.value.defaultDescription)
const isCutout = computed(() => props.spriteMode === 'cutout')
</script>

<template>
  <div
    class="state-character"
    :class="[
      `state-character--tone-${resolvedTone}`,
      isCutout ? 'state-character--cutout' : 'state-character--framed',
    ]"
    role="status"
  >
    <div class="state-character__glow" aria-hidden="true" />

    <div class="state-character__stage">
      <div class="state-character__media">
        <img
          class="state-character__image"
          :src="resolvedSrc"
          :alt="resolvedAlt"
          loading="lazy"
        />
      </div>

      <div class="state-character__copy">
        <UiText v-if="eyebrow" level="meta" tag="p" class="state-character__eyebrow">
          {{ eyebrow }}
        </UiText>

        <UiTitle v-if="title" level="section" tag="h2" class="state-character__title">
          {{ title }}
        </UiTitle>

        <UiText level="body" tag="p" class="state-character__desc">
          {{ resolvedDescription }}
        </UiText>

        <div v-if="$slots.actions" class="state-character__actions">
          <slot name="actions" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.state-character {
  --state-glow-color: var(--ui-color-accent);
  position: relative;
  display: flex;
  justify-content: center;
  padding: var(--ui-space-7) var(--ui-space-4);
  overflow: hidden;
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: 0;
  background: var(--ui-surface-subtle);
}

.state-character--cutout {
  overflow: visible;
  margin-top: 2.75rem;
  padding: var(--ui-space-4) var(--ui-space-5) var(--ui-space-6);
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
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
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

.state-character__stage {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ui-space-4);
  max-width: 28rem;
  text-align: center;
}

.state-character__media {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.state-character--framed .state-character__media {
  padding: 6px;
  background: var(--ui-color-paper);
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-tag-radius, 4px);
  box-shadow: 0 10px 24px color-mix(in srgb, #000 8%, transparent);
}

:global([data-ui-theme='dark']) .state-character--framed .state-character__media {
  box-shadow: 0 12px 28px color-mix(in srgb, #000 38%, transparent);
}

.state-character--framed .state-character__image {
  display: block;
  width: 8.75rem;
  height: 8.75rem;
  object-fit: cover;
  border-radius: 2px;
}

.state-character--cutout .state-character__media {
  position: relative;
  flex-direction: column;
  margin-top: -3.75rem;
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
  display: block;
  width: 11.5rem;
  height: auto;
  max-height: 11.5rem;
  object-fit: contain;
  object-position: bottom center;
  filter: drop-shadow(0 10px 18px color-mix(in srgb, #000 18%, transparent));
  transition: transform var(--ui-motion-base) var(--ui-ease-standard);
}

:global([data-ui-theme='dark']) .state-character--cutout .state-character__image {
  filter: drop-shadow(0 12px 24px color-mix(in srgb, #000 48%, transparent));
}

.state-character--cutout:hover .state-character__image {
  transform: translateY(-2px);
}

@media (prefers-reduced-motion: reduce) {
  .state-character--cutout:hover .state-character__image {
    transform: none;
  }
}

.state-character__copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--ui-space-2);
}

.state-character__eyebrow {
  margin: 0;
  color: var(--state-glow-color);
}

.state-character__title {
  margin: 0;
  color: var(--ui-color-text-on-light);
}

.state-character__desc {
  margin: 0;
  color: var(--ui-color-muted-strong);
}

.state-character__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--ui-space-2);
  margin-top: var(--ui-space-2);
}
</style>
