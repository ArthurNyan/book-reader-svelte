<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Progress } from '$lib/components/ui/progress';
	import * as Select from '$lib/components/ui/select';
	import { ChevronLeft, ChevronRight, Settings, X } from 'lucide-svelte';
	import type { Book } from '$entities/book/model/types';
	import { saveProgress, bookToFile } from '$entities/book/lib/db';
	import { fly, fade } from 'svelte/transition';

	let { book }: { book: Book } = $props();

	let bookInstance: any = $state(null);
	let rendition: any = $state(null);
	let currentLocation: any = $state(null);
	let progress = $state(book.progress || 0);
	let isLoading = $state(true);
	let showSettings = $state(false);
	let fontSize = $state(18);
	let theme = $state<'light' | 'dark'>('light');
	let containerRef: HTMLDivElement | null = $state(null);
	let saveProgressTimeout: ReturnType<typeof setTimeout> | null = $state(null);
	let isSaving = $state(false);
	let chapters = $state<Array<{ id: string; label: string; href: string }>>([]);
	let currentChapter = $state<string[]>([]);
	
	// Отслеживаем изменения currentChapter для перехода к главе
	$effect(() => {
		if (currentChapter.length > 0 && currentChapter[0]) {
			goToChapter(currentChapter[0]);
		}
	});

	onMount(async () => {
		try {
			console.log('Начало загрузки книги:', book.title);
			const ePub = (await import('epubjs')).default;
			
			// Создаем File объект из сохраненных данных
			console.log('Загрузка файла из IndexedDB...');
			const file = await bookToFile(book);
			console.log('Файл загружен:', file.name, file.size);
			
			// Пробуем использовать ArrayBuffer напрямую для epubjs
			const arrayBuffer = await file.arrayBuffer();
			console.log('ArrayBuffer создан, размер:', arrayBuffer.byteLength);
			
			// Инициализируем книгу с ArrayBuffer
			bookInstance = ePub(arrayBuffer);
			console.log('Экземпляр книги создан');
			
			// Ждем загрузки книги
			await bookInstance.ready;
			console.log('Книга готова');
			
			// Ждем, пока контейнер будет доступен
			await tick(); // Ждем обновления DOM
			
			// Пробуем несколько раз найти контейнер
			let attempts = 0;
			while (!containerRef && attempts < 10) {
				await tick();
				await new Promise(resolve => setTimeout(resolve, 50));
				attempts++;
			}
			
			if (containerRef) {
				console.log('Контейнер найден, размеры:', containerRef.clientWidth, containerRef.clientHeight);
				
				rendition = bookInstance.renderTo(containerRef, {
					width: containerRef.clientWidth || '100%',
					height: containerRef.clientHeight || '100%',
					spread: 'none',
					flow: 'paginated'
				});
				console.log('Rendition создан');

				// Загружаем locations для навигации
				if (!bookInstance.locations.length) {
					console.log('Загрузка locations...');
					await bookInstance.locations.generate(960); // Примерная ширина экрана
					console.log('Locations загружены:', bookInstance.locations.length);
				}

				// Загружаем список глав
				await loadChapters();

				// Восстанавливаем позицию или показываем первую страницу
				if (book.progress > 0 && bookInstance.locations.length > 0) {
					const targetLocation = Math.floor((book.progress / 100) * bookInstance.locations.length);
					console.log('Восстановление позиции:', targetLocation, 'из', bookInstance.locations.length);
					await rendition.display(bookInstance.locations.location(targetLocation));
				} else {
					console.log('Показ первой страницы');
					await rendition.display();
				}

				// Обработчик изменения страницы
				rendition.on('relocated', (location: any) => {
					currentLocation = location;
					updateProgress(location);
				});

				// Обработчик ошибок рендеринга
				rendition.on('rendered', () => {
					console.log('Страница отрендерена');
				});

				// Настройка темы и шрифта
				updateTheme();
				updateFontSize();

				isLoading = false;
				console.log('Книга успешно загружена');
			} else {
				console.error('Контейнер не найден');
				isLoading = false;
			}
		} catch (error) {
			console.error('Ошибка загрузки книги:', error);
			console.error('Детали ошибки:', error instanceof Error ? error.stack : error);
			isLoading = false;
		}
	});

	onDestroy(() => {
		if (bookInstance) {
			bookInstance.destroy();
		}
		if (rendition) {
			rendition.destroy();
		}
	});

	async function loadChapters() {
		if (!bookInstance) return;
		
		try {
			const navigation = bookInstance.navigation;
			if (navigation && navigation.toc) {
				const tocItems: Array<{ id: string; label: string; href: string }> = [];
				
				function processToc(items: any[]) {
					for (const item of items) {
						if (item.href) {
							tocItems.push({
								id: item.id || tocItems.length.toString(),
								label: item.label || `Глава ${tocItems.length + 1}`,
								href: item.href
							});
						}
						if (item.subitems && item.subitems.length > 0) {
							processToc(item.subitems);
						}
					}
				}
				
				processToc(navigation.toc);
				chapters = tocItems;
				console.log('Главы загружены:', chapters.length);
			}
		} catch (error) {
			console.error('Ошибка загрузки глав:', error);
		}
	}

	function updateProgress(location: any) {
		if (!bookInstance || !location) return;
		
		// Используем cfi для более точного расчета прогресса
		if (location.start && location.start.cfi) {
			try {
				const cfi = location.start.cfi;
				const percentage = bookInstance.locations.percentageFromCfi(cfi);
				if (percentage !== null && !isNaN(percentage)) {
					progress = Math.round(percentage * 100);
				} else if (bookInstance.locations.length > 0) {
					// Fallback на индекс
					const currentIndex = location.start.index || 0;
					progress = Math.round((currentIndex / bookInstance.locations.length) * 100);
				}
				
				// Обновляем текущую главу
				if (location.start.href) {
					const chapter = chapters.find(ch => ch.href === location.start.href);
					if (chapter && currentChapter[0] !== chapter.id) {
						currentChapter = [chapter.id];
					}
				}
				
				// Автосохранение прогресса
				saveProgressDebounced();
			} catch (error) {
				console.error('Ошибка обновления прогресса:', error);
			}
		}
	}

	function saveProgressDebounced() {
		if (saveProgressTimeout) {
			clearTimeout(saveProgressTimeout);
		}
		
		isSaving = true;
		saveProgressTimeout = setTimeout(async () => {
			try {
				await saveProgress({
					bookId: book.id,
					progress,
					lastChapter: currentLocation?.start?.href || undefined,
					timestamp: Date.now()
				});
			} catch (error) {
				console.error('Ошибка сохранения прогресса:', error);
			} finally {
				isSaving = false;
			}
		}, 1000); // Сохраняем через 1 секунду после последнего изменения
	}

	async function goNext() {
		if (rendition) {
			await rendition.next();
		}
	}

	async function goPrev() {
		if (rendition) {
			await rendition.prev();
		}
	}

	async function goToChapter(chapterId: string) {
		if (!rendition || !bookInstance) return;
		
		const chapter = chapters.find(ch => ch.id === chapterId);
		if (chapter) {
			try {
				await rendition.display(chapter.href);
				if (currentChapter[0] !== chapterId) {
					currentChapter = [chapterId];
				}
			} catch (error) {
				console.error('Ошибка перехода к главе:', error);
			}
		}
	}

	function updateFontSize() {
		if (rendition) {
			rendition.themes.fontSize(`${fontSize}px`);
		}
	}

	function updateTheme() {
		if (rendition) {
			if (theme === 'dark') {
				rendition.themes.default({
					body: {
						background: '#1e1e1e !important',
						color: '#e0e0e0 !important'
					}
				});
			} else {
				rendition.themes.default({
					body: {
						background: '#ffffff !important',
						color: '#000000 !important'
					}
				});
			}
		}
	}

	function handleFontSizeChange(newSize: number) {
		fontSize = newSize;
		updateFontSize();
	}

	function handleThemeChange(newTheme: 'light' | 'dark') {
		theme = newTheme;
		updateTheme();
	}
