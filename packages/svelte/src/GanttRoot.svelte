<!-- Internal: the root element shared by the three components. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { divAttributes } from './split-props.js';
  import { syncStyle } from './sync-style.js';

  let {
    attach,
    props,
  }: {
    attach: (node: HTMLElement) => () => void;
    props: { readonly class?: unknown; readonly style?: string | null | undefined };
  } = $props();

  const attributes = $derived(divAttributes(props));
  // Server-rendered once and never re-assigned: Svelte writes `style` as a whole `cssText`, which would
  // wipe what core sets on this element (theme tokens, canvas height/overflow, scroll padding).
  const initialStyle = untrack(() => props.style);
  let node: HTMLDivElement;
  let applied = initialStyle;

  $effect(() => {
    const next = props.style;
    syncStyle(node, applied, next);
    applied = next;
  });
</script>

<div
  {...attributes}
  class={['fg-gantt', props.class as string | undefined]}
  style={initialStyle}
  bind:this={node}
  {@attach attach}
></div>
