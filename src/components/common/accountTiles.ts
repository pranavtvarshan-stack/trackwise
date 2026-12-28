import { AccountType } from '../../types';

/** Block colour for each kind of account, the same wherever accounts are shown. */
export const ACCOUNT_TILES: Record<AccountType, string> = {
  bank: 'bg-tile-sky',
  cash: 'bg-tile-mint',
  credit_card: 'bg-tile-peach',
  wallet: 'bg-tile-lilac',
};
