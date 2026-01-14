export interface Book {
	id: string;
	title: string;
	author: string;
	cover?: string; // base64 data URL
	fileName: string;
	fileType: string;
	// Файл сохранен в IndexedDB как Blob (через отдельное хранилище)
	fileBlobKey?: string; // Ключ для получения Blob из отдельного хранилища
	progress: number; // 0-100
	lastChapter?: string;
	timestamp: number;
}

export interface BookProgress {
	bookId: string;
	progress: number; // 0-100
	lastChapter?: string;
	timestamp: number;
}
