<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { fade, fly } from 'svelte/transition';
	import { Button } from '$lib/components/ui/button';
	import BookList from '$widgets/book-list/ui/book-list.svelte';
	import { importBooksFromPicker, importBookFromInput } from '$features/import-book/model/import-book';
	import { getAllBooks, deleteBook, initDB } from '$entities/book/lib/db';
	import type { Book } from '$entities/book/model/types';
	import { Plus, BookOpen } from 'lucide-svelte';

	let books = $state<Book[]>([]);
	let isLoading = $state(false);
	let isImporting = $state(false);
	let error = $state<string | null>(null);

	onMount(async () => {
		try {
			await initDB();
			books = await getAllBooks();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Ошибка загрузки книг';
		}
	});

	async function handleImport() {
		if (isImporting) return;

		isImporting = true;
		error = null;

		try {
			if ('showOpenFilePicker' in window) {
				const importedBooks = await importBooksFromPicker();
				books = await getAllBooks();
			} else {
				// Fallback для браузеров без File System Access API
				const input = document.createElement('input');
				input.type = 'file';
				input.accept = '.epub';
				input.multiple = true;

				input.onchange = async (e) => {
					const files = (e.target as HTMLInputElement).files;
					if (!files) return;

					for (const file of Array.from(files)) {
						try {
							await importBookFromInput(file);
						} catch (err) {
							console.error(`Ошибка при импорте ${file.name}:`, err);
						}
					}

					books = await getAllBooks();
					isImporting = false;
				};

				input.click();
				isImporting = false;
				return;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Ошибка импорта книги';
		} finally {
			isImporting = false;
		}
	}

	async function handleBookClick(book: Book) {
		await goto(`/reader/${book.id}`);
	}

	async function handleBookDelete(bookId: string) {
		try {
			await deleteBook(bookId);
			books = await getAllBooks();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Ошибка удаления книги';
		}
	}
</script>

<div class="min-h-screen bg-background">
	<div class="container mx-auto px-4 py-8 max-w-4xl">
		<header
			class="mb-8"
			in:fade={{ duration: 300 }}
		>
			<div class="flex items-center justify-between mb-6">
				<div class="flex items-center gap-3">
					<BookOpen class="w-8 h-8 text-primary" />
					<h1 class="text-3xl font-bold">Моя библиотека</h1>
				</div>
				<Button
					onclick={handleImport}
					disabled={isImporting}
					class="gap-2"
					size="lg"
				>
					<Plus class="w-5 h-5" />
					{isImporting ? 'Импорт...' : 'Добавить книгу'}
				</Button>
			</div>

			{#if error}
				<div
					class="bg-destructive/10 text-destructive px-4 py-3 rounded-md mb-4"
					in:fade={{ duration: 200 }}
				>
					{error}
				</div>
			{/if}
		</header>

		<main
			in:fly={{ y: 20, duration: 400 }}
		>
			<BookList {books} onBookClick={handleBookClick} onBookDelete={handleBookDelete} />
		</main>
	</div>
</div>
