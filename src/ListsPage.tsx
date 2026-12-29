import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { createList, fetchLists, type ReadingList } from './api';
import { ErrorMessages } from './ErrorMessages';
import { NewListForm } from './NewListForm';
import { LISTS_PATH } from './paths';
import { storedToken } from './session';

export function ListsPage() {
  const [lists, setLists] = useState<ReadingList[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchLists(storedToken() ?? '').then((result) => {
      if (!active) return;
      if (result.ok) setLists(result.lists);
      else setErrors(result.errors);
    });
    return () => {
      active = false;
    };
  }, []);

  async function create(name: string) {
    setErrors([]);
    const result = await createList(storedToken() ?? '', name);
    if (!result.ok) {
      setErrors(result.errors);
      return false;
    }
    setLists((current) => [...(current ?? []), result.list]);
    return true;
  }

  return (
    <div className="lists-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Listelerim</h1>
            <ErrorMessages errors={errors} />
            {/* Form, liste cevabı gelmeden açılmaz: yeni liste gelen cevabın altında kaybolmaz. */}
            {lists && (
              <>
                <NewListForm onCreate={create} />
                {lists.length === 0 ? (
                  <div className="empty-feed-message">Henüz listeniz yok.</div>
                ) : (
                  <ul className="reading-lists">
                    {lists.map((list) => (
                      <li key={list.id}>
                        <Link to={`${LISTS_PATH}/${list.id}`}>
                          <span>{list.name}</span> <span>{list.articlesCount} yazı</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
