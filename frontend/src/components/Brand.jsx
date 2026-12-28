import { Link } from 'react-router';

export default function Brand() {
  return (
    <Link className="brand" to="/" aria-label="ConflictFree home">
      <img src="/mark.svg" alt="" width="28" height="28" />
      ConflictFree
    </Link>
  );
}
