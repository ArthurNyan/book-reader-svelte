<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import EpubReader from '$widgets/epub-reader/ui/epub-reader.svelte';
	import { getBook, initDB } from '$entities/book/lib/db';
	import type { Book } from '$entities/book/model/types';
	import { fade } from 'svelte/transition';

	let book = $state<Book | null>(null);
	let isLoading = $state(true);
	let error = $state<string | null>(null);

	$effect(() => {
		const bookId = $page.params.bookId;
		if (bookId) {
			loadBook(bookId);
		}
	});

	async function loadBook(bookId: string) {
		try {
			await initDB();
			const loadedBook = await getBook(bookId);
			
			if (!loadedBook) {
				error = 'Книга не найдена';
				isLoading = false;
				return;
			}

			book = loadedBook;
			isLoading = false;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Ошибка загрузки книги';
			isLoading = false;
		}
	}
</script>

{#if isLoading}
	<div class="min-h-screen flex items-center justify-center">
		<div class="text-center" in:fade={{ duration: 300 }}>
			<div class="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
			<p class="text-sm text-muted-foreground">Загрузка...</p>
		</div>
	</div>
{:else if error}
	<div class="min-h-screen flex items-center justify-center">
		<div class="text-center p-8" in:fade={{ duration: 300 }}>
			<p class="text-lg text-destructive mb-4">{error}</p>
			<button
				onclick={() => goto('/')}
				class="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
			>
				Вернуться к библиотеке
			</button>
		</div>
	</div>
{:else if book}
	<EpubReader {book} />
{/if}
