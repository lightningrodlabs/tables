<script>
  import React from "react";
  import ReactDOM from "react-dom";
  import { onDestroy, onMount } from "svelte";

  const e = React.createElement;
  let container;

  onMount(() => {
    const { el, children, class: _, ...props } = $$props;
    try {
      ReactDOM.render(e(el, props, children), container);
    } catch (err) {
      console.warn(`react-adapter failed to mount.`, { err });
    }
  });

  onDestroy(() => {
    try {
      ReactDOM.unmountComponentAtNode(container);
    } catch (err) {
      console.warn(`react-adapter failed to unmount.`, { err });
    }
  });
</script>

<div bind:this={container} class={$$props.class} />

<style>
  :global(.ruleGroup) {
    background-color: var(--sl-color-neutral-200, #dbdbdbdb);
    border-color: var(--sl-color-neutral-400, #dbdbdbdb);
    width: fit-content;
    border-radius: 0;
    margin-top: 6px;
    margin-bottom: 6px;
  }

  :global(.ruleGroup select, .ruleGroup button, .ruleGroup input) {
    background-color: var(--sl-color-neutral-0, #fff);
    border: 1px solid var(--sl-color-neutral-400, #dbdbdbdb);
    color: var(--sl-color-neutral-900, #1a1a1a);
    padding: 2px 4px;
    font-weight: bold;
  }

  :global(.ruleGroup select:hover, .ruleGroup button:hover, .ruleGroup input:focus) {
    background-color: var(--sl-color-neutral-200, #c5c5c5);
  }
</style>