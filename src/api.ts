export type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
};

export type CurrentUserResult =
  | { status: 'authenticated'; user: User }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' };

export type AuthResult = { ok: true; user: User } | { ok: false; errors: string[] };

const REQUEST_FAILED = 'İstek tamamlanamadı';

function readUser(body: any): User {
  if (typeof body?.user?.token !== 'string') throw new Error('invalid body');
  return body.user;
}

export async function fetchCurrentUser(token: string): Promise<CurrentUserResult> {
  try {
    const response = await fetch('/api/user', { headers: { Authorization: `Token ${token}` } });
    if (response.status === 401) return { status: 'unauthenticated' };
    if (!response.ok) return { status: 'unavailable' };
    return { status: 'authenticated', user: readUser(await response.json()) };
  } catch {
    return { status: 'unavailable' };
  }
}

export function postAuth(path: string, user: Record<string, string>): Promise<AuthResult> {
  return sendUser('POST', path, user);
}

export function putUser(token: string, user: Record<string, string>): Promise<AuthResult> {
  return sendUser('PUT', '/api/user', user, { Authorization: `Token ${token}` });
}

async function sendUser(
  method: 'POST' | 'PUT',
  path: string,
  user: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<AuthResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ user }),
    });
    const body = await response.json();
    if (response.ok) return { ok: true, user: readUser(body) };
    const errors = Object.entries<string[]>(body.errors).flatMap(([field, messages]) =>
      messages.map((message) => `${field} ${message}`),
    );
    return { ok: false, errors };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}
