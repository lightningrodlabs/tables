<script lang="ts">
    import { svgIcons } from "./svgIcons"

    export let icon: string
    export let style: string = ""
    export let color: string =""
    export let size: string = "20px"

    $:iconStr = () => {
        let i = svgIcons[icon]
        if (!i) console.log("missing icon for ", icon)
        if (color) {
            i = i.replace("<svg",`<svg fill="${color}"`)
        }
        return `data:image/svg+xml;charset=utf-8,${i.replace("#","%23")}`
    }
    $:styleStr = `${size ? "width:"+size:""};`
</script>

<div class="icon" style={style}><img width={size} src={iconStr()} class:themed={!color}/></div>

<style>
    .icon {
        display: inline-block;
    }
    .icon img {
        vertical-align: middle;
    }
    /* An icon without a color is drawn black, and an <img> cannot take the
       text color. When Moss draws the tool dark, turn those icons light. */
    :global(html.sl-theme-dark) .icon img.themed {
        filter: invert(1) hue-rotate(180deg);
    }
</style>