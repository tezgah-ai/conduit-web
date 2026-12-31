import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  fetchArticles,
  fetchDiscussedArticles,
  fetchDrafts,
  fetchFeed,
  fetchFollowedTags,
  fetchReadLater,
  fetchTags,
  type ArticleList,
  type ArticlePreview,
  type DiscussedArticle,
  type PopularTag,
} from './api';
import { prefetchArticlePage } from './articlePageLoader';
import { avatarSrc } from './avatar';
import { ContentWarningLabel } from './ContentWarning';
import { Cover } from './Cover';
import { CoversHidden } from './coversHidden';
import { coverStyle } from './coverStyle';
import { DiscussedArticles } from './DiscussedArticles';
import { FavoriteButton } from './FavoriteButton';
import { formatDate, formatSchedule } from './format';
import { GROUPS_PATH } from './paths';
import { RandomArticleButton } from './RandomArticleButton';
import { SavedSearches } from './SavedSearches';
import { readSearchFilters, SEARCH_MAX_LENGTH, SearchBox } from './SearchBox';
import { storedToken, type Session } from './session';
import { TagAuthors } from './TagAuthors';
import { TagFollow } from './TagFollow';
import { UndoDelete } from './UndoDelete';

export const PAGE_SIZE = 20;
const HOME_PAGE_SIZE = 50;
const FOLLOWING_PATH = '/?feed=following';
const POPULAR_PATH = '/?feed=popular';

// Pozitif tam sayı olmayan her değer ilk sayfadır.
export function readPage(value: string | null): number {
  const page = value !== null && /^\d+$/.test(value) ? Number(value) : 1;
  return page > 0 ? page : 1;
}

const tagPath = (tag: string) => `/tag/${encodeURIComponent(tag)}`;

type CardProps = {
  article: ArticlePreview;
  onFavorite: (article: ArticlePreview) => void;
  // Yalnızca sabit makalenin öne alındığı listede true.
  showPinned?: boolean;
  // Yalnızca okuma listesinde true.
  showProgress?: boolean;
  // true ise yazar satırı başlık ve açıklamanın altındadır.
  authorBelow?: boolean;
  // Dergi yerleşimindeki yeri; verilmezse liste satırıdır.
  variant?: 'lead' | 'card';
  // Verilirse makalenin listede hangi takip edilen etiket yüzünden bulunduğu yazılır.
  reasonTag?: string;
  // Kartın altına konan, sayfaya özgü düğme.
  action?: ReactNode;
  // Sayfanın kendi başlığı olan listede true: kart başlıkları alt başlıktır.
  subheading?: boolean;
  // true ise karta favori düğmesi konmaz.
  hideFavorite?: boolean;
};

