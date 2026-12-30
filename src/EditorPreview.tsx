import type { ArticleSource } from './api';
import { avatarSrc } from './avatar';
import { Cover } from './Cover';
import { coverStyle } from './coverStyle';
import { readingMinutes } from './format';
import { Markdown } from './Markdown';
import { SourceList } from './SourceList';

type Props = {
  title: string;
  description: string;
  body: string;
  tagList: string[];
  sources: ArticleSource[];
  author: { username: string; image: string | null };
  onBack: () => void;
};

// Yazının makale sayfasındaki görünümü. Kapağı gizleme tercihi burada uygulanmaz.
export function EditorPreview({ title, description, body, tagList, sources, author, onBack }: Props) {
  return (
    <div className="editor-preview article-page">
      <div className="banner cover-banner" style={coverStyle(tagList[0])}>
        <div className="container">
          <h1>{title}</h1>
          <p className="article-description">{description}</p>
          <div className="article-meta">
            <img src={avatarSrc(author)} alt="" />
            <div className="info">
              <span className="author">{author.username}</span>
              <span className="reading-time" style={{ fontSize: '0.8rem' }}>
                {readingMinutes(body)} dk okuma
              </span>
            </div>
          </div>
        </div>
        <Cover title={title} tag={tagList[0]} />
      </div>
      <div className="container page article-layout">
        <div className="article-main">
          <div className="row article-content">
            <div className="col-md-12">
              <Markdown source={body} newTab />
            </div>
          </div>
          <SourceList sources={sources} newTab />
          <ul className="tag-list">
            {tagList.map((tag) => (
              <li className="tag-default tag-pill tag-outline" key={tag}>
                {tag}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="preview-bar">
        <button className="btn btn-lg btn-outline-primary" type="button" onClick={onBack}>
          Yazmaya dön
        </button>
      </div>
    </div>
  );
}
