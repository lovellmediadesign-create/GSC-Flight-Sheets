import { useState } from 'react';
import { ChevronDown, ClipboardList } from 'lucide-react';

interface RegistrationSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder: string;
  className?: string;
  selectClassName?: string;
  onSaveCustomReg?: (reg: string) => void;
}

export function RegistrationSelect({
  value,
  onChange,
  options,
  placeholder,
  className = "",
  selectClassName = "",
  onSaveCustomReg
}: RegistrationSelectProps) {
  const [isCustomMode, setIsCustomMode] = useState(false);

  const normalizedValue = value || "";
  // If value is not empty and not in the list of options, it's custom.
  const isValueCustom = normalizedValue !== "" && !options.includes(normalizedValue);

  const showInput = isCustomMode || isValueCustom;

  if (showInput) {
    return (
      <div className={`relative flex items-center gap-1 ${className}`}>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          onBlur={() => {
            if (value && value.trim()) {
              onSaveCustomReg?.(value.trim().toUpperCase());
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (value && value.trim()) {
                onSaveCustomReg?.(value.trim().toUpperCase());
              }
              (e.target as HTMLInputElement).blur();
            }
          }}
          placeholder={placeholder}
          id={`custom-input-${placeholder.toLowerCase()}-${value}`}
          className="w-full bg-white rounded border border-gray-200 px-2 py-1 text-xs uppercase font-mono font-bold text-center focus:outline-none focus:ring-1 focus:ring-[#4169E1] focus:border-[#4169E1] transition-all"
        />
        <button
          type="button"
          id={`btn-select-${placeholder.toLowerCase()}`}
          onClick={() => {
            setIsCustomMode(false);
            onChange(""); // Reset to empty to select from list
          }}
          title="Select from list"
          className="p-1 text-gray-400 hover:text-[#4169E1] hover:bg-gray-100 rounded transition-colors shrink-0"
        >
          <ClipboardList className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const isEmpty = !value;

  return (
    <div className={`relative flex items-center w-full ${className}`}>
      <select
        value={value}
        id={`select-${placeholder.toLowerCase()}-${value}`}
        onChange={(e) => {
          if (e.target.value === "__custom__") {
            setIsCustomMode(true);
            onChange("");
          } else {
            onChange(e.target.value);
          }
        }}
        className={`w-full py-1 pl-2 pr-6 text-xs text-center font-mono font-bold uppercase tracking-wide cursor-pointer rounded transition-all appearance-none focus:ring-1 focus:ring-[#4169E1] focus:border-[#4169E1] focus:bg-white ${
          isEmpty 
            ? 'bg-slate-100 border border-slate-300 text-gray-700 hover:bg-slate-200 hover:border-slate-400 placeholder:text-gray-500 shadow-xs' 
            : `bg-transparent border border-transparent text-gray-800 ${selectClassName}`
        }`}
      >
        <option value="" className="text-gray-400 font-sans font-normal text-xs">-- {placeholder} --</option>
        {options.map((option) => (
          <option key={option} value={option} className="font-mono bg-white text-gray-900 font-bold">
            {option}
          </option>
        ))}
        <option value="__custom__" className="text-blue-600 bg-blue-50/50 font-sans font-bold text-xs py-1">
          📝 Custom Entry...
        </option>
      </select>
      <div className="absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400 shrink-0">
        <ChevronDown className="w-3.5 h-3.5" />
      </div>
    </div>
  );
}
