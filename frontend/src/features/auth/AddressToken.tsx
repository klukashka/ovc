import { Fragment, type ReactElement, createContext, useContext, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';

import { useNavigateAfterEffects } from '../../routes/effectNavigation.ts';

interface HeldToken {
  readonly pathname: string;
  readonly token: string | null;
}

const AddressTokenContext = createContext<string | null>(null);

function tokenIn(search: string): string | null {
  return new URLSearchParams(search).get('token');
}

export function AddressTokenHolder(): ReactElement | null {
  const { pathname, search } = useLocation();
  const scheduleNavigation = useNavigateAfterEffects();
  const carried = tokenIn(search);
  const [held, setHeld] = useState<HeldToken>({ pathname, token: carried });
  if (held.pathname !== pathname || (carried !== null && carried !== held.token)) {
    setHeld({ pathname, token: carried });
  }

  useEffect(() => {
    if (carried === null) {
      return undefined;
    }
    return scheduleNavigation({ search: '' }, { replace: true });
  }, [carried, scheduleNavigation]);

  if (carried !== null || held.pathname !== pathname) {
    return null;
  }
  const token = held.token === '' ? null : held.token;
  return (
    <AddressTokenContext value={token}>
      <Fragment key={token ?? ''}>
        <Outlet />
      </Fragment>
    </AddressTokenContext>
  );
}

export function useAddressToken(): string | null {
  return useContext(AddressTokenContext);
}
