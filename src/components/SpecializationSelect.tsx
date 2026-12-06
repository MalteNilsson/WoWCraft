'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Listbox } from '@headlessui/react';
import { specializationIcon, specializationsFor, type Specialization } from '@/lib/specializations';

type GetCost = (specialization: number) => ReactNode;

/** Square picker beside the profession menu. Renders nothing for professions without specializations. */
export function SpecializationSelect({
  profession,
  value,
  onChange,
  getCost,
  className,
}: {
  profession: string;
  /** Chosen specialization id, or 0 for none. */
  value: number;
  onChange: (specialization: number) => void;
  /** Route total with that specialization chosen. */
  getCost: GetCost;
  /** Size of the square button. */
  className: string;
}) {
  const options = specializationsFor(profession);
  if (!options.length) return null;
  const current = options.find((option) => option.id === value);
  const label = current ? `${profession} specialization: ${current.name}` : `Select a ${profession} specialization`;

  return (
    <Listbox value={current?.id ?? 0} onChange={onChange}>
      {({ open }) => (
        <div className="relative flex shrink-0 self-center">
          <span className="pointer-events-none absolute bottom-full left-1/2 mb-0.5 -translate-x-1/2 text-[10px] font-semibold uppercase leading-none tracking-wide text-neutral-400" aria-hidden="true">Spec</span>
          <Listbox.Button
            aria-label={label}
            title={label}
            className={`flex items-center justify-center rounded-lg border transition ${className} ${current ? 'hover:brightness-125' : `border-dashed border-neutral-500 bg-neutral-800/80 ${open ? 'bg-neutral-700' : 'hover:bg-neutral-700/70'}`}`}
            style={current ? { borderColor: current.color, backgroundColor: `${current.color}33` } : undefined}
          >
            {current ? (
              <img src={specializationIcon(current.id)} alt="" className="h-full w-full rounded-[7px] object-cover" />
            ) : (
              <svg className="h-1/2 w-1/2 text-neutral-500" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                <circle cx="10" cy="10" r="7" />
                <path d="M5.05 5.05l9.9 9.9" />
              </svg>
            )}
          </Listbox.Button>
          <Listbox.Options className="absolute right-0 top-full z-50 mt-1 w-72 max-w-[calc(100vw-1rem)] overflow-auto rounded-md bg-neutral-800 py-1 text-xs shadow-lg ring-1 ring-black/40 focus:outline-none">
            <SpecializationOptions options={options} getCost={getCost} />
          </Listbox.Options>
        </div>
      )}
    </Listbox>
  );
}

/** Mounted only while the menu is open, so the totals are not planned until someone looks. */
function SpecializationOptions({ options, getCost }: { options: Specialization[]; getCost: GetCost }) {
  const [costs, setCosts] = useState<Record<number, ReactNode>>({});

  useEffect(() => {
    const ids = [0, ...options.map((option) => option.id)];
    let timer: number;
    // One route per tick keeps the menu responsive while the totals fill in.
    const next = (index: number) => {
      timer = window.setTimeout(() => {
        const id = ids[index];
        const cost = getCost(id);
        setCosts((known) => ({ ...known, [id]: cost }));
        if (index + 1 < ids.length) next(index + 1);
      }, 0);
    };
    setCosts({});
    next(0);
    return () => window.clearTimeout(timer);
  }, [options, getCost]);

  const total = (id: number) => <span className="ml-auto shrink-0">{costs[id] ?? <span className="text-neutral-500">…</span>}</span>;

  return (
    <>
      <Listbox.Option value={0} className={({ active }) => `flex cursor-pointer select-none items-center gap-2 px-2 py-1.5 ${active ? 'bg-neutral-700' : ''}`}>
        <span className="h-6 w-6 shrink-0 rounded border border-dashed border-neutral-500" aria-hidden="true" />
        <span className="truncate font-semibold text-neutral-300">No specialization</span>
        {total(0)}
      </Listbox.Option>
      {options.map((option) => (
        <Listbox.Option key={option.id} value={option.id} className={({ active, selected }) => `flex cursor-pointer select-none items-center gap-2 py-1.5 pr-2 ${option.parent ? 'pl-5' : 'pl-2'} ${active || selected ? 'bg-neutral-700' : ''}`}>
          <img src={specializationIcon(option.id)} alt="" className="h-6 w-6 shrink-0 rounded border object-cover" style={{ borderColor: option.color }} />
          <span className="truncate font-semibold" style={{ color: option.color }}>{option.name}</span>
          {total(option.id)}
        </Listbox.Option>
      ))}
    </>
  );
}
