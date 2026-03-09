import { X } from 'lucide-react';
import { tagStyle } from '../store';

interface Props {
  tag: string;
  onRemove?: () => void;
  size?: 'sm' | 'xs';
}

export default function TagBadge({ tag, onRemove, size = 'xs' }: Props) {
  const { color, bg } = tagStyle(tag);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-medium ${bg} ${color} ${size === 'xs' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'}`}>
      {tag}
      {onRemove && (
        <button onClick={onRemove} className="opacity-60 hover:opacity-100 transition-opacity">
          <X size={10} />
        </button>
      )}
    </span>
  );
}
