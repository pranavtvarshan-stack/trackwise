import React, { useEffect, useState } from 'react';
import { GoogleUser } from '../../types';

/** The person's Google picture, or their first letter if there is none or it cannot be loaded. */
export const AccountAvatar: React.FC<{ user: GoogleUser; className: string }> = ({ user, className }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [user.picture]);

  if (user.picture && !failed) {
    return (
      <img
        src={user.picture}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} rounded-full object-cover flex-shrink-0`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${className} rounded-full bg-accent text-white font-semibold flex items-center justify-center flex-shrink-0`}
    >
      {(user.name || user.email).charAt(0).toUpperCase()}
    </span>
  );
};
