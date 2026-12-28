import { Link } from 'react-router-dom'
import StudioAvatar from './StudioAvatar.jsx'
import StudioIcon from './StudioIcon.jsx'

export default function SearchPeople({ users }) {
  return (
    <ul className="st-people">
      {users.map((person) => {
        const name = person.display_name || person.username
        return (
          <li key={person.id}>
            <Link to={`/u/${person.id}`} className="st-result">
              <StudioAvatar name={name} url={person.avatar_url} />
              <span title={name}>{name}<small title={`@${person.username}`}>@{person.username}</small></span>
              <StudioIcon name="right" size={16} />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