export function ArticleCard(props: CardProps) {
  const { article, onFavorite, showPinned, showProgress, authorBelow, variant, reasonTag } = props;
  const { action, subheading, hideFavorite } = props;
  const [errors, setErrors] = useState<string[]>([]);
  const { author } = article;
  const profilePath = `/profile/${encodeURIComponent(author.username)}`;
  const hideCovers = useContext(CoversHidden);
  // Kapaklar gizliyken manşet kapak rengi almaz ve sayfa içeriğiyle aynı hizada durur.
  const leadClass = hideCovers ? 'lead-article container' : 'lead-article cover-lead';

  const meta = (
    <div className="article-meta">
      <Link to={profilePath}>
        <img src={avatarSrc(author)} alt="" />
      </Link>
      <div className="info">
        <Link to={profilePath} className="author">
          {author.username}
        </Link>
        <span className="date">{formatDate(article.createdAt)}</span>
        {article.publishAt && <span className="date">{formatSchedule(article.publishAt)}</span>}
      </div>
      {!article.draft && !hideFavorite && (
        <FavoriteButton
          article={article}
          className="pull-xs-right"
          onChange={onFavorite}
          onErrors={setErrors}
        />
      )}
    </div>
  );

  return (
    <div
      className={
        variant
          ? `article-preview ${variant === 'lead' ? leadClass : 'card-article'}`
          : 'article-preview'
      }
      style={variant === 'lead' && !hideCovers ? coverStyle(article.tagList[0]) : undefined}
    >
      {!hideCovers && <Cover title={article.title} tag={article.tagList[0]} />}
      <div className="preview-body">
        {!authorBelow && meta}
        {errors.length > 0 && (
          <ul className="error-messages">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        {reasonTag !== undefined && <div className="feed-reason">{`${reasonTag} etiketinden`}</div>}
        {showPinned && article.pinned && <span className="tag-default tag-pill">Sabitlendi</span>}
        <ContentWarningLabel warning={article.contentWarning} />
        <Link to={`/article/${encodeURIComponent(article.slug)}`} className="preview-link">
          <h1 aria-level={subheading ? 2 : undefined}>{article.title}</h1>
          <p>{article.description}</p>
          <span>Devamını oku...</span>
          <ul className="tag-list">
            {article.tagList.map((tag) => (
              <li className="tag-default tag-pill tag-outline" key={tag}>
                {tag}
              </li>
            ))}
          </ul>
        </Link>
        {authorBelow && meta}
        {showProgress && article.readingProgress > 0 && (
          <span className="reading-progress">
            {article.readingProgress >= 100 ? 'Okundu' : `%${article.readingProgress} okundu`}
          </span>
        )}
        {action}
      </div>
    </div>
  );
}

// Sayfadaki en çok beğenilen (eşitlikte en yeni) makaleyi başa alır; kalanların sırası korunur.
function leadFirst(articles: ArticlePreview[]) {
  if (articles.length === 0) return articles;
  const lead = articles.reduce((best, article) => {
    const difference =
      article.favoritesCount - best.favoritesCount ||
      Date.parse(article.createdAt) - Date.parse(best.createdAt);
    return difference > 0 ? article : best;
  });
  return [lead, ...articles.filter((article) => article !== lead)];
}

// Ana sayfada liste, etiket kenar çubuğuyla yan yana durur.
function HomeSplit({ aside, children }: { aside: ReactNode; children?: ReactNode }) {
  return (
    <div className="container home-split">
      <div className="home-list">{children}</div>
      {aside}
    </div>
  );
}

type PaginationProps = { path: string; page: number; count: number; pageSize?: number };

export function Pagination({ path, page, count, pageSize = PAGE_SIZE }: PaginationProps) {
  const pages = Math.ceil(count / pageSize);
  if (pages <= 1) return null;
  const separator = path.includes('?') ? '&' : '?';

  return (
    <ul className="pagination">
      {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
        <li className={number === page ? 'page-item active' : 'page-item'} key={number}>
          <Link className="page-link" to={number === 1 ? path : `${path}${separator}page=${number}`}>
            {number}
          </Link>
        </li>
      ))}
    </ul>
  );
}

type FeedProps = {
  path: string;
  page: number;
  pageSize?: number;
  sort?: 'favorites';
  tag?: string;
  author?: string;
  favorited?: string;
  q?: string;
  period?: 'week' | 'month' | 'year';
  year?: number;
  // true ise süzgeçler yerine oturumlu kullanıcının kişisel akışı alınır.
  following?: boolean;
  // true ise oturumlu kullanıcının taslakları alınır.
  drafts?: boolean;
  // true ise oturumlu kullanıcının okuma listesi alınır.
  readLater?: boolean;
  // true ise oturumlu kullanıcının susturduğu etiketlerin makaleleri gizlenir.
  hideMuted?: boolean;
  emptyMessage?: string;
  // true ise `author` listesinde sabit makale üstte gelir ve işaretlenir.
  pinnedFirst?: boolean;
  // Liste isteği sonuçlanıp ekrana yansıdıktan sonra çağrılır.
  onSettled?: () => void;
  // true ise kartlarda yazar satırı başlığın altındadır.
  authorBelow?: boolean;
  // true ise liste dergi düzeninde açılır: manşet, üç kart ve satırlar.
  magazine?: boolean;
  // Verilirse ana sayfa yerleşimi kullanılır ve satırların yanında gösterilir.
  aside?: ReactNode;
  // Kişisel akışta takip edilen etiketler; takip edilmeyen yazarın kartındaki not bunlardan çıkar.
  followedTags?: string[];
};

