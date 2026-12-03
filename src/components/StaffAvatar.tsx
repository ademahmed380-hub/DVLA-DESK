import React from 'react';

interface StaffAvatarProps {
  name: string;
  color?: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export const StaffAvatar: React.FC<StaffAvatarProps> = ({
  name,
  color = '#0C2340',
  avatarUrl,
  size = 'md',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-11 h-11 text-sm'
        : 'w-9 h-9 text-xs';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass} rounded-md object-cover shrink-0 border border-slate-200`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-md flex items-center justify-center font-semibold text-white shrink-0 select-none tracking-wide`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
};
