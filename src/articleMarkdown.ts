// İndirilen Markdown dosyasının metni.
import type { Article } from './api';
import { formatDate } from './format';

// Başlık bölümündeki her değer tek satırda kalır.
const singleLine = (value: string) => value.replace(/\r\n|\r|\n/g, ' ');

export function articleMarkdown(article: Article): string {
  const { title, author, createdAt, contentWarning, body } = article;
  const details = [`- Yazar: ${singleLine(author.username)}`, `- Tarih: ${formatDate(createdAt)}`];
  if (contentWarning) details.push(`- İçerik uyarısı: ${singleLine(contentWarning)}`);
  // Gövde değiştirilmez; yalnızca sonundaki satır sonları tek satır sonuna iner.
  const text = body.replace(/[\r\n]+$/, '');
  return `# ${singleLine(title)}\n\n${details.join('\n')}\n\n${text}\n`;
}
