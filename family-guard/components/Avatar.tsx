interface AvatarProps {
  initials: string;
  name: string;
  photoUrl?: string | null;
  highlight?: boolean;
}

export function Avatar({ initials, name, photoUrl, highlight }: AvatarProps) {
  return (
    <div className={`fg-avatar ${highlight ? "gold" : ""}`} aria-hidden="true">
      {photoUrl ? (
        <img src={photoUrl} alt={name} referrerPolicy="no-referrer" />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}
