import React from 'react';
import { getIcon } from './iconRegistry';

interface CategoryIconProps {
  name: string;
  className?: string;
  color?: string;
  size?: number;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({ 
  name, 
  className = "w-5 h-5", 
  color, 
  size = 20 
}) => {
  const IconComponent = getIcon(name);
  
  return (
    <span 
      className={`inline-flex items-center justify-center ${className}`}
      style={{ color: color || 'currentColor' }}
    >
      <IconComponent size={size} />
    </span>
  );
};

