<script setup lang="ts">
//文档封面渲染组件，支持外图与内置几何封面
//二期接入对象存储后，直接传入 coverImage 即可。

import { ref, watch } from 'vue'

import type { DocCoverVariant } from '@/types/Docs'

//声明封面组件入参
const props = withDefaults(
  defineProps<{
    variant: DocCoverVariant
    title: string
    coverImage?: string
    eyebrow?: string
    banner?: boolean
  }>(),
  {
    coverImage: undefined,
    eyebrow: 'PHOTSTATT / DOC',
    banner: false,
  },
)

//记录外部封面图加载失败状态
const imageFailed = ref(false)

//切换封面地址时重置错误状态
watch(
  () => props.coverImage,
  () => {
    imageFailed.value = false
  },
)
//图片加载失败时自动回退到网站风格的内置几何封面
</script>

<template>
  <div class="doc-cover" :class="[`doc-cover--${variant}`, { 'doc-cover--banner': banner }]">
    <img
      v-if="coverImage && !imageFailed"
      class="doc-cover__image"
      :src="coverImage"
      :alt="`${title} 封面`"
      loading="lazy"
      @error="imageFailed = true"
    />

    <div v-else class="doc-cover__art" aria-hidden="true">
      <div class="doc-cover__grid-bg" />

      <svg
        v-if="variant === 'blueprint'"
        class="doc-cover__svg"
        viewBox="0 0 320 200"
        fill="none"
      >
        <rect x="34" y="30" width="252" height="140" class="doc-cover__stroke" />
        <line x1="34" y1="62" x2="286" y2="62" class="doc-cover__stroke" />
        <line x1="112" y1="62" x2="112" y2="170" class="doc-cover__stroke" />
        <rect x="48" y="42" width="44" height="8" class="doc-cover__accent-fill" />
        <rect x="130" y="80" width="136" height="22" class="doc-cover__surface-fill" />
        <rect x="130" y="112" width="92" height="14" class="doc-cover__stroke" />
        <rect x="130" y="136" width="118" height="14" class="doc-cover__stroke" />
        <rect x="48" y="80" width="48" height="10" class="doc-cover__stroke-strong" />
        <rect x="48" y="102" width="38" height="8" class="doc-cover__stroke" />
        <rect x="48" y="120" width="44" height="8" class="doc-cover__stroke" />
      </svg>

      <svg
        v-else-if="variant === 'shield'"
        class="doc-cover__svg"
        viewBox="0 0 320 200"
        fill="none"
      >
        <rect x="44" y="34" width="104" height="132" class="doc-cover__surface-fill" />
        <rect x="172" y="34" width="104" height="132" class="doc-cover__stroke" />
        <line x1="160" y1="24" x2="160" y2="176" class="doc-cover__accent-stroke" />
        <circle cx="96" cy="84" r="18" class="doc-cover__stroke-strong" />
        <rect x="64" y="118" width="64" height="10" class="doc-cover__accent-fill" />
        <rect x="64" y="138" width="48" height="8" class="doc-cover__stroke" />
        <circle cx="224" cy="84" r="18" class="doc-cover__stroke" />
        <rect x="192" y="118" width="64" height="10" class="doc-cover__stroke" />
        <rect x="192" y="138" width="48" height="8" class="doc-cover__stroke" />
      </svg>

      <svg
        v-else-if="variant === 'grid'"
        class="doc-cover__svg"
        viewBox="0 0 320 200"
        fill="none"
      >
        <rect x="74" y="28" width="172" height="144" class="doc-cover__surface-fill" />
        <rect x="92" y="46" width="40" height="40" class="doc-cover__stroke" />
        <rect x="140" y="46" width="40" height="40" class="doc-cover__accent-fill" />
        <rect x="188" y="46" width="40" height="40" class="doc-cover__stroke" />
        <rect x="92" y="94" width="40" height="40" class="doc-cover__stroke" />
        <rect x="140" y="94" width="40" height="40" class="doc-cover__stroke-strong" />
        <rect x="188" y="94" width="40" height="40" class="doc-cover__accent-fill" />
        <line x1="92" y1="152" x2="228" y2="152" class="doc-cover__stroke-strong" />
      </svg>

      <svg
        v-else-if="variant === 'timeline'"
        class="doc-cover__svg"
        viewBox="0 0 320 200"
        fill="none"
      >
        <line x1="42" y1="54" x2="278" y2="54" class="doc-cover__stroke" />
        <line x1="42" y1="100" x2="278" y2="100" class="doc-cover__stroke" />
        <line x1="42" y1="146" x2="278" y2="146" class="doc-cover__stroke" />
        <rect x="54" y="42" width="108" height="24" class="doc-cover__accent-fill" />
        <rect x="116" y="88" width="142" height="24" class="doc-cover__surface-fill" />
        <rect x="116" y="88" width="142" height="24" class="doc-cover__stroke-strong" />
        <rect x="78" y="134" width="124" height="24" class="doc-cover__surface-fill" />
        <rect x="78" y="134" width="124" height="24" class="doc-cover__stroke" />
      </svg>

      <svg
        v-else-if="variant === 'filter'"
        class="doc-cover__svg"
        viewBox="0 0 320 200"
        fill="none"
      >
        <rect x="44" y="36" width="232" height="30" class="doc-cover__surface-fill" />
        <rect x="44" y="36" width="232" height="30" class="doc-cover__stroke-strong" />
        <rect x="56" y="46" width="76" height="10" class="doc-cover__accent-fill" />
        <rect x="44" y="84" width="232" height="22" class="doc-cover__stroke" />
        <rect x="44" y="116" width="232" height="22" class="doc-cover__accent-fill" />
        <rect x="44" y="148" width="168" height="22" class="doc-cover__stroke" />
      </svg>

      <svg v-else class="doc-cover__svg" viewBox="0 0 320 200" fill="none">
        <line x1="48" y1="160" x2="272" y2="160" class="doc-cover__stroke-strong" />
        <rect x="64" y="106" width="32" height="54" class="doc-cover__stroke" />
        <rect x="114" y="78" width="32" height="82" class="doc-cover__surface-fill" />
        <rect x="114" y="78" width="32" height="82" class="doc-cover__stroke-strong" />
        <rect x="164" y="52" width="32" height="108" class="doc-cover__accent-fill" />
        <rect x="214" y="92" width="32" height="68" class="doc-cover__stroke" />
        <polyline points="80,96 130,68 180,44 230,82" class="doc-cover__accent-stroke" />
      </svg>

      <span class="doc-cover__badge ui-type-meta">{{ eyebrow }}</span>
    </div>
  </div>
