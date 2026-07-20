import { useState, useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';

interface PilotSelectProps {
  value: string;
  onChange: (val: string) => void;
  onBlur?: (val: string) => void;
  options: string[];
  placeholder: string;
  className?: string;
}

export function PilotSelect({
  value,
  onChange,
  onBlur,
  options = [],
  placeholder,
  className = ""
}: PilotSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        if (isOpen && onBlur) {
          onBlur(value);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, value, onBlur]);

  const normalizedValue = value || "";
  const filteredOptions = options.filter(opt => 
    opt.toLowerCase().includes(normalizedValue.toLowerCase())
  );

  return (
    <div className="relative w-full" ref={containerRef}>
      <input
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            setIsOpen(false);
            if (onBlur) {
              onBlur(value);
            }
            (e.target as HTMLInputElement).blur();
          }
        }}
        placeholder={placeholder}
        className={`${className} pr-6`}
      />
      
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen(prev => !prev);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none cursor-pointer"
      >
        <ChevronDown size={14} className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg z-50 py-1 scrollbar-thin">
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  onChange(opt);
                  setIsOpen(false);
                  if (onBlur) {
                    onBlur(opt);
                  }
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-blue-50/60 text-gray-800 font-bold font-sans text-xs hover:text-[#4169E1] transition-colors cursor-pointer"
              >
                {opt}
              </button>
            ))
          ) : (
            <div className="px-3.5 py-2 text-gray-400 italic text-xs font-medium font-sans">
              No matching pilots
            </div>
          )}
        </div>
      )}
    </div>
  );
}
