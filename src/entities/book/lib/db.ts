import type { Book, BookProgress } from '../model/types';

const DB_NAME = 'BookReaderDB';
const DB_VERSION = 3; // Увеличена версия для добавления хранилища файлов
const BOOKS_STORE = 'books';
const PROGRESS_STORE = 'progress';
const FILES_STORE = 'files'; // Отдельное хранилище для Blob файлов

let db: IDBDatabase | null = null;

export async function initDB(): Promise<IDBDatabase> {
	if (db) return db;

	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			db = request.result;
			resolve(db);
		};

		request.onupgradeneeded = (event) => {
			const database = (event.target as IDBOpenDBRequest).result;
			const transaction = (event.target as IDBOpenDBRequest).transaction!;
			const oldVersion = event.oldVersion || 0;

			// Создание или обновление хранилища books
			let booksStore: IDBObjectStore;
			if (!database.objectStoreNames.contains(BOOKS_STORE)) {
				booksStore = database.createObjectStore(BOOKS_STORE, { keyPath: 'id' });
			} else {
				booksStore = transaction.objectStore(BOOKS_STORE);
			}

			// Создание индекса timestamp, если его нет
			if (!booksStore.indexNames.contains('timestamp')) {
				try {
					booksStore.createIndex('timestamp', 'timestamp', { unique: false });
				} catch (e) {
					// Индекс уже существует или ошибка создания
					console.warn('Не удалось создать индекс timestamp для books:', e);
				}
			}

			// Создание или обновление хранилища progress
			let progressStore: IDBObjectStore;
			if (!database.objectStoreNames.contains(PROGRESS_STORE)) {
				progressStore = database.createObjectStore(PROGRESS_STORE, { keyPath: 'bookId' });
			} else {
				progressStore = transaction.objectStore(PROGRESS_STORE);
			}

			// Создание индекса timestamp, если его нет
			if (!progressStore.indexNames.contains('timestamp')) {
				try {
					progressStore.createIndex('timestamp', 'timestamp', { unique: false });
				} catch (e) {
					// Индекс уже существует или ошибка создания
					console.warn('Не удалось создать индекс timestamp для progress:', e);
				}
			}

			// Создание хранилища для файлов (Blob)
			if (!database.objectStoreNames.contains(FILES_STORE)) {
				database.createObjectStore(FILES_STORE);
			}
		};
	});
}

export async function saveBook(book: Book, file?: File | Blob): Promise<void> {
	const database = await initDB();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction([BOOKS_STORE, FILES_STORE], 'readwrite');
		const booksStore = transaction.objectStore(BOOKS_STORE);
		const filesStore = transaction.objectStore(FILES_STORE);

		// Сохраняем файл в отдельное хранилище, если передан
		if (file) {
			const fileBlobKey = book.id;
			filesStore.put(file, fileBlobKey);
			book.fileBlobKey = fileBlobKey;
		}

		const request = booksStore.put(book);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve();
	});
}

export async function getAllBooks(): Promise<Book[]> {
	const database = await initDB();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction([BOOKS_STORE], 'readonly');
		const store = transaction.objectStore(BOOKS_STORE);
		
		// Проверяем наличие индекса перед использованием
		let request: IDBRequest<Book[]>;
		if (store.indexNames.contains('timestamp')) {
			const index = store.index('timestamp');
			request = index.getAll();
		} else {
			// Fallback: используем getAll() и сортируем вручную
			request = store.getAll();
		}

		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const books = request.result || [];
			// Сортируем по timestamp (новые первыми)
			const sortedBooks = books.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
			resolve(sortedBooks);
		};
	});
}

export async function getBook(id: string): Promise<Book | null> {
	const database = await initDB();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction([BOOKS_STORE], 'readonly');
		const store = transaction.objectStore(BOOKS_STORE);
		const request = store.get(id);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const book = request.result;
			if (!book) {
				resolve(null);
				return;
			}
			resolve(book);
		};
	});
}

// Вспомогательная функция для получения File объекта из Book
export async function bookToFile(book: Book): Promise<File> {
	const database = await initDB();
	
	const fileBlobKey = book.fileBlobKey || book.id; // Используем id как fallback

	return new Promise((resolve, reject) => {
		const transaction = database.transaction([FILES_STORE], 'readonly');
		const store = transaction.objectStore(FILES_STORE);
		const request = store.get(fileBlobKey);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const blob = request.result as Blob;
			if (!blob) {
				reject(new Error('Файл не найден в хранилище'));
				return;
			}
			const file = new File([blob], book.fileName, { type: book.fileType });
			resolve(file);
		};
	});
}

export async function deleteBook(id: string): Promise<void> {
	const database = await initDB();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction([BOOKS_STORE, PROGRESS_STORE, FILES_STORE], 'readwrite');
		const booksStore = transaction.objectStore(BOOKS_STORE);
		const progressStore = transaction.objectStore(PROGRESS_STORE);
		const filesStore = transaction.objectStore(FILES_STORE);

		const deleteBookRequest = booksStore.delete(id);
		const deleteProgressRequest = progressStore.delete(id);
		const deleteFileRequest = filesStore.delete(id);

		deleteBookRequest.onerror = () => reject(deleteBookRequest.error);
		deleteProgressRequest.onerror = () => reject(deleteProgressRequest.error);
		deleteFileRequest.onerror = () => reject(deleteFileRequest.error);

		transaction.oncomplete = () => resolve();
	});
}

export async function saveProgress(progress: BookProgress): Promise<void> {
	const database = await initDB();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction([PROGRESS_STORE], 'readwrite');
		const store = transaction.objectStore(PROGRESS_STORE);
		const request = store.put(progress);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve();
	});
}

export async function getProgress(bookId: string): Promise<BookProgress | null> {
	const database = await initDB();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction([PROGRESS_STORE], 'readonly');
		const store = transaction.objectStore(PROGRESS_STORE);
		const request = store.get(bookId);

		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result || null);
	});
}
