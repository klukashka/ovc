import { type UseQueryResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../lib/api/client.ts';
import {
  type Basket,
  type BasketEntry,
  type BankKind,
  addToBasket,
  basketKey,
  clearBasket,
  fetchBasket,
  removeFromBasket,
  reorderBasket,
} from './api.ts';

export function useBasket(): UseQueryResult<Basket> {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: basketKey,
    queryFn: async ({ signal }) => {
      const fetched = await fetchBasket(client, signal);
      const unseen = queryClient.getQueryData<Basket>(basketKey)?.dropped ?? 0;
      return { entries: fetched.entries, dropped: unseen + fetched.dropped };
    },
    retry: false,
  });
}

export function useForgetDropped(): () => void {
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.setQueryData<Basket>(basketKey, (current) =>
      current === undefined || current.dropped === 0 ? current : { ...current, dropped: 0 },
    );
  }, [queryClient]);
}

export function entryOf(basket: Basket | undefined, bank: BankKind, taskId: string): BasketEntry | undefined {
  return basket?.entries.find((entry) => entry.task.bank === bank && entry.task.id === taskId);
}

function sameIds(basket: Basket, entryIds: readonly string[]): boolean {
  return (
    basket.entries.length === entryIds.length && basket.entries.every((entry, index) => entry.id === entryIds[index])
  );
}

function inOrder(basket: Basket, entryIds: readonly string[]): Basket {
  const byId = new Map(basket.entries.map((entry) => [entry.id, entry]));
  const entries = entryIds.flatMap((id) => {
    const entry = byId.get(id);
    return entry === undefined ? [] : [entry];
  });
  return entries.length === basket.entries.length ? { ...basket, entries } : basket;
}

export interface BasketActions {
  readonly add: (bank: BankKind, taskId: string) => Promise<void>;
  readonly remove: (entryId: string) => Promise<void>;
  readonly reorder: (entryIds: readonly string[], shownAtOnce: boolean) => Promise<void>;
  readonly clear: () => Promise<void>;
  readonly reload: () => Promise<void>;
  readonly order: () => readonly string[] | undefined;
}

export function useBasketActions(): BasketActions {
  const client = useApiClient();
  const queryClient = useQueryClient();

  async function update(change: (basket: Basket) => Basket): Promise<void> {
    if (queryClient.getQueryData<Basket>(basketKey) === undefined) {
      await queryClient.invalidateQueries({ queryKey: basketKey, exact: true });
      return;
    }
    queryClient.setQueryData<Basket>(basketKey, (current) => (current === undefined ? current : change(current)));
  }

  return {
    add: async (bank, taskId): Promise<void> => {
      const entry = await addToBasket(client, bank, taskId);
      await update((basket) =>
        basket.entries.some((existing) => existing.id === entry.id)
          ? basket
          : { ...basket, entries: [...basket.entries, entry] },
      );
    },
    remove: async (entryId): Promise<void> => {
      await removeFromBasket(client, entryId);
      await update((basket) => ({ ...basket, entries: basket.entries.filter((entry) => entry.id !== entryId) }));
    },
    reorder: async (entryIds, shownAtOnce): Promise<void> => {
      if (shownAtOnce) {
        await queryClient.cancelQueries({ queryKey: basketKey, exact: true });
      }
      const before = shownAtOnce ? queryClient.getQueryData<Basket>(basketKey) : undefined;
      const shown = before === undefined ? undefined : inOrder(before, entryIds);
      if (shown !== undefined) {
        queryClient.setQueryData<Basket>(basketKey, shown);
      }
      try {
        const basket = await reorderBasket(client, entryIds);
        queryClient.setQueryData<Basket>(basketKey, (current) => ({
          entries: basket.entries,
          dropped: current?.dropped ?? 0,
        }));
      } catch (thrown: unknown) {
        const now = queryClient.getQueryData<Basket>(basketKey);
        if (before !== undefined && now !== undefined && sameIds(now, entryIds)) {
          queryClient.setQueryData<Basket>(basketKey, before);
        }
        throw thrown;
      }
    },
    clear: async (): Promise<void> => {
      await clearBasket(client);
      await update((basket) => ({ ...basket, entries: [] }));
    },
    reload: async (): Promise<void> => {
      await queryClient.refetchQueries({ queryKey: basketKey, exact: true });
    },
    order: (): readonly string[] | undefined =>
      queryClient.getQueryData<Basket>(basketKey)?.entries.map((entry) => entry.id),
  };
}