</template>

<style scoped>
.doc-cover {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--ui-surface-subtle);
  border-bottom: var(--ui-border-width) solid var(--ui-color-line-soft);
}

.doc-cover--banner {
  aspect-ratio: 21 / 7;
  border: var(--ui-border-width) solid var(--ui-color-line);
  border-radius: var(--ui-radius);
}

.doc-cover__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.doc-cover__art {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background:
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--ui-color-accent) 7%, var(--ui-surface-subtle)) 0%,
      var(--ui-surface-subtle) 58%,
      var(--ui-color-paper) 100%
    );
}

:global([data-ui-theme='dark']) .doc-cover__art {
  background:
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--ui-color-accent) 14%, var(--ui-surface-subtle)) 0%,
      var(--ui-surface-subtle) 60%,
      var(--ui-color-paper) 100%
    );
}

.doc-cover__grid-bg {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, var(--ui-color-line-soft) 1px, transparent 1px),
    linear-gradient(to bottom, var(--ui-color-line-soft) 1px, transparent 1px);
  background-size: 24px 24px;
  opacity: 0.55;
}

.doc-cover__svg {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  transition: transform var(--ui-motion-base) var(--ui-ease-standard);
}

.doc-cover__stroke {
  stroke: var(--ui-color-line-strong);
  stroke-width: 1.5;
}

.doc-cover__stroke-strong {
  stroke: var(--ui-color-muted-strong);
  stroke-width: 1.75;
}

.doc-cover__surface-fill {
  fill: var(--ui-color-paper);
  stroke: var(--ui-color-line);
  stroke-width: 1.25;
}

.doc-cover__accent-fill {
  fill: color-mix(in srgb, var(--ui-color-accent) 26%, var(--ui-color-paper));
  stroke: var(--ui-color-accent);
  stroke-width: 1.5;
}

.doc-cover__accent-stroke {
  stroke: var(--ui-color-accent);
  stroke-width: 2;
  stroke-dasharray: 4 3;
}

.doc-cover__badge {
  position: absolute;
  top: var(--ui-space-3);
  left: var(--ui-space-3);
  z-index: 2;
  padding: 2px var(--ui-space-2);
  color: var(--ui-color-muted-strong);
  background: color-mix(in srgb, var(--ui-color-paper) 88%, transparent);
  border: var(--ui-border-width) solid var(--ui-color-line);
}

@media (max-width: 640px) {
  .doc-cover--banner {
    aspect-ratio: 16 / 9;
  }
}
</style>
