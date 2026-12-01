import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface AlbumCoverProps {
  src?: string;
  alt: string;
  sizeClass?: string;
  iconSizeClass?: string;
}

export const AlbumCover: React.FC<AlbumCoverProps> = ({
  src,
  alt,
  sizeClass = 'w-12 h-12 rounded-xl',
  iconSizeClass = 'w-5 h-5',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`${sizeClass} overflow-hidden bg-zinc-100 dark:bg-zinc-800 shrink-0 flex items-center justify-center`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <Disc3 className={`${iconSizeClass} text-zinc-400`} />
      )}
    </div>
  );
};