// `key` süzgece ve sayfaya bağlıdır: adres değişince eski liste gösterilmez.
export function Feed({
  path,
  page,
  pageSize = PAGE_SIZE,
  sort,
  tag,
  author,
  favorited,
  q,
  period,
  year,
  following,
  drafts,
  readLater,
  hideMuted,
  emptyMessage = 'Henüz makale yok.',
  pinnedFirst,
  onSettled,
  authorBelow,
  magazine,
  aside,
  followedTags,
}: FeedProps) {
  const [list, setList] = useState<ArticleList | { status: 'loading' }>({ status: 'loading' });

  // Cevap yalnızca favori alanları için kullanılır; kartın öteki verisi değişmez.
  function applyFavorite({ slug, favorited, favoritesCount }: ArticlePreview) {
    setList((current) =>
      current.status !== 'ok'
        ? current
        : {
            ...current,
            articles: current.articles.map((article) =>
              article.slug === slug ? { ...article, favorited, favoritesCount } : article,
            ),
          },
    );
  }

  useEffect(() => {
    let active = true;
    const range = { limit: pageSize, offset: (page - 1) * pageSize };
    const request = drafts
      ? fetchDrafts(range, storedToken() ?? '')
      : following
        ? fetchFeed(range, storedToken() ?? '')
        : readLater
          ? fetchReadLater(range, storedToken() ?? '')
          : fetchArticles(
              {
                ...range,
                sort,
                tag,
                author,
                favorited,
                q,
                period,
                year,
                pinnedFirst,
                // Ziyaretçinin susturduğu etiket yoktur.
                hideMuted: hideMuted && storedToken() !== null,
              },
              storedToken(),
            );
    request.then((result) => {
      if (!active) return;
      // Manşet yalnızca liste yüklenirken seçilir; favori işlemi sırayı değiştirmez.
      setList(
        magazine && result.status === 'ok'
          ? { ...result, articles: leadFirst(result.articles) }
          : result,
      );
    });
    return () => {
      active = false;
    };
  }, [
    sort,
    tag,
    author,
    favorited,
    q,
    period,
    year,
    following,
    drafts,
    readLater,
    hideMuted,
    pinnedFirst,
    page,
    pageSize,
    magazine,
  ]);

  const settled = list.status !== 'loading';

  useEffect(() => {
    if (settled) onSettled?.();
  }, [settled, onSettled]);

  const card = (article: ArticlePreview, variant?: CardProps['variant']) => (
    <ArticleCard
      article={article}
      onFavorite={applyFavorite}
      showPinned={pinnedFirst}
      showProgress={readLater}
      authorBelow={authorBelow}
      variant={variant}
      reasonTag={
        article.author.following
          ? undefined
          : article.tagList.find((name) => followedTags?.includes(name))
      }
      key={article.slug}
    />
  );
  const articles = list.status === 'ok' ? list.articles : [];
  const lead = magazine ? articles.slice(0, 1) : [];
  // Üç kart ancak manşetle birlikte en az dört makale varsa gösterilir.
  const trio = magazine && articles.length >= 4 ? articles.slice(1, 4) : [];
  const rest = articles.slice(lead.length + trio.length);

  const content =
    list.status === 'ok' ? (
      <>
        {articles.length === 0 && <div className="empty-feed-message">{emptyMessage}</div>}
        {rest.map((article) => card(article))}
        <Pagination path={path} page={page} pageSize={pageSize} count={list.articlesCount} />
      </>
    ) : (
      list.status === 'error' && <p>{list.message}</p>
    );

  // Yüklenirken de aynı ağaç döner: kenar çubuğu liste gelince baştan kurulmaz.
  return (
    <>
      {lead.map((article) => card(article, 'lead'))}
      {trio.length > 0 && (
        <div className="container card-trio">{trio.map((article) => card(article, 'card'))}</div>
      )}
      {aside === undefined ? content : <HomeSplit aside={aside}>{content}</HomeSplit>}
    </>
  );
}

