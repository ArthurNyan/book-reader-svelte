<script lang="ts">
	import BookCard from './book-card.svelte';
	import { fade } from 'svelte/transition';
	import type { Book } from '$entities/book/model/types';

	let { books, onBookClick, onBookDelete }: { books: Book[]; onBookClick: (book: Book) => void; onBookDelete: (bookId: string) => void } = $props();
</script>

<div class="space-y-4">
	{#if books.length === 0}
		<div
			class="text-center py-12 text-muted-foreground"
			in:fade={{ duration: 300 }}
		>
			<p class="text-lg">Нет загруженных книг</p>
			<p class="text-sm mt-2">Добавьте EPUB файл, чтобы начать чтение</p>
		</div>
	{:else}
		{#each books as book, index (book.id)}
			<div
				onclick={() => onBookClick(book)}
				role="button"
				tabindex="0"
				onkeydown={(e) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						onBookClick(book);
					}
				}}
			>
				<BookCard {book} {index} onDelete={onBookDelete} />
			</div>
		{/each}
	{/if}
</div>
