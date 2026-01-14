import type { Book } from '../model/types';

export async function parseEPUB(file: File): Promise<Omit<Book, 'id' | 'progress' | 'timestamp' | 'fileData' | 'fileName' | 'fileType'>> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();

		reader.onload = async (e) => {
			try {
				const arrayBuffer = e.target?.result as ArrayBuffer;
				const zip = await import('jszip');
				const JSZip = zip.default;
				const zipFile = await JSZip.loadAsync(arrayBuffer);

				// Поиск OPF файла через container.xml (стандартный способ)
				let opfPath: string | null = null;

				// Сначала пытаемся найти container.xml (поиск нечувствителен к регистру)
				const containerFileName = Object.keys(zipFile.files).find(
					(name) => name.toLowerCase().endsWith('container.xml') || name.toLowerCase().endsWith('meta-inf/container.xml')
				);
				
				if (containerFileName) {
					const containerFile = zipFile.files[containerFileName];
					if (containerFile && !containerFile.dir) {
						try {
							const containerContent = await containerFile.async('text');
							const parser = new DOMParser();
							const containerDoc = parser.parseFromString(containerContent, 'text/xml');
							
							// Ищем rootfile с правильным media-type
							let rootfile = containerDoc.querySelector('rootfile[media-type="application/oebps-package+xml"]');
							if (!rootfile) {
								// Пробуем альтернативный media-type
								rootfile = containerDoc.querySelector('rootfile[media-type="application/epub+zip"]');
							}
							if (!rootfile) {
								// Берем первый rootfile
								rootfile = containerDoc.querySelector('rootfile');
							}
							
							if (rootfile) {
								opfPath = rootfile.getAttribute('full-path');
							}
						} catch (err) {
							console.warn('Ошибка при парсинге container.xml:', err);
						}
					}
				}

				// Если не нашли через container.xml, ищем все .opf файлы
				if (!opfPath) {
					const opfFiles = Object.keys(zipFile.files).filter(
						(name) => name.endsWith('.opf') && !name.includes('__MACOSX')
					);
					if (opfFiles.length > 0) {
						opfPath = opfFiles[0];
					}
				}

				if (!opfPath) {
					reject(new Error('OPF файл не найден в EPUB архиве'));
					return;
				}

				// Нормализуем путь (убираем ведущий слэш)
				opfPath = opfPath.replace(/^\//, '');

				const opfFile = zipFile.files[opfPath];
				if (!opfFile) {
					reject(new Error(`OPF файл не найден по пути: ${opfPath}`));
					return;
				}

				const opfContent = await opfFile.async('text');
				const parser = new DOMParser();
				const opfDoc = parser.parseFromString(opfContent, 'text/xml');

				// Извлечение метаданных
				const title =
					opfDoc.querySelector('metadata > dc\\:title, metadata title')?.textContent ||
					file.name.replace(/\.epub$/i, '');
				const creator =
					opfDoc.querySelector('metadata > dc\\:creator, metadata creator')?.textContent ||
					'Неизвестный автор';

				// Поиск обложки
				let cover: string | undefined;
				
				// Ищем обложку через properties="cover-image"
				const coverItem = opfDoc.querySelector('manifest item[properties*="cover-image"]');
				if (coverItem) {
					const coverHref = coverItem.getAttribute('href');
					if (coverHref) {
						// Получаем директорию OPF файла для разрешения относительных путей
						const opfDir = opfPath.substring(0, opfPath.lastIndexOf('/') + 1);
						const coverPath = (opfDir + coverHref).replace(/\/+/g, '/').replace(/^\//, '');
						const coverFile = zipFile.files[coverPath];
						if (coverFile && !coverFile.dir) {
							const coverBlob = await coverFile.async('blob');
							// Конвертируем blob в base64 data URL для сохранения
							const reader = new FileReader();
							cover = await new Promise<string>((resolve) => {
								reader.onload = () => resolve(reader.result as string);
								reader.readAsDataURL(coverBlob);
							});
						}
					}
				}

				// Если обложка не найдена, ищем через guide или metadata
				if (!cover) {
					const guideCover = opfDoc.querySelector('guide reference[type="cover"]');
					if (guideCover) {
						const coverHref = guideCover.getAttribute('href');
						if (coverHref) {
							const opfDir = opfPath.substring(0, opfPath.lastIndexOf('/') + 1);
							const coverPath = (opfDir + coverHref).replace(/\/+/g, '/').replace(/^\//, '');
							const coverFile = zipFile.files[coverPath];
							if (coverFile && !coverFile.dir) {
								const coverBlob = await coverFile.async('blob');
								// Конвертируем blob в base64 data URL для сохранения
								const reader = new FileReader();
								cover = await new Promise<string>((resolve) => {
									reader.onload = () => resolve(reader.result as string);
									reader.readAsDataURL(coverBlob);
								});
							}
						}
					}
				}

				// Если обложка не найдена, ищем изображение в папке
				if (!cover) {
					const imageFiles = Object.keys(zipFile.files).filter(
						(name) =>
							name.match(/\.(jpg|jpeg|png|gif|webp)$/i) &&
							!name.includes('__MACOSX')
					);
					if (imageFiles.length > 0) {
						const firstImage = imageFiles[0];
						const imageBlob = await zipFile.files[firstImage].async('blob');
						// Конвертируем blob в base64 data URL для сохранения
						const reader = new FileReader();
						cover = await new Promise<string>((resolve) => {
							reader.onload = () => resolve(reader.result as string);
							reader.readAsDataURL(imageBlob);
						});
					}
				}

				resolve({
					title: title.trim(),
					author: creator.trim(),
					cover
				});
			} catch (error) {
				reject(error);
			}
		};

		reader.onerror = () => reject(reader.error);
		reader.readAsArrayBuffer(file);
	});
}