export function HomePage({ session }: { session: Session }) {
  const { tag } = useParams();
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const [tags, setTags] = useState<PopularTag[]>([]);
  const signedIn = session.status === 'authenticated';
  // Arama yalnızca ana sayfadadır ve Global Feed içinde yapılır. Boş metin aramasız sayılır.
  const query = (searchParams.get('q') ?? '').slice(0, SEARCH_MAX_LENGTH);
  const q = tag === undefined ? query.trim() || undefined : undefined;
  // Ziyaretçiye kişisel akış adresinde de Global Feed gösterilir.
  const following =
    tag === undefined &&
    q === undefined &&
    searchParams.get('feed') === 'following' &&
    session.status !== 'unauthenticated';
  const popular = tag === undefined && q === undefined && searchParams.get('feed') === 'popular';
  // Tarih aralığı ve sıralama seçimi yalnızca aramada uygulanır.
  const { period, sort } =
    q === undefined ? { period: undefined, sort: undefined } : readSearchFilters(searchParams);
  const searchParts = new URLSearchParams();
  if (q !== undefined) searchParts.set('q', q);
  if (period !== undefined) searchParts.set('period', period);
  if (sort !== undefined) searchParts.set('sort', sort);
  const homePath = q === undefined ? '/' : `/?${searchParts}`;
  const path = following
    ? FOLLOWING_PATH
    : popular
      ? POPULAR_PATH
      : tag === undefined
        ? homePath
        : tagPath(tag);

  // Takip edilen etiketler yalnızca kişisel akışta istenir; alınamazsa liste ve notlar çizilmez.
  const [followedTags, setFollowedTags] = useState<string[]>([]);
  useEffect(() => {
    const token = storedToken();
    if (!following || !token) return;
    let active = true;
    fetchFollowedTags(token).then((result) => {
      if (active && result.ok) setFollowedTags(result.tags);
    });
    return () => {
      active = false;
      setFollowedTags([]);
    };
  }, [following]);

  // Kenar çubuğu sekme değişince yeniden kurulduğu için liste burada tutulur. Etiket sayfasında
  // istenmez; çıkış yapılınca ziyaretçinin listesi yeniden alınır.
  const [discussed, setDiscussed] = useState<DiscussedArticle[]>([]);
  const showDiscussed = tag === undefined;
  const signedOut = session.status === 'unauthenticated';
  useEffect(() => {
    if (!showDiscussed) return;
    let active = true;
    fetchDiscussedArticles(storedToken()).then((result) => {
      if (active) setDiscussed(result);
    });
    return () => {
      active = false;
      setDiscussed([]);
    };
  }, [showDiscussed, signedOut]);

  // Dar ekranda sekme satırı kayar: seçili sekme, sayfa kaydırılmadan satırın içine getirilir.
  const tabs = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const row = tabs.current!;
    const selected = row.querySelector('.active');
    if (!selected) return;
    const view = row.getBoundingClientRect();
    const tab = selected.getBoundingClientRect();
    if (tab.left < view.left) row.scrollLeft += tab.left - view.left;
    // Satırdan geniş sekmenin başı görünür kalır.
    else if (tab.right > view.right) {
      row.scrollLeft += Math.min(tab.left - view.left, tab.right - view.right);
    }
  }, [tag, following, popular, signedIn]);

  const sidebar = (
    <div className="sidebar">
      <p>Popüler Etiketler</p>
      <div className="tag-list">
        {tags.map(({ name, count }) => (
          <Link className="tag-pill tag-default" to={tagPath(name)} key={name} title={name}>
            <span className="sidebar-tag-name">{name}</span>
            {count !== undefined && (
              <>
                {' '}
                <span className="sidebar-tag-count">({count})</span>
              </>
            )}
          </Link>
        ))}
      </div>
<<<<<<< HEAD
      {showDiscussed && <DiscussedArticles articles={discussed} />}
=======
      <Link className="all-tags" to="/tags">
        Tüm etiketler
      </Link>
>>>>>>> origin/main
    </div>
  );

  // Kişisel akış istenmişse oturum belli olmadan hiçbir liste gösterilmez.
  function renderList() {
    if (following && session.status === 'loading') return <HomeSplit aside={sidebar} />;
    if (following && session.status === 'unavailable') {
      return (
        <HomeSplit aside={sidebar}>
          <p>İstek tamamlanamadı</p>
        </HomeSplit>
      );
    }
    return (
      <Feed
        key={JSON.stringify([following, popular, tag, q, period, sort, page])}
        path={path}
        pageSize={HOME_PAGE_SIZE}
        sort={popular ? 'favorites' : sort}
        tag={tag}
        q={q}
        period={period}
        following={following}
        hideMuted={tag === undefined && q === undefined && !following}
        page={page}
        onSettled={prefetchArticlePage}
        magazine={tag === undefined && q === undefined && page === 1}
        aside={sidebar}
        followedTags={following ? followedTags : undefined}
      />
    );
  }

  useEffect(() => {
    let active = true;
    fetchTags().then((result) => {
      if (active) setTags(result);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="home-page">
      <UndoDelete />
      <div className="container page home-top">
        {tag === undefined && (
          <div className="search-row">
            <SearchBox q={query} />
            <RandomArticleButton />
          </div>
        )}
        {tag === undefined && session.status === 'authenticated' && (
          // `key`: kullanıcı değişince önceki kullanıcının aramaları taşınmaz.
          <SavedSearches key={session.user.username} q={q} period={period} sort={sort} />
        )}
        <div className="feed-toggle">
          <ul className="nav nav-pills outline-active" ref={tabs}>
            {signedIn && (
              <li className="nav-item">
                <Link className={following ? 'nav-link active' : 'nav-link'} to={FOLLOWING_PATH}>
                  Akışım
                </Link>
              </li>
            )}
            <li className="nav-item">
              <Link
                className={
                  tag === undefined && !following && !popular ? 'nav-link active' : 'nav-link'
                }
                to="/"
              >
                Genel Akış
              </Link>
            </li>
            <li className="nav-item">
              <Link className={popular ? 'nav-link active' : 'nav-link'} to={POPULAR_PATH}>
                En Beğenilenler
              </Link>
            </li>
            {tag !== undefined && (
              <li className="nav-item">
                <Link className="nav-link active" to={tagPath(tag)}>
                  {tag}
                </Link>
              </li>
            )}
          </ul>
        </div>
        {tag !== undefined && (
          // `key`: etiket ya da oturum değişince önceki takip ve susturma durumu taşınmaz.
          <TagFollow
            key={JSON.stringify([tag, session.status === 'unauthenticated'])}
            tag={tag}
            signedOut={session.status === 'unauthenticated'}
          />
        )}
        {tag !== undefined && (
          // `key`: etiket ya da oturum değişince önceki liste taşınmaz.
          <TagAuthors
            key={JSON.stringify(['authors', tag, session.status === 'unauthenticated'])}
            tag={tag}
          />
        )}
        {following && signedIn && (
          <Link className="groups-link" to={GROUPS_PATH}>
            Gruplarım
          </Link>
        )}
        {following && followedTags.length > 0 && (
          <ul className="followed-tags">
            {followedTags.map((name) => (
              <li key={name}>
                <Link className="tag-pill tag-default" to={tagPath(name)}>
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {renderList()}
    </div>
  );
}
