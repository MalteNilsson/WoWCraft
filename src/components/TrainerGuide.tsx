'use client';

import { useState } from 'react';
import { FactionIcon, factionTextClass } from '@/components/FactionMark';
import { copyText } from '@/lib/shoppingList';
import { FormatMoney } from '@/lib/utils';
import { TITLES_FOR_RANK, mapPinCommand, trainerGroups, wayCommand,type Trainer, type TrainerGroup, type TrainerRank } from '@/lib/trainers';

type CopyState = { id: number; kind: 'pin' | 'way'; command: string; ok: boolean };

/** Where to learn a profession rank. Shown in place of the recipe details. */
export function TrainerGuide({
  profession,
  rank,
  skill,
  faction,
  game,
  needs,
  onClose,
}: {
  profession: string;
  rank: TrainerRank;
  /** Skill at which the guide trains this rank. */
  skill: number;
  /** Selected faction, whose trainers are listed first. */
  faction: string;
  game: 'forever' | 'tbc';
  /** Auction house items that teach the rank in place of a trainer, with their current unit price in copper. */
  needs: { itemId: number; name: string; quantity: number; unit: number }[];
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<CopyState | null>(null);
  const groups = trainerGroups(profession, rank, faction, game);

  const copy = async (id: number, kind: CopyState['kind'], command: string) => {
    setCopied({ id, kind, command, ok: await copyText(command) });
  };

  const copyButton = (trainer: Trainer, kind: CopyState['kind'], command: string, label: string, tone: string) => {
    const state = copied?.id === trainer.id && copied.kind === kind ? copied : null;
    return (
      <button type="button" title={command} onClick={() => copy(trainer.id, kind, command)} className={`flex-1 rounded border px-2 py-1.5 text-xs font-semibold transition-colors ${tone}`}>
        {state ? (state.ok ? 'Copied' : 'Copy below') : label}
      </button>
    );
  };

  const card = (trainer: Trainer) => {
    const pin = mapPinCommand(trainer);
    return (
      <li key={trainer.id} className="flex flex-col overflow-hidden rounded-lg border border-white/10 bg-neutral-950/60">
        <div className="relative aspect-[3/2] bg-neutral-900">
          {trainer.map && (
            <>
              <img src={`/maps/${trainer.zoneId}.jpg`} alt={`Map of ${trainer.zone}`} loading="lazy" className="h-full w-full" />
              <span
                aria-hidden="true"
                className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-red-600 shadow-[0_0_0_4px_rgba(220,38,38,0.35),0_1px_4px_rgba(0,0,0,0.9)]"
                style={{ left: `${trainer.x}%`, top: `${trainer.y}%` }}
              />
            </>
          )}
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/90 to-transparent px-2.5 pb-1.5 pt-6">
            <span className="truncate text-sm font-semibold text-[#e3b056]">{trainer.entrance ? `${trainer.entrance} entrance, ${trainer.zone}` : trainer.zone}</span>
            <span className="shrink-0 text-xs tabular-nums text-neutral-200">{trainer.x}, {trainer.y}</span>
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-2 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <a href={`https://www.wowhead.com/${game}/npc=${trainer.id}`} target="_blank" rel="noreferrer" title={trainer.title} className="truncate font-semibold text-white hover:underline">{trainer.name}</a>
            {trainer.rank && <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-300">{trainer.rank}</span>}
          </div>
          {trainer.directions && <p className="text-xs leading-relaxed text-neutral-300">{trainer.directions}</p>}
          {trainer.link && <a href={trainer.link.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-sky-300 hover:underline">{trainer.link.label} on Wowhead ↗</a>}
          <div className="mt-auto flex gap-2">
            {pin && copyButton(trainer, 'pin', pin, 'Map Pin', 'border-sky-500/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25')}
            {copyButton(trainer, 'way', wayCommand(trainer), 'TomTom', 'border-[#8a6a2f] bg-[#3a2c12] text-[#f6d98a] hover:bg-[#4a3918]')}
          </div>
          {copied?.id === trainer.id && !copied.ok && (
            <textarea readOnly value={copied.command} aria-label="Command to copy" onFocus={(event) => event.currentTarget.select()} className="h-16 w-full resize-none rounded border border-neutral-700 bg-neutral-900 p-1.5 font-mono text-[10px] text-neutral-100" />
          )}
        </div>
      </li>
    );
  };

  const heading = (group: TrainerGroup) => (
    <span className={`inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wide ${group.side === 'Neutral' ? 'text-yellow-200' : factionTextClass(group.side)}`}>
      {group.side !== 'Neutral' && <FactionIcon faction={group.side} className="h-5 w-5 shrink-0" />}
      {group.side}
      <span className="font-normal normal-case text-neutral-500">({group.trainers.length})</span>
    </span>
  );

  const grid = (trainers: Trainer[]) => <ul className="grid gap-3 sm:grid-cols-2">{trainers.map(card)}</ul>;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-6 pt-14 sm:px-6 desktop-layout:py-12">
      <div className="rounded-xl border border-[#e3b056]/20 bg-neutral-900/75 shadow-2xl shadow-black/40 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-3 border-b border-[#e3b056]/20 bg-gradient-to-r from-[#e3b056]/12 to-transparent px-4 py-5 sm:rounded-t-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <img src={`/icons/${profession.toLowerCase()}.webp`} alt="" className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-[#e3b056]/40" />
            <div className="min-w-0">
              <h3 className="text-base font-medium leading-6 tracking-tight text-white desktop-layout:text-lg">{rank} {profession} trainers</h3>
              <p className="text-sm text-neutral-400">
                Trained at skill {skill} in this guide
                {profession !== 'Cooking' && ` · taught by ${TITLES_FOR_RANK[rank].join(' and ')} trainers`}
                {profession === 'Cooking' && rank === 'Expert' && ' · learned from the Expert Cookbook'}
                {profession === 'Cooking' && rank === 'Artisan' && ' · learned by completing a quest'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close trainer list" className="shrink-0 rounded-md px-2 py-1 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white">✕</button>
        </div>
        <div className="px-4 py-4 sm:px-6">
          <p className="mb-4 text-sm leading-relaxed text-neutral-300">
            Copy a command, paste it into the game chat and press Enter. <span className="font-semibold text-sky-200">Map Pin</span> prints a link in chat that you click to place a pin on your map. <span className="font-semibold text-[#f6d98a]">TomTom</span> needs the TomTom addon.
          </p>
          {needs.length > 0 && (
            <section className="mb-5 rounded-xl border border-[#e3b056]/30 bg-[#e3b056]/5 p-3 sm:p-4">
              <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-[#e3b056]">
                {rank === 'Expert' ? 'Buy the Expert Cookbook' : 'Quest items to buy'}
              </h4>
              <p className="mb-3 text-sm text-neutral-300">
                {rank === 'Expert'
                  ? 'Buy it from the auction house or from the vendors below, then use it to learn Expert Cooking. Requires Cooking 125.'
                  : 'Buy these from the auction house and hand them in for the quest Clamlette Surprise.'}
              </p>
              <ul className="divide-y divide-white/5 rounded-lg border border-white/10 bg-neutral-950/60">
                {needs.map((item) => (
                  <li key={item.itemId} className="flex items-center gap-3 px-3 py-2">
                    <img src={`/icons/cooking-ranks/${item.itemId}.jpg`} alt="" className={`shrink-0 rounded-md ring-1 ring-white/20 ${needs.length === 1 ? 'h-14 w-14' : 'h-10 w-10'}`} />
                    <div className="min-w-0 flex-1">
                      <a href={`https://www.wowhead.com/${game}/item=${item.itemId}`} target="_blank" rel="noreferrer" className={`block truncate font-semibold text-white hover:underline ${needs.length === 1 ? 'text-lg' : ''}`}>
                        {item.quantity > 1 && <span className="mr-1 text-[#e3b056]">{item.quantity}×</span>}{item.name}
                      </a>
                      <div className="flex items-center gap-1 text-xs text-neutral-400">
                        {item.unit > 0 ? <><FormatMoney copper={item.unit} /> each</> : 'No auction price'}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm font-semibold">
                      {item.unit > 0 ? <FormatMoney copper={item.unit * item.quantity} /> : '—'}
                    </div>
                  </li>
                ))}
              </ul>
              {needs.length > 1 && (
                <div className="mt-2 flex items-center justify-between px-3 text-sm font-semibold">
                  <span className="text-neutral-300">Total</span>
                  <FormatMoney copper={needs.reduce((sum, item) => sum + item.unit * item.quantity, 0)} />
                </div>
              )}
            </section>
          )}
          {groups.length === 0 ? (
            <p className="rounded-lg border border-white/10 bg-neutral-950/60 px-3 py-4 text-sm text-neutral-300">
              No trainer location is recorded for this rank yet.
            </p>
          ) : (
            <div className="space-y-5">
              {groups.map((group) =>
                // The other faction's trainers stay folded away until asked for.
                group.side !== 'Neutral' && group.side !== faction ? (
                  <details key={group.side}>
                    <summary className="cursor-pointer select-none rounded py-1 text-neutral-400 hover:bg-white/5">{heading(group)}</summary>
                    <div className="mt-2">{grid(group.trainers)}</div>
                  </details>
                ) : (
                  <section key={group.side}>
                    <h4 className="mb-2">{heading(group)}</h4>
                    {grid(group.trainers)}
                  </section>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