</script>

<div class="fixed inset-0 bg-background flex flex-col">
	<!-- Header -->
	<header
		class="flex items-center justify-between p-4 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 z-10"
		in:fly={{ y: -20, duration: 300 }}
	>
		<Button variant="ghost" size="icon" onclick={() => window.history.back()}>
			<X class="w-5 h-5" />
		</Button>

		<div class="flex-1 mx-4">
			<h2 class="text-sm font-semibold truncate">{book.title}</h2>
			<p class="text-xs text-muted-foreground truncate">{book.author}</p>
		</div>

		<Button
			variant="ghost"
			size="icon"
			onclick={() => (showSettings = !showSettings)}
		>
			<Settings class="w-5 h-5" />
		</Button>
	</header>

	<!-- Progress Bar -->
	<div class="px-4 py-2 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 z-10">
		<div class="flex items-center gap-2">
			<Progress value={progress} class="flex-1 h-2" />
			<span class="text-xs font-medium min-w-[3rem] text-right">{progress}%</span>
			{#if isSaving}
				<div
					class="w-2 h-2 rounded-full bg-primary animate-pulse"
					in:fade={{ duration: 200 }}
				/>
			{/if}
		</div>
		{#if chapters.length > 0}
			<div class="mt-2">
				<Select.Root bind:value={currentChapter} type="multiple">
					<Select.Trigger class="w-full h-8 text-xs">
						{chapters.find(ch => ch.id === currentChapter[0])?.label || 'Выберите главу'}
					</Select.Trigger>
					<Select.Content>
						{#each chapters as chapter}
							<Select.Item value={[chapter.id]}>
								{chapter.label}
							</Select.Item>
						{/each}
					</Select.Content>
				</Select.Root>
			</div>
		{/if}
	</div>

	<!-- Settings Panel -->
	{#if showSettings}
		<div
			class="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 p-4 z-10"
			in:fly={{ y: -10, duration: 300 }}
		>
			<div class="space-y-4">
				<div>
					<label class="text-sm font-medium mb-2 block">Размер шрифта: {fontSize}px</label>
					<input
						type="range"
						min="12"
						max="32"
						bind:value={fontSize}
						oninput={(e) => handleFontSizeChange(Number((e.target as HTMLInputElement).value))}
						class="w-full"
					/>
				</div>
				<div>
					<label class="text-sm font-medium mb-2 block">Тема</label>
					<div class="flex gap-2">
						<Button
							variant={theme === 'light' ? 'default' : 'outline'}
							size="sm"
							onclick={() => handleThemeChange('light')}
						>
							Светлая
						</Button>
						<Button
							variant={theme === 'dark' ? 'default' : 'outline'}
							size="sm"
							onclick={() => handleThemeChange('dark')}
						>
							Тёмная
						</Button>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- Reader Container -->
	<div class="flex-1 relative overflow-hidden" style="min-height: 0;">
		{#if isLoading}
			<div class="absolute inset-0 flex items-center justify-center">
				<div class="text-center">
					<div class="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
					<p class="text-sm text-muted-foreground">Загрузка книги...</p>
				</div>
			</div>
		{/if}
		<!-- Контейнер всегда присутствует в DOM, но скрыт во время загрузки -->
		<div 
			bind:this={containerRef} 
			class="w-full h-full"
			style="min-height: 100%; {isLoading ? 'display: none;' : ''}"
		></div>

	</div>

	<!-- Navigation Buttons (внизу) -->
	{#if !isLoading}
		<div class="absolute bottom-0 left-0 right-0 flex items-center justify-center gap-4 p-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-t z-10">
			<Button
				variant="secondary"
				size="icon"
				class="rounded-full shadow-lg"
				onclick={goPrev}
			>
				<ChevronLeft class="w-5 h-5" />
			</Button>
			<span class="text-xs text-muted-foreground min-w-[4rem] text-center">
				{progress}%
			</span>
			<Button
				variant="secondary"
				size="icon"
				class="rounded-full shadow-lg"
				onclick={goNext}
			>
				<ChevronRight class="w-5 h-5" />
			</Button>
		</div>
	{/if}
</div>

<style>
	:global(.epub-view) {
		background: transparent !important;
		width: 100% !important;
		height: 100% !important;
	}

	:global(.epub-container) {
		background: transparent !important;
		width: 100% !important;
		height: 100% !important;
	}

	:global(.epub-container > iframe) {
		width: 100% !important;
		height: 100% !important;
		border: none !important;
	}
</style>
