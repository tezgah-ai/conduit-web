import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { createGroup, fetchGroups, type FollowGroup } from './api';
import { ErrorMessages } from './ErrorMessages';
import { NewListForm } from './NewListForm';
import { GROUPS_PATH } from './paths';
import { storedToken } from './session';

export function GroupsPage() {
  const [groups, setGroups] = useState<FollowGroup[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchGroups(storedToken() ?? '').then((result) => {
      if (!active) return;
      if (result.ok) setGroups(result.groups);
      else setErrors(result.errors);
    });
    return () => {
      active = false;
    };
  }, []);

  async function create(name: string) {
    setErrors([]);
    const result = await createGroup(storedToken() ?? '', name);
    if (!result.ok) {
      setErrors(result.errors);
      return false;
    }
    setGroups((current) => [...(current ?? []), result.group]);
    return true;
  }

  return (
    <div className="groups-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Gruplarım</h1>
            <ErrorMessages errors={errors} />
            {/* Form, grup cevabı gelmeden açılmaz: yeni grup gelen cevabın altında kaybolmaz. */}
            {groups && (
              <>
                <NewListForm label="Yeni grup adı" onCreate={create} />
                {groups.length === 0 ? (
                  <div className="empty-feed-message">Henüz grubunuz yok.</div>
                ) : (
                  <ul className="reading-lists">
                    {groups.map((group) => (
                      <li key={group.id}>
                        <Link to={`${GROUPS_PATH}/${group.id}`}>
                          <span>{group.name}</span> <span>{group.authors.length} yazar</span>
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
