<script lang='ts'>
	// @ts-nocheck
	let buttonProps = {
	class:[$$restProps.class]
	}
</script>
	<button on:click
			on:mouseover
			on:mouseenter
			on:mouseleave
		{...buttonProps}>
			<slot/>
	</button>

<style>
    button {
        border-radius: 3px;
        margin-left: 5px;
    }
	.primary{
		color:white;
		background-color: rgb(221, 143, 40);
	}
	.secondary{
		color:var(--sl-color-neutral-900, black);
	}
	.danger {
		color:var(--sl-color-danger-600, red);
	}
	.sm {
		font-size:1em;
		padding:0.1em;
	}
	.lg {
		font-size:2em
	}
</style>