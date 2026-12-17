<script lang="ts">
    import MirrorPane from './MirrorPane.svelte'
    import { TablesStore } from './store'
    import { setContext } from 'svelte';
    import type { AppClient, EntryHash } from '@holochain/client';
    import type { SynStore } from '@holochain-syn/store';
    import type { ProfilesStore } from "@holochain-open-dev/profiles";
    import type { WeClient } from '@theweave/api';
    import { onMount } from 'svelte';
    import { encodeHashToBase64 } from '@holochain/client';

    export let roleName = ""
    export let client : AppClient
    export let weClient : WeClient
    export let profilesStore : ProfilesStore
    export let mirror : EntryHash

    console.log("ControllerMirror initialized with mirror:", mirror)
    console.log("Mirror hash (base64):", mirror ? encodeHashToBase64(mirror) : "undefined")

    let store: TablesStore = new TablesStore (
      weClient,
      profilesStore,
      client,
      roleName,
    );
    let synStore: SynStore = store.synStore
    
    $: activeMirrorHash = store.mirrorList.activeMirrorHash
    $: activeMirror = store.mirrorList.activeMirror
    $: state = $activeMirror ? $activeMirror.readableState() : undefined
    
    $: {
      console.log("activeMirrorHash:", $activeMirrorHash ? encodeHashToBase64($activeMirrorHash) : "undefined")
      console.log("activeMirror:", $activeMirror)
      console.log("state:", state)
    }

    onMount(async () => {
      console.log("onMount: Setting active mirror to:", mirror ? encodeHashToBase64(mirror) : "undefined")
      if (mirror) {
        const result = await store.mirrorList.setActiveMirror(mirror)
        console.log("setActiveMirror result:", result)
      } else {
        console.error("Mirror prop is undefined!")
      }
    })

    setContext('synStore', {
      getStore: () => synStore,
    });

    setContext('store', {
      getStore: () => store,
    });
    const DEFAULT_KD_BG_IMG = "none"
    //const DEFAULT_KD_BG_IMG = "https://img.freepik.com/free-photo/studio-background-concept-abstract-empty-light-gradient-purple-studio-room-background-product-plain-studio-background_1258-54461.jpg"
    const NO_BOARD_IMG = "none"

    $: bgUrl = DEFAULT_KD_BG_IMG  // FIXME$activeMirror ?   ($activeMirror.state.props && $mirrorState.props.bgUrl) ? $mirrorState.props.bgUrl : DEFAULT_KD_BG_IMG
    
    let mounted = false
    onMount(() => {
      mounted = true
    })
  </script>
  {#if !mirror}
  <div class="error-container">
    <div class="error">Error: Mirror hash is undefined</div>
  </div>
  {:else if !mounted}
  <div class="loading-container">
    <div class="loader"></div>
    <p>Loading mirror...</p>
  </div>
  {:else if state}
  <div class="flex-scrollable-parent">
    <div class="flex-scrollable-container">
      <div class='app'>

      <div class="wrapper">

      <div class="workspace" style="border-radius: 0;">


        {#if $activeMirrorHash !== undefined}
          <MirrorPane activeMirror={$activeMirror} showSettings={false}/>
        {:else}
          <div class="error">Unable to find mirror. Mirror may not exist or may not be properly tagged.</div>
        {/if}
        </div>
        </div>
    </div>
  </div>
</div>
{:else}
  <div class="loading-container">
    <div class="loader"></div>
    <p>Waiting for mirror state to load...</p>
  </div>
{/if}
<style>
  .app {
    margin: 0;
    padding-bottom: 10px;
    background-size: cover;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background-color: var(--sl-color-neutral-0, #fff);
    height: 100vh;
    position: relative;
  }

  .wrapper {
    background-color: var(--sl-color-neutral-0, #ffffff);
  }

  :global(:root) {
    --resizeable-height: 200px;
    --tab-width: 60px;
  }

  @media (min-width: 640px) {
    .app {
      max-width: none;
    }
  }
  @-webkit-keyframes spin {
    0% { -webkit-transform: rotate(0deg); }
    100% { -webkit-transform: rotate(360deg); }
  }
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
  .flex-scrollable-parent {
    position: relative;
    display: flex;
    flex: 1;
  }
  .flex-scrollable-container {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
  }

  .wrapper {
    position: relative;
    z-index: 10;
  }
  
  .error-container, .loading-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 40px;
    min-height: 200px;
  }
  
  .error {
    color: var(--sl-color-danger-600, #d32f2f);
    background-color: color-mix(in srgb, var(--sl-color-danger-600) 12%, transparent);
    padding: 16px;
    border-radius: 4px;
    border: 1px solid var(--sl-color-danger-600, #ef5350);
    font-weight: 500;
  }
  
  .loader {
    border: 8px solid var(--sl-color-neutral-200, #f3f3f3);
    border-radius: 50%;
    border-top: 8px solid var(--sl-color-primary-600, #3498db);
    width: 50px;
    height: 50px;
    animation: spin 2s linear infinite;
    margin-bottom: 16px;
  }

</style>
