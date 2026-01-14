<script lang="ts">
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Progress } from '$lib/components/ui/progress';
	import { fade } from 'svelte/transition';
	import type { Book } from '$entities/book/model/types';

	let { book, index = 0, onDelete }: { book: Book; index?: number; onDelete?: (id: string) => void } = $props();

	let isDeleting = $state(false);
	let startX = $state(0);
	let currentX = $state(0);
	let isDragging = $state(false);

	function handleTouchStart(e: TouchEvent) {
		startX = e.touches[0].clientX;
		isDragging = true;
	}

	function handleTouchMove(e: TouchEvent) {
		if (!isDragging) return;
		currentX = e.touches[0].clientX - startX;
		if (currentX < 0) currentX = 0;
	}

	function handleTouchEnd() {
		isDragging = false;
		if (currentX > 100 && onDelete) {
			// Swipe для удаления
			isDeleting = true;
			setTimeout(() => {
				onDelete(book.id);
			}, 300);
		} else {
			currentX = 0;
		}
	}
</script>

{#if !isDeleting}
	<div
		class="book-card"
		style:transform={isDragging ? `translateX(${currentX}px)` : 'translateX(0)'}
		style:transition={isDragging ? 'none' : 'transform 0.3s ease-out'}
		ontouchstart={handleTouchStart}
		ontouchmove={handleTouchMove}
		ontouchend={handleTouchEnd}
		in:fade={{ duration: 300, delay: index * 50 }}
	>
		<Card class="overflow-hidden cursor-pointer hover:shadow-lg transition-shadow">
			<CardContent class="p-0">
				<div class="flex gap-4 p-4">
					{#if book.cover}
						<img
							src={book.cover}
							alt={book.title}
							class="w-20 h-28 object-cover rounded-md flex-shrink-0 shadow-md"
						/>
					{:else}
						<div
							class="w-20 h-28 bg-muted rounded-md flex-shrink-0 flex items-center justify-center"
						>
							<span class="text-muted-foreground text-xs text-center px-2">Нет обложки</span>
						</div>
					{/if}

					<div class="flex-1 min-w-0 flex flex-col justify-between">
						<div>
							<h3 class="font-semibold text-lg truncate">{book.title}</h3>
							<p class="text-sm text-muted-foreground truncate">{book.author}</p>
						</div>

						<div class="mt-2">
							<div class="flex items-center justify-between mb-1">
								<span class="text-xs text-muted-foreground">Прогресс</span>
								<span class="text-xs font-medium">{Math.round(book.progress)}%</span>
							</div>
							<Progress value={book.progress} class="h-2" />
						</div>
					</div>
				</div>
			</CardContent>
		</Card>
	</div>
{/if}

<style>
	.book-card {
		width: 100%;
	}
</style>
