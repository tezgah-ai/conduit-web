import { Link } from 'react-router';

export function App() {
  return (
    <nav className="navbar navbar-light">
      <div className="container">
        <Link className="navbar-brand" to="/">
          conduit
        </Link>
      </div>
    </nav>
  );
}
