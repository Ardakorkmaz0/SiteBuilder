import { GithubIcon, InstagramIcon, XSocialIcon } from '../icons.jsx'
import { profileLinks } from '../../utils/profileLinks.js'
import StudioIcon from './StudioIcon.jsx'

const SOCIAL_ICONS = { github: GithubIcon, twitter: XSocialIcon, instagram: InstagramIcon }

function LinkIcon({ id }) {
  const Social = SOCIAL_ICONS[id]
  return Social ? <Social size={13} /> : <StudioIcon name="link" size={13} />
}

// Who a creator is: their name and what they say about themselves, on their
// own profile page and on the public one. `children` follows the links.
export default function CreatorIdentity({ profile, name, handle, bio, heading: Heading = 'h2', headingId, children }) {
  const links = profileLinks(profile)
  return (
    <div className="st-identity-text">
      <Heading id={headingId} className="st-identity-name">{name}</Heading>
      {handle && <span className="st-handle">@{handle}</span>}
      {profile?.headline && <p className="st-headline">{profile.headline}</p>}
      {bio && <p className="st-description">{bio}</p>}
      {(profile?.location || links.length > 0) && (
        <div className="st-profile-meta-links">
          {profile.location && <span><StudioIcon name="mappin" size={13} />{profile.location}</span>}
          {links.map(({ id, label, href }) => (
            <a key={id} href={href} target="_blank" rel="noopener noreferrer"><LinkIcon id={id} />{label}</a>
          ))}
        </div>
      )}
      {children}
    </div>
  )
}
