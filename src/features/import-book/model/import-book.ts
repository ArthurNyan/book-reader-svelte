import { parseEPUB } from '$entities/book/lib/epub-parser';
import { saveBook, getProgress } from '$entities/book/lib/db';
import type { Book } from '$entities/book/model/types';
import { nanoid } from 'nanoid';

export async function importBook(
	file: File,
	fileHandle?: FileSystemFileHandle
): Promise<Book> {
	if (!file.name.toLowerCase().endsWith('.epub')) {
		throw new Error('Файл должен быть в формате EPUB');
	}

	const parsed = await parseEPUB(file);
	const id = nanoid();

	// Восстановление прогресса, если книга уже была загружена
	const existingProgress = await getProgress(id);
	const progress = existingProgress?.progress || 0;

	const book: Book = {
		id,
		title: parsed.title,
		author: parsed.author,
		cover: parsed.cover,
		fileName: file.name,
		fileType: file.type,
		progress,
		timestamp: Date.now()
	};

	// Сохраняем книгу и файл
	await saveBook(book, file);

	return book;
}

export async function importBooksFromPicker(): Promise<Book[]> {
	if (!('showOpenFilePicker' in window)) {
		throw new Error('File System Access API не поддерживается в этом браузере');
	}

	const fileHandles = await (window as any).showOpenFilePicker({
		types: [
			{
				description: 'EPUB файлы',
				accept: {
					'application/epub+zip': ['.epub']
				}
			}
		],
		multiple: true
	});

	const books: Book[] = [];

	for (const fileHandle of fileHandles) {
		const file = await fileHandle.getFile();
		try {
			const book = await importBook(file, fileHandle);
			books.push(book);
		} catch (error) {
			console.error(`Ошибка при импорте ${file.name}:`, error);
		}
	}

	return books;
}

export async function importBookFromInput(file: File): Promise<Book> {
	return importBook(file);
}
